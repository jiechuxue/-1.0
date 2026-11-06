import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 品牌（全局共享字典）：所有商家共用一份品牌池，商家可申请新增，管理员审核。
 *
 * ⚠ 软删除：品牌不做硬删除（商品上的 brandName 是快照，删了会悬空），
 * 只用 status 控制可见性 —— 被驳回 / 停用的品牌不再出现在商家可选列表里。
 */
@Entity('brands')
export class Brand {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true, length: 100, comment: '品牌名，全局唯一' })
  name: string;

  /**
   * 品牌授权书图片地址（选填，部分平台要求提供才展示/上架品牌商品）。
   * 相对路径 /uploads/xxx，走商品上传通道。
   */
  // 显式 type: 必须给 —— `string | null` 联合类型会让 TypeScript 发射 design:type=Object，
  // TypeORM 反推不出字符串，mySql 端直接 DataTypeNotSupportedError（见 createdBy 也各自带 type）
  @Column({ type: 'varchar', length: 500, nullable: true, comment: '品牌授权图（选填）' })
  authImage: string | null;

  /**
   * 品牌认证材料（图片或文档都行，存上传接口返回的完整 URL）。
   * 来源：商家入驻申请里勾选了「品牌认证申请」并上传的授权书 / 商标证书等。
   * 与上面的 authImage 并存：老数据用 authImage（只支持图片），新流程写 authFile。
   */
  @Column({ type: 'varchar', length: 500, nullable: true })
  authFile: string | null;

  /** 材料类型：image=图片（可直接预览）/ document=文档（下载后查看） */
  @Column({ type: 'varchar', length: 20, nullable: true })
  authFileType: string | null;

  /**
   * 来源入驻申请 id（merchant_applications.id）。
   * 非空 = 这条品牌记录是随入驻申请一起提交的，入驻申请审核通过 / 驳回时品牌同步变状态；
   * null = 商家在品牌选择页自主提交（沿用原来的单独审核流程）。
   */
  @Column({ type: 'int', nullable: true })
  applicationId: number | null;

  /**
   * 审核状态：pending=待审核（商家新增）、approved=通过（可被选择）、rejected=驳回。
   */
  @Column({ length: 20, default: 'pending', comment: 'pending/approved/rejected' })
  status: string;

  /** 提交该品牌的用户 id（商家） */
  @Column({ nullable: true, type: 'int', comment: '提交/创建品牌的用户 id' })
  createdBy: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}