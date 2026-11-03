import { Injectable, ForbiddenException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Order } from '../orders/entities/order.entity';
import { User } from '../users/entities/user.entity';
import { Product } from '../products/entities/product.entity';
import { ResponseWrapper } from '../../common/responses';

/**
 * 收入口径（管理员全站视角）：只有「买家已付钱且没退款」的订单才算销售额。
 * 与 users.service.ts 里的 PAID_ORDER_STATUSES 保持一致。
 */
const PAID_ORDER_STATUSES = ['待发货', '待收货', '已完成'];

/**
 * 收入口径（商家单店视角）：与商家工作台「累计销售额」卡片一致，
 * 排除 已取消 / 已退款 即可（含 待付款）。口径同 my-vue-app 首页卡片的
 * `.filter((o) => o.status !== '已取消' && o.status !== '已退款')`。
 */
const EXCLUDED_ORDER_STATUSES = ['已取消', '已退款'];

/** days 参数允许的最大值：太久没意义，也避免一次拉全表 */
const MAX_DAYS = 365;

interface DayAgg {
  amount: number;
  orderCount: number;
  profit: number;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /**
   * 近 N 天逐日销售额（含今天，缺失的天补 0），按订单的创建时间分组。
   * 授权：管理员看全站；商家（店主 / 店员）只看自家店铺。
   */
  async getSales(daysInput: number = 7, currentUserId: number) {
    const { scopeId, role } = await this.resolveScope(currentUserId);

    const days = Math.min(Math.max(Math.floor(daysInput) || 7, 1), MAX_DAYS);

    // 起点：today - (days - 1) 的零点（含今天，共 days 天）
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (days - 1));

    // 对齐 users.service.ts 的聚合写法：按日期分组求和 + 计数
    const qb = this.orderRepository
      .createQueryBuilder('o')
      .select("DATE_FORMAT(o.createdAt, '%Y-%m-%d')", 'date')
      .addSelect('COUNT(*)', 'cnt')
      .addSelect('COALESCE(SUM(o.totalAmount), 0)', 'amount')
      .where('o.createdAt >= :start', { start })
        // 纯利 = 该订单行金额 × 当日商品毛利率 / 100。LEFT JOIN（非 INNER）保证商品被删后该笔
        // 订单 margin 视为 0、不至于整单从统计里消失。历史订单用商品「当前」毛利率近似
        // （订单不下发成本/毛利快照），口径在注释里说明即可。
        .leftJoin(Product, 'p', 'o.productId = p.id')
        .addSelect('COALESCE(SUM(o.totalAmount * COALESCE(p.margin, 0) / 100), 0)', 'profit');
    // 收入口径按角色区分：管理员走「已付钱」口径；商家与工作台卡片同口径（排除 已取消/已退款）
    if (role === 'merchant') {
      qb.andWhere('o.status NOT IN (:...excluded)', { excluded: EXCLUDED_ORDER_STATUSES });
    } else {
      qb.andWhere('o.status IN (:...statuses)', { statuses: PAID_ORDER_STATUSES });
    }
    // 商家只算自家店铺；管理员（scopeId 为 null）不追加过滤，看全站
    if (scopeId != null) {
      qb.andWhere('o.merchantId = :scopeId', { scopeId });
    }
    const rows = await qb
      .groupBy('date')
      .orderBy('date', 'ASC')
      .getRawMany<{ date: string; cnt: string; amount: string; profit: string }>();

    const byDate = new Map<string, DayAgg>();
    for (const row of rows) {
      byDate.set(row.date, {
        amount: parseFloat(row.amount) || 0,
        orderCount: parseInt(row.cnt, 10) || 0,
        profit: parseFloat(row.profit) || 0,
      });
    }

    // 逐日补 0，保证前端一个不缺的完整时间轴
    const items: { date: string; amount: number; orderCount: number; profit: number }[] = [];
    const cursor = new Date(start);
    const today = new Date();
    while (cursor.getTime() <= today.getTime()) {
      const key = this.toDateKey(cursor);
      const agg = byDate.get(key) || { amount: 0, orderCount: 0, profit: 0 };
      items.push({ date: key, amount: agg.amount, orderCount: agg.orderCount, profit: agg.profit });
      cursor.setDate(cursor.getDate() + 1);
    }

    return ResponseWrapper.success({ items }, '获取销售额统计成功');
  }

  /* ================= 内部工具 ================= */

  private toDateKey(d: Date): string {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }

  /**
   * 解析当前请求能看到的数据范围与收入口径：
   *   - 管理员 → scopeId = null，全站（不加店铺过滤）；收入口径 = 已付钱（PAID_ORDER_STATUSES）。
   *   - 商家（店主 / 店员）→ scopeId = actor.merchantId ?? actor.id，
   *     店主自己的 user.id 即店铺 id，店员靠 merchantId 指回店主 id
   *     （口径同 users.service.ts 的 getMerchantSummary）；收入口径 = 排除 已取消/已退款（EXCLUDED_ORDER_STATUSES）。
   *   其余角色一律 1003。
   */
  private async resolveScope(
    currentUserId: number,
  ): Promise<{ scopeId: number | null; role: string }> {
    const actor = await this.userRepository.findOne({
      where: { id: currentUserId },
    });
    if (!actor) throw new BadRequestException('当前登录账号不存在');
    if (actor.role === 'admin') return { scopeId: null, role: 'admin' };
    if (actor.role === 'merchant') return { scopeId: actor.merchantId ?? actor.id, role: 'merchant' };
    throw new ForbiddenException('仅管理员或商家可以查看销售额统计');
  }
}