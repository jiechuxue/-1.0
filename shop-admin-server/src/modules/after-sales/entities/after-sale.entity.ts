import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 售后单（买家退款 / 退货退款 / 换货申请的完整生命周期）
 * ---------------------------------------------------------------------------
 * 为什么要有这张表，而不是只靠站内消息：
 *   买家「申请售后」目前确实会往商家的客服会话里发一条 `【售后申请】` 消息
 *   （见 OrdersService.applyAfterSale），但消息是**人看的文本**，
 *   没有可查询的状态、类型、金额，商家端做不了「待处理几条 / 按类型筛选 /
 *   同意还是拒绝」。所以这里再落一条结构化记录，消息只作为「通知」存在，
 *   两者用 `messageId` 关联（消息被清掉也不影响售后单本身）。
 *
 * 状态机（status）：
 *   pending   待处理 —— 买家刚提交
 *   processing 处理中 —— 仅退款以外的类型：商家已同意，等买家寄回
 *   completed 已完成 —— 退款到账 / 换货寄出
 *   rejected  已拒绝 —— 商家填写理由驳回
 *   closed    已关闭 —— 商家主动关闭（如买家已撤销、重复申请）
 *   终态：completed / rejected / closed，之后不再允许任何处理动作。
 */
@Entity('after_sales')
@Index(['merchantId', 'status'])
@Index(['orderId'])
export class AfterSale {
  @PrimaryGeneratedColumn()
  id: number;

  /** 售后单号（对外展示，唯一） */
  @Column({ unique: true, length: 32 })
  afterSaleNo: string;

  @Column({ nullable: false })
  orderId: number;

  /** 订单号快照：买家申请时直接取自真实订单，避免前端伪造 */
  @Column({ length: 50 })
  orderNo: string;

  @Column({ nullable: false })
  productId: number;

  @Column({ length: 200 })
  productName: string;

  /** 下单时所选品种名（无品种商品为空串），随售后单快照 */
  @Column({ length: 100, default: '' })
  specName: string;

  /** 归属商家（users.id，role=merchant）。商家端只允许看自己的 */
  @Column({ nullable: false })
  merchantId: number;

  /** 买家账号 id（users.id，role=user） */
  @Column({ nullable: false })
  buyerId: number;

  /** 买家展示名快照（昵称优先，回退用户名） */
  @Column({ length: 100, default: '' })
  buyerName: string;

  /**
   * 售后类型：
   *   refund   仅退款
   *   return   退货退款
   *   exchange 换货
   */
  @Column({ length: 20, default: 'refund' })
  type: string;

  /** 售后原因（买家选择或自填，≤50 字） */
  @Column({ length: 50 })
  reason: string;

  /** 买家补充说明（可空） */
  @Column({ type: 'text', nullable: true })
  detail: string | null;

  /** 申请退款金额（仅退款/退货退款取订单总额；换货为 0），服务端从订单取，不接受前端传值 */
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
  amount: number;

  /** 凭证图片：JSON 数组字符串（形如 ["/uploads/xxx.png"]），无图为 null */
  @Column({ type: 'text', nullable: true })
  images: string | null;

  @Column({ length: 20, default: 'pending' })
  status: string;

  /** 商家处理意见 / 拒绝理由 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  reply: string | null;

  /** 处理人账号 id（users.id） */
  @Column({ nullable: true, type: 'int' })
  processedBy: number | null;

  @Column({ nullable: true, type: 'datetime' })
  processedAt: Date | null;

  /** 买家申请时同步发出的站内消息 id，便于从售后单跳回会话 */
  @Column({ nullable: true, type: 'int' })
  messageId: number | null;

  /**
   * 申请前的订单状态快照。
   * 买家一提售后，订单就被置为「待售后」；若商家**打回/关闭**，订单不能永远卡在
   * 「待售后」——那样买家既看不到"申请已结束"，也拿不到「申请售后/确认收货」按钮。
   * 打回时按这个快照复原（老数据为空则回落到「待收货」）。
   */
  @Column({ type: 'varchar', length: 20, nullable: true })
  prevOrderStatus: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
