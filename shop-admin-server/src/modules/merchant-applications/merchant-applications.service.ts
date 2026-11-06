import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository, SelectQueryBuilder } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { MerchantApplication } from './entities/merchant-application.entity';
import { User } from '../users/entities/user.entity';
import { CreateMerchantApplicationDto } from './dto/create-merchant-application.dto';
import { QueryMerchantApplicationDto } from './dto/query-merchant-application.dto';
import { ReviewMerchantApplicationDto } from './dto/review-merchant-application.dto';
import { randomMerchantCode } from '../../common/utils/merchant-code.util';
import { ResponseWrapper } from '../../common/responses';

/** 待审核状态：同一时刻只允许一条 */
const PENDING = 'pending';
/** 已通过：码还没被用掉时，不允许重复提交申请 */
const APPROVED = 'approved';

@Injectable()
export class MerchantApplicationsService {
  constructor(
    @InjectRepository(MerchantApplication)
    private readonly applicationRepository: Repository<MerchantApplication>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly configService: ConfigService,
  ) {}

  /* ================= 提交申请（用户端） ================= */

  /**
   * 普通用户提交商家入驻申请。
   *
   * 只对 role='user' 开放：商家再申请一遍没有意义，管理员账号也不该走这条入口。
   * 另外挡住两种「重复提交」：
   *   - 已有待审核的申请 → 等结果，别刷单
   *   - 已通过但码还没用掉 → 直接去商家端注册，不用再申请
   */
  async create(dto: CreateMerchantApplicationDto, currentUserId: number) {
    const applicant = await this.getActor(currentUserId);
    if (applicant.role !== 'user') {
      throw new BadRequestException('只有普通用户账号可以提交商家入驻申请');
    }

    const pending = await this.applicationRepository.findOne({
      where: { userId: applicant.id, status: PENDING },
    });
    if (pending) {
      throw new BadRequestException(
        `你有一条申请（${pending.applicationNo}）正在审核中，请耐心等待结果`,
      );
    }

    const approvedUnused = await this.applicationRepository.findOne({
      where: {
        userId: applicant.id,
        status: APPROVED,
        codeUsedAt: IsNull(),
      },
    });
    if (approvedUnused) {
      throw new BadRequestException(
        '你已通过审核，请直接使用申请记录里的商家注册码完成注册',
      );
    }

    const entity = this.applicationRepository.create({
      applicationNo: this.generateApplicationNo(),
      userId: applicant.id,
      username: applicant.username ?? '',
      applicantName: this.displayName(applicant),
      shopName: dto.shopName,
      creditCode: dto.creditCode ?? null,
      shopAddress: dto.shopAddress ?? null,
      businessLicense: dto.businessLicense ?? null,
      // 联系人只作为「有事找谁」的联系人，不再与实名混用；老数据的 realName 保持 null
      contactName: dto.contactName?.trim() || '',
      realName: null,
      phone: dto.phone,
      category: dto.category,
      intro: dto.intro || null,
      status: PENDING,
      grantedCode: null,
      codeUsedAt: null,
      codeUsedByUserId: null,
      reviewRemark: null,
      reviewedBy: null,
      reviewedAt: null,
    });

    const saved = await this.applicationRepository.save(entity);
    return ResponseWrapper.success(
      saved,
      '申请已提交，请等待管理员审核',
    );
  }

  /** 我的申请记录（用户端展示最新一条 + 历史） */
  async findMine(currentUserId: number) {
    const list = await this.applicationRepository.find({
      where: { userId: currentUserId },
      order: { createdAt: 'DESC' },
    });
    return ResponseWrapper.success(
      { list, total: list.length },
      '获取我的入驻申请成功',
    );
  }

  /* ================= 管理端 ================= */

  /** 管理员列表：关键词（申请单号/店铺/联系人/电话/申请人）+ 状态筛选 */
  async findAll(query: QueryMerchantApplicationDto, currentUserId: number) {
    await this.assertAdmin(currentUserId);

    const qb = this.applicationRepository.createQueryBuilder('a');
    if (query.keyword) {
      qb.andWhere(
        '(a.applicationNo LIKE :kw OR a.shopName LIKE :kw OR a.contactName LIKE :kw ' +
          'OR a.phone LIKE :kw OR a.username LIKE :kw OR a.applicantName LIKE :kw ' +
          'OR a.creditCode LIKE :kw OR a.shopAddress LIKE :kw)',
        { kw: `%${query.keyword}%` },
      );
    }
    if (query.status) {
      qb.andWhere('a.status = :status', { status: query.status });
    }

    return this.paginate(qb, query, '获取入驻申请列表成功');
  }

  async findOne(id: number, currentUserId: number) {
    await this.assertAdmin(currentUserId);
    return ResponseWrapper.success(
      await this.findRecord(id),
      '获取入驻申请详情成功',
    );
  }

