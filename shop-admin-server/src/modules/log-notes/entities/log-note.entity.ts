import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 「系统文档 → 系统日志 → 日志说明」里手动新增的说明条目。
 *
 * 这张表是为了替换原来的浏览器 localStorage 方案（key: adminLogNotes）：
 * 存在浏览器里只有本机能看见，清缓存 / 换设备就丢。
 * 落库后所有管理员共享同一份，且可长期保留。
 *
 * ⚠ 列名刻意用 `description` 而不是 `desc`：DESC 是 MySQL 保留字，
 *   虽然 TypeORM 会给标识符加反引号，但手写 SQL / 用查询工具时很容易踩坑。
 *   对外输出仍然按前端表格的字段名 `desc`（见 LogNotesService.toRow）。
 *
 * ⚠ 表名 / 列名都用下划线风格（log_notes / group_key / created_by），
 *   与项目里其它实体（home_settings 等）保持一致。
 */
@Entity('log_notes')
export class LogNoteEntity {
  @PrimaryGeneratedColumn()
  id: number;

  /** 归属分组 key，对应前端 config 里的 group.key（当前只有 'notes'） */
  @Column({ name: 'group_key', type: 'varchar', length: 64, default: 'notes' })
  groupKey: string;

  /** 标题，与前端弹窗的 40 字上限对齐（留一点冗余） */
  @Column({ type: 'varchar', length: 80 })
  name: string;

  /** 说明正文，支持 **粗体** 与 `代码` 两种轻量标记 */
  @Column({ name: 'description', type: 'text' })
  desc: string;

  /** 创建人 users.id；允许为空，便于以后开放只读接口时不留空洞 */
  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
