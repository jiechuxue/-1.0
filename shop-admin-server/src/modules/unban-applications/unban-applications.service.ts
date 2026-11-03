import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import {
  UnbanApplication,
  UnbanApplicationLog,
} from './entities/unban-application.entity';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { CreateUnbanApplicationDto } from './dto/create-unban-application.dto';
import { ApplyUnbanApplicationDto } from './dto/apply-unban-application.dto';
import { QueryUnbanApplicationDto } from './dto/query-unban-application.dto';
import { ReviewUnbanApplicationDto } from './dto/review-unban-application.dto';
import { ResponseWrapper } from '../../common/responses';

/** 待审核状态：同一账号同一时刻只允许一条 */
const PENDING = 'pending';
const APPROVED = 'approved';
const REJECTED = 'rejected';

@Injectable()
export class UnbanApplicationsService {
  constructor(
    @InjectRepository(UnbanApplication)
    private readonly applicationRepository: Repository<UnbanApplication>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    // 审核通过 = 解封，直接复用官方的解封实现（连带恢复封禁时下架的商品），
    // 不在这里重写一遍事务逻辑，免得「点解封」和「审核通过」两条路走岔。
    private readonly usersService: UsersService,
  ) {}

  /* ================= 提交申请（商家端） ================= */

  /** 已登录商家提交（走 Token，不必再输密码） */
  async createByAccount(
    currentUserId: number,
    dto: CreateUnbanApplicationDto,
  ) {
    const user = await this.getActor(currentUserId);
    this.assertBannedMerchant(user);
    return this.createRecord(user, dto);
  }

  /**
   * 未登录提交（登录被 2002 拦下的那条路）。
   *
   * 账号被封禁的人登不进来，所以这里用「用户名 + 密码」现场核验身份：
   * 密码对得上就证明是本人；对不上按「账号或密码错误」拒绝 ——
   * 既挡住冒名提交，也不额外泄露「这个账号到底存不存在 / 是否被封」。
   */
  async createByCredentials(dto: ApplyUnbanApplicationDto) {
    const account = dto.username.trim();
    const user = await this.userRepository.findOne({
      where: [{ username: account }, { email: account }],
    });
    if (!user) {
      throw new UnauthorizedException('账号或密码错误');
    }
    const matched = await bcrypt.compare(dto.password, user.password);
    if (!matched) {
      throw new UnauthorizedException('账号或密码错误');
    }
    // 走到这里已经证明身份，可以给具体原因了
    this.assertBannedMerchant(user);
    return this.createRecord(user, dto);
  }

  /** 我的解禁申请记录（商家端展示进度） */
  async findMine(currentUserId: number) {
    const list = await this.applicationRepository.find({
      where: { userId: currentUserId },
      order: { createdAt: 'DESC' },
    });
    return ResponseWrapper.success(
      { list, total: list.length },
      '获取我的解禁申请成功',
    );
  }

  /* ================= 管理端 ================= */

  async findAll(query: QueryUnbanApplicationDto, currentUserId: number) {
    await this.assertAdmin(currentUserId);

    const qb = this.applicationRepository.createQueryBuilder('a');
    if (query.keyword) {
      qb.andWhere(
        '(a.applicationNo LIKE :kw OR a.username LIKE :kw OR a.merchantName LIKE :kw ' +
          'OR a.phone LIKE :kw)',
        { kw: `%${query.keyword}%` },
      );
    }
    if (query.status) {
      qb.andWhere('a.status = :status', { status: query.status });
    }

    return this.paginate(qb, query, '获取解禁申请列表成功');
  }

  async findOne(id: number, currentUserId: number) {
    await this.assertAdmin(currentUserId);
    return ResponseWrapper.success(
      await this.findRecord(id),
      '获取解禁申请详情成功',
    );
  }

