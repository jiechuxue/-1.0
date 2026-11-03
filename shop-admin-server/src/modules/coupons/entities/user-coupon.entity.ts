import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 用户持有的券。
 * status：usable 可用 / used 已使用 / expired 已过期
 * （expired 由查询时按 endAt 实时判定，避免依赖定时任务）
 */
@Entity('user_coupons')
@Index(['userId', 'status'])
export class UserCoupon {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: false })
  userId: number;

  @Column({ nullable: false })
  couponId: number;

  @Column({ length: 20, default: 'usable' })
  status: string;

  /** 核销时落到哪张订单上（用于取消订单时退回） */
  @Column({ type: 'int', nullable: true })
  orderId: number | null;

  @Column({ type: 'datetime', nullable: true })
  usedAt: Date | null;

  @CreateDateColumn()
  claimedAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
