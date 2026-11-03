import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 商品举报（用户端商品详情页提交，管理端「举报管理」审核）
 * ---------------------------------------------------------------------------
 * 为什么单独一张表：
 *   举报是买家对单件商品的投诉（虚假宣传 / 假冒 / 违禁品等），有独立的审核流程
 *   （待处理 → 举报成立 / 驳回），塞不进 products 也不会混进订单 / 评价。
 *   这里存的是「举报这一件事」及其审核结论，不是对商品的修改。
 *
 * 状态机（status）：
 *   pending   待处理 —— 用户刚提交
 *   approved  举报成立 —— 管理员确认违规，仅记录结论（本表），不自动下架商品
 *   rejected  已驳回 —— 管理员判定不成立，填写理由
 *
 * 快照字段（productName / merchantId / merchantName / username / reporterName）：
 *   商品改名、商家改名或注销都不影响这条举报的可读性 —— 管理端无需关联查询就能看懂。
 * 举报类型（reason）存中文短文案，与 merchant-applications 的 category 同一口径。
 */
@Entity('product_reports')
@Index(['status'])
@Index(['productId'])
export class ProductReport {
  @PrimaryGeneratedColumn()
  id: number;

  /** 被举报商品 id（products.id） */
  @Column({ nullable: false })
  productId: number;

  /** 商品名称快照 */
  @Column({ length: 200, default: '' })
  productName: string;

  /** 商品封面图快照（可空） */
  @Column({ type: 'varchar', length: 500, nullable: true })
  productImage: string | null;

  /** 商品所属商家账号 id（users.id，role=merchant），可空 */
  @Column({ type: 'int', nullable: true })
  merchantId: number | null;

  /** 商家展示名快照（昵称优先，回退用户名） */
  @Column({ length: 100, default: '' })
  merchantName: string;

  /** 举报人账号 id（users.id，role=user） */
  @Column({ nullable: false })
  userId: number;

  /** 举报人用户名快照 */
  @Column({ length: 100, default: '' })
  username: string;

  /** 举报人展示名快照（昵称优先，回退用户名） */
  @Column({ length: 100, default: '' })
  reporterName: string;

  /** 举报类型（固定 6 类，中文短文案，见 dto 的 PRODUCT_REPORT_REASONS） */
  @Column({ length: 50 })
  reason: string;

  /** 补充说明（可空） */
  @Column({ type: 'text', nullable: true })
  detail: string | null;

  @Column({ length: 20, default: 'pending' })
  status: string;

  /** 审核备注 / 驳回理由（驳回时必填） */
  @Column({ type: 'varchar', length: 500, nullable: true })
  reviewRemark: string | null;

  /** 审核人账号 id（users.id，role=admin） */
  @Column({ type: 'int', nullable: true })
  reviewedBy: number | null;

  /** 审核时间（批准 / 驳回时写入） */
  @Column({ type: 'datetime', nullable: true })
  reviewedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}