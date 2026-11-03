import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

/**
 * 站内消息（用户 ↔ 商家的客服会话）
 * ---------------------------------------------------------------------------
 * 会话的唯一键是 (userId, merchantId)：同一对用户与商家之间只有一条会话，
 * 消息在同一串里按 id 递增排列，不做「每人一个房间号」那套东西 ——
 * 本项目的规模用不上，反而多一层映射容易出错。
 *
 * senderRole 由服务端按账号角色写入（见 messages.service.send），
 * 客户端只负责说明「对方是谁」，不能自己声明身份。
 */
@Entity('messages')
@Index(['merchantId', 'userId', 'id'])
export class Message {
  @PrimaryGeneratedColumn()
  id: number;

  /** 发消息的用户账号 id（users.id，role=user 那一侧） */
  @Column({ nullable: false })
  userId: number;

  /** 商家账号 id（users.id，role=merchant）。商家端拿自己的账号 id 当 merchantId */
  @Column({ nullable: false })
  merchantId: number;

  /** 发送方：user | merchant */
  @Column({ length: 20 })
  senderRole: string;

  /**
   * 消息标题（选填）。
   * 平台公告这类是「标题 + 正文」两段（订单已发货 / 您购买的…），普通聊天不填。
   * ⚠ 必须显式写 type —— 写成 `string | null` 而不给 type，TypeORM 反射会推成 Object、后端直接起不来。
   */
  @Column({ type: 'varchar', length: 100, nullable: true })
  title: string | null;

  @Column({ type: 'text' })
  content: string;

  /**
   * 是否由 AI 客服自动生成。
   * -------------------------------------------------------------------------
   * 平台客服（username=pingtaikefu）这一路会话里，买家发出消息后由 AiService
   * 代答，落库时把该字段置 true。作用有两个：
   *   1. 前端在气泡上标「AI」，用户知道对面不是真人，避免被误导；
   *   2. 人工客服接管判定 —— 只有 isAi=false 的商家消息才算"真人说过话"。
   *
   * 老数据没有这个字段，synchronize 会补成 0（false），语义正好是"真人/系统发的"。
   */
  @Column({ default: false })
  isAi: boolean;

  /** 接收方是否已读（顺着 senderRole 反推收件人是谁，不额外存字段） */
  @Column({ default: false })
  isRead: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
