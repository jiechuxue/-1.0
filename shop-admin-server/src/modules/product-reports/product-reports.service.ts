import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { ProductReport } from './entities/product-report.entity';
import { User } from '../users/entities/user.entity';
import { Product } from '../products/entities/product.entity';
import { CreateProductReportDto } from './dto/create-product-report.dto';
import { QueryProductReportDto } from './dto/query-product-report.dto';
import { ReviewProductReportDto } from './dto/review-product-report.dto';
import { ResponseWrapper } from '../../common/responses';

/** 待处理状态：同一账号对同一商品只允许一条 */
const PENDING = 'pending';

@Injectable()
export class ProductReportsService {
  constructor(
    @InjectRepository(ProductReport)
    private readonly reportRepository: Repository<ProductReport>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
  ) {}

  /* ================= 提交举报（用户端） ================= */

  /**
   * 普通用户举报单件商品。
   *
   * 只对 role='user' 开放（商家走商家端，管理员不该走这条入口）。
   * 防重复：同一账号对同一商品有「待处理」举报时，等结果，别刷单。
   * 商品在提交时必须存在：顺带把名称 / 图片 / 商家快照下来，管理端不靠关联查询。
   */
  async create(dto: CreateProductReportDto, currentUserId: number) {
    const reporter = await this.getActor(currentUserId);
    if (reporter.role !== 'user') {
      throw new BadRequestException('只有普通用户账号可以提交商品举报');
    }

    const product = await this.productRepository.findOne({
      where: { id: dto.productId },
    });
    if (!product) {
      throw new NotFoundException('商品不存在，无法举报');
    }

    const pending = await this.reportRepository.findOne({
      where: { productId: dto.productId, userId: reporter.id, status: PENDING },
    });
    if (pending) {
      throw new BadRequestException('你已举报过该商品，请等待工作人员处理');
    }

    const merchant = product.merchantId
      ? await this.userRepository.findOne({
          where: { id: product.merchantId },
        })
      : null;

    const entity = this.reportRepository.create({
      productId: product.id,
      productName: product.name ?? '',
      productImage: product.image ?? null,
      merchantId: product.merchantId ?? null,
      merchantName: this.displayName(merchant),
      userId: reporter.id,
      username: reporter.username ?? '',
      reporterName: this.displayName(reporter),
      reason: dto.reason,
      detail: dto.detail || null,
      status: PENDING,
      reviewRemark: null,
      reviewedBy: null,
      reviewedAt: null,
    });

    const saved = await this.reportRepository.save(entity);
    return ResponseWrapper.success(saved, '举报已提交，工作人员会尽快核实');
  }

  /** 我的举报记录（用户端：历史 + 状态） */
  async findMine(currentUserId: number) {
    const list = await this.reportRepository.find({
      where: { userId: currentUserId },
      order: { createdAt: 'DESC' },
    });
    return ResponseWrapper.success(
      { list, total: list.length },
      '获取我的举报记录成功',
    );
  }

  /* ================= 管理端 ================= */

  /** 管理员列表：关键词（商品名 / 举报人 / 举报类型）+ 状态筛选 */
  async findAll(query: QueryProductReportDto, currentUserId: number) {
    await this.assertAdmin(currentUserId);

    const qb = this.reportRepository.createQueryBuilder('r');
    if (query.keyword) {
      qb.andWhere(
        '(r.productName LIKE :kw OR r.reporterName LIKE :kw OR r.username LIKE :kw OR r.reason LIKE :kw)',
        { kw: `%${query.keyword}%` },
      );
    }
    if (query.status) {
      qb.andWhere('r.status = :status', { status: query.status });
    }

    return this.paginate(qb, query, '获取举报列表成功');
  }

  async findOne(id: number, currentUserId: number) {
    await this.assertAdmin(currentUserId);
    return ResponseWrapper.success(
      await this.findRecord(id),
      '获取举报详情成功',
    );
  }

  /**
   * 审核：approve 举报成立 / reject 驳回（必填理由）。
   *
   * 仅记录审核结论（本表字段），**不触碰 product** —— 是否下架由商家 / 管理员另行处理。
   * 只有 admin 能调；已审核过的举报不能重复处理。
   */
  async review(
    id: number,
    dto: ReviewProductReportDto,
    currentUserId: number,
  ) {
    const reviewer = await this.assertAdmin(currentUserId);
    const record = await this.findRecord(id);

    if (record.status !== PENDING) {
      throw new BadRequestException('该举报已处理，不能重复处理');
    }

    const remark = dto.remark?.trim() || null;

    if (dto.action === 'reject' && !remark) {
      throw new BadRequestException('驳回时必须填写理由');
    }

    record.status = dto.action === 'approve' ? 'approved' : 'rejected';
    record.reviewRemark = remark;
    record.reviewedBy = reviewer.id;
    record.reviewedAt = new Date();

    const saved = await this.reportRepository.save(record);

    return ResponseWrapper.success(
      saved,
      dto.action === 'approve' ? '已确认举报成立' : '已驳回该举报',
    );
  }

  /* ================= 内部工具 ================= */

  private displayName(user?: User | null): string {
    if (!user) return '';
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
      throw new ForbiddenException('仅管理员可以查看 / 审核商品举报');
    }
    return actor;
  }

  private async findRecord(id: number): Promise<ProductReport> {
    const record = await this.reportRepository.findOne({ where: { id } });
    if (!record) {
      throw new NotFoundException('举报不存在');
    }
    return record;
  }

  private async paginate(
    qb: SelectQueryBuilder<ProductReport>,
    query: QueryProductReportDto,
    message: string,
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;

    qb.orderBy('r.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [list, total] = await qb.getManyAndCount();

    return ResponseWrapper.success(
      { list, total, page: Number(page), pageSize: Number(pageSize) },
      message,
    );
  }
}