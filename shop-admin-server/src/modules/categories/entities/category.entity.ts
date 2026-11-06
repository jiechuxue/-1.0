import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 商品分类字典（两级：一级「大分类」→ 二级「小分类」）。
 *
 * ⚠ 为什么要有这张表：
 * 商品表上的 `category` / `categories` 存的是**分类名字符串**（历史设计，三端共用一套名字），
 * 名字原来硬编码在各自的 `config/categories.js` 里 —— 想改名/加分类就得改代码发版。
 * 这张表把「分类」抽成可维护的字典：后台加/改/停用/排序，商品按名字挂靠。
 *
 * ⚠ 名字唯一性不是全局的：
 * 「平板」同时出现在「电脑办公」和「手机数码」下（见前端 SUBCATEGORIES），
 * 所以唯一约束是 (parentId, name) —— 同一父级下不许重名，跨父级可以同名。
 * 这也意味着商品上的纯名字字符串无法区分同名子分类，改名时必须按父级判断影响面。
 */
@Entity('categories')
// 一级（parentId 为 NULL）也要参与唯一约束：MySQL 里 NULL 不参与唯一比较，
// 所以一级重名靠服务层校验兜住，这里只约束「同一父级 + 同名」。
@Index(['parentId', 'name'], { unique: true })
export class Category {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 50, comment: '分类名（同级唯一）' })
  name: string;

  /** null = 一级分类；非空 = 二级分类，指向所属一级 */
  @Column({ type: 'int', nullable: true, comment: '父分类 id，null 表示一级' })
  parentId: number | null;

  /** 一级分类的图标名（Element Plus 图标组件名，如 Headset / Iphone）；二级忽略 */
  @Column({ type: 'varchar', length: 40, nullable: true, comment: '图标名（一级用）' })
  icon: string | null;

  /** 排序，小的排前面；同值按 id 兜底 */
  @Column({ type: 'int', default: 0, comment: '排序值，越小越前' })
  sort: number;

  /**
   * 是否启用：停用后不进商品下拉，但**不影响已有商品** ——
   * 已有商品的分类文本不变，只是新编辑时选不到它（避免误删数据）。
   */
  @Column({ type: 'boolean', default: true, comment: '是否启用（停用后不再出现在下拉里）' })
  enabled: boolean;

  @Column({ type: 'varchar', length: 200, nullable: true, comment: '备注说明' })
  description: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
