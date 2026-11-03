import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository, SelectQueryBuilder } from 'typeorm';
import { AfterSale } from './entities/after-sale.entity';
import { Order } from '../orders/entities/order.entity';
import { User } from '../users/entities/user.entity';
import { Product } from '../products/entities/product.entity';
import { QueryAfterSaleDto } from './dto/query-after-sale.dto';
import { ProcessAfterSaleDto } from './dto/process-after-sale.dto';
import { ResponseWrapper } from '../../common/responses';

/** 终态：到了这三个状态，售后单就结束了，不再接受任何处理动作 */
const FINAL_STATUSES = ['completed', 'rejected', 'closed'];

/**
 * 「进行中」的售后状态。
 * 同一订单存在这类记录时，买家不能再次提交申请（否则商家会同时收到几条同一订单的诉求）；
 * 被驳回 / 已关闭的申请**不**算进行中 —— 买家改完原因可以重新提交，这正是「打回」的出口。
 */
const ACTIVE_STATUSES = ['pending', 'processing'];

/** 可以被售后流程改成「已退款」的订单状态：钱已付、货在流程中或已收货 */
const REFUNDABLE_ORDER_STATUSES = ['待发货', '待收货', '已完成', '待售后'];

/** 售后打回/关闭后允许复原到的订单状态（不能复原成「已退款」「待售后」这类结果态） */
const ORDER_RESTORE_STATUSES = ['待发货', '待收货', '已完成'];

/** 各处理动作对应给前端的成功提示 */
const ACTION_MESSAGE: Record<string, string> = {
  approve: '已同意售后申请',
  reject: '已打回售后申请',
  finish: '售后单已完成',
  close: '售后单已关闭',
};

/** 买家申请时提交的售后内容（由 OrdersService 组装后传入） */
export interface AfterSaleApplyPayload {
  reason: string;
  detail: string;
  type: string;
  images: string[];
}

@Injectable()
export class AfterSalesService {
  constructor(
    @InjectRepository(AfterSale)
    private readonly afterSaleRepository: Repository<AfterSale>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    // 售后处理完成要联动订单状态（退款完成 → 订单置为「已退款」）
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    // 售后单只快照了商品名/规格，没存商品图 —— 列表要展示图得回商品表查
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    private readonly dataSource: DataSource,
  ) {}

  private generateAfterSaleNo(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const random = Math.floor(Math.random() * 1000000)
      .toString()
      .padStart(6, '0');
    return `AS${y}${m}${d}${random}`;
  }

  /** 账号展示名：昵称（商家即店铺名）优先，回退用户名 */
  private displayName(user?: User | null): string {
    if (!user) return '未知用户';
    const nick = user.nickname?.trim();
    return nick || user.username || `用户${user.id}`;
  }

  private async getActor(currentUserId: number): Promise<User> {
    const actor = await this.userRepository.findOne({
      where: { id: currentUserId },
    });
    if (!actor) throw new BadRequestException('当前登录账号不存在');
    return actor;
  }

  /**
   * 有效商家作用域：店主 = 自己的 id，员工账号 = 所属店主 id。
   *
   * 员工账号（注册时填了商家码）管的是**整家店**的数据，所以这里不能用 actor.id，
   * 否则它看自己店铺的售后单会一条都查不到。
   */
  private scopeId(actor: User): number {
    return actor.merchantId ?? actor.id;
  }

  /**
   * 买家申请售后时落一条结构化售后单。
   *
   * 由 OrdersService.applyAfterSale 调用（同一笔业务里既发站内消息通知商家，
   * 又落这张表供商家端「售后管理」处理）。金额与商品信息全部取自真实订单，
   * 服务端组装，不接受前端传值，避免编造；类型与凭证图则来自买家本人填写。
   */
  async createFromOrder(
    order: Order,
    applicant: User,
    apply: AfterSaleApplyPayload,
    messageId: number | null = null,
    prevOrderStatus: string | null = null,
  ): Promise<AfterSale> {
    const type = apply.type || 'refund';
    const entity = this.afterSaleRepository.create({
      afterSaleNo: this.generateAfterSaleNo(),
      orderId: order.id,
      orderNo: order.orderNo,
      productId: order.productId,
      productName: order.productName,
      specName: order.specName ?? '',
      merchantId: order.merchantId,
      buyerId: applicant.id,
      buyerName: this.displayName(applicant),
      type,
      reason: apply.reason,
      detail: apply.detail || null,
      // 换货不涉及退款，金额记 0；其余取订单总额
      amount: type === 'exchange' ? 0 : Number(order.totalAmount) || 0,
      images: apply.images?.length ? JSON.stringify(apply.images) : null,
      status: 'pending',
      reply: null,
      processedBy: null,
      processedAt: null,
      messageId,
      prevOrderStatus,
    });
    return this.afterSaleRepository.save(entity);
  }

