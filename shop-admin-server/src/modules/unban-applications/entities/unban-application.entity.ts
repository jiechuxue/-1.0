import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * 一条操作日志。
 *
 * 为什么要有它：驳回后商家重新提交，**不会新建记录**，而是覆盖同一条单子的
 * 申请说明、联系电话等字段（见 UnbanApplicationsService.createRecord）。
 * 覆盖就意味着「上一次写了什么、为什么被驳回」会被冲掉 —— 日志就是补回这段历史的：
 * 每次提交与每次审核都往这里追加一条，管理端详情的「处理进度」时间线直接照着渲染。
 *
 * ⚠ `at` 存 ISO 字符串而不是 Date：这一列是 json，TypeORM 不会做时间转换，
 * 不同类型混写容易出现「有时是字符串、有时是对象」的脏数据。
 */
export interface UnbanApplicationLog {
  /** submit 首次提交 / resubmit 驳回后重新提交 / approve 通过 / reject 驳回 */
  action: 'submit' | 'resubmit' | 'approve' | 'reject';
  /** 发生时间（ISO 字符串） */
  at: string;
  /** 操作人账号 id：提交 = 申请人，审核 = 管理员 */
  actorId?: number | null;
  /** 操作人账号名快照（列表里直接展示，不必再联查 users） */
  actorName?: string;
  /** 本次提交的申请说明 */
  reason?: string;
  /** 审核备注 / 驳回理由 */
  remark?: string;
  /** 本次提交留的联系电话 */
  phone?: string;
  /** 通过时本次恢复上架的商品件数 */
  restoredCount?: number | null;
  /** 补充说明（如「申请说明有修改」） */
  note?: string;
}

/**
 * 商家解禁申请（商家端提交，管理端审核）
 * ---------------------------------------------------------------------------
 * 背景：封禁的实现是 `users.isActive = false`（见 UsersService.banMerchant），
 * 被封禁的商家**登不进商家端**，也就没有任何渠道说明情况、申请解封 ——
 * 只能等管理员哪天想起来手动点「解封」。这张表补上这条申诉通道。
 *
 * 两个提交入口（同一张表、同一套字段）：
 *   ① 登录时被拦下 —— 账号已封禁，登录接口回业务码 2002 + 封禁理由，
 *      商家在登录页弹出的对话框里填说明，凭「用户名 + 密码」提交（公开接口）；
 *   ② 已登录时被封禁 —— Token 里不带启用状态、JwtStrategy 也不查库，
 *      旧 token 仍然有效的商家会在首页看到封禁横幅，就近提交申请（需登录）。
 *
 * 状态机（status）：
 *   pending   待审核 —— 商家刚提交
 *   approved  已通过 —— 管理员放行，**同时已经把账号解封**
 *                       （封禁时被牵连下架的商品一并恢复，件数记在 restoredCount）
 *   rejected  已驳回 —— 管理员填写理由；商家可改完**在原单上**重新提交
 *                       （不新建记录：单号、id 都不变，只把 status 改回 pending
 *                        并把这次改动追加进 logs，见 createRecord）
 *
 * 与 users 表上封禁字段的关系：
 *   本表只存**提交当刻的快照**（banReason / bannedAt / 店铺名 / 账号名），
 *   解封时 UsersService 会把 users.banReason、bannedAt、bannedBy 清空，
 *   所以不存快照的话，事后回看这条申请就不知道当时是因为什么被封的。
 */
@Entity('unban_applications')
@Index(['status'])
@Index(['userId'])
export class UnbanApplication {
  @PrimaryGeneratedColumn()
  id: number;

  /**
   * 申请单号（对外展示，唯一）：UB + 年月日 + 6 位随机。
   * ⚠ 驳回后重新提交**沿用同一个单号**（同一条记录、同一次申诉的延续），
   * 不会因为重提而换号。
   */
  @Column({ unique: true, length: 32 })
  applicationNo: string;

  /** 申请人账号 id（users.id，role=merchant） */
  @Column({ nullable: false })
  userId: number;

  /** 申请人账号名快照 */
  @Column({ length: 100, default: '' })
  username: string;

  /** 店铺名快照（店主昵称优先；员工账号取所属店主的昵称） */
  @Column({ length: 100, default: '' })
  merchantName: string;

  /**
   * 所属店主账号 id（`merchantId ?? id`）。
   * 员工账号被封时，管理员一眼能认出这属于哪家店。
   */
  @Column({ type: 'int', nullable: true })
  shopOwnerId: number | null;

  /** 联系电话：商家填写的优先，没填则回退账号手机号 */
  @Column({ length: 20, default: '' })
  phone: string;

  /** 提交当刻的封禁理由快照（解封后 users 上的理由会被清空） */
  @Column({ type: 'varchar', length: 500, nullable: true })
  banReason: string | null;

  /** 提交当刻的封禁时间快照 */
  @Column({ type: 'datetime', nullable: true })
  bannedAt: Date | null;

  /** 申请说明：整改情况 / 申诉理由（重新提交时会被最新一次覆盖，历史见 logs） */
  @Column({ type: 'text' })
  reason: string;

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
   * 审核通过时被恢复上架的商品件数（驳回时为 null）。
   * 封禁会连带下架在架商品、解封再恢复，管理员需要知道这次施放影响了多少件。
   */
  @Column({ type: 'int', nullable: true })
  restoredCount: number | null;

  /**
   * 累计提交次数（含重新提交）。
   * 驳回后重提不新增行，只把这个数 +1 —— 管理端据此知道这条单子被改过几轮。
   */
  @Column({ type: 'int', default: 1 })
  submitCount: number;

  /**
   * 最近一次提交时间：首次提交等于 createdAt，驳回后重新提交会刷新。
   * 列表按它倒序（复用老记录时 createdAt 不变，光看 createdAt 这条会沉底）。
   */
  @Column({ type: 'datetime', nullable: true })
  lastSubmittedAt: Date | null;

  /**
   * 操作日志（按时间正序）：首次提交 / 每次重新提交 / 每次审核。
   * 老数据可能为 null，前端需回退到「按 status 拼时间线」的旧逻辑。
   */
  @Column({ type: 'json', nullable: true })
  logs: UnbanApplicationLog[] | null;

  /** 首次提交时间（重新提交不刷新） */
  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
