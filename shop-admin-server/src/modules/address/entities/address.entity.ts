import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('addresses')
export class Address {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  userId: number;

  /**
   * 归属商家 id（「店铺设置 → 发货 / 退货地址簿」用）。
   *
   * 与 userId 二选一：
   *  - userId     —— 买家的收货地址（用户端「设置 → 地址管理」维护）；
   *  - merchantId —— 商家的发货 / 退货地址（商家端「店铺设置」维护）。
   * ⚠ 不是同一份数据，别互相覆盖：店主打开发货地址簿时若也去改 userId 那批，
   *   等于把自己的收货地址当成店铺地址改掉了（这条口径与 users.storeAddress
   *   把店铺地址从 user.address 里拆出来的理由一致）。
   * ⚠ type 必须显式写：可空的 `number | null` 不写 type 会被反射成 Object，
   *   TypeORM 元数据校验直接失败、整个后端起不来（同文件 latitude 那列的注释）。
   *   上面 userId 能不写是因为它声明的是 `number` 而不是联合类型。
   */
  @Column({ type: 'int', nullable: true })
  merchantId: number | null;

  /**
   * 用途：`shipping` 发货地址 / `return` 退货地址。
   *
   * 同一个商家两种用途**各自一条默认**（「设为默认」只在本用途内互斥），
   * 所以少于两个概念时就别合并成一列。
   */
  @Column({ length: 20, default: 'shipping' })
  type: string;

  @Column({ length: 50 })
  name: string;

  @Column({ length: 20 })
  phone: string;

  @Column({ length: 50 })
  province: string;

  @Column({ length: 50 })
  city: string;

  @Column({ length: 50 })
  district: string;

  @Column({ length: 255 })
  detail: string;

  /**
   * 地图选点定位到的坐标。
   *
   * 为什么用 double 而不是 decimal：mysql2 把 decimal 读成**字符串**，
   * 前端拿到 "22.5431" 还得再转一次；double 直接就是 number，经纬度这个精度也够。
   * ⚠ 显式写 type 是必须的 —— 可空列不写 type 会被反射成 Object，整个后端起不来。
   */
  @Column({ type: 'double', nullable: true })
  latitude: number | null;

  @Column({ type: 'double', nullable: true })
  longitude: number | null;

  @Column({ default: false })
  isDefault: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
