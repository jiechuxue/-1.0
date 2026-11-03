import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, SelectQueryBuilder } from 'typeorm';
import { Feedback } from './entities/feedback.entity';
import { User } from '../users/entities/user.entity';
import {
  CreateFeedbackDto,
  QueryFeedbackDto,
  QueryAdminFeedbackDto,
  ReplyFeedbackDto,
} from './dto/feedback.dto';
import { ResponseWrapper } from '../../common/responses';

/** 反馈类型的中文文案（与买家端 pages/feedback 的四个选项一一对应） */
export const FEEDBACK_TYPE_LABELS: Record<string, string> = {
  bug: '功能异常',
  suggest: '产品建议',
  purchase: '购买问题',
  other: '其他',
};

/** 处理状态的中文文案（与买家端 status-tag 的三种配色一一对应） */
export const FEEDBACK_STATUS_LABELS: Record<string, string> = {
  pending: '待处理',
  processing: '处理中',
  done: '已处理',
};

/** 待处理：默认值，也是「还没人动过」的判定依据 */
const PENDING = 'pending';

/** 已处理：结案态，不允许再改（与举报 / 解禁 / 实名认证的「一次性处置」保持一致） */
const DONE = 'done';

@Injectable()
export class FeedbacksService {
  constructor(
    @InjectRepository(Feedback)
    private readonly repo: Repository<Feedback>,
    // 反馈表只存 userId，列表 / 详情要显示提交人账号与昵称，所以关联 users 表
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  /* ================= 内部工具 ================= */

  /** images 在库里是 JSON 字符串，出库时解析回数组（坏数据当空数组处理，不让它把接口带崩） */
  private parseImages(raw: string | null | undefined): string[] {
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
    } catch (e) {
      return [];
    }
  }