  /**
   * 审核：approve 通过（**同时解封账号**）/ reject 驳回（必填理由）。
   *
   * 通过即解封是本接口的核心约定 —— 管理员在这里放行，商家下一次登录就该能进来，
   * 不需要再去「用户管理」里找那一行点「解封」。解封动作复用 UsersService.unbanMerchant，
   * 所以封禁时被牵连下架的商品同样会被恢复上架。
   *
   * 已被审核过的单子不能重复处理；另外兜一层「账号其实已经被手动解封了」的情况 ——
   * 这时候 unbanMerchant 会报「该商家未被封禁」，不该让整条审核失败。
   */
  async review(
    id: number,
    dto: ReviewUnbanApplicationDto,
    currentUserId: number,
  ) {
    const reviewer = await this.assertAdmin(currentUserId);
    const record = await this.findRecord(id);

    if (record.status !== PENDING) {
      throw new BadRequestException('该申请已审核，不能重复处理');
    }

    const remark = dto.remark?.trim() || null;

    if (dto.action === 'reject') {
      if (!remark) {
        throw new BadRequestException('驳回时必须填写理由，商家需要知道原因');
      }
      record.status = REJECTED;
      record.reviewRemark = remark;
      record.reviewedBy = reviewer.id;
      record.reviewedAt = new Date();
      // 记一笔日志：驳回理由紧接着就可能被「重新提交」覆盖，
      // 不写日志的话，商家改完再提，这条理由就查不到了。
      record.logs = this.appendLog(record.logs, {
        action: 'reject',
        at: record.reviewedAt.toISOString(),
        actorId: reviewer.id,
        actorName: reviewer.username,
        remark,
        note: '商家可修改说明后重新提交（仍是本单，单号不变）',
      });
      const rejected = await this.applicationRepository.save(record);
      return ResponseWrapper.success(rejected, '已驳回该解禁申请');
    }

    // ---- 通过：先解封，再落审核结论 ----
    const target = await this.getActor(record.userId);
    let restoredCount = 0;
    let alreadyActive = false;

    if (target.isActive) {
      // 管理员已经手动解封过（或商家账号被重新启用）：跳过解封，只记结论
      alreadyActive = true;
    } else {
      const unbanResult = (await this.usersService.unbanMerchant(
        record.userId,
        reviewer.id,
      )) as unknown as { data?: { restoredCount?: number } };
      restoredCount = unbanResult?.data?.restoredCount ?? 0;
    }

    record.status = APPROVED;
    record.restoredCount = restoredCount;
    record.reviewRemark = remark;
    record.reviewedBy = reviewer.id;
    record.reviewedAt = new Date();
    record.logs = this.appendLog(record.logs, {
      action: 'approve',
      at: record.reviewedAt.toISOString(),
      actorId: reviewer.id,
      actorName: reviewer.username,
      remark: remark ?? undefined,
      restoredCount,
      note: alreadyActive
        ? '该账号此前已被手动解封，本次仅记录审核结论'
        : undefined,
    });

    const saved = await this.applicationRepository.save(record);

    const detail = alreadyActive
      ? '（该账号此前已被手动解封，本次仅记录审核结论）'
      : restoredCount > 0
        ? `，并恢复了 ${restoredCount} 件封禁时下架的商品`
        : '';
    return ResponseWrapper.success(
      saved,
      `已通过解禁申请，账号已解除封禁${detail}`,
    );
  }

  /* ================= 内部工具 ================= */

  /** 商家账号 + 确实处于被封禁状态，两个前提都满足才允许提交 */
  private assertBannedMerchant(user: User): void {
    if (user.role !== 'merchant') {
      throw new BadRequestException('只有商家账号可以提交解禁申请');
    }
    if (user.isActive) {
      throw new BadRequestException('当前账号未被封禁，无需提交解禁申请');
    }
  }

  /**
   * 落一条申请（或把被驳回的老单**重新激活**）。
   *
   * 关键约定：**一家店同一时刻只有一条解禁申请记录**。
   *   - 没有记录 → 新建一条（新单号 UB…）；
   *   - 老单是「已驳回」 → **在原单上改**，不新建：
   *     覆盖申请说明与联系电话、status 改回 pending、清掉上一轮的审核字段，
   *     submitCount +1、刷新 lastSubmittedAt，并往 logs 追加一条 resubmit。
   *     于是单号、id、createdAt（首次提交时间）都不变，改动历史完整留在 logs 里 ——
   *     管理员照着老单号就能找着，商家也不必在一堆近似单号里猜哪条才是新的。
   *
   * 快照规则：店铺名取**所属店主**的昵称（员工账号被封时，要显示的也是这家店的名字）；
   * 封禁理由 / 时间从 users 上抄一份 —— 解封时 UsersService 会把它们清空，
   * 不存快照的话事后回看这条申请就不知道当时为什么被封。
   */
  private async createRecord(
    user: User,
    dto: CreateUnbanApplicationDto,
  ): Promise<ReturnType<typeof ResponseWrapper.success>> {
    const pending = await this.applicationRepository.findOne({
      where: { userId: user.id, status: PENDING },
    });
    if (pending) {
      throw new BadRequestException(
        `你已提交过解禁申请（${pending.applicationNo}），请等待管理员审核`,
      );
    }

    const shopOwnerId = user.merchantId ?? user.id;
    const owner =
      shopOwnerId !== user.id
        ? await this.userRepository.findOne({ where: { id: shopOwnerId } })
        : user;

    const phone = dto.phone || user.phone || '';
    const now = new Date();

    // 最近一条历史单。只有「已驳回」才复用 —— 已通过的单子走不到这里
    // （账号已解封，assertBannedMerchant 早把人拦下了），再判一次状态只为保险。
    const previous = await this.applicationRepository.findOne({
      where: { userId: user.id },
      order: { id: 'DESC' },
    });

    if (previous && previous.status === REJECTED) {
      const note = this.describeResubmit(previous, dto.reason, phone);
      previous.reason = dto.reason;
      previous.phone = phone;
      // 重新抄一次封禁快照：封禁理由 / 时间可能已经变化
      previous.banReason = user.banReason;
      previous.bannedAt = user.bannedAt;
      previous.status = PENDING;
      // 上一轮的审核结论必须清掉，否则详情里还挂着「已驳回」的残留
      previous.reviewRemark = null;
      previous.reviewedBy = null;
      previous.reviewedAt = null;
      previous.restoredCount = null;
      previous.submitCount = (previous.submitCount ?? 1) + 1;
      previous.lastSubmittedAt = now;
      previous.logs = this.appendLog(previous.logs, {
        action: 'resubmit',
        at: now.toISOString(),
        actorId: user.id,
        actorName: user.username,
        reason: dto.reason,
        phone,
        note,
      });

      const saved = await this.applicationRepository.save(previous);
      return ResponseWrapper.success(
        saved,
        `已重新提交解禁申请（单号 ${saved.applicationNo}），请等待管理员审核`,
      );
    }

    const entity = this.applicationRepository.create({
      applicationNo: this.generateApplicationNo(),
      userId: user.id,
      username: user.username ?? '',
      merchantName: this.displayName(owner ?? user),
      shopOwnerId,
      phone,
      banReason: user.banReason,
      bannedAt: user.bannedAt,
      reason: dto.reason,
      status: PENDING,
      reviewRemark: null,
      reviewedBy: null,
      reviewedAt: null,
      restoredCount: null,
      submitCount: 1,
      lastSubmittedAt: now,
      logs: [
        {
          action: 'submit',
          at: now.toISOString(),
          actorId: user.id,
          actorName: user.username,
          reason: dto.reason,
          phone,
        },
      ],
    });

    const saved = await this.applicationRepository.save(entity);
    return ResponseWrapper.success(
      saved,
      '解禁申请已提交，请等待管理员审核',
    );
  }