  /**
   * 该订单是否已有进行中的售后申请。
   * 买家提交前先问一次，避免同一订单堆出多条待处理售后单。
   */
  async hasActiveAfterSale(orderId: number): Promise<boolean> {
    const count = await this.afterSaleRepository.count({
      where: { orderId, status: In(ACTIVE_STATUSES) },
    });
    return count > 0;
  }

  /**
   * 商家端售后列表。
   * 商家只能看自己的（merchantId 强制绑定为本人）；管理员可跨商家，也能按 merchantId 筛。
   */
  async findAll(query: QueryAfterSaleDto, currentUserId: number) {
    const actor = await this.getActor(currentUserId);
    const isAdmin = actor.role === 'admin';

    const qb = this.afterSaleRepository.createQueryBuilder('a');

    if (!isAdmin) {
      qb.andWhere('a.merchantId = :merchantId', {
        merchantId: this.scopeId(actor),
      });
    } else if (query.merchantId) {
      qb.andWhere('a.merchantId = :merchantId', { merchantId: query.merchantId });
    }

    this.applyCommonFilters(qb, query);

    return this.paginate(qb, query, '获取售后列表成功');
  }

  /**
   * 买家端「我的售后」列表。
   * 与商家端相反，这里强制按 buyerId = 调用者收口，买家永远看不到别人的售后单。
   * 可再按 merchantId 收口（买家端「退款进度」弹窗在某个店铺会话里点开时用）。
   */
  async findMine(query: QueryAfterSaleDto, currentUserId: number) {
    const qb = this.afterSaleRepository.createQueryBuilder('a');
    qb.andWhere('a.buyerId = :buyerId', { buyerId: currentUserId });
    // merchantId 仅在买家自己的售后单范围内二次收口，不越权
    if (query.merchantId) {
      qb.andWhere('a.merchantId = :merchantId', { merchantId: query.merchantId });
    }
    // 关联订单仍在某状态（如「待售后」）时才返回 —— 退款进度弹窗只展示进行中的售后诉求
    if (query.orderStatus) {
      qb.innerJoin(Order, 'o', 'o.id = a.orderId').andWhere(
        'o.status = :orderStatus',
        { orderStatus: query.orderStatus },
      );
    }

    this.applyCommonFilters(qb, query);

    return this.paginate(qb, query, '获取我的售后成功');
  }

  /** 关键词 / 类型 / 状态三个筛选条件，商家端与买家端口径一致 */
  private applyCommonFilters(
    qb: SelectQueryBuilder<AfterSale>,
    query: QueryAfterSaleDto,
  ) {
    if (query.keyword) {
      qb.andWhere(
        '(a.afterSaleNo LIKE :kw OR a.orderNo LIKE :kw OR a.buyerName LIKE :kw)',
        { kw: `%${query.keyword}%` },
      );
    }
    if (query.type) qb.andWhere('a.type = :type', { type: query.type });
    if (query.status) qb.andWhere('a.status = :status', { status: query.status });
  }