  /**
   * 审核：approve 通过（生成专属商家注册码）/ reject 驳回（必填理由）。
   *
   * 只有 admin 能调；已审核过的单子不能重复处理（否则可以反复改结论、反复发码）。
   */
  async review(
    id: number,
    dto: ReviewMerchantApplicationDto,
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
        throw new BadRequestException('驳回时必须填写理由，申请人需要知道原因');
      }
      record.status = 'rejected';
    } else {
      // 通过：现场生成一个专属注册码（一次性，注册成功即失效）
      record.status = APPROVED;
      record.grantedCode = await this.createUniqueGrantedCode();
    }

    record.reviewRemark = remark;
    record.reviewedBy = reviewer.id;
    record.reviewedAt = new Date();

    const saved = await this.applicationRepository.save(record);

    return ResponseWrapper.success(
      saved,
      dto.action === 'reject'
        ? '已驳回该申请'
        : `已通过审核，商家注册码：${saved.grantedCode}`,
    );
  }

  /* ================= 供 AuthService 调用的注册码解析 ================= */

  /**
   * 按「专属注册码」找一条**可用**的申请：
   * 必须是已通过、且码还没被用掉。
   *
   * 找不到返回 null，由调用方决定怎么报错（它还要先认全局注册码）。
   */
  async findUsableByCode(rawCode: string): Promise<MerchantApplication | null> {
    const code = rawCode?.trim();
    if (!code) return null;
    return this.applicationRepository.findOne({
      where: { grantedCode: code, status: APPROVED, codeUsedAt: IsNull() },
    });
  }

  /**
   * 注册成功后把这个码标记为已使用（一次性）。
   *
   * ⚠ 只应该在**用户真正落库之后**调用：注册中途失败（用户名重复等）不该消耗掉码，
   *   否则申请人拿到的码会凭空失效。
   */
  async markCodeUsed(
    application: MerchantApplication,
    registeredUserId: number,
  ): Promise<void> {
    await this.applicationRepository.update(application.id, {
      codeUsedAt: new Date(),
      codeUsedByUserId: registeredUserId,
    });
  }

  /* ================= 内部工具 ================= */

  /** 申请单号：MA + 年月日 + 6 位随机，与售后单号同一套风格 */
  private generateApplicationNo(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const random = Math.floor(Math.random() * 1000000)
      .toString()
      .padStart(6, '0');
    return `MA${y}${m}${d}${random}`;
  }

  private displayName(user?: User | null): string {
    if (!user) return '未知用户';
    const nick = user.nickname?.trim();
    return nick || user.username || `用户${user.id}`;
  }

  private async getActor(currentUserId: number): Promise<User> {
    const actor = await this.userRepository.findOne({
      where: { id: currentUserId },
    });
    if (!actor) throw new BadRequestException('当前登录账号不存在');
    return actor;
  }

  /** 这两个接口都只属于管理后台，非管理员一律 1003 */
  private async assertAdmin(currentUserId: number): Promise<User> {
    const actor = await this.getActor(currentUserId);
    if (actor.role !== 'admin') {
      throw new ForbiddenException('仅管理员可以查看 / 审核商家入驻申请');
    }
    return actor;
  }

  private async findRecord(id: number): Promise<MerchantApplication> {
    const record = await this.applicationRepository.findOne({ where: { id } });
    if (!record) {
      throw new NotFoundException('入驻申请不存在');
    }
    return record;
  }

  /**
   * 生成一个三段都不冲突的注册码：
   *   ① 本表其它申请的 grantedCode（列上还有 unique 兜底）
   *   ② users.merchantCode（每店一个的「商家码」，语义不同，但填错栏会浪费一次尝试）
   *   ③ 环境变量里的全局商家注册码（内容相同会让「这是个专属码」这件事失去意义）
   */
  private async createUniqueGrantedCode(): Promise<string> {
    const globalCode = this.configService
      .get<string>('MERCHANT_REGISTER_CODE')
      ?.trim();

    for (let attempt = 0; attempt < 20; attempt++) {
      const code = randomMerchantCode();
      if (globalCode && code === globalCode) continue;

      const usedByApplication = await this.applicationRepository.findOne({
        where: { grantedCode: code },
        select: ['id'],
      });
      if (usedByApplication) continue;

      const usedByUser = await this.userRepository.findOne({
        where: { merchantCode: code },
        select: ['id'],
      });
      if (usedByUser) continue;

      return code;
    }
    throw new ServiceUnavailableException('注册码生成失败，请稍后重试');
  }

  private async paginate(
    qb: SelectQueryBuilder<MerchantApplication>,
    query: QueryMerchantApplicationDto,
    message: string,
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;

    qb.orderBy('a.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [list, total] = await qb.getManyAndCount();

    return ResponseWrapper.success(
      { list, total, page: Number(page), pageSize: Number(pageSize) },
      message,
    );
  }
}
