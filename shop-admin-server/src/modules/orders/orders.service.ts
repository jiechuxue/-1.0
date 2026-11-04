import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { Order, OrderItemSnapshot } from './entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { Address } from '../address/entities/address.entity';
import { CreateOrderDto, OrderItemDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { QueryOrderDto } from './dto/query-order.dto';
import { AfterSaleDto } from './dto/after-sale.dto';
import { MessagesService } from '../messages/messages.service';
import { AfterSalesService } from '../after-sales/after-sales.service';
import { CouponsService } from '../coupons/coupons.service';
import { ResponseWrapper } from '../../common/responses';

/** 允许申请售后的订单状态：钱已付、货在流程中的才谈得上售后 */
const AFTER_SALE_STATUSES = ['待发货', '待收货', '已完成'];

/** 售后类型的展示名（消息正文给人看，不能直接落 refund/return/exchange） */
const AFTER_SALE_TYPE_LABELS: Record<string, string> = {
  refund: '仅退款',
  return: '退货退款',
  exchange: '换货',
};

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(Address)
    private readonly addressRepository: Repository<Address>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly dataSource: DataSource,
    // 申请售后 = 把订单信息发给商家，复用站内消息（客服会话）那条通道
    private readonly messagesService: MessagesService,
    // 同一笔申请再落一条结构化售后单，供商家端「售后管理」查询与处理
    private readonly afterSalesService: AfterSalesService,
    // 下单时校验并核销优惠券；取消订单时把券退回来
    private readonly couponsService: CouponsService,
  ) {}

  private generateOrderNo(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const random = Math.floor(Math.random() * 1000000)
      .toString()
      .padStart(6, '0');
    return `ORD${y}${m}${d}${random}`;
  }

  /**
   * 扣减库存。
   *
   * 关键是「条件更新」而不是「先查再扣」：
   *   UPDATE products SET stock = stock - qty WHERE id = ? AND stock >= qty
   * 判断是否扣成功只看 affected 行数。扣减和校验在数据库里一次完成，
   * 两个人同时抢最后一件时只有一个能命中，不会超卖；库存不足时也不会扣一半。
   */
  private async deductStock(
    manager: EntityManager,
    productId: number,
    quantity: number,
  ): Promise<boolean> {
    const result = await manager
      .createQueryBuilder()
      .update(Product)
      .set({ stock: () => 'stock - :dec' })
      .setParameter('dec', quantity)
      .where('id = :id', { id: productId })
      .andWhere('stock >= :dec')
      .execute();

    return !!result.affected;
  }

  /**
   * 扣完库存正好售罄时，把商品自动下架。
   *
   * 判断条件全部交给 SQL（`stock <= 0` 且当前在架），不用「先查再改」：
   * 两个事务同时抢最后一件时，只有一个能把状态改成 off，另一个影响行数为 0，
   * 不会互相覆盖。必须在扣库存的同一个事务里调用，扣减和状态变更一起生效或一起回滚。
   *
   * 两点刻意的取舍：
   *  1. 不动 shelfAt —— 下架保留「最后一次上架时间」是既有的展示规则；
   *  2. 补货后**不会**自动重新上架，重新上架是明确的经营动作，由商家自己点。
   */
  private async autoDelistIfSoldOut(
    manager: EntityManager,
    productId: number,
  ): Promise<void> {
    await manager
      .createQueryBuilder()
      .update(Product)
      .set({ status: 'off' })
      .where('id = :id', { id: productId })
      .andWhere('stock <= :zero', { zero: 0 })
      .andWhere('status = :on', { on: 'on' })
      .execute();
  }

  /**
   * 归还库存。
   *
   * 下单时库存就已经扣掉了，所以订单取消（或未付款的订单被删除）后必须把这份占用还回去，
   * 否则库存只减不加，用户每取消一次就凭空少一件，很快会漏到 0。
   */
  private async restoreStock(
    manager: EntityManager,
    order: Pick<Order, 'productId' | 'quantity'> & {
      items?: OrderItemSnapshot[] | null;
    },
  ): Promise<void> {
    // 多商品订单必须按明细逐条还，不能只还第一条：
    // order.quantity 是多条明细的数量之和，全加到第一件商品上会让库存彻底算错。
    // 老订单没有 items（NULL），走下面的单件分支，行为与加多商品之前一致。
    const lines =
      Array.isArray(order?.items) && order.items.length
        ? order.items.map((it) => ({
            productId: it.productId,
            quantity: it.quantity,
          }))
        : [{ productId: order?.productId, quantity: order?.quantity }];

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
   * 创建订单（下单即占用库存）
   *
   * 读商品、扣库存、写订单必须在同一个事务里：
   * 任何一步失败都整体回滚，不会出现「库存扣了但订单没生成」或「订单生成了但库存没扣」。
   */
  /**
   * 归一化下单明细。
   *
   *  - 传了 items（购物车勾选多件一起结算）→ 按数组逐条下单；
   *  - 只传旧的单商品字段 → 包成一条，行为与加多商品之前完全一致，
   *    老客户端一个字都不用改。
   */
  private normalizeItems(dto: CreateOrderDto): OrderItemDto[] {
    const raw = Array.isArray(dto.items) ? dto.items.filter(Boolean) : [];
    if (raw.length) {
      return raw.map((it) => ({
        productId: Number(it.productId),
        productName: it.productName || '',
        productNo: it.productNo || '',
        specName: it.specName || '',
        price: Number(it.price),
        quantity: Number(it.quantity),
      }));
    }
    return [
      {
        productId: Number(dto.productId),
        productName: dto.productName || '',
        productNo: dto.productNo || '',
        specName: dto.specName || '',
        price: Number(dto.price),
        quantity: Number(dto.quantity),
      },
    ];
  }

  /**
   * 判定一条下单明细应采用的真实单价：能匹配到所选规格就取规格价，否则用商品顶层价。
   * 数字不合法（脏数据）按 0 计——金额最终还要经实付/优惠逻辑兜底。
   */
  private resolveUnitPrice(product: Product, specName?: string): number {
    let raw: unknown = product.price;
    if (specName && Array.isArray(product.specs)) {
      const spec = product.specs.find(
        (s) => s && s.name != null && String(s.name) === String(specName),
      );
      if (spec && spec.price != null) raw = spec.price;
    }
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  async create(createOrderDto: CreateOrderDto) {
    const { couponId, deliveryType, invoiceType } = createOrderDto;
    const lines = this.normalizeItems(createOrderDto);

    const orderNo = this.generateOrderNo();

    const saved = await this.dataSource.transaction(async (manager) => {
      // ① 先把每条明细的商品读出来：任何一条不存在就整体拒绝
      const products: Product[] = [];
      for (const line of lines) {
        const product = await manager.findOne(Product, {
          where: { id: line.productId },
        });
        if (!product) {
          throw new NotFoundException('商品不存在，无法下单');
        }
        products.push(product);
      }

      // 单价一律以商品表此刻的真实价格为准，不信任客户端提交的 price（那只是 @Min(0) 的自报数，
      // 直接拿它算实付，客户端就能 0 元下单）。带规格的下单取该规格价，否则用商品顶层价。
      const linePrices = lines.map((line, i) =>
        this.resolveUnitPrice(products[i], line.specName),
      );
      // 商品金额（券抵扣的基数）= Σ 权威单价 × 数量
      const goodsAmount = lines.reduce(
        (sum, line, i) => sum + linePrices[i] * line.quantity,
        0,
      );

      // ② 优惠券：在事务内校验（此时才拿得到商品类目，用于 scope=category 的券）；
      //    多商品订单按第一条明细的类目判 —— 一张券只能绑定一个类目，
      //    混类目下单本就不该指望一张类目券全兜住。
      //    不带 couponId 时这一段完全跳过，行为与加券之前一模一样
      let payable = goodsAmount;
      let usedCouponId: number | null = null;
      if (couponId) {
        const { discount } = await this.couponsService.validateForOrder({
          userId: createOrderDto.userId,
          userCouponId: couponId,
          goodsAmount,
          category: products[0].category,
        });
        payable = Math.max(0, Math.round((goodsAmount - discount) * 100) / 100);
        usedCouponId = couponId;
      }

      // ③ 逐条扣库存。任一条扣不动就抛错 —— 整个事务回滚，
      //    不会出现「第一条扣了、第二条没扣」的半截订单

      // 限购前置：同一商品在多条明细里重复出现时，按「本次合计」来判断，
      // 而不是单行数量 —— 否则买家把 3 件拆成 2+1 两个明细就能绕过 perLimit。
      const orderQtyByProduct = new Map<number, number>();
      for (const line of lines) {
        orderQtyByProduct.set(
          line.productId,
          (orderQtyByProduct.get(line.productId) ?? 0) + line.quantity,
        );
      }
      // 同商品只查一次已购量（多明细同商品不必重复查库）
      const limitChecked = new Set<number>();

      const snapshots: OrderItemSnapshot[] = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const product = products[i];

        // ③.5 限购拦截（商品级）：只对 perLimit > 0 生效（0/null 均表示不限购）。
        //   ⚠ 只在「创建下单」时校验；下单后数量不可改，无需二次校验。
        //   ⚠ 未付款的「待付款」单也占额度，防止靠不付款反复占位绕过限购。
        const perLimit = Number(product.perLimit) || 0;
        if (perLimit > 0 && !limitChecked.has(product.id)) {
          limitChecked.add(product.id);
          const row = await manager
            .getRepository(Order)
            .createQueryBuilder('o')
            .select('COALESCE(SUM(o.quantity), 0)', 'total')
            .where('o.userId = :uid AND o.productId = :pid AND o.status NOT IN (:...excluded)', {
              uid: createOrderDto.userId,
              pid: product.id,
              excluded: ['已取消', '已退款'],
            })
            .getRawOne<{ productId: number; total: string }>();
          const alreadyBought = Number(row?.total) || 0;
          const thisOrder = orderQtyByProduct.get(product.id) ?? line.quantity;
          if (alreadyBought + thisOrder > perLimit) {
            throw new BadRequestException(
              `「${product.name}」每人限购 ${perLimit} 件，您已购 ${alreadyBought} 件`,
            );
          }
        }

        const deducted = await this.deductStock(manager, product.id, line.quantity);
        if (!deducted) {
          // 扣不动就是库存不足，重新读一次库存以便提示准确的剩余件数
          const fresh = await manager.findOne(Product, {
            where: { id: product.id },
          });
          throw new BadRequestException(
            `「${product.name}」库存不足，当前仅剩 ${fresh?.stock ?? 0} 件`,
          );
        }

        // 扣到 0 就自动下架（与扣减同事务）
        await this.autoDelistIfSoldOut(manager, product.id);

        snapshots.push({
          productId: product.id,
          productName: line.productName || product.name,
          // 商品编号取前端快照；旧客户端可能没带，退到商品自身的编号列兜底
          productNo: line.productNo || product.productId || '',
          specName: line.specName || '',
          price: linePrices[i],
          quantity: line.quantity,
          // 商品图随订单快照：商品改图/删除后，订单详情仍能显示下单时的样子
          image: product.image ?? null,
        });
      }

      const first = snapshots[0];

      const order = manager.create(Order, {
        userId: createOrderDto.userId,
        merchantId: createOrderDto.merchantId,
        addressId: createOrderDto.addressId,
        paymentMethod: createOrderDto.paymentMethod,
        remark: createOrderDto.remark,
        orderNo,
        // 多商品明细：单商品下单也会落一条，前端统一按 items 渲染；
        // 老订单 items 为 NULL，前端回退到下面这几列单件字段
        items: snapshots,
        /* 下面几列是「第一条明细」的兼容列：买家端订单列表、商家端订单页与
           统计仍按 productId/productName/quantity 读，改成 array 会全线炸。
           quantity 取总件数，语义与单件订单时完全一致。 */
        productId: first.productId,
        productName: first.productName,
        productNo: first.productNo,
        specName: first.specName,
        price: first.price,
        quantity: snapshots.reduce((sum, it) => sum + it.quantity, 0),
        image: first.image,
        // 配送方式 / 门店快照 / 发票：不传时落默认值（快递配送、不开发票），
        // 与加这些字段之前的行为一致
        deliveryType: deliveryType || 'express',
        storeName: createOrderDto.storeName || null,
        storeAddress: createOrderDto.storeAddress || null,
        storeLatitude:
          typeof createOrderDto.storeLatitude === 'number'
            ? createOrderDto.storeLatitude
            : null,
        storeLongitude:
          typeof createOrderDto.storeLongitude === 'number'
            ? createOrderDto.storeLongitude
            : null,
        invoiceType: invoiceType || 'none',
        invoiceTitle: createOrderDto.invoiceTitle || null,
        invoiceTaxNo: createOrderDto.invoiceTaxNo || null,
        invoiceEmail: createOrderDto.invoiceEmail || null,
        // totalAmount 语义保持「实付」：用券后就是扣减后的金额
        totalAmount: payable,
        discountAmount: Math.round((goodsAmount - payable) * 100) / 100,
        couponId: usedCouponId,
        status: '待付款',
      });

      const savedOrder = await manager.save(order);

      // 核销必须和下单同事务：否则下单失败券却被标成已用了
      if (usedCouponId) {
        await this.couponsService.markUsed(manager, usedCouponId, savedOrder.id);
      }

      return savedOrder;
    });

    return ResponseWrapper.success(saved, '订单创建成功');
  }

  async findAll(query: QueryOrderDto) {
    const {
      page = 1,
      pageSize = 10,
      orderNo,
      userId,
      merchantId,
      productId,
      status,
    } = query;

    const qb = this.orderRepository.createQueryBuilder('order');

    if (orderNo) {
      qb.andWhere('order.orderNo LIKE :orderNo', { orderNo: `%${orderNo}%` });
    }

    if (userId) {
      qb.andWhere('order.userId = :userId', { userId });
    }

    if (merchantId) {
      qb.andWhere('order.merchantId = :merchantId', { merchantId });
    }

    if (productId) {
      qb.andWhere('order.productId = :productId', { productId });
    }

    if (status) {
      qb.andWhere('order.status = :status', { status });
    }

    qb.orderBy('order.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [list, total] = await qb.getManyAndCount();

    // 回显买家收货地址：一次 IN 查询批量取，避免逐条查库（N+1）
    const addressMap = await this.findAddressMap(list.map((o) => o.addressId));
    // 回显买家账号信息（用户名/昵称/手机号/邮箱），同样是批量取
    const userMap = await this.findUserMap(list.map((o) => o.userId));
    const listWithAddress = list.map((o) => ({
      ...o,
      address: o.addressId ? (addressMap.get(o.addressId) ?? null) : null,
      user: o.userId ? this.toBuyerProfile(userMap.get(o.userId)) : null,
    }));

    return ResponseWrapper.success(
      {
        list: listWithAddress,
        total,
        page: Number(page),
        pageSize: Number(pageSize),
      },
      '获取订单列表成功',
    );
  }

  async findOne(id: number) {
    const order = await this.orderRepository.findOne({ where: { id } });
    if (!order) {
      throw new NotFoundException('订单不存在');
    }
    const address = order.addressId
      ? await this.addressRepository.findOne({ where: { id: order.addressId } })
      : null;
    // 买家账号：详情页要显示下单人是谁，只给一个 userId 太单薄
    const buyer = order.userId
      ? await this.userRepository.findOne({ where: { id: order.userId } })
      : null;
    return ResponseWrapper.success(
      { ...order, address, user: this.toBuyerProfile(buyer) },
      '获取订单详情成功',
    );
  }

  /**
   * 批量查询收货地址，返回 id -> Address 映射（列表用，避免逐条查库的 N+1）
   * 注意：地址可能已被买家删除，此时映射里查不到，调用方需按 null 处理
   */
  private async findAddressMap(
    addressIds: (number | null | undefined)[],
  ): Promise<Map<number, Address>> {
    const map = new Map<number, Address>();
    const ids = [...new Set(addressIds.filter((id): id is number => !!id))];
    if (!ids.length) return map;
    const addresses = await this.addressRepository.find({
      where: { id: In(ids) },
    });
    addresses.forEach((a) => map.set(a.id, a));
    return map;
  }

  /**
   * 批量查询买家账号，返回 id -> User 映射（与地址一样是一次 IN 查询，避免 N+1）
   * 买家账号被删除时映射里查不到，调用方按 null 处理
   */
  private async findUserMap(
    userIds: (number | null | undefined)[],
  ): Promise<Map<number, User>> {
    const map = new Map<number, User>();
    const ids = [...new Set(userIds.filter((id): id is number => !!id))];
    if (!ids.length) return map;
    const users = await this.userRepository.find({ where: { id: In(ids) } });
    users.forEach((u) => map.set(u.id, u));
    return map;
  }

  /**
   * 把 User 实体收成一个「买家信息」快照，直接塞进订单响应里。
   *
   * ⚠ 必须逐字段挑，不能整个 User 展开：密码、resetCode、openid、sessionKey
   * 这些字段一旦漏出去就是安全事故。本项目**没启用**
   * ClassSerializerInterceptor，实体上的 @Exclude() 不生效，只能在这里手动收口。
   * 以后给 users 表加字段，默认不会外泄 —— 想让它出现在订单里得回来加一行。
   */
  private toBuyerProfile(user?: User | null) {
    if (!user) return null;
    return {
      id: user.id,
      username: user.username,
      nickname: user.nickname,
      phone: user.phone,
      email: user.email,
      avatar: user.avatar,
      role: user.role,
    };
  }

  /**
   * 处理人只记「商家侧账号」：店主或店员改订单才算商家处理；
   * 顾客自助操作、管理员后台操作都不计入（按店员统计的口径里不该出现）。
   *
   * ⚠ controller 递进来的只是 token 里的 id —— JWT payload 只有 { sub, username }，没有 role。
   *   此前在 controller 里判 `user.role === 'merchant'`，那个字段永远是 undefined，
   *   于是 `processedBy` 从来没被写入过（订单详情「状态处理人」一直是空的）。
   *   所以角色必须在这里查一次库确认。
   */
  private async resolveMerchantActor(
    actorId: number | null,
  ): Promise<number | null> {
    if (actorId == null) return null;
    const actor = await this.userRepository.findOne({
      where: { id: actorId },
      select: ['id', 'role'],
    });
    return actor?.role === 'merchant' ? Number(actor.id) : null;
  }

  async update(
    id: number,
    updateOrderDto: UpdateOrderDto,
    actorId: number | null = null,
  ) {
    const order = await this.orderRepository.findOne({ where: { id } });
    if (!order) {
      throw new NotFoundException('订单不存在');
    }

    const { status, price, quantity, ...otherData } = updateOrderDto;

    // 状态流转校验
    if (status && status !== order.status) {
      this.validateStatusTransition(order.status, status);
    }

    // 库存相关的判断都基于「改动前」的数量/状态，先把原值留一份
    const prevQuantity = order.quantity;
    const holdsStock = order.status !== '已取消';

    Object.assign(order, otherData);

    // 如果价格或数量变更，重新计算总金额
    if (price !== undefined || quantity !== undefined) {
      const newPrice = price ?? order.price;
      const newQuantity = quantity ?? order.quantity;
      order.totalAmount = newPrice * newQuantity;
      if (price !== undefined) order.price = price;
      if (quantity !== undefined) order.quantity = quantity;
    }

    if (status) {
      order.status = status;
    }

    // 商家侧处理订单时记录处理人（店主/店员的实际登录 id），用于按店员统计订单数
    const merchantActor = await this.resolveMerchantActor(actorId);
    if (merchantActor != null) {
      order.processedBy = merchantActor;
    }

    const cancelling = status === '已取消';
    // 改数量时库存占用要跟着增减（已取消的订单本来就不占库存，不用动）
    const quantityDelta =
      quantity !== undefined && holdsStock && !cancelling
        ? quantity - prevQuantity
        : 0;

    await this.dataSource.transaction(async (manager) => {
      if (cancelling) {
        // 带上 items：多商品订单要按明细逐条还库存，只还第一条会算错
        await this.restoreStock(manager, {
          productId: order.productId,
          quantity: prevQuantity,
          items: order.items,
        });
        // 用券的订单取消后，券要退回到买家的「可用」里（与退库存同一个事务）
        await this.couponsService.releaseByOrder(manager, order.id);
      } else if (quantityDelta > 0) {
        const deducted = await this.deductStock(
          manager,
          order.productId,
          quantityDelta,
        );
        if (!deducted) {
          throw new BadRequestException('库存不足，无法将订单数量增加到该值');
        }
        // 改数量同样可能把库存扣到 0
        await this.autoDelistIfSoldOut(manager, order.productId);
      } else if (quantityDelta < 0) {
        await this.restoreStock(manager, {
          productId: order.productId,
          quantity: -quantityDelta,
        });
      }

      await manager.save(order);
    });

    return ResponseWrapper.success(order, '订单更新成功');
  }

  private validateStatusTransition(current: string, next: string) {
    // 「已退款」也是终态：售后退款一旦完成，订单就定格在退款结果上。
    // 售后流程（AfterSalesService.syncOrderStatus）走的是自己的条件更新，
    // 这里只是让 PATCH /orders/:id/status 这条人工通道保持同一套规则。
    const transitions: Record<string, string[]> = {
      待付款: ['待发货', '已取消'],
      待发货: ['待收货', '已取消', '已退款', '待售后'],
      待收货: ['已完成', '已退款', '待售后'],
      已完成: ['已退款', '待售后'],
      待售后: ['已退款'],
      已退款: [],
      已取消: [],
    };

    const allowed = transitions[current] || [];
    if (!allowed.includes(next)) {
      throw new BadRequestException(`订单状态不能从 ${current} 变更为 ${next}`);
    }
  }

  async remove(id: number) {
    const order = await this.orderRepository.findOne({ where: { id } });
    if (!order) {
      throw new NotFoundException('订单不存在');
    }

    await this.dataSource.transaction(async (manager) => {
      // 「待付款」的订单还占着库存，删掉它要把库存还回去；
      // 已付款之后的订单（待发货/待收货/已完成）库存是真实消耗，不回补。
      if (order.status === '待付款') {
        await this.restoreStock(manager, order);
      }

      await manager.remove(Order, order);
    });

    return ResponseWrapper.success({ id }, '订单删除成功');
  }

  async updateStatus(
    id: number,
    status: string,
    actorId: number | null = null,
    // 发货时一并带上的物流信息（两者都是选填，不传就只改状态）
    logistics?: { carrier?: string; trackingNo?: string },
  ) {
    const order = await this.orderRepository.findOne({ where: { id } });
    if (!order) {
      throw new NotFoundException('订单不存在');
    }

    this.validateStatusTransition(order.status, status);

    // 处理人身份要先查库确认（见 resolveMerchantActor）；放在事务外，别把查询塞进事务
    const merchantActor = await this.resolveMerchantActor(actorId);

    await this.dataSource.transaction(async (manager) => {
      // 取消订单 = 释放下单时占用的库存 + 把用掉的券退回买家
      // ⚠ 这里是 `PATCH /orders/:id/status` 那条通道；
      //   `PATCH /orders/:id`（update）里另有一段同样的取消处理，两边都要退券。
      if (status === '已取消') {
        await this.restoreStock(manager, order);
        await this.couponsService.releaseByOrder(manager, order.id);
      }

      order.status = status;
      // 商家侧处理订单时记录处理人，用于按店员统计订单数
      if (merchantActor != null) {
        order.processedBy = merchantActor;
      }

      // 如果标记为待发货（已付款），记录支付信息
      if (status === '待发货' && !order.paymentNo) {
        order.paymentNo = `PAY${Date.now()}`;
      }

      // 物流：只有真发出去了才谈得上单号。重复点「发货」不覆盖已填的值，
      // 也不刷掉首次发货时间（否则改一次状态发货时间就往后跳）
      if (status === '待收货') {
        if (logistics?.carrier) order.carrier = logistics.carrier;
        if (logistics?.trackingNo) order.trackingNo = logistics.trackingNo;
        if (!order.shippedAt) order.shippedAt = new Date();
      }

      // 确认收货时间只在首次进入「已完成」时写，避免来回改状态把它刷成最新时间
      if (status === '已完成' && !order.receivedAt) {
        order.receivedAt = new Date();
      }

      await manager.save(order);
    });

    return ResponseWrapper.success(order, '订单状态更新成功');
  }

  /**
   * 买家就某笔订单发起售后：把「订单 + 售后诉求」整理成一条站内消息发给该订单的商家。
   *
   * 为什么内容由服务端组装、而不是前端拼好直接调 POST /messages：
   *   ① 归属校验 —— 只能对自己的订单发起，否则任何人都能拿别人的订单号去骚扰商家；
   *   ② 口径统一且不可伪造 —— 订单号 / 商品名直接取自库里的真实订单，
   *      若交给前端拼装，改一下请求体就能编一笔不存在的订单去讹商家。
   *
   * ⚠ 当前登录人由 controller 从 token 取出后传入，不从 body 取，客户端无法冒充。
   */
  async applyAfterSale(id: number, dto: AfterSaleDto, currentUserId: number) {
    const order = await this.orderRepository.findOne({ where: { id } });
    if (!order) {
      throw new NotFoundException('订单不存在');
    }

    const applicant = await this.userRepository.findOne({
      where: { id: currentUserId },
    });
    if (!applicant) {
      throw new BadRequestException('当前登录账号不存在');
    }

    // 管理员（后台代客处理）可以代为发起；其余账号只能对自己的订单发起
    if (applicant.role !== 'admin' && order.userId !== currentUserId) {
      throw new ForbiddenException('只能对自己的订单申请售后');
    }

    // ⚠ 发送身份取**订单买家**而不是当前登录人：
    // MessagesService.send() 是拿登录人当 userId 的，管理员代发起时若直接用 currentUserId，
    // 这条售后消息就会落在「管理员 ↔ 商家」的会话里 —— 买家永远看不到，商家也不知道申诉的是谁。
    const buyer = await this.userRepository.findOne({
      where: { id: order.userId },
    });
    if (!buyer) {
      throw new BadRequestException('该订单的买家账号已不存在，无法发起售后');
    }

    if (!AFTER_SALE_STATUSES.includes(order.status)) {
      throw new BadRequestException(
        `「${order.status}」的订单不支持申请售后（待付款请先付款，已取消 / 已退款的订单无法再申请）`,
      );
    }

    // 同一订单不允许存在多条「进行中」的申请：否则商家会同时收到几条一模一样的诉求，
    // 两条单子各处理一半后状态还会打架。被打回 / 已关闭的不算进行中 ——
    // 买家改完原因可以重新提交，这正是「打回」之后该留的出口。
    if (await this.afterSalesService.hasActiveAfterSale(order.id)) {
      throw new BadRequestException(
        '该订单已有进行中的售后申请，请等待商家处理；若已被打回，可修改原因后重新提交',
      );
    }

    // DTO 已卡非空，这里再 trim 兜底：`"   "` 能过 @IsNotEmpty，但它不是个原因
    const reason = (dto.reason ?? '').trim();
    if (!reason) {
      throw new BadRequestException('请选择或填写售后原因');
    }
    const detail = (dto.detail ?? '').trim();
    const type = dto.type || 'refund';
    // 过滤掉空串，别把 `['']` 这类脏数据落库
    const images = (dto.images ?? []).filter(
      (url) => typeof url === 'string' && url.trim(),
    );

    const content = this.buildAfterSaleContent(order, reason, detail, type);
    // 复用客服会话通道：售后诉求就是一条发给该订单商家的站内消息，
    // 商家端不需要为它新增任何页面，会话列表里会直接冒出这条带【售后申请】的消息
    const message = await this.messagesService.send(
      { merchantId: order.merchantId, content },
      buyer.id,
    );

    // 除了给人看的站内消息，再落一条结构化售后单：商家端「售后管理」靠它做
    // 列表 / 筛选 / 状态流转（消息只承担「通知」角色，两者用 messageId 关联）。
    // 买家信息取订单买家 buyer，与上面发消息的身份保持一致。
    const afterSale = await this.afterSalesService.createFromOrder(
      order,
      buyer,
      { reason, detail, type, images },
      message?.id ?? null,
      // 先记下申请前的状态：商家打回时要靠它把订单复原，
      // 否则订单会永久停在「待售后」，买家连「申请售后」按钮都拿不回来
      order.status,
    );

    // 申请即把订单置为「待售后」，让它在买家的订单列表「全部」页签里以售后状态的形态出现。
    // 售后流程后续会将订单带到结果态：退款类完成 → AfterSalesService.syncOrderStatus 置「已退款」；
    // 打回 / 关闭当前保留「待售后」（是否需要回滚由 after-sales 侧决定）。
    if (order.status !== '待售后') {
      order.status = '待售后';
      await this.orderRepository.save(order);
    }

    return ResponseWrapper.success(
      {
        orderId: order.id,
        orderNo: order.orderNo,
        merchantId: order.merchantId,
        afterSaleId: afterSale.id,
        afterSaleNo: afterSale.afterSaleNo,
        messageId: message?.id ?? null,
        content,
      },
      '售后申请已发送给商家',
    );
  }

  /**
   * 售后消息的文本格式。
   * 写成带【】标题的多行文本而不是结构化字段，是因为它最终落在客服会话里给商家**人看**的：
   * 商家端不必为它专门做一套渲染，且一眼能认出这是售后诉求而不是普通闲聊。
   */
  private buildAfterSaleContent(
    order: Order,
    reason: string,
    detail: string,
    type: string,
  ): string {
    const spec = order.specName ? `（${order.specName}）` : '';
    const lines = [
      '【售后申请】',
      `订单号：${order.orderNo}`,
      `商品：${order.productName}${spec} × ${order.quantity}`,
      `售后类型：${AFTER_SALE_TYPE_LABELS[type] ?? type}`,
      `售后原因：${reason}`,
    ];
    if (detail) {
      lines.push(`补充说明：${detail}`);
    }
    lines.push(`申请时间：${this.formatNow()}`);
    return lines.join('\n');
  }

  /** 本地时间 yyyy-MM-dd HH:mm（消息是给人看的，不用 ISO 串） */
  private formatNow(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
}