  private async paginate(
    qb: SelectQueryBuilder<AfterSale>,
    query: QueryAfterSaleDto,
    message: string,
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;

    qb.orderBy('a.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [list, total] = await qb.getManyAndCount();

    const rows = await this.attachProductImages(list);

    return ResponseWrapper.success(
      { list: rows, total, page: Number(page), pageSize: Number(pageSize) },
      message,
    );
  }

  /**
   * 给售后单列表补一张商品首图（productImage）。
   * 售后单快照只有 productName / specName，没有图；弹窗/商家端想展示商品图
   * 就得拿 productId 回商品表查一次，查到就拼上，删过/取不到就置 null。
   */
  private async attachProductImages(rows: AfterSale[]): Promise<Array<AfterSale & { productImage: string | null }>> {
    const ids = [
      ...new Set(rows.map((r) => r.productId).filter((v): v is number => v != null)),
    ];
    if (!ids.length) return rows as Array<AfterSale & { productImage: string | null }>;
    const products = await this.productRepository.find({ where: { id: In(ids) } });
    const imgMap = new Map(products.map((p) => [p.id, p.image]));
    return rows.map((r) => ({ ...r, productImage: imgMap.get(r.productId) ?? null }));
  }

  async findOne(id: number, currentUserId: number) {
    const record = await this.findRecord(id);
    const actor = await this.getActor(currentUserId);
    if (actor.role !== 'admin' && record.merchantId !== this.scopeId(actor)) {
      throw new ForbiddenException('无权查看该售后单');
    }
    return ResponseWrapper.success(record, '获取售后详情成功');
  }

  /** 买家端售后详情：只允许看自己提交的那条 */
  async findMyOne(id: number, currentUserId: number) {
    const record = await this.findRecord(id);
    if (record.buyerId !== currentUserId) {
      throw new ForbiddenException('无权查看该售后单');
    }
    return ResponseWrapper.success(record, '获取售后详情成功');
  }

  private async findRecord(id: number): Promise<AfterSale> {
    const record = await this.afterSaleRepository.findOne({ where: { id } });
    if (!record) {
      throw new NotFoundException('售后单不存在');
    }
    return record;
  }

  /**
   * 商家处理：四个动作 → 状态流转，合法性统一在 resolveNextStatus 里判。
   *
   * ⚠ 只有该售后单所属的**商家**能处理，管理员只读。
   * 管理员进 `findAll` / `findOne` 是跨商家视角，权限仅限「查看」——
   * 若这里也放行 admin，管理后台就多了一条绕过商家的处理通道。
   */
  async process(id: number, dto: ProcessAfterSaleDto, currentUserId: number) {
    const record = await this.findRecord(id);

    const actor = await this.getActor(currentUserId);
    if (actor.role !== 'merchant' || record.merchantId !== this.scopeId(actor)) {
      throw new ForbiddenException(
        '管理员仅可查看售后信息，售后处理请由对应商家在商家端操作',
      );
    }

    const reply = (dto.reply ?? '').trim();
    record.status = this.resolveNextStatus(record, dto.action, reply);
    // 有新的处理意见就覆盖，没有则保留上一次的（如先同意、后确认收货两步）
    record.reply = reply || record.reply || null;
    record.processedBy = currentUserId;
    record.processedAt = new Date();

    // 售后单与订单状态必须一起生效：退款完成了但订单还停在「待收货」，
    // 商家就得两头对不上账，所以放进同一个事务。
    const orderRefunded = await this.dataSource.transaction(async (manager) => {
      await manager.save(record);
      const handled = await this.syncOrderStatus(manager, record);
      // 货实际退回商家才还库存：return/exchange 完成时归还，refund(仅退款)不还
      await this.maybeRestoreStock(manager, record);
      return handled;
    });

    return ResponseWrapper.success(
      { ...record, orderRefunded },
      ACTION_MESSAGE[dto.action] ?? '处理成功',
    );
  }

  /**
   * 售后处理完成时联动订单状态。
   *
   * 做两件事：
   *   ① **退款类**走到「已完成」→ 订单置「已退款」；
   *   ② **打回 / 关闭** → 把申请时被置成「待售后」的订单复原回申请前的状态。
   *      不复原的话订单会永久卡在「待售后」：买家看不到"已结束"，订单卡片上也没有
   *      「申请售后 / 确认收货」按钮，等于这一步把订单锁死了。
   *
   * 做两件事，都只对「已完成 / 打回 / 关闭」这些收敛态触发：
   *   · 退款类走到「已完成」→ 订单置「已退款」；
   *   · 换货走到「已完成」、或售后被「打回 / 关闭」→ 订单从申请时置成的「待售后」复原。
   *     仅退款：同意的那一刻就已经是 completed，于是同意即退款；
   *     退货退款：等商家确认收到退货（finish）才置「已退款」。
   *
   * 用条件更新（status IN 可退款状态）而不是先查再写，避免把「待付款」「已取消」
   * 这类订单误改成已退款；影响行数为 0 说明订单状态本来就不该变，静默放过。
   */
  private async syncOrderStatus(
    manager: EntityManager,
    record: AfterSale,
  ): Promise<boolean> {
    if (record.status === 'rejected' || record.status === 'closed') {
      return this.restoreOrderStatus(manager, record);
    }

    // 换货不涉及退款，但申请时订单已被置成「待售后」——
    // 结束后不复原就永久卡在售后态，买家连后续操作按钮都拿不回来。
    if (record.type === 'exchange') {
      if (record.status === 'completed') {
        return this.restoreOrderStatus(manager, record);
      }
      return false;
    }

    if (record.status !== 'completed') {
      return false;
    }

    const result = await manager
      .createQueryBuilder()
      .update(Order)
      .set({ status: '已退款' })
      .where('id = :id', { id: record.orderId })
      .andWhere('status IN (:...from)', { from: REFUNDABLE_ORDER_STATUSES })
      .execute();

    return !!result.affected;
  }

  /**
   * 售后被打回 / 关闭时，把订单从「待售后」复原。
   * 只在订单**仍是**「待售后」时动手（期间可能已被商家发货/退款改了状态，那就不该覆盖）；
   * 同一订单若还有别的进行中申请，也保持「待售后」——那笔还在处理，状态得跟着它。
   */
  private async restoreOrderStatus(
    manager: EntityManager,
    record: AfterSale,
  ): Promise<boolean> {
    const others = await manager.count(AfterSale, {
      where: { orderId: record.orderId, status: In(ACTIVE_STATUSES) },
    });
    if (others > 0) return false;

    // 老数据没有快照，回落到「待收货」——绝大多数售后发生在发货之后
    const target =
      record.prevOrderStatus && ORDER_RESTORE_STATUSES.includes(record.prevOrderStatus)
        ? record.prevOrderStatus
        : '待收货';

    const result = await manager
      .createQueryBuilder()
      .update(Order)
      .set({ status: target })
      .where('id = :id', { id: record.orderId })
      .andWhere("status = '待售后'")
      .execute();

    return !!result.affected;
  }

  /**
   * 售后完成时把货归还真还给库存。
   *
   * 与 OrdersService.restoreStock 同一口径：退货/换货的货实际退回商家了，
   * 下单时扣掉的那份库存该还回来；仅退款（refund）钱退了但货留买家手里，
   * 不能还库存。只在「已完成」这个收敛态触发 —— completed 是终态，货只可能退回一次。
   *
   * 多商品订单按 order.items 逐条归还，老订单（items 为 NULL）回退到单件字段，
   * 与下单时库存扣除的粒度一一对应，避免只还第一条导致账目错乱。
   */
  private async maybeRestoreStock(
    manager: EntityManager,
    record: AfterSale,
  ): Promise<void> {
    if (record.status !== 'completed') return;
    if (record.type !== 'return' && record.type !== 'exchange') return;

    const order = await manager.findOne(Order, {
      where: { id: record.orderId },
    });
    if (!order) return;

    const lines = Array.isArray(order.items) && order.items.length
      ? order.items.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
        }))
      : [{ productId: order.productId, quantity: order.quantity }];

    for (const line of lines) {
      if (!line?.productId || !line?.quantity) continue;
      await manager
        .createQueryBuilder()
        .update(Product)
        .set({ stock: () => 'stock + :inc' })
        .setParameter('inc', line.quantity)
        .where('id = :id', { id: line.productId })
        .execute();
    }
  }

  /**
   * 状态流转判定。
   *
   * 两个刻意的约束：
   *   ① 终态不可再动 —— 已完成/已打回/已关闭之后任何动作都报错，
   *      避免「先同意再打回」这种自相矛盾的处理记录；
   *   ② 打回必须给理由 —— 买家看不到理由的打回等于没回，也就没法改完重新申请。
   */
  private resolveNextStatus(
    record: AfterSale,
    action: string,
    reply: string,
  ): string {
    const from = record.status;

    if (FINAL_STATUSES.includes(from)) {
      throw new BadRequestException('该售后单已结束，不能再处理');
    }

    switch (action) {
      case 'approve':
        if (from !== 'pending') {
          throw new BadRequestException('只有待处理的售后单可以同意');
        }
        // 仅退款没有「等寄回」这一步，同意即完成；退货退款 / 换货进处理中
        return record.type === 'refund' ? 'completed' : 'processing';
      case 'reject':
        if (from !== 'pending') {
          throw new BadRequestException('只有待处理的售后单可以打回');
        }
        if (!reply) {
          throw new BadRequestException('请填写打回理由');
        }
        return 'rejected';
      case 'finish':
        if (from !== 'processing') {
          throw new BadRequestException('只有处理中的售后单可以确认完成');
        }
        return 'completed';
      case 'close':
        return 'closed';
      default:
        throw new BadRequestException('不支持的处理动作');
    }
  }
}
