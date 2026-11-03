import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateLogNoteDto } from './dto/create-log-note.dto';
import { LogNoteEntity } from './entities/log-note.entity';

/** 默认分组：与前端 config/logDocs.js 里「日志说明」组的 key 一致 */
const DEFAULT_GROUP_KEY = 'notes';

/**
 * 输出给前端的行结构 —— 刻意与 config/*.js 里的预置行保持同一套字段，
 * 前端 DocsPanel 才能把两边的行直接拼在同一个表格里渲染。
 *
 * `source` 固定为 '—'：说明类条目没有对应的代码位置，
 * 前端看到 '—' 就不会渲染「点击复制」按钮。
 * `custom` 固定 true：告诉前端这一行可以删除（预置内容不给删）。
 */
export interface LogNoteRow {
  id: number;
  groupKey: string;
  name: string;
  desc: string;
  source: string;
  custom: true;
}

@Injectable()
export class LogNotesService {
  constructor(
    @InjectRepository(LogNoteEntity)
    private readonly logNotesRepository: Repository<LogNoteEntity>,
  ) {}

  async findAll(groupKey?: string) {
    const rows = await this.logNotesRepository.find({
      where: groupKey ? { groupKey } : {},
      order: { id: 'ASC' },
    });
    return rows.map((row) => this.toRow(row));
  }

  async create(dto: CreateLogNoteDto, createdBy?: number) {
    const record = this.logNotesRepository.create({
      groupKey: dto.groupKey?.trim() || DEFAULT_GROUP_KEY,
      name: dto.name.trim(),
      desc: dto.desc.trim(),
      createdBy: createdBy ?? null,
    });
    const saved = await this.logNotesRepository.save(record);
    return this.toRow(saved);
  }

  async remove(id: number) {
    const record = await this.logNotesRepository.findOneBy({ id });
    if (!record) {
      // 不存在的 id 明确报 404（业务码 1004），别静默返回成功
      throw new NotFoundException('这条说明不存在或已被删除');
    }
    await this.logNotesRepository.remove(record);
    return { id };
  }

  private toRow(entity: LogNoteEntity): LogNoteRow {
    return {
      id: entity.id,
      groupKey: entity.groupKey,
      name: entity.name,
      desc: entity.desc,
      source: '—',
      custom: true,
    };
  }
}
