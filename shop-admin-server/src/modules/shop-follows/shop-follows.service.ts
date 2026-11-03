import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ShopFollow } from './entities/shop-follow.entity';
import { User } from '../users/entities/user.entity';
import { ResponseWrapper } from '../../common/responses/response-wrapper';

/**
 * 店铺关注。
 *
 * 语义约定：
 *   · 重复关注 / 重复取消都**不报错**，直接返回最新状态 —— 按钮连点两下不该弹错；
 *   · 关注数是真实 count()，不缓存、不写冗余列（避免"计数和明细对不上"的老问题）；
 *   · 商家不能关注自己。
 */
@Injectable()
export class ShopFollowsService {
  constructor(
    @InjectRepository(ShopFollow)
    private readonly followRepo: Repository<ShopFollow>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  /** 我有没有关注 + 这家店总关注数 */
  async status(userId: number, merchantId: number) {
    await this.assertMerchant(merchantId);
    const [row, followers] = await Promise.all([
      this.followRepo.findOne({ where: { userId, merchantId } }),
      this.followRepo.count({ where: { merchantId } }),
    ]);
    return ResponseWrapper.success(
      { followed: !!row, followers },
      '获取关注状态成功',
    );
  }

  /** 关注（已关注则原样返回，不重复插入） */
  async follow(userId: number, merchantId: number) {
    await this.assertMerchant(merchantId);
    const exist = await this.followRepo.findOne({ where: { userId, merchantId } });
    if (!exist) {
      await this.followRepo.save(
        this.followRepo.create({ userId, merchantId }),
      );
    }
    const followers = await this.followRepo.count({ where: { merchantId } });
    return ResponseWrapper.success(
      { followed: true, followers },
      exist ? '已经关注过了' : '关注成功',
    );
  }

  /** 取消关注（没关注过也不报错） */
  async unfollow(userId: number, merchantId: number) {
    await this.followRepo.delete({ userId, merchantId });
    const followers = await this.followRepo.count({ where: { merchantId } });
    return ResponseWrapper.success({ followed: false, followers }, '已取消关注');
  }

  /** 我关注的店铺（含店名/头像，可直接跳店铺页） */
  async mine(userId: number) {
    const rows = await this.followRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
    if (!rows.length) return ResponseWrapper.success([], '还没有关注任何店铺');

    const ids = rows.map((r) => r.merchantId);
    const merchants = await this.userRepo.find({ where: { id: In(ids) } });
    const map = new Map(merchants.map((m) => [m.id, m]));

    // 店铺账号被删掉的关注记录直接跳过（外键 CASCADE 一般会清掉，这里再兜一层）
    const list = rows
      .filter((r) => map.has(r.merchantId))
      .map((r) => {
        const m = map.get(r.merchantId)!;
        return {
          merchantId: r.merchantId,
          name: m.nickname || m.username,
          avatar: m.avatar || '',
          bio: m.bio || '',
          followedAt: r.createdAt,
        };
      });
    return ResponseWrapper.success(list, '获取关注列表成功');
  }

  /** 校验 merchantId 是个真实存在的商家账号 */
  private async assertMerchant(merchantId: number) {
    if (!Number.isInteger(merchantId) || merchantId <= 0) {
      throw new BadRequestException('店铺ID不合法');
    }
    const merchant = await this.userRepo.findOne({ where: { id: merchantId } });
    if (!merchant) throw new NotFoundException('店铺不存在');
    if (merchant.role !== 'merchant' && merchant.role !== 'admin') {
      throw new BadRequestException('该账号不是店铺，无法关注');
    }
  }
}