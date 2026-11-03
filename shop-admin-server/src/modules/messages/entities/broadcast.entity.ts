import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 平台广播记录（管理端「通知公告」每次发送动作落一条）
 * ---------------------------------------------------------------------------
 * 只记录「发给了谁、发了什么、送达多少人」这些**管理端的审计事实**；
 * 实际投递给每个用户的消息走 messages 表（merchantId=0 + senderRole='system'，
 * 见 messages.service.broadcast），这里不冗余存用户明细。
 */
@Entity('broadcasts')
export class Broadcast {
  @PrimaryGeneratedColumn()
  id: number;

  /** 通知内容 */
  @Column({ type: 'text' })
  content: string;

  /** 发送对象：buyers | merchants | all（见 messages.service 的 BROADCAST_TARGETS） */
  @Column({ length: 20 })
  target: string;

  /** 发送人账号 id（users.id，role=admin） */
  @Column()
  adminId: number;

  /** 实际送达的账号数 */
  @Column({ type: 'int', default: 0 })
  sentCount: number;

  @CreateDateColumn()
  createdAt: Date;
}