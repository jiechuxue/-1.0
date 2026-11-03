import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 一条实名认证的提交记录（操作日志）。
 *
 * 驳回后用户重新提交，**覆盖同一条记录**（见 RealNameVerificationsService.submit），
 * 覆盖会把「上一次填了什么、为什么被驳回」冲掉 —— 日志就是补回这段历史的：
 * 每次提交与每次审核各追加一条，我的认证页按它渲染进度时间线。
 *
 * ⚠ `at` 存 ISO 字符串而不是 Date：这一列是 json，TypeORM 不做时间转换，
 *   混写「有时字符串、有时对象」会产出脏数据（与 unban-applications 同一约定）。
 */
export interface RealNameVerificationLog {
  /** submit 首次提交 / resubmit 驳回后重新提交 / approve 通过 / reject 驳回 */
  action: 'submit' | 'resubmit' | 'approve' | 'reject';
  /** 发生时间（ISO 字符串） */
  at: string;
  /** 操作人账号 id：提交 = 申请人，审核 = 管理员 */
  actorId?: number | null;
  /** 操作人账号名快照（列表直接展示，不必再联查 users） */
  actorName?: string;
  /** 审核备注 / 驳回理由 */
  remark?: string;
}

/**
 * 买家实名认证（用户端「设置 → 实名认证」提交，管理端审核）
 * ---------------------------------------------------------------------------
 * 为什么要单独一张表，而不是直接写 users.realName：
 *   1. `users.realName`（见 user.entity 注释）语义是「**开店主体**的真实姓名」，
 *      由入驻申请带入、商家端只读。买家实名是**另一件事** —— 认证通过后用户
 *      才具备「开店 / 提现 / 售后加速」的资格，两者来源、时机、审核链路都不同。
 *      直接复用会把「这个账号是不是店主」的判断搅浑。
 *   2. 实名认证是需要留存**过程**的：证件照、人脸核验结果、驳回理由、
 *      重新提交的历史。users 表只有最后一格 realName，装不下这些。
 *
 * 认证通过后**会回写** `users.realName`（见 service#approve）—— 这样
 * 「我的信息 / 设置」两处既有的实名展示、以及入驻申请页的姓名自动带入
 * （join 页读 profile.realName）都能直接生效，不必再各改一遍。
 *
 * 状态机（status）：
 *   pending   待审核 —— 用户刚提交
 *   approved  已通过 —— 管理员放行，同时回写 users.realName
 *   rejected  已驳回 —— 管理员填写理由，用户可改完**在原记录上**重新提交
 *
 * ⚠ 认证**不可撤销**：approved 之后业务上就是「已实名」，用户端只读展示。
 */
@Entity('real_name_verifications')
// ⚠ 这里**不能**再写 @Index(['userId'])：userId 列上已有 `unique: true`
// （一账号一条记录），它本身就会建一个唯一索引；再叠加一个普通索引，
// TypeORM synchronize 会为同一列生成同名索引而撞 "Duplicate key name"，
// 直接把整个 TypeORM 连接打成重试失败 —— 后端起不来。
@Index(['status'])
export class RealNameVerification {
  @PrimaryGeneratedColumn()
  id: number;

  /** 申请人账号 id（users.id） */
  @Column({ nullable: false, unique: true })
  userId: number;

  /** 申请人账号名快照：账号改名/注销也不影响这条记录可读 */
  @Column({ length: 100, default: '' })
  username: string;

  /** 真实姓名（与身份证一致） */
  @Column({ length: 50 })
  realName: string;

  /**
   * 身份证号。
   *
   * ⚠ 存储与展示要分开看：
   *   - **存**：完整号（管理员核对身份、与证件照比对时必须看全号）；
   *   - **回传前端**：一律走 `maskIdCard()` 脱敏（前 6 后 4），
   *     任何接口都不返回完整号 —— 会话被劫持也拿不到可用的身份证号。
   *
   * 生产环境应进一步做**列级加密**（如 AES + KMS 托管密钥）；
   * 本项目为演示用途，这里以「不落明文到客户端」为底线。
   */
  @Column({ length: 32 })
  idCardNo: string;

  /** 证件照·人像面（/uploads/xxx 相对路径，展示时经 fullImage 补全域名） */
  @Column({ type: 'varchar', length: 500, nullable: true })
  idCardFront: string | null;

  /** 证件照·国徽面 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  idCardBack: string | null;

  /**
   * 人脸核验是否已完成。
   *
   * ⚠ 当前为**流程占位**：真正的活体检测要接第三方 SDK（腾讯云/阿里云人脸核身），
   *   需要在服务端换取一次性的核验凭据、由 SDK 回传签名结果。
   *   这里先把「是否核验过 + 核验时间」这套状态固化成字段，
   *   等接 SDK 时只需替换 verifyFace 的实现，表结构和前端流程都不用动。
   */
  @Column({ default: false })
  faceVerified: boolean;

  /** 人脸核验完成时间（未核验为 null） */
  @Column({ type: 'datetime', nullable: true })
  faceVerifiedAt: Date | null;

  @Column({ length: 20, default: 'pending' })
  status: string;

  /** 审核备注 / 驳回理由 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  reviewRemark: string | null;

  /** 审核人账号 id（users.id，role=admin） */
  @Column({ type: 'int', nullable: true })
  reviewedBy: number | null;

  @Column({ type: 'datetime', nullable: true })
  reviewedAt: Date | null;

  /**
   * 累计提交次数（含驳回后重新提交）。
   * 重提不新增行，只把这个数 +1 —— 管理端据此知道这条被改过几轮。
   */
  @Column({ type: 'int', default: 1 })
  submitCount: number;

  /** 最近一次提交时间（重提会刷新；列表按它倒序） */
  @Column({ type: 'datetime', nullable: true })
  lastSubmittedAt: Date | null;

  /** 操作日志（按时间正序）：每次提交 / 每次审核 */
  @Column({ type: 'json', nullable: true })
  logs: RealNameVerificationLog[] | null;

  /** 首次提交时间 */
  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
