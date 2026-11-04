import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('products')
export class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 200, nullable: false })
  name: string;

  @Column({ nullable: false })
  merchantId: number;

  /**
   * 创建该商品的用户 id（店主或店员）。
   * 店主商品列表据此展示「上架店员」；历史商品（改动前创建）为 null。
   */
  @Column({ nullable: true, type: 'int', comment: '创建该商品的用户 id（店主或店员）' })
  createdBy: number | null;

  @Column({ unique: true, length: 50 })
  productId: string;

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

  /**
   * 划线价（原价）：用于商家端在售价旁展示「原价」营造优惠感。
   * ⚠ 平台规则：必须 ≥ 售价（price）才有效，否则请假促销 —— 服务层 create/update 有跨字段校验。
   * 0 / null = 不设划线价（买家端不画删除线）。
   */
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
  originalPrice: number;

  /**
   * 单用户限购件数：同一买家对这个商品累计可购数量上限。
   * ⚠ 0 / null 都表示不限购（别把 0 误读成「禁购」），买家端下单前按已购量拦截只对 >0 生效。
   * 限购以商品为粒度（非规格级）。
   */
  @Column({ type: 'int', nullable: true, comment: '单用户限购件数，null/0=不限购' })
  perLimit: number | null;

  /**
   * 品牌 id：全局共享品牌字典（Brand 表）的引用。
   * 不建外键约束，保持松耦合 —— 品牌是跨商家共享字典，软删除走 status 不动 id。
   */
  @Column({ type: 'int', nullable: true })
  brandId: number | null;

  /** 品牌名快照：买家端 / 列表免 per-card join，直接在响应里带出来 */
  @Column({ type: 'varchar', length: 100, nullable: true })
  brandName: string | null;

  /** 毛利率（% ，0-100）：纯利 ≈ 销售额 × 毛利率 / 100，商家在商品编辑里维护 */
  @Column({
    type: 'decimal',
    precision: 5,
    scale: 2,
    default: 0,
    transformer: {
      to: (value: number) => value,
      from: (value: string) => parseFloat(value),
    },
  })
  margin: number;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({
    length: 20,
    default: 'new',
  })
  condition: string;

  @Column({ length: 50, nullable: true })
  category: string;

  @Column({ type: 'json', nullable: true })
  categories: string[];

  /** 商品主颜色（商家后台添加商品时填）；纯属性，欠做搜索/筛选的单一值 */
  @Column({ type: 'varchar', length: 50, nullable: true })
  color: string | null;

  /** 商品颜色列表：唯一事实来源，单值 color 恒等于其第一项（见 normalizeColorsFields） */
  @Column({ type: 'json', nullable: true })
  colors: string[] | null;

  @Column({ default: 0 })
  stock: number;

  @Column({ nullable: true, length: 500 })
  image: string;

  @Column({ type: 'json', nullable: true })
  images: string[];

  /**
   * 商品介绍图（详情页「商品介绍」栏的说明图组）。
   * 与 images 职责不同：images 是页面上方图册里「挑货时看」的商品图，
   * descriptionImages 是往下滚动读详情时的说明图（尺寸 / 参数 / 材质等长图），
   * 详情页用 fit="contain" 整幅展示、不裁切。
   * 与 images 一样整体以 JSON 存取；没有介绍图的商品落 null。
   */
  @Column({ type: 'json', nullable: true })
  descriptionImages: string[] | null;

  /**
   * 商品品种（规格）：扁平列表，每项 { name, price, stock, image? }。
   * 详情页据此展示「品种」选择，选中联动价格/库存；无品种商品为 null，行为不变。
   */
  @Column({ type: 'json', nullable: true })
  specs: any[] | null;

  /**
   * 商品组合套装（套餐）：商家在本商品下配置的组合，每项 { name, price?, items:[...] }。
   * items 里是关联商品的快照（productId/productNo/productName/merchantId/price/stock/image/quantity），
   * 详情页右侧据此展示套餐并「一键加购」，与 specs 同样作为 JSON 整体存取。
   */
  @Column({ type: 'json', nullable: true })
  bundles: any[] | null;

  @Column({
    length: 20,
    default: 'on',
    comment: '商品状态：on=上架, off=下架',
  })
  status: string;

  /**
   * 是否因「所属商家被封禁」而被系统下架。
   *
   * 有了它，解封时才能只把封禁牵连下架的那批恢复上架，
   * 而不是把商家自己刻意下架（缺货、暂停售卖）的商品也一起翻上来。
   * 恢复后立即清零；商家/管理员任何时候显式改过 status 也清零 ——
   * 否则这个陈旧标记会在之后某次解封时误伤商家自己的下架决定。
   */
  @Column({
    default: false,
    comment: '是否因商家被封禁而被系统下架（解封时据此恢复上架）',
  })
  delistedByBan: boolean;

  @Column({
    // 精度必须给到毫秒：datetime(0) 会把 .866 这种值四舍五入进位到下一秒，
    // 导致「刚写入」与「读回来」的时间戳对不上（createdAt 是 datetime(6)，这里对齐）
    type: 'datetime',
    precision: 3,
    nullable: true,
    comment: '上架时间：每次由下架变为上架时刷新，下架后保留最后一次上架时间',
  })
  shelfAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