  /** 买家端可见的字段（不含账号信息，买家看自己的反馈不需要这些） */
  private toVo(row: Feedback) {
    return {
      id: row.id,
      type: row.type,
      typeLabel: FEEDBACK_TYPE_LABELS[row.type] || row.type,
      content: row.content,
      images: this.parseImages(row.images),
      contact: row.contact || '',
      status: row.status,
      statusLabel: FEEDBACK_STATUS_LABELS[row.status] || row.status,
      // 没回复就返回空串，前端据此决定要不要渲染「客服回复」卡片
      reply: row.reply || '',
      repliedAt: row.repliedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /** 展示名：昵称优先，没有就退到登录名 */
  private displayName(user?: User | null): string {
    if (!user) return '';
    const nick = user.nickname?.trim();
    return nick || user.username || `用户${user.id}`;
  }

  /**
   * 管理端可见的字段：在买家端 VO 之上补「谁提交的 / 谁处置的」。
   * 手机号只给管理员，买家端不返回。
   */
  private toAdminVo(
    row: Feedback,
    submitter?: User | null,
    operator?: User | null,
  ) {
    return {
      ...this.toVo(row),
      userId: row.userId,
      username: submitter?.username || '',
      nickname: submitter?.nickname || '',
      phone: submitter?.phone || '',
      avatar: submitter?.avatar || '',
      role: submitter?.role || 'user',
      submitterName: this.displayName(submitter),
      processedBy: row.processedBy,
      processedName: operator ? this.displayName(operator) : '',
    };
  }

  private async getActor(currentUserId: number): Promise<User> {
    const actor = await this.userRepo.findOne({
      where: { id: currentUserId },
    });
    if (!actor) throw new BadRequestException('当前登录账号不存在');
    return actor;
  }

  /** 管理端口一律只对 admin 开放，非管理员统一 1003 */
  private async assertAdmin(currentUserId: number): Promise<User> {
    const actor = await this.getActor(currentUserId);
    if (actor.role !== 'admin') {
      throw new ForbiddenException('仅管理员可以查看 / 处置意见反馈');
    }
    return actor;
  }

  private async findRecord(id: number): Promise<Feedback> {
    const record = await this.repo.findOne({ where: { id } });
    if (!record) throw new NotFoundException('反馈不存在');
    return record;
  }

  /** 一次把这些 userId 的账号捞出来，避免列表里逐条查库（N+1） */
  private async loadUsers(ids: number[]): Promise<Map<number, User>> {
    const unique = Array.from(
      new Set(ids.map((n) => Number(n)).filter((n) => Number.isFinite(n))),
    );
    if (!unique.length) return new Map();
    const users = await this.userRepo.find({ where: { id: In(unique) } });
    return new Map(users.map((u) => [Number(u.id), u]));
  }

  private async paginate(
    qb: SelectQueryBuilder<Feedback>,
    page: number,
    pageSize: number,
  ) {
    qb.orderBy('f.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);
    const [rows, total] = await qb.getManyAndCount();
    return { rows, total };
  }

  /* ================= 提交 / 我的（买家端） ================= */

  /** ⚠ 归属取 JWT 里的 id，不吃请求体的 userId（否则可冒名提交） */
  async create(dto: CreateFeedbackDto, currentUserId: number) {
    const row = this.repo.create({
      userId: currentUserId,
      type: dto.type || 'other',
      content: dto.content.trim(),
      images:
        dto.images && dto.images.length ? JSON.stringify(dto.images) : null,
      contact: (dto.contact || '').trim(),
      status: PENDING,
    });
    const saved = await this.repo.save(row);
    return ResponseWrapper.success(
      this.toVo(saved),
      '反馈提交成功，我们会尽快处理',
    );
  }

  /**
   * 我的反馈：按登录账号过滤（分页，新的在前）。
   *
   * ⚠ userId 取自 JWT，不再从 query 里读 —— 否则换个数字就能翻别人的反馈。
   */
  async mine(query: QueryFeedbackDto, currentUserId: number) {
    const page = query.page ?? 1;
    const pageSize = Math.min(Math.max(1, query.pageSize || 20), 100);

    const [rows, total] = await this.repo.findAndCount({
      where: { userId: currentUserId },
      order: { id: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    return ResponseWrapper.paginated(
      rows.map((r) => this.toVo(r)),
      total,
      Number(page),
      Number(pageSize),
      '获取我的反馈成功',
    );
  }

  /* ================= 管理端 ================= */

  /** 管理员列表：关键词（内容 / 联系方式 / 提交人）+ 类型 + 状态筛选 */
  async findAll(query: QueryAdminFeedbackDto, currentUserId: number) {
    await this.assertAdmin(currentUserId);

    const qb = this.repo.createQueryBuilder('f');

    if (query.status) {
      qb.andWhere('f.status = :status', { status: query.status });
    }
    if (query.type) {
      qb.andWhere('f.type = :type', { type: query.type });
    }

    // 关键词里的「提交人账号 / 昵称」在 users 表 —— 用子查询而不是 join，
    // 免得列表的分页 take 被 join 出来的重复行撑歪
    if (query.keyword) {
      const kw = `%${query.keyword}%`;
      qb.andWhere(
        '(f.content LIKE :kw OR f.contact LIKE :kw OR f.userId IN ' +
          '(SELECT u.id FROM users u WHERE u.username LIKE :kw OR u.nickname LIKE :kw))',
        { kw },
      );
    }

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const { rows, total } = await this.paginate(qb, page, pageSize);

    // 提交人 + 处置人一次性批量取（两个集合可能重叠，合并后查一次）
    const users = await this.loadUsers([
      ...rows.map((r) => r.userId),
      ...rows.map((r) => Number(r.processedBy ?? 0)),
    ]);

    return ResponseWrapper.paginated(
      rows.map((r) =>
        this.toAdminVo(
          r,
          users.get(Number(r.userId)),
          r.processedBy ? users.get(Number(r.processedBy)) : null,
        ),
      ),
      total,
      Number(page),
      Number(pageSize),
      '获取意见反馈列表成功',
    );
  }

  /**
   * 详情。
   *
   * 一个端点服务两端：管理员看得到提交人账号，本人看得到自己的反馈，
   * 其他人一律 1003 —— 归属只看 JWT，不吃 query 参数。
   */
  async findOne(id: number, currentUserId: number) {
    const record = await this.findRecord(id);
    const viewer = await this.getActor(currentUserId);

    if (viewer.role === 'admin') {
      const users = await this.loadUsers([
        record.userId,
        Number(record.processedBy ?? 0),
      ]);
      return ResponseWrapper.success(
        this.toAdminVo(
          record,
          users.get(Number(record.userId)),
          record.processedBy ? users.get(Number(record.processedBy)) : null,
        ),
        '获取反馈详情成功',
      );
    }

    if (Number(viewer.id) !== Number(record.userId)) {
      throw new ForbiddenException('只能查看自己提交的反馈');
    }

    return ResponseWrapper.success(this.toVo(record), '获取反馈详情成功');
  }

  /**
   * 处置反馈（仅管理员）。
   *
   * - status='processing'：标记处理中，reply 选填（填了买家端也能看到中途回复）
   * - status='done'：回复并结案，reply 必填
   *
   * 已结案（done）的反馈不允许再改 —— 与其它模块的「一次性处置」一致，
   * 免得买家看到的回复和后台显示的记录对不上。
   */
  async reply(id: number, dto: ReplyFeedbackDto, currentUserId: number) {
    const operator = await this.assertAdmin(currentUserId);
    const record = await this.findRecord(id);

    if (record.status === DONE) {
      throw new BadRequestException('该反馈已处理完成，不能重复处置');
    }

    const reply = (dto.reply ?? '').trim();
    if (dto.status === DONE && !reply) {
      throw new BadRequestException('结案回复内容不能为空');
    }

    record.status = dto.status;
    // processing 阶段如果也写了内容，就一并存下来（买家端会显示在「客服回复」里）
    if (reply) record.reply = reply;
    record.repliedAt = reply ? new Date() : record.repliedAt;
    record.processedBy = operator.id;

    const saved = await this.repo.save(record);
    const users = await this.loadUsers([
      saved.userId,
      Number(saved.processedBy ?? 0),
    ]);

    return ResponseWrapper.success(
      this.toAdminVo(
        saved,
        users.get(Number(saved.userId)),
        users.get(Number(saved.processedBy)),
      ),
      dto.status === DONE ? '已回复并结案' : '已标记为处理中',
    );
  }
}
