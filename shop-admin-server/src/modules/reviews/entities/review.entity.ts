import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 商品评价
 * ---------------------------------------------------------------------------
 * status（管理端「评价管理」可处置）：
 *   visible  正常展示 —— 公开接口与商家端接口都看得到
 *   hidden   已隐藏 —— 管理端可见、可恢复；对买家端与商家端一律不可见
 *
 * 为什么用「隐藏」而不是物理删除：评价是买家内容，直接删行既无法追溯，
 * 也会让商品的好评率统计凭空掉一条。隐藏保留了处置痕迹（谁、何时、为什么）。
 *
 * ⚠ 新增列必须显式写 type：`Date | null` 联合类型在 emitDecoratorMetadata 下
 *   会被推导成 Object，TypeORM 启动直接抛 DataTypeNotSupportedError。
 */
@Entity('reviews')
@Index(['status'])
export class Review {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: false })
  productId: number;

  @Column({ nullable: false })
  userId: number;

  @Column({ nullable: true })
  merchantId: number;

  @Column({ nullable: true })
  orderId: number;

  @Column({ default: 5 })
  rating: number;

  @Column({ type: 'text', nullable: true })
  content: string;

  @Column({ type: 'json', nullable: true })
  images: string[];

  /** 展示状态：visible 正常 / hidden 已隐藏（管理端处置后置为 hidden） */
  @Column({ length: 20, default: 'visible' })
  status: string;

  /** 处置人账号 id（users.id，role=admin） */
  @Column({ type: 'int', nullable: true })
  handledBy: number | null;

  /** 处置时间（隐藏 / 恢复时写入） */
  @Column({ type: 'datetime', nullable: true })
  handledAt: Date | null;

  /** 处置说明（隐藏原因，会展示给商家 / 买家参考） */
  @Column({ type: 'varchar', length: 500, nullable: true })
  handleRemark: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}