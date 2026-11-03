import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { Coupon } from './entities/coupon.entity';
import { UserCoupon } from './entities/user-coupon.entity';
import { User } from '../users/entities/user.entity';
import { ResponseWrapper } from '../../common/responses';
import {
  ClaimCouponDto,
  CreateCouponDto,
  QueryAdminCouponDto,
  QueryMerchantCouponDto,
  QueryUserCouponDto,
  RedeemCouponDto,
  UpdateCouponDto,
} from './dto/coupon.dto';

/** 折扣额计算：满减取小值兜底，折扣按 value 表示「几折」换算 */
export function calcDiscount(
  coupon: Pick<Coupon, 'type' | 'value'>,
  goodsAmount: number,
): number {
  const amount = Math.max(0, Number(goodsAmount) || 0);
  if (coupon.type === 'percent') {
    // value = 8.5 → 打 8.5 折 → 减掉 15%
    const rate = Math.min(10, Math.max(0, Number(coupon.value) || 0)) / 10;
    return round2(amount * (1 - rate));
  }
  // 满减：不能减成负数
  return round2(Math.min(amount, Number(coupon.value) || 0));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

@Injectable()
export class CouponsService {
  constructor(
    @InjectRepository(Coupon)
    private readonly couponRepo: Repository<Coupon>,
    @InjectRepository(UserCoupon)
    private readonly userCouponRepo: Repository<UserCoupon>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  /**
   * 「有效商家」id：店主 = 自己，店员 = 所属店主。
   * 与 products.service 的收口口径一致（只供内部取门店归属用）。
   */
  private async effectiveShopId(currentUserId: number): Promise<number> {
    const user = await this.userRepo.findOne({
      where: { id: currentUserId },
      select: ['id', 'merchantId'],
    });
    return user?.merchantId ?? user?.id ?? currentUserId;
  }

  /**
   * 商家券**仅店主**可管。返回店主有效商家 id；
   * 店员（有 merchantId、non-self）、管理员、普通用户一律拒绝。
   * ⚠ 界面只对店主显示入口，这里再做一道服务端硬校验（防止绕过前端直接调接口）。
   */
  private async requireMerchantOwner(currentUserId: number): Promise<number> {
    const user = await this.userRepo.findOne({
      where: { id: currentUserId },
      select: ['id', 'role', 'merchantId'],
    });
    const shopId = user?.merchantId ?? user?.id;
    const isOwner =
      user?.role === 'merchant' && (shopId == null || Number(shopId) === Number(user.id));
    if (!isOwner) {
      throw new ForbiddenException('仅店主账号可管理优惠券');
    }
    return shopId ?? user.id;
  }

  /** 平台商城券仅管理员可发放/管理 */
  private async requireAdmin(currentUserId: number): Promise<void> {
    const user = await this.userRepo.findOne({
      where: { id: currentUserId },
      select: ['id', 'role'],
    });
    if (user?.role !== 'admin') {
      throw new ForbiddenException('无权限执行此操作');
    }
  }

  /** 券当前是否在有效期内（无起止时间视为长期有效） */
  private inWindow(c: Coupon, at = new Date()): boolean {
    if (c.status !== 'on') return false;
    if (c.startAt && at < new Date(c.startAt)) return false;
    if (c.endAt && at > new Date(c.endAt)) return false;
    return true;
  }

  /**
   * `:id` 必须是非负整数，否则直接拒。
   * ⚠ 不校验的话 `+id` 得到 NaN，会被原样拼进 SQL 的 WHERE 里 →
   *   `Unknown column 'NaN' in 'where clause'`，前端收到 1005 数据库错误而不是 1004「不存在」。
   *   触发路径真实存在：`DELETE /coupons/merchant/mine` 会被 `@Delete('merchant/:id')` 吃掉。
   */
  private assertId(id: number): number {
    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestException('优惠券 ID 不合法');
    }
    return id;
  }

  /**
   * 日期入参归一化：`undefined` = 不修改（调用方另行判断），`null` / 空串 = 清空（写 null）。
   * ⚠ 不能把 null 直接丢给 `new Date()` —— 那会得到 1970-01-01，
   *   于是「清空有效期」变成「有效期改成 1970」，且前端看上去像没保存。
   */
  private toDateOrNull(v?: string | null): Date | null {
    if (v === undefined || v === null) return null;
    const s = String(v).trim();
    if (!s) return null;
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  /**
   * 建券 / 改券的跨字段业务校验（DTO 层表达不了这类规则，只能服务端兜）。
   * - 「指定类目」却没类目 → 会建出 scope=category、category='' 的券，
   *   下单校验里 `coupon.category` 是空串（falsy）会跳过类目比对 → 名义类目券实际全场通用。
   * - percent 的 value > 10 会被 calcDiscount 静默夹到 10（= 不打折），
   *   变成一张「看上去满 100 减，实际不减钱」的假券。
   */
  private assertCouponShape(
    input: { type?: string; value?: number; scope?: string; category?: string },
    existing?: Coupon,
  ): void {
    // 「指定类目」却没类目 → 会建出 scope=category、category='' 的券，
    // 下单校验里 `coupon.category` 是空串（falsy）会跳过类目比对 → 名义类目券实际全场通用。
    //
    // ⚠ 更新场景下「没传 category」不等于「没类目」：
    //   改券时前端可能只改标题/面额，不动适用范围；此时若沿用旧券的 category
    //   才说得通。若一律按「空」判，会把「只改备注」这种合法操作判成非法。
    const effectiveScope = input.scope ?? existing?.scope;
    const effectiveCategory =
      input.category !== undefined
        ? input.category
        : input.scope === undefined
          ? existing?.category
          : // 显式改了 scope 却没给 category：切到 all 时视为清空，切到 category 时用旧值兜底
            input.scope === 'all'
            ? null
            : existing?.category;

    if (effectiveScope === 'category' && !String(effectiveCategory ?? '').trim()) {
      throw new BadRequestException('适用范围选「指定类目」时必须选择类目');
    }

    const effectiveType = input.type ?? existing?.type;
    // ⚠ 折扣值要连**已有的**一起校验：一张已存在的 percent 券若面值 12（历史脏数据），
    //   只改标题时 input.value 是 undefined，原逻辑跳过了上限检查，脏数据就一直留着。
    const effectiveValue =
      input.value !== undefined ? Number(input.value) : Number(existing?.value);
    if (effectiveType === 'percent' && Number.isFinite(effectiveValue)) {
      if (effectiveValue > 10) {
        throw new BadRequestException('折扣面值需在 0.1 ~ 10 之间（10 即不打折）');
      }
      if (effectiveValue <= 0) {
        throw new BadRequestException('折扣面值需大于 0');
      }
    }
  }

  /**
   * 可领取的券（买家端「领券中心」用，公开接口）。
   *
   * ⚠ 已知 `userId`（登录态或旧版 query）时，**已经领满 `perUserLimit` 的券不再返回** ——
   *   领券中心的语义就是「还能领的券」，领完还挂着只会让人反复点、再撞一条
   *   「每人最多领取 N 张」的报错。已领的券在 `/coupons/mine`（我的券包）里。
   *   游客（无 userId）不做过滤，照旧看到全量。
   */
  async listAvailable(userId?: number) {
    const all = await this.couponRepo.find({ order: { id: 'ASC' } });
    const now = new Date();
    const usable = all.filter((c) => this.inWindow(c, now));

    // 已领张数：登录时带上，前端好显示「已领取」
    const claimedMap = new Map<number, number>();
    if (userId) {
      const rows = await this.userCouponRepo.find({ where: { userId } });
      rows.forEach((r) => {
        claimedMap.set(r.couponId, (claimedMap.get(r.couponId) || 0) + 1);
      });
    }

    const mineOf = (id: number) => claimedMap.get(id) || 0;
    const limitOf = (c: Coupon) => Math.max(1, Number(c.perUserLimit) || 1);

    const list = usable
      // 领满即从领券中心消失（没领满的多张券仍然留在列表里）
      .filter((c) => !userId || mineOf(c.id) < limitOf(c))
      .map((c) => ({
        ...c,
        remaining:
          c.totalCount > 0 ? Math.max(0, c.totalCount - c.claimedCount) : null,
        soldOut: c.totalCount > 0 && c.claimedCount >= c.totalCount,
        // ⚠ 这里**不能**用 claimedCount 承载「我已领几张」：
        //   券实体上的 claimedCount 是「全站累计领取数」（remaining / soldOut 都按它算），
        //   之前直接覆盖成当前用户的领取数，同名字段在两处含义打架 ——
        //   管理端展示「已领取 N / 总量」会变成 N=我领的张数（管理端走的是另一个接口，
        //   暂时没暴露），而任何按「总领取数」理解这个字段的调用方都会算错。
        //   现在把用户维度拆成独立字段 myClaimed，claimedCount 保持「全站累计」原义。
        myClaimed: mineOf(c.id),
      }));
    return ResponseWrapper.success({ list, total: list.length }, '获取可领券列表成功');
  }

  /** 领取 */
  async claim(couponId: number, dto: ClaimCouponDto, currentUserId: number) {
    couponId = this.assertId(couponId);
    const userId = currentUserId;
    const coupon = await this.couponRepo.findOne({ where: { id: couponId } });
    if (!coupon) throw new NotFoundException('优惠券不存在');
    if (!this.inWindow(coupon)) {
      throw new BadRequestException('该优惠券不在可领取时间内');
    }
    const perLimit = Math.max(1, Number(coupon.perUserLimit) || 1);
    const mine = await this.userCouponRepo.count({
      where: { userId, couponId },
    });
    if (mine >= perLimit) {
      throw new BadRequestException(`每人最多领取 ${perLimit} 张`);
    }
    if (coupon.totalCount > 0 && coupon.claimedCount >= coupon.totalCount) {
      throw new BadRequestException('该优惠券已被领完');
    }

    const saved = await this.userCouponRepo.save(
      this.userCouponRepo.create({
        userId,
        couponId,
        status: 'usable',
      }),
    );
    await this.couponRepo.increment({ id: couponId }, 'claimedCount', 1);
    return ResponseWrapper.success(saved, '领取成功');
  }

  /**
   * 我的券（过期状态实时判定，不依赖定时任务）。
   * ⚠ `userId` 取**登录 token**，不取 `query.userId` —— 后者是客户端可随手改的，
   *   拿它查就成了「任意登录账号读别人券包」的越权口子（老代码就是这么写的）。
   */
  async mine(query: QueryUserCouponDto, currentUserId: number) {
    const rows = await this.userCouponRepo.find({
      where: { userId: currentUserId },
      order: { id: 'DESC' },
    });
    const coupons = await this.couponRepo.find();
    const map = new Map(coupons.map((c) => [c.id, c]));
    const now = new Date();

    const list = rows
      .map((r) => {
        const c = map.get(r.couponId);
        // 券模板被删了就当过期处理，避免前端拿到 null
        let status = r.status;
        if (status === 'usable') {
          if (!c) status = 'expired';
          else if (!this.inWindow(c, now)) {
            // 未到开始时间的情况极少，统一按有效期判断
            if (c.endAt && now > new Date(c.endAt)) status = 'expired';
            else if (c.status !== 'on') status = 'expired';
          }
        }
        return {
          id: r.id,
          couponId: r.couponId,
          status,
          claimedAt: r.claimedAt,
          usedAt: r.usedAt,
          orderId: r.orderId,
          title: c?.title || '优惠券',
          type: c?.type || 'fixed',
          value: c ? Number(c.value) : 0,
          minAmount: c ? Number(c.minAmount) : 0,
          scope: c?.scope || 'all',
          category: c?.category || '',
          startAt: c?.startAt || null,
          endAt: c?.endAt || null,
        };
      })
      .filter((r) => (query.status ? r.status === query.status : true));

    const counts = { usable: 0, used: 0, expired: 0 };
    (
      await Promise.all(
        rows.map(async (r) => {
          const c = map.get(r.couponId);
          if (r.status === 'used') return 'used';
          if (r.status === 'usable' && c && this.inWindow(c, now)) return 'usable';
          return 'expired';
        }),
      )
    ).forEach((s) => {
      counts[s as keyof typeof counts] += 1;
    });

    return ResponseWrapper.success(
      { list, total: list.length, counts },
      '获取我的优惠券成功',
    );
  }

  /** 兑换码领取（同 mine：`userId` 取登录 token，忽略客户端传值） */
  async redeem(dto: RedeemCouponDto, currentUserId: number) {
    const userId = currentUserId;
    const code = dto.code.trim().toUpperCase();
    const coupon = await this.couponRepo.findOne({ where: { code } });
    if (!coupon) throw new NotFoundException('兑换码无效');
    if (!this.inWindow(coupon)) {
      throw new BadRequestException('该兑换码已失效');
    }
    const mine = await this.userCouponRepo.count({
      where: { userId, couponId: coupon.id },
    });
    if (mine >= Math.max(1, coupon.perUserLimit)) {
      throw new BadRequestException('你已兑换过该优惠券');
    }
    if (coupon.totalCount > 0 && coupon.claimedCount >= coupon.totalCount) {
      throw new BadRequestException('该优惠券已被领完');
    }
    const saved = await this.userCouponRepo.save(
      this.userCouponRepo.create({
        userId,
        couponId: coupon.id,
        status: 'usable',
      }),
    );
    await this.couponRepo.increment({ id: coupon.id }, 'claimedCount', 1);
    return ResponseWrapper.success(
      { userCoupon: saved, coupon },
      '兑换成功',
    );
  }

  /**
   * 下单前校验券并算折扣。
   * 返回 { discount, userCoupon, coupon }；不满足条件直接抛 400，
   * 让下单接口把原因原样透给买家。
   */
  async validateForOrder(params: {
    userId: number;
    userCouponId: number;
    goodsAmount: number;
    category?: string;
  }) {
    const uc = await this.userCouponRepo.findOne({
      where: { id: params.userCouponId },
    });
    if (!uc) throw new NotFoundException('优惠券不存在');
    if (uc.userId !== params.userId) {
      throw new BadRequestException('该优惠券不属于当前账号');
    }
    if (uc.status !== 'usable') {
      throw new BadRequestException('该优惠券已使用或已失效');
    }
    const coupon = await this.couponRepo.findOne({ where: { id: uc.couponId } });
    if (!coupon || !this.inWindow(coupon)) {
      throw new BadRequestException('该优惠券已过期');
    }
    const goodsAmount = Math.max(0, Number(params.goodsAmount) || 0);
    if (goodsAmount < Number(coupon.minAmount)) {
      throw new BadRequestException(
        `订单金额满 ￥${Number(coupon.minAmount).toFixed(2)} 才能使用该券`,
      );
    }
    if (
      coupon.scope === 'category' &&
      coupon.category &&
      params.category &&
      coupon.category !== params.category
    ) {
      throw new BadRequestException(`该券仅限「${coupon.category}」类目使用`);
    }
    const discount = calcDiscount(coupon, goodsAmount);
    return { discount, userCoupon: uc, coupon };
  }

  /** 核销（必须在下单的同一个事务里调用） */
  async markUsed(
    manager: EntityManager,
    userCouponId: number,
    orderId: number,
  ) {
    // 用「条件更新」兜住并发重、领券与下单之间的竞态：
    // validateForOrder 是先读再判（REPEATABLE READ 下两个事务都能读到 usable），
    // 再无条件写会把同一张券核销进两张订单、双份折扣。这里限定 status='usable'，
    // affected=0 即已被别的事务抢先核销，抛错让整个下单事务回滚（含已扣的库存）。
    const result = await manager.update(
      UserCoupon,
      { id: userCouponId, status: 'usable' },
      { status: 'used', orderId, usedAt: new Date() },
    );
    if (!result.affected) {
      throw new BadRequestException('该优惠券已被使用或已失效');
    }
  }

  /** 取消订单时把券退回来（同样走事务） */
  async releaseByOrder(manager: EntityManager, orderId: number) {
    const uc = await manager.findOne(UserCoupon, { where: { orderId } });
    if (!uc) return;
    await manager.update(
      UserCoupon,
      { id: uc.id },
      { status: 'usable', orderId: null, usedAt: null },
    );
  }

  /* ==================== 商家自助发券 ==================== */

  /** 商家新建券：merchantId 由服务端绑定为当前店铺，不接受客户端指定；仅店主可发 */
  async merchantCreate(dto: CreateCouponDto, currentUserId: number) {
    const shopId = await this.requireMerchantOwner(currentUserId);
    this.assertCouponShape({
      type: dto.type,
      value: dto.value,
      scope: dto.scope ?? 'all',
      category: dto.category,
    });
    const coupon = await this.couponRepo.save(
      this.couponRepo.create({
        title: dto.title,
        type: dto.type,
        value: dto.value,
        minAmount: dto.minAmount,
        scope: dto.scope ?? 'all',
        category: dto.category ?? '',
        totalCount: dto.totalCount ?? 0,
        perUserLimit: dto.perUserLimit ?? 1,
        status: 'on',
        code: dto.code?.trim().toUpperCase() || '',
        startAt: this.toDateOrNull(dto.startAt),
        endAt: this.toDateOrNull(dto.endAt),
        remark: dto.remark ?? '',
        merchantId: shopId,
      }),
    );
    return ResponseWrapper.success(coupon, '优惠券创建成功');
  }

  /** 商家自有券列表（分页，可按下架状态/关键词筛选）；仅店主可看 */
  async merchantList(query: QueryMerchantCouponDto, currentUserId: number) {
    const shopId = await this.requireMerchantOwner(currentUserId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;

    const qb = this.couponRepo
      .createQueryBuilder('coupon')
      .where('coupon.merchantId = :shopId', { shopId });
    if (query.status) {
      qb.andWhere('coupon.status = :status', { status: query.status });
    }
    if (query.keyword) {
      qb.andWhere('coupon.title LIKE :kw', { kw: `%${query.keyword}%` });
    }

    const total = await qb.getCount();
    const list = await qb
      .orderBy('coupon.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getMany();

    return ResponseWrapper.success(
      {
        list,
        total,
        page,
        pageSize,
      },
      '获取优惠券列表成功',
    );
  }

  /** 商家改券：基础字段可编辑；校验归属店铺 */
  async merchantUpdate(
    id: number,
    dto: UpdateCouponDto,
    currentUserId: number,
  ) {
    const shopId = await this.requireMerchantOwner(currentUserId);
    this.assertId(id);
    const existing = await this.couponRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('优惠券不存在');
    if (existing.merchantId !== shopId) {
      throw new BadRequestException('只能管理本店的优惠券');
    }
    this.assertCouponShape(dto, existing);

    const patch: Partial<Coupon> = {};
    // 显式逐字段判断：不在同一次赋值里混写不同类型，避免 TS 对 keyof 收窄失效
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.type !== undefined) patch.type = dto.type;
    if (dto.value !== undefined) patch.value = dto.value;
    if (dto.minAmount !== undefined) patch.minAmount = dto.minAmount;
    if (dto.scope !== undefined) patch.scope = dto.scope;
    if (dto.category !== undefined) patch.category = dto.category;
    // ⚠ 适用范围改成「全场通用」时必须把类目清掉：
    //   否则库里留下一张 scope=all、category='手机数码' 的券 —— 看着矛盾，
    //   而且券详情会显示「全场通用」却带着一个类目，改回 category 时又冒出旧值。
    if (dto.scope === 'all') patch.category = '';
    if (dto.remark !== undefined) patch.remark = dto.remark;
    if (dto.totalCount !== undefined) patch.totalCount = dto.totalCount;
    if (dto.perUserLimit !== undefined) patch.perUserLimit = dto.perUserLimit;
    // ⚠ 必须区分「没传」（undefined=不修改）与「传了空值」（null/''=清空）：
    //   以前统一 new Date(dto.startAt)，null 会变成 1970-01-01，
    //   表现就是「编辑里清空有效期，保存后有效期还在」。
    if (dto.startAt !== undefined) patch.startAt = this.toDateOrNull(dto.startAt);
    if (dto.endAt !== undefined) patch.endAt = this.toDateOrNull(dto.endAt);
    if (dto.code !== undefined) {
      patch.code = dto.code?.trim().toUpperCase() || null;
    }

    await this.couponRepo.update({ id }, patch);
    const updated = await this.couponRepo.findOne({ where: { id } });
    return ResponseWrapper.success(updated, '优惠券已保存');
  }

  /** 商家上/下架：status 取 on / off，校验归属店铺 */
  async merchantChangeStatus(
    id: number,
    status: string,
    currentUserId: number,
  ) {
    const shopId = await this.requireMerchantOwner(currentUserId);
    this.assertId(id);
    const existing = await this.couponRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('优惠券不存在');
    if (existing.merchantId !== shopId) {
      throw new BadRequestException('只能管理本店的优惠券');
    }
    if (status !== 'on' && status !== 'off') {
      throw new BadRequestException('状态仅支持 on / off');
    }
    await this.couponRepo.update({ id }, { status });
    return ResponseWrapper.success({ id, status }, '状态已更新');
  }

  /**
   * 商家删除券。已被领取（claimedCount > 0）的券不允许硬删 ——
   * 买家手里还攥着，应改用下架（status=off）让它过期，避免 URL 供应商带来脏数据。
   */
  async merchantRemove(id: number, currentUserId: number) {
    const shopId = await this.requireMerchantOwner(currentUserId);
    this.assertId(id);
    const existing = await this.couponRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('优惠券不存在');
    if (existing.merchantId !== shopId) {
      throw new BadRequestException('只能管理本店的优惠券');
    }
    if (existing.claimedCount > 0) {
      throw new BadRequestException('该券已被领取，无法删除，请改为下架');
    }
    await this.couponRepo.remove(existing);
    return ResponseWrapper.success({ id }, '优惠券已删除');
  }

  /* ==================== 平台商城券（管理端，全量可见 + 发平台券） ==================== */

  /** 管理端：全部券（含商家券），分页 + 状态/关键词/归属筛选，商家券附店铺名 */
  async adminList(query: QueryAdminCouponDto, currentUserId: number) {
    await this.requireAdmin(currentUserId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;

    const qb = this.couponRepo.createQueryBuilder('coupon');
    if (query.status) {
      qb.andWhere('coupon.status = :status', { status: query.status });
    }
    if (query.keyword) {
      qb.andWhere('coupon.title LIKE :kw', { kw: `%${query.keyword}%` });
    }
    // 归属收口：「平台券 / 商家券」两个二级菜单共用这个接口，靠 origin 区分。
    // merchantId 为 null 即平台券（见 adminCreate），非 null 即某家店铺发的券。
    if (query.origin === 'mall') {
      qb.andWhere('coupon.merchantId IS NULL');
    } else if (query.origin === 'shop') {
      qb.andWhere('coupon.merchantId IS NOT NULL');
    }

    const total = await qb.getCount();
    const list = await qb
      .orderBy('coupon.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getMany();

    // 商家券带上店铺名，方便管理端一眼认出归属
    const merchantIds = [
      ...new Set(list.map((c) => c.merchantId).filter((v): v is number => v != null)),
    ];
    const nameMap = new Map<number, string>();
    if (merchantIds.length) {
      const shops = await this.userRepo.find({ where: { id: In(merchantIds) } });
      // 项目约定：商家「昵称」即店铺名（无独立 shopName 列，见 user.entity 注释）。
      // 必须 nickname 优先，否则会显示成 username（手机号）。与 products.service 口径一致。
      shops.forEach((s) => nameMap.set(s.id, s.nickname || s.username || `商家${s.id}`));
    }

    const rows = list.map((c) => ({
      ...c,
      // merchantId null = 平台商城券
      origin: c.merchantId == null ? 'mall' : 'shop',
      merchantName: c.merchantId != null ? nameMap.get(c.merchantId) ?? null : null,
    }));

    return ResponseWrapper.success(
      { list: rows, total, page, pageSize },
      '获取优惠券列表成功',
    );
  }

  /** 管理端：发一张平台（商城）券，merchantId 恒为 null */
  async adminCreate(dto: CreateCouponDto, currentUserId: number) {
    await this.requireAdmin(currentUserId);
    this.assertCouponShape({
      type: dto.type,
      value: dto.value,
      scope: dto.scope ?? 'all',
      category: dto.category,
    });
    const coupon = await this.couponRepo.save(
      this.couponRepo.create({
        title: dto.title,
        type: dto.type,
        value: dto.value,
        minAmount: dto.minAmount,
        scope: dto.scope ?? 'all',
        category: dto.category ?? '',
        totalCount: dto.totalCount ?? 0,
        perUserLimit: dto.perUserLimit ?? 1,
        status: 'on',
        code: dto.code?.trim().toUpperCase() || '',
        startAt: this.toDateOrNull(dto.startAt),
        endAt: this.toDateOrNull(dto.endAt),
        remark: dto.remark ?? '',
        // 新客自动发放：只对平台券有意义（merchantId 恒为 null），商家券一律 false
        autoGrant: dto.autoGrant === true,
        merchantId: null,
      }),
    );
    return ResponseWrapper.success(coupon, '商城优惠券已发布');
  }

  /** 管理端：改任意券 */
  async adminUpdate(id: number, dto: UpdateCouponDto, currentUserId: number) {
    await this.requireAdmin(currentUserId);
    this.assertId(id);
    const existing = await this.couponRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('优惠券不存在');
    this.assertCouponShape(dto, existing);

    const patch: Partial<Coupon> = {};
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.type !== undefined) patch.type = dto.type;
    if (dto.value !== undefined) patch.value = dto.value;
    if (dto.minAmount !== undefined) patch.minAmount = dto.minAmount;
    if (dto.scope !== undefined) patch.scope = dto.scope;
    if (dto.category !== undefined) patch.category = dto.category;
    // ⚠ 适用范围改成「全场通用」时必须把类目清掉：
    //   否则库里留下一张 scope=all、category='手机数码' 的券 —— 看着矛盾，
    //   而且券详情会显示「全场通用」却带着一个类目，改回 category 时又冒出旧值。
    if (dto.scope === 'all') patch.category = '';
    if (dto.remark !== undefined) patch.remark = dto.remark;
    if (dto.totalCount !== undefined) patch.totalCount = dto.totalCount;
    if (dto.perUserLimit !== undefined) patch.perUserLimit = dto.perUserLimit;
    // 新客自动发放开关：只有平台券能开（商家券恒为 false）
    if (dto.autoGrant !== undefined) {
      patch.autoGrant = dto.autoGrant && existing.merchantId == null;
    }
    // ⚠ 必须区分「没传」（undefined=不修改）与「传了空值」（null/''=清空）：
    //   以前统一 new Date(dto.startAt)，null 会变成 1970-01-01，
    //   表现就是「编辑里清空有效期，保存后有效期还在」。
    if (dto.startAt !== undefined) patch.startAt = this.toDateOrNull(dto.startAt);
    if (dto.endAt !== undefined) patch.endAt = this.toDateOrNull(dto.endAt);
    if (dto.code !== undefined) {
      patch.code = dto.code?.trim().toUpperCase() || null;
    }

    await this.couponRepo.update({ id }, patch);
    const updated = await this.couponRepo.findOne({ where: { id } });
    return ResponseWrapper.success(updated, '优惠券已保存');
  }

  /** 管理端：上/下架任意券 */
  async adminChangeStatus(id: number, status: string, currentUserId: number) {
    await this.requireAdmin(currentUserId);
    this.assertId(id);
    const existing = await this.couponRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('优惠券不存在');
    if (status !== 'on' && status !== 'off') {
      throw new BadRequestException('状态仅支持 on / off');
    }
    await this.couponRepo.update({ id }, { status });
    return ResponseWrapper.success({ id, status }, '状态已更新');
  }

  /** 管理端：删除券（已被领取的券不允许硬删，应改为下架） */
  async adminRemove(id: number, currentUserId: number) {
    await this.requireAdmin(currentUserId);
    this.assertId(id);
    const existing = await this.couponRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('优惠券不存在');
    if (existing.claimedCount > 0) {
      throw new BadRequestException('该券已被领取，无法删除，请改为下架');
    }
    await this.couponRepo.remove(existing);
    return ResponseWrapper.success({ id }, '优惠券已删除');
  }

  /* ================= 新客自动发放 ================= */

  /**
   * 新用户注册成功时，把「新客自动发放券」直接塞进他的券包（无需手动领取）。
   *
   * 领券中心那种「用户自己点领取」对新客不友好 —— 新人还不知道有券，
   * 等他逛到领券中心可能已经走了。所以平台可以给新客挂一张自动到账的券。
   *
   * 规则：
   *   · 只发**平台券**（merchantId 为 null）且 autoGrant=true 的；
   *   · 券必须处于上架（on）且在有效期内 —— 过期券自动发进券包没意义；
   *   · 跳过用户**已经领过**的同一张券（按 couponId 去重），
   *     否则「每人限领 1 张」会被自动发放绕过；
   *   · totalCount 有限量时，发完即止（不能超发）。
   *
   * ⚠ 这个方法**不抛错**：发券是注册流程的附带动作，
   *   万一它失败不应该让用户注册失败（那属于「注册成功但没券」，
   *   比「注册失败」对用户友好得多）。调用方自己 try/catch。
   *
   * @returns 实际发放的张数
   */
  async grantToNewUser(userId: number): Promise<number> {
    if (!userId) return 0;

    const now = new Date();
    const candidates = await this.couponRepo
      .createQueryBuilder('coupon')
      .where('coupon.autoGrant = :autoGrant', { autoGrant: true })
      // 只发平台券：商家券没有「新客自动发」这个语义
      .andWhere('coupon.merchantId IS NULL')
      .andWhere('coupon.status = :on', { on: 'on' })
      .getMany();

    const usable = candidates.filter((c) => this.inWindow(c, now));
    if (!usable.length) return 0;

    // 限量券按剩余量先过滤掉（发超了就是超发）
    const available = usable.filter(
      (c) => !(c.totalCount > 0 && c.claimedCount >= c.totalCount),
    );
    if (!available.length) return 0;

    // 已在券包里的同一张券不再重复发
    const owned = await this.userCouponRepo.find({
      where: { userId },
      select: ['couponId'],
    });
    const ownedIds = new Set(owned.map((r) => r.couponId));

    const toGrant = available.filter((c) => !ownedIds.has(c.id));
    if (!toGrant.length) return 0;

    await this.userCouponRepo.save(
      toGrant.map((c) =>
        this.userCouponRepo.create({
          userId,
          couponId: c.id,
          status: 'usable',
        }),
      ),
    );

    // 同步券模板上的累计领取数（剩余量 / 售罄判断都按它算）
    for (const c of toGrant) {
      await this.couponRepo.increment({ id: c.id }, 'claimedCount', 1);
    }

    return toGrant.length;
  }
}