  /**
   * 重新提交时写进日志的备注：说清这一轮改了什么。
   * 管理端要能一眼看出商家是「真改了」还是「原样再交一遍」。
   */
  private describeResubmit(
    previous: UnbanApplication,
    reason: string,
    phone: string,
  ): string {
    const changes: string[] = [];
    if (reason !== previous.reason) changes.push('申请说明有修改');
    if (phone !== previous.phone) changes.push('联系电话有修改');
    const head = `第 ${(previous.submitCount ?? 1) + 1} 次提交`;
    return changes.length ? `${head}（${changes.join('、')}）` : `${head}（内容与上次一致）`;
  }

  /** 追加一条操作日志（本次加列之前的老数据 logs 为 null，这里统一兜住） */
  private appendLog(
    logs: UnbanApplicationLog[] | null,
    entry: UnbanApplicationLog,
  ): UnbanApplicationLog[] {
    return [...(Array.isArray(logs) ? logs : []), entry];
  }

  /** 申请单号：UB + 年月日 + 6 位随机（与入驻申请 MA / 售后单号同一套风格） */
  private generateApplicationNo(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const random = Math.floor(Math.random() * 1000000)
      .toString()
      .padStart(6, '0');
    return `UB${y}${m}${d}${random}`;
  }

  private displayName(user?: User | null): string {
    if (!user) return '未知商家';
    const nick = user.nickname?.trim();
    return nick || user.username || `商家${user.id}`;
  }

  private async getActor(currentUserId: number): Promise<User> {
    const actor = await this.userRepository.findOne({
      where: { id: currentUserId },
    });
    if (!actor) throw new BadRequestException('当前登录账号不存在');
    return actor;
  }

  /** 列表 / 详情 / 审核都只属于管理后台，非管理员一律 1003 */
  private async assertAdmin(currentUserId: number): Promise<User> {
    const actor = await this.getActor(currentUserId);
    if (actor.role !== 'admin') {
      throw new ForbiddenException('仅管理员可以查看 / 审核解禁申请');
    }
    return actor;
  }

  private async findRecord(id: number): Promise<UnbanApplication> {
    const record = await this.applicationRepository.findOne({ where: { id } });
    if (!record) {
      throw new NotFoundException('解禁申请不存在');
    }
    return record;
  }

  private async paginate(
    qb: SelectQueryBuilder<UnbanApplication>,
    query: QueryUnbanApplicationDto,
    message: string,
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;

    // 驳回后重新提交是**复用同一条记录**（createdAt 不变，只刷新 lastSubmittedAt），
    // 只按 createdAt 排会让刚改过的单子沉底，所以优先按最近提交时间。
    // COALESCE 兜底：本次加列之前的历史数据 lastSubmittedAt 为 null。
    qb.orderBy('COALESCE(a.lastSubmittedAt, a.createdAt)', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [list, total] = await qb.getManyAndCount();

    return ResponseWrapper.success(
      { list, total, page: Number(page), pageSize: Number(pageSize) },
      message,
    );
  }
}
