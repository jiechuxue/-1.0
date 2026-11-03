import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 券类型：满减（fixed）/ 折扣（percent，value 存 8.5 表示 8.5 折） */
export const COUPON_TYPES = ['fixed', 'percent'] as const;

/** 适用范围：全场（all）/ 指定类目（category） */
export const COUPON_SCOPES = ['all', 'category'] as const;

/**
 * 优惠券模板（平台/商家发放的券本身）。
 * 用户领到手的是 user_coupons 里的一条，这张表只管「券长什么样、放多少张」。
 */
@Entity('coupons')
export class Coupon {
  @PrimaryGeneratedColumn()
  id: number;

  /**
   * 归属商家。`null` = 平台券（历史种子数据），
   * 有值 = 商家自助发放的券，商家端只管理自家 merchantId 的券。
   */
  @Column({ type: 'int', nullable: true })
  merchantId: number | null;

  @Column({ length: 100 })
  title: string;

  @Column({ length: 20, default: 'fixed' })
  type: string;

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
  value: number;

  /** 使用门槛：订单商品金额需 >= 该值 */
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
  minAmount: number;

  @Column({ length: 20, default: 'all' })
  scope: string;

  /** scope = category 时生效 */
  @Column({ length: 50, default: '' })
  category: string;

  /** 发放总量，0 表示不限量 */
  @Column({ type: 'int', default: 0 })
  totalCount: number;

  @Column({ type: 'int', default: 0 })
  claimedCount: number;

  /** 每人限领张数 */
  @Column({ type: 'int', default: 1 })
  perUserLimit: number;

  /**
   * 兑换码（有值即可通过兑换码领取；null = 无兑换码）。
   * ⚠ `type: 'varchar'` 必须显式写：`string | null` 这种联合类型在
   *   `emitDecoratorMetadata` 下会推导成 `Object`，TypeORM 认不出会直接拒绝启动
   *   （同 user.entity.ts 里 merchantCode 的注释）。
   */
  @Column({ type: 'varchar', length: 30, nullable: true })
  code: string | null;

  @Column({ type: 'datetime', nullable: true })
  startAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  endAt: Date | null;

  /** on 上架 / off 下架 */
  @Column({ length: 10, default: 'on' })
  status: string;

  /**
   * 是否「新客自动发放」券。
   *
   * true = 新用户注册成功时**自动**把这张券塞进他的券包（无需手动领取）；
   * false = 普通券，只能用户自己在领券中心主动领。
   *
   * 只对**平台券**有意义（merchantId 为 null）——「给新顾客发券」是平台级的
   * 拉新动作，商家券没这个语义，商家端建券时不暴露这个开关。
   */
  @Column({ default: false })
  autoGrant: boolean;

  @Column({ length: 200, default: '' })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
