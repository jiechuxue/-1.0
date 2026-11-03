import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/** 反馈类型白名单（买家端四个选项） */
export const FEEDBACK_TYPES = ['bug', 'suggest', 'purchase', 'other'] as const;

/** 处理状态：待处理 / 处理中 / 已处理 */
export const FEEDBACK_STATUS = ['pending', 'processing', 'done'] as const;

/**
 * 意见反馈。
 *
 * 与 product_reports（商品举报）是两条不同的线：举报针对某个商品，
 * 这里是买家对商城本身的建议 / 问题，所以没有 productId。
 */
@Entity('feedbacks')
@Index(['userId', 'status'])
export class Feedback {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: false })
  userId: number;

  /** bug 功能异常 / suggest 产品建议 / purchase 购买问题 / other 其他 */
  @Column({ length: 20, default: 'other' })
  type: string;

  @Column({ type: 'text' })
  content: string;

  /**
   * 截图 URL 列表。
   * 存 JSON 字符串而不是单独建表 —— 反馈附件就是「跟着这条反馈走」的，
   * 没有独立查询需求（与 products.images 的处理方式一致）。
   * ⚠ 联合类型必须配显式 `type`，否则 TypeORM 反射成 Object 会拒绝启动。
   */
  @Column({ type: 'varchar', length: 1000, nullable: true })
  images: string | null;

  /** 联系方式（选填，便于回访） */
  @Column({ length: 50, default: '' })
  contact: string;

  @Column({ length: 20, default: 'pending' })
  status: string;

  /** 客服回复内容；为空表示还没回复（前端据此决定要不要显示回复卡片） */
  @Column({ type: 'text', nullable: true })
  reply: string;

  /** 处理人账号 id */
  @Column({ type: 'int', nullable: true })
  processedBy: number | null;

  @Column({ type: 'datetime', nullable: true })
  repliedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
