import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  RealNameVerification,
  RealNameVerificationLog,
} from './entities/real-name-verification.entity';
import { User } from '../users/entities/user.entity';
import {
  CreateRealNameVerificationDto,
  QueryRealNameVerificationDto,
  ReviewRealNameVerificationDto,
} from './dto/create-real-name-verification.dto';
import { ResponseWrapper } from '../../common/responses';

/** 状态常量：服务层与前端共用同一份口径 */
const PENDING = 'pending';
const APPROVED = 'approved';
const REJECTED = 'rejected';

/**
 * 身份证号加权校验位（GB 11643-1999）。
 *
 * 前 17 位标准位权，算出的和 mod 11 再映射到校验位字符。
 * 为什么要算：光看「18 位数字」抄错一个数字照样通过，
 * 校验位能挡下绝大多数手误（转置、敲错一位）。
 */
const ID_CARD_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
const ID_CARD_CHECK_CODES = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'];

/**
 * 身份证号脱敏：保留前 6（地区码）后 4，中间一律 *。
 *
 * ⚠ 这是**对外唯一**的身份证号形态：本模块所有返回给客户端的对象都要过它。
 *   完整号只落库、只给管理员核对时看（管理端详情接口另有 getRawIdCard 显式取值，
 *   不在列表里出现，避免批量泄露）。
 */
export function maskIdCard(value: string | null | undefined): string {
  const s = String(value || '');
  if (s.length < 8) return s ? '*'.repeat(s.length) : '';
  return `${s.slice(0, 6)}${'*'.repeat(Math.max(s.length - 10, 0))}${s.slice(-4)}`;
}

