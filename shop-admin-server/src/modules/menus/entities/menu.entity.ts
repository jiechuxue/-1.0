import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 管理端侧边栏菜单配置：把原本写死在 AdminLayout 里的菜单结构落库，
 * 让超级管理员能在「菜单管理」页配置侧边栏的显示与内容（显隐/改名/图标/排序/分组）。
 *
 * 树结构用 parentId 自引用组织；本表只控制**侧边栏显示**，
 * 路由仍为管理端前端静态注册（隐藏某菜单不拦截直达）。
 */
@Entity('menus')
export class Menu {
  @PrimaryGeneratedColumn()
  id: number;

  /** 菜单显示名（如「用户管理」） */
  @Column({ length: 100, comment: '菜单显示名' })
  label: string;

  /**
   * 页面路径，含 query（如 /admin/users?role=user）——即侧边栏的 index，
   * 前端高亮需精确匹配。分组节点为 null（只展开不跳转）。
   */
  // 显式 type：`string | null` 联合类型会让 TypeScript 发射 design:type=Object，
  // TypeORM 反推不出字符串（见 brand.entity 的 authImage 教训）。
  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    comment: '页面路径(含query)，分组为null',
  })
  path: string | null;

  /** 父级菜单 id（顶层为 null），不加外键约束保持松耦合 */
  @Column({ nullable: true, type: 'int', comment: '父级菜单id，顶层为null' })
  parentId: number | null;

  /** 图标名（存的字符串，前端映射成 ElementPlus 图标组件） */
  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
    comment: '图标名（字符串，前端映射成组件）',
  })
  icon: string | null;

  /** 同级排序（小在前） */
  @Column({ type: 'int', default: 0, comment: '同级排序，小在前' })
  sort: number;

  /** 是否在侧边栏显示；false 时整组（含子树）不显示 */
  @Column({ default: true, comment: '是否在侧边栏显示' })
  visible: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}