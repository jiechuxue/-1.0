import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Brand } from '../products/entities/brand.entity';
import { User } from '../users/entities/user.entity';
import { MerchantApplication } from '../merchant-applications/entities/merchant-application.entity';

@Injectable()
export class BrandsService {
  constructor(
    @InjectRepository(Brand)
    private readonly brandRepository: Repository<Brand>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(MerchantApplication)
    private readonly applicationRepository: Repository<MerchantApplication>,
  ) {}

  /**
   * 品牌选择列表：默认返回已审核通过的品牌（全平台共享）。
   * 若带了登录态，再额外带上该用户自己提交的待审核品牌 —— 商家刚新增还没过审的品牌
   * 自己也应能选中，避免「提交了却看不到」的尴尬。
   */
  async list(currentUserId: number | null) {
    const approved = await this.brandRepository.find({
      where: { status: 'approved' },
      order: { name: 'ASC' },
    });
    if (!currentUserId) return approved;

    const own = await this.brandRepository.find({
      where: { createdBy: currentUserId, status: 'pending' },
      order: { createdAt: 'ASC' },
    });
    return [...own, ...approved];
  }

  /**
   * 商家提交新品牌进全局字典（待审核）。
   * ⚠ 品牌名全局唯一：已存在 **approved** 品牌时直接返回它（避免重复提交同名品牌，
   * 商家可直接选中）；已存在 pending/rejected 的同名品牌则报错，不做重复溜单。
   */
  async create(dto: { name: string; authImage?: string }, currentUserId: number) {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('品牌名不能为空');

    const existing = await this.brandRepository.findOne({ where: { name } });
    if (existing) {
      if (existing.status === 'approved') {
        // 同名已通过：重复提交无意义，直接返回已有品牌让商家选中
        return existing;
      }
      throw new ConflictException(
        '该品牌已存在且暂未通过审核（待审核或已驳回），平台会尽快处理',
      );
    }

    const brand = this.brandRepository.create({
      name,
      authImage: dto.authImage?.trim() || null,
      status: 'pending',
      createdBy: currentUserId,
    });
    return this.brandRepository.save(brand);
  }

  /**
   * 按来源入驻申请查品牌记录（入驻申请详情页展示品牌审核状态用）。
   */
  async findByApplicationId(applicationId: number): Promise<Brand | null> {
    return this.brandRepository.findOne({ where: { applicationId } });
  }

  /** 管理员审核品牌：approved=通过 / rejected=驳回（软状态，不做硬删除） */
  async review(
    id: number,
    status: string,
    currentUserId: number,
    remark?: string,
  ) {
    await this.assertAdmin(currentUserId);
    const brand = await this.brandRepository.findOne({ where: { id } });
    if (!brand) throw new NotFoundException('品牌不存在');
    brand.status = status;
    const saved = await this.brandRepository.save(brand);

    // 品牌是随入驻申请一起提交的：驳回品牌等于驳回整条入驻申请，
    // 并把管理员填的驳回理由写进入驻申请，申请人在「我的入驻申请」里能看到。
    if (status === 'rejected' && saved.applicationId) {
      await this.rejectLinkedApplication(saved, remark, currentUserId);
    }
    return saved;
  }

  /**
   * 联动驳回来源入驻申请。
   * 只处理仍在待审核、且 brandId 确实指向这条品牌的申请：
   * 已通过/已驳回的单子不能再被品牌审核改写结论。
   */
  private async rejectLinkedApplication(
    brand: Brand,
    remark: string | undefined,
    reviewerId: number,
  ): Promise<void> {
    if (!brand.applicationId) return;
    const application = await this.applicationRepository.findOne({
      where: { id: brand.applicationId },
    });
    if (!application || application.status !== 'pending') return;
    if (application.brandId !== brand.id) return;

    application.status = 'rejected';
    // 管理员没填理由时，统一按「申请材料不符」写入，申请人和管理端都能看到
    application.reviewRemark = remark?.trim() || '申请材料不符';
    application.reviewedBy = reviewerId;
    application.reviewedAt = new Date();
    await this.applicationRepository.save(application);
  }

  /**
   * 入驻申请里带了「品牌认证申请」：随申请建一条待审核品牌。
   *
   * - 同名已通过：直接复用已有品牌（品牌池里已经有了，不重复建），申请表只记 brandId；
   * - 同名待审核：说明另一个申请正在等结果，直接报冲突，让申请人换个名字或等审核；
   * - 同名已驳回：按重新提交处理，改回 pending 并更新材料。
   */
  async createFromApplication(
    dto: { name: string; file: string; fileType: string },
    currentUserId: number,
    applicationId: number,
  ): Promise<Brand> {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('品牌名不能为空');

    const existing = await this.brandRepository.findOne({ where: { name } });
    if (existing) {
      if (existing.status === 'approved') return existing;
      if (existing.status === 'pending') {
        throw new ConflictException(
          `品牌「${name}」已有待审核记录，请等待管理员处理或更换品牌名`,
        );
      }
      existing.status = 'pending';
      existing.authFile = dto.file;
      existing.authFileType = dto.fileType;
      existing.applicationId = applicationId;
      return this.brandRepository.save(existing);
    }

    const brand = this.brandRepository.create({
      name,
      authFile: dto.file,
      authFileType: dto.fileType,
      status: 'pending',
      createdBy: currentUserId,
      applicationId,
    });
    return this.brandRepository.save(brand);
  }

  /**
   * 入驻申请审核结果同步给「随该申请创建」的品牌：
   * 详情页点通过 → 品牌管理里这条品牌自动通过（驳回同理）。
   *
   * ⚠ 只同步真正由这条申请产生的品牌（applicationId 对得上）；
   *   若是复用了品牌池里已通过的同名品牌，不能因为申请被驳回就把它打回。
   */
  async syncApplicationStatus(
    brandId: number,
    applicationId: number,
    status: 'approved' | 'rejected',
  ): Promise<void> {
    const brand = await this.brandRepository.findOne({ where: { id: brandId } });
    if (!brand || brand.applicationId !== applicationId) return;
    await this.brandRepository.update(brandId, { status });
  }

  /** 管理端审核列表：按状态可筛（覆盖 待审核/已通过/已驳回 全部） */
  async listAll(status?: string, currentUserId?: number) {
    await this.assertAdmin(currentUserId ?? -1);
    const where = status && status !== 'all' ? { status } : {};
    return this.brandRepository.find({
      where,
      order: { createdAt: 'DESC' },
    });
  }

  private async getActor(currentUserId: number): Promise<User> {
    const actor = await this.userRepository.findOne({ where: { id: currentUserId } });
    if (!actor) throw new NotFoundException('用户不存在');
    return actor;
  }

  private async assertAdmin(currentUserId: number): Promise<User> {
    const actor = await this.getActor(currentUserId);
    if (actor.role !== 'admin') throw new BadRequestException('仅管理员可操作');
    return actor;
  }
}