@Injectable()
export class RealNameVerificationsService {
  constructor(
    @InjectRepository(RealNameVerification)
    private readonly repo: Repository<RealNameVerification>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /* ================= 用户端 ================= */

  /**
   * 提交实名认证。
   *
   * 一账号一条记录：
   *   - 没有记录 → 新建；
   *   - 已 approved → 拒绝（已实名不可重复提交）；
   *   - pending → 拒绝（审核中，避免反复提交把队列搞乱）；
   *   - rejected → 在原记录上覆盖重提（保留 id/单号，追加日志，submitCount+1）。
   */
  async submit(currentUserId: number, dto: CreateRealNameVerificationDto) {
    this.assertIdCard(dto.idCardNo);

    const actor = await this.getActor(currentUserId);
    const existing = await this.repo.findOne({
      where: { userId: currentUserId },
    });

    if (existing && existing.status === APPROVED) {
      throw new BadRequestException('该账号已完成实名认证，无需重复提交');
    }
    if (existing && existing.status === PENDING) {
      throw new BadRequestException('实名认证审核中，请耐心等待结果');
    }

    const now = new Date();
    if (existing) {
      // 驳回后重新提交：覆盖内容，保留 id / createdAt，追加一条 resubmit 日志
      const logs = this.appendLog(existing.logs, {
        action: 'resubmit',
        at: now.toISOString(),
        actorId: currentUserId,
        actorName: actor.username,
      });
      Object.assign(existing, {
        realName: dto.realName,
        idCardNo: dto.idCardNo,
        idCardFront: dto.idCardFront,
        idCardBack: dto.idCardBack,
        faceVerified: dto.faceVerified ?? existing.faceVerified,
        faceVerifiedAt: dto.faceVerified ? now : existing.faceVerifiedAt,
        status: PENDING,
        reviewRemark: null,
        reviewedBy: null,
        reviewedAt: null,
        submitCount: (existing.submitCount || 1) + 1,
        lastSubmittedAt: now,
        logs,
      });
      const saved = await this.repo.save(existing);
      return ResponseWrapper.success(this.toVo(saved), '已重新提交实名认证');
    }

    const created = this.repo.create({
      userId: currentUserId,
      username: actor.username,
      realName: dto.realName,
      idCardNo: dto.idCardNo,
      idCardFront: dto.idCardFront,
      idCardBack: dto.idCardBack,
      faceVerified: dto.faceVerified ?? false,
      faceVerifiedAt: dto.faceVerified ? now : null,
      status: PENDING,
      submitCount: 1,
      lastSubmittedAt: now,
      logs: [
        {
          action: 'submit',
          at: now.toISOString(),
          actorId: currentUserId,
          actorName: actor.username,
        },
      ],
    });
    const saved = await this.repo.save(created);
    return ResponseWrapper.success(this.toVo(saved), '提交成功，等待审核');
  }

  /** 我的认证状态（用户端页面进入时拉取） */
  async findMine(currentUserId: number) {
    const record = await this.repo.findOne({
      where: { userId: currentUserId },
    });
    // 没提交过不是错误，返回 null 让前端渲染「未认证」空态
    if (!record) {
      return ResponseWrapper.success({ record: null }, '尚未提交实名认证');
    }
    return ResponseWrapper.success({ record: this.toVo(record) });
  }

  /* ================= 管理端 ================= */

  async findAll(query: QueryRealNameVerificationDto, currentUserId: number) {
    await this.assertAdmin(currentUserId);

    const qb = this.repo.createQueryBuilder('r');
    // status 的白名单校验已由 DTO 的 @IsIn 完成，这里直接按值过滤
    if (query.status) {
      qb.andWhere('r.status = :status', { status: query.status });
    }
    if (query.keyword) {
      qb.andWhere('(r.realName LIKE :kw OR r.username LIKE :kw)', {
        kw: `%${query.keyword}%`,
      });
    }
    qb.orderBy('r.lastSubmittedAt', 'DESC').addOrderBy('r.id', 'DESC');

    // 真分页（skip/take）而不是取全量再切片 —— 与 unban-applications 保持一致；
    // 实名认证会随用户量线性增长，全量返回迟早拖垮管理端。
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    qb.skip((page - 1) * pageSize).take(pageSize);

    const [list, total] = await qb.getManyAndCount();
    // 列表**不含身份证号**（连脱敏的都不给），要看走详情 —— 列表常被导出/转发
    return ResponseWrapper.paginated(
      list.map((r) => this.toVo(r, { withIdCard: false })),
      total,
      Number(page),
      Number(pageSize),
      '获取实名认证列表成功',
    );
  }

  async findOne(id: number, currentUserId: number) {
    await this.assertAdmin(currentUserId);
    const record = await this.repo.findOne({ where: { id } });
    if (!record) throw new NotFoundException('实名认证记录不存在');
    // ⚠ 详情是**唯一**会下发完整身份证号的地方：管理员要拿它和证件照逐位核对。
    //   已由 assertAdmin 把关（非管理员根本走不到这），列表接口则连脱敏号都不给。
    return ResponseWrapper.success(this.toVo(record, { fullIdCard: true }));
  }

  /**
   * 审核。
   *
   * approve = 通过，**同时把 realName 回写到 users** —— 这一步是刻意做的：
   *   认证通过后「我的信息 / 设置」两处展示、以及入驻申请页的姓名自动带入
   *   都读 users.realName，不写的话用户会看到「认证成功但页面仍显示未认证」。
   * reject = 驳回，必须给理由（前端要展示给用户看怎么改）。
   */
  async review(
    id: number,
    dto: ReviewRealNameVerificationDto,
    currentUserId: number,
  ) {
    const reviewer = await this.assertAdmin(currentUserId);
    const record = await this.repo.findOne({ where: { id } });
    if (!record) throw new NotFoundException('实名认证记录不存在');
    if (record.status !== PENDING) {
      throw new BadRequestException('该申请已审核过，不能重复处理');
    }
    if (dto.action === 'reject' && !dto.remark) {
      throw new BadRequestException('驳回时必须填写理由');
    }

    const now = new Date();
    const logs = this.appendLog(record.logs, {
      action: dto.action,
      at: now.toISOString(),
      actorId: currentUserId,
      actorName: reviewer.username,
      remark: dto.remark,
    });

    record.status = dto.action === 'approve' ? APPROVED : REJECTED;
    record.reviewRemark = dto.remark ?? null;
    record.reviewedBy = currentUserId;
    record.reviewedAt = now;
    record.logs = logs;

    const saved = await this.repo.save(record);

    if (dto.action === 'approve') {
      // 回写 users.realName（认证通过后各处展示、入驻页自动带入都靠它）
      await this.userRepository.update(
        { id: record.userId },
        { realName: record.realName },
      );
    }

    return ResponseWrapper.success(
      this.toVo(saved),
      dto.action === 'approve' ? '已通过实名认证' : '已驳回',
    );
  }

  /* ================= 内部工具 ================= */

  /**
   * 出参统一走这里。
   *
   * 身份证号有三档，别混：
   *   - 默认（用户端）：脱敏，前 6 后 4；
   *   - withIdCard: false（管理端**列表**）：连脱敏号都不返回 —— 列表常被导出/转发；
   *   - fullIdCard: true（管理端**详情**）：完整号，管理员核对证件照用，
   *     调用点必须先过 assertAdmin。
   */
  private toVo(
    r: RealNameVerification,
    opts: { withIdCard?: boolean; fullIdCard?: boolean } = {},
  ) {
    const withIdCard = opts.withIdCard !== false;
    let idCardNo: string | undefined;
    if (opts.fullIdCard) idCardNo = r.idCardNo;
    else if (withIdCard) idCardNo = maskIdCard(r.idCardNo);
    return {
      id: r.id,
      userId: r.userId,
      username: r.username,
      realName: r.realName,
      idCardNo,
      idCardFront: r.idCardFront,
      idCardBack: r.idCardBack,
      faceVerified: r.faceVerified,
      faceVerifiedAt: r.faceVerifiedAt,
      status: r.status,
      reviewRemark: r.reviewRemark,
      reviewedBy: r.reviewedBy,
      reviewedAt: r.reviewedAt,
      submitCount: r.submitCount,
      lastSubmittedAt: r.lastSubmittedAt,
      logs: r.logs,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }

  private appendLog(
    logs: RealNameVerificationLog[] | null,
    entry: RealNameVerificationLog,
  ): RealNameVerificationLog[] {
    return [...(Array.isArray(logs) ? logs : []), entry];
  }

  /**
   * 身份证号校验：先看格式，再算校验位。
   * 分开报错，用户才知道是「少输了一位」还是「抄错了一位」。
   */
  private assertIdCard(idCardNo: string) {
    const s = String(idCardNo || '').trim().toUpperCase();
    if (!/^\d{17}[\dX]$/.test(s)) {
      throw new BadRequestException('请输入 18 位有效的身份证号码');
    }
    // 出生日期段合法性（第 7-14 位）：挡住 20261350 这种明显不存在的日期
    const y = Number(s.slice(6, 10));
    const m = Number(s.slice(10, 12));
    const d = Number(s.slice(12, 14));
    const dt = new Date(y, m - 1, d);
    const validDate =
      dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
    if (!validDate || y < 1900 || dt.getTime() > Date.now()) {
      throw new BadRequestException('身份证号里的出生日期不合法');
    }
    let sum = 0;
    for (let i = 0; i < 17; i += 1) {
      sum += Number(s[i]) * ID_CARD_WEIGHTS[i];
    }
    const expect = ID_CARD_CHECK_CODES[sum % 11];
    if (expect !== s[17]) {
      throw new BadRequestException('身份证号码校验失败，请核对后重新输入');
    }
  }

  private async getActor(currentUserId: number): Promise<User> {
    const actor = await this.userRepository.findOne({
      where: { id: currentUserId },
    });
    if (!actor) throw new NotFoundException('账号不存在');
    return actor;
  }

  private async assertAdmin(currentUserId: number): Promise<User> {
    const actor = await this.getActor(currentUserId);
    if (actor.role !== 'admin') {
      throw new ForbiddenException('仅管理员可以查看 / 审核实名认证');
    }
    return actor;
  }
}
