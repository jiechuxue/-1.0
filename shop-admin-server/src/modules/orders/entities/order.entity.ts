import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 订单里的一条商品明细快照（多商品一起结算时 order.items 存这个数组）。
 * 与商品实体无关：价格/名称/图都在下单那一刻定格，商品之后改价、改名、删图
 * 都不影响已生成的订单凭证。
 */
export interface OrderItemSnapshot {
  productId: number;
  productName: string;
  productNo: string;
  specName: string;
  price: number;
  quantity: number;
  image: string | null;
}

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true, length: 50 })
  orderNo: string;

  @Column({ nullable: false })
  userId: number;

  @Column({ nullable: false })
  merchantId: number;

  @Column({ nullable: false })
  productId: number;

  @Column({ length: 200 })
  productName: string;

  /**
   * 商品主图快照（下单时的样子）。
   * 详情页要显示商品缩略图，但商品之后可能改图/删图/删除，
   * 订单展示必须保持「下单那一刻」的凭证，所以跟名称/单价一样快照进来。
   * 老订单没有这一列，synchronize 补成 NULL，前端按无图处理。
   */
  @Column({ type: 'varchar', length: 500, nullable: true })
  image: string | null;

  @Column({ length: 50 })
  productNo: string;

  /** 下单时所选品种名（无品种商品为空串），随订单快照 */
  @Column({ length: 100, default: '' })
  specName: string;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => parseFloat(value),
    },
  })
  price: number;

  @Column({ default: 1 })
  quantity: number;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => parseFloat(value),
    },
  })
  totalAmount: number;

  /**
   * 订单状态：待付款 / 待发货 / 待收货 / 已完成 / 已取消 / 已退款 / 待售后
   * 「待售后」由买家申请售后时写入（OrdersService.applyAfterSale）：
   * 之后售后流程再带向结果态 —— 退款类完成 → AfterSalesService.syncOrderStatus 置「已退款」。
   */
  @Column({ length: 20, default: '待付款' })
  status: string;

  @Column({ length: 20, nullable: true })
  paymentMethod: string;

  @Column({ length: 100, nullable: true })
  paymentNo: string;

  @Column({ nullable: true })
  addressId: number;

  @Column({ type: 'text', nullable: true })
  remark: string;

  /**
   * 处理人账号 id（店主或店员的实际登录 id）。
   * 商家侧改订单状态（发货/确认等）时记录，用于按「店员」统计处理订单数。
   * 顾客自助操作不写此字段。
   */
  @Column({ nullable: true, type: 'int' })
  processedBy: number | null;

  /**
   * 使用的优惠券（user_coupons.id）。
   * 为空表示没用券 —— 老订单与不带券下单的流程完全不受影响。
   */
  @Column({ nullable: true, type: 'int' })
  couponId: number | null;

  /** 券抵扣掉的金额；totalAmount 已是「扣减后实付」 */
  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
    transformer: {
      to: (v: number) => v,
      from: (v: string) => parseFloat(v),
    },
  })
  discountAmount: number;

  /* ================= 配送方式 / 门店自取快照（后补） =================
     原先「门店自取」只能把「自取门店：xxx」拼进 remark 字符串，商家端与买家端
     都只能靠正则去备注里抠字 —— 数据上并不存在这门店的任何字段，改个备注文案
     就解析不出来。这几列把配送方式与门店快照如实落库。老订单这几列为空/NULL，
     前端回退到解析 remark 的老口径，不影响历史订单展示。 */

  /**
   * 配送方式：express 快递配送 | pickup 门店自取。
   *
   * ⚠ 刻意**不给 default**：加列前的存量订单这一列会是 NULL。
   *   若给它 default 'express'，MySQL 会把历史上的自取订单也一起写成「快递配送」——
   *   等于把存量数据直接改错。NULL 表示「加列前的单，配送方式未知」，
   *   由前端按老口径（无收货地址 + 备注带「自取」）判断，历史展示不受影响。
   */
  @Column({ type: 'varchar', length: 20, nullable: true })
  deliveryType: string | null;

  /** 自提门店名（快照）；快递配送的订单为 NULL */
  @Column({ type: 'varchar', length: 100, nullable: true })
  storeName: string | null;

  /** 自提门店地址（快照） */
  @Column({ type: 'varchar', length: 255, nullable: true })
  storeAddress: string | null;

  /**
   * 自提门店坐标。用 double 而不是 decimal：mysql2 把 decimal 读成字符串，
   * 前端还得再转一次（与 addresses 表同一口径）。
   */
  @Column({ type: 'double', nullable: true })
  storeLatitude: number | null;

  @Column({ type: 'double', nullable: true })
  storeLongitude: number | null;

  /* ================= 发票（后补） ================= */

  /** 发票类型：none 不开发票 | personal 个人 | company 单位（存量订单为 NULL，等同「不开发票」） */
  @Column({ type: 'varchar', length: 20, nullable: true })
  invoiceType: string | null;

  /** 发票抬头（个人为姓名，单位为公司全称） */
  @Column({ type: 'varchar', length: 100, nullable: true })
  invoiceTitle: string | null;

  /** 单位纳税人识别号；invoiceType=personal 时为空 */
  @Column({ type: 'varchar', length: 50, nullable: true })
  invoiceTaxNo: string | null;

  /** 电子发票接收邮箱 */
  @Column({ type: 'varchar', length: 100, nullable: true })
  invoiceEmail: string | null;

  /* ================= 商品明细（后补） =================
     一张订单原先只对应一个 productId/quantity/price，购物车勾选多件只能拆成多笔单。
     这里加一个 JSON 列装明细数组；上面那几列单件字段**保留**为「第一条明细」，
     老的买家端列表、商家端订单页与统计仍按它们读，行为不变。
     老订单 items 为 NULL → 前端回退到单件字段渲染。 */
  @Column({ type: 'json', nullable: true })
  items: OrderItemSnapshot[] | null;

  /* ================= 物流信息（后补） =================
     原设计只到「状态 → 待收货」就算发货了，没有运单号，于是买家端只能写
     「本店暂未接入快递接口」，而 AI 客服却在答「可在待收货查看物流与运单号」——
     承诺了一件数据上并不存在的事。这几个字段补上后，商家发货时填单号，
     买家与管理端都能看到。 */
  /** 快递公司（顺丰 / 中通 / 京东…），商家发货时填写 */
  // ⚠ 联合类型 `string | null` 必须显式写 type，否则 TypeORM 反射成 Object、
  //   mysql 驱动直接拒绝启动（DataTypeNotSupportedError: Data type "Object"）
  @Column({ type: 'varchar', length: 50, nullable: true })
  carrier: string | null;

  /** 运单号 */
  @Column({ type: 'varchar', length: 60, nullable: true })
  trackingNo: string | null;

  /** 发货时间：状态首次进入「待收货」时写入；重复点发货不覆盖 */
  @Column({ type: 'datetime', nullable: true })
  shippedAt: Date | null;

  /** 确认收货时间：状态进入「已完成」时写入 */
  @Column({ type: 'datetime', nullable: true })
  receivedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
