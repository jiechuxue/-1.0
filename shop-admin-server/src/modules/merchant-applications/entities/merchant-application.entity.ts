import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 商家入驻申请（用户端「设置 → 通用设置 → 申请注册商家」提交，管理端审核）
 * ---------------------------------------------------------------------------
 * 为什么单独一张表：
 *   用户端此前只有「商家端注册页」一条开店入口，需要全局商家注册码；
 *   入驻申请是它的**前置流程**——普通用户在前面填资料、管理员在后面把关。
 *   审核结果（通过 / 驳回）、生成的注册码、码有没有被用掉，都是可查询的状态，
 *   塞不进 users 表，也不该混进 products / orders 这些业务表。
 *
 * 状态机（status）：
 *   pending   待审核 —— 用户刚提交
 *   approved  已通过 —— 管理员放行，同时生成 grantedCode（专属商家注册码）
 *   rejected  已驳回 —— 管理员填写理由，用户可以改完重新提交（新建一条申请）
 *
 * 与两套既有「码」的关系（别混）：
 *   - users.merchantCode      每店一个的「商家码」，员工注册时**选填**，填了归属该店
 *   - MERCHANT_REGISTER_CODE  环境变量里的全局「商家注册码」，商家端注册时**必填**
 *   - grantedCode（本表）      审核通过后为**这一个申请人**生成的注册码，
 *                             在商家端注册页填在「商家注册码」那一栏，等效于全局码，
 *                             但一次性：注册成功后回写 codeUsedAt / codeUsedByUserId 即失效
 */
@Entity('merchant_applications')
@Index(['status'])
@Index(['userId'])
export class MerchantApplication {
  @PrimaryGeneratedColumn()
  id: number;

  /** 申请单号（对外展示，唯一） */
  @Column({ unique: true, length: 32 })
  applicationNo: string;

  /** 申请人账号 id（users.id，role=user） */
  @Column({ nullable: false })
  userId: number;

  /** 申请人用户名快照：账号改名/注销也不影响这条申请的可读性 */
  @Column({ length: 100, default: '' })
  username: string;

  /** 申请人展示名快照（昵称优先，回退用户名） */
  @Column({ length: 100, default: '' })
  applicantName: string;

  /** 店铺名称（审核通过后就是这家店的对外名，注册时可再改） */
  @Column({ length: 100 })
  shopName: string;

  /** 统一社会信用代码（营业执照上的 18 位代码） */
  @Column({ type: 'varchar', length: 18, nullable: true })
  creditCode: string | null;

  /** 店铺地址（省市区 + 详细地址） */
  @Column({ type: 'varchar', length: 200, nullable: true })
  shopAddress: string | null;

  /** 营业执照图片（上传接口返回的完整 URL） */
  @Column({ type: 'varchar', length: 500, nullable: true })
  businessLicense: string | null;

  /** 身份证照片（上传接口返回的完整 URL） */
  @Column({ type: 'varchar', length: 500, nullable: true })
  idCardImage: string | null;

  /** 人脸照片（本人自拍 / 手持身份证，用于身份核验） */
  @Column({ type: 'varchar', length: 500, nullable: true })
  faceImage: string | null;

  /** 联系人姓名（「有事找谁」，可以是代填人） */
  @Column({ length: 50 })
  contactName: string;

  /**
   * 实名（开店主体本人的真实姓名）。
   *
   * 与 `contactName` 不是一回事：联系人是联系方式上的对接人，实名是**开店这个人**。
   * 审核通过、店主注册成功后会写进 `users.realName`（见 auth.service#register），
   * 所以管理端核对商家身份时看这一栏。
   * 老单子（本字段上线前提交的）为 null。
   */
  @Column({ type: 'varchar', length: 20, nullable: true })
  realName: string | null;

  /** 联系电话（不强制与账号手机号一致：入驻可能是别人代填） */
  @Column({ length: 20 })
  phone: string;

  /** 主营类目（前端从固定 9 类里选，存 short 文案） */
  @Column({ length: 50 })
  category: string;

  /** 店铺简介 / 经营说明（可空） */
  @Column({ type: 'text', nullable: true })
  intro: string | null;

  /* ================= 品牌认证申请（选填） =================
   * 申请人在入驻申请里可选填一个要认证的品牌名 + 材料（图片或文档）。
   * 非空时提交手续会同时在 `brands` 表建一条待审核品牌（用于管理端「品牌管理」展示），
   * 入驻申请审核通过 / 驳回时同步该品牌状态；`brandId` 记录这条品牌，便于详情页追溯。
   */

  /** 品牌名称（选填；填了就必须传材料） */
  @Column({ type: 'varchar', length: 100, nullable: true })
  brandName: string | null;

  /** 品牌认证材料 URL（图片或文档） */
  @Column({ type: 'varchar', length: 500, nullable: true })
  brandAuthFile: string | null;

  /** 材料类型：image=图片 / document=文档 */
  @Column({ type: 'varchar', length: 20, nullable: true })
  brandAuthFileType: string | null;

  /** 对应的 brands.id（提交时创建；未申请品牌时为空） */
  @Column({ type: 'int', nullable: true })
  brandId: number | null;

  @Column({ length: 20, default: 'pending' })
  status: string;

  /**
   * 审核通过时生成的专属商家注册码。
   * 未通过时为 null —— 列上加 unique，但 MySQL 的唯一索引允许多个 NULL，
   * 所以「一堆待审核的申请都没有码」不会互相冲突。
   */
  @Column({ type: 'varchar', length: 32, nullable: true, unique: true })
  grantedCode: string | null;

  /**
   * 注册码被用掉的时间。
   * 非空 = 码已失效（一次性）：新注册的商家账号会回写这里。
   */
  @Column({ type: 'datetime', nullable: true })
  codeUsedAt: Date | null;

  /** 用这个码注册出来的商家账号 id（users.id），供管理员追溯 */
  @Column({ type: 'int', nullable: true })
  codeUsedByUserId: number | null;

  /** 审核备注 / 驳回理由 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  reviewRemark: string | null;

  /** 审核人账号 id（users.id，role=admin） */
  @Column({ type: 'int', nullable: true })
  reviewedBy: number | null;

  @Column({ type: 'datetime', nullable: true })
  reviewedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
