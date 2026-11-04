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

@Injectable()
export class BrandsService {
  constructor(
    @InjectRepository(Brand)
    private readonly brandRepository: Repository<Brand>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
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

  /** 管理员审核品牌：approved=通过 / rejected=驳回（软状态，不做硬删除） */
  async review(id: number, status: string, currentUserId: number) {
    await this.assertAdmin(currentUserId);
    const brand = await this.brandRepository.findOne({ where: { id } });
    if (!brand) throw new NotFoundException('品牌不存在');
    brand.status = status;
    return this.brandRepository.save(brand);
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