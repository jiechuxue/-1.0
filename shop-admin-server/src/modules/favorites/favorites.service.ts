import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Favorite } from './entities/favorite.entity';
import { CreateFavoriteDto } from './dto/create-favorite.dto';
import { QueryFavoriteDto } from './dto/query-favorite.dto';
import { ResponseWrapper } from '../../common/responses';

@Injectable()
export class FavoritesService {
  constructor(
    @InjectRepository(Favorite)
    private readonly favoriteRepository: Repository<Favorite>,
  ) {}

  /**
   * 收藏 / 取消收藏（toggle）。
   * 收藏针对商品本身（userId + productId 唯一，不区分品种），已收藏则取消，未收藏则新增。
   */
  async toggle(createFavoriteDto: CreateFavoriteDto) {
    const existing = await this.favoriteRepository.findOne({
      where: {
        userId: createFavoriteDto.userId,
        productId: createFavoriteDto.productId,
      },
    });

    if (existing) {
      await this.favoriteRepository.remove(existing);
      return ResponseWrapper.success({ favorited: false }, '已取消收藏');
    }

    const favorite = this.favoriteRepository.create({
      ...createFavoriteDto,
      specName: createFavoriteDto.specName ?? '',
    });
    const saved = await this.favoriteRepository.save(favorite);
    return ResponseWrapper.success({ favorited: true, favorite: saved }, '收藏成功');
  }

  async findAll(query: QueryFavoriteDto) {
    const { userId, productId } = query;

    const qb = this.favoriteRepository.createQueryBuilder('favorite');

    if (userId) {
      qb.andWhere('favorite.userId = :userId', { userId });
    }

    if (productId) {
      qb.andWhere('favorite.productId = :productId', { productId });
    }

    qb.orderBy('favorite.createdAt', 'DESC');

    const list = await qb.getMany();
    const total = list.length;

    return ResponseWrapper.success({ list, total }, '获取收藏列表成功');
  }

  async status(userId: number, productId: number) {
    if (!userId || !productId) {
      throw new BadRequestException('缺少 userId 或 productId');
    }
    const existing = await this.favoriteRepository.findOne({
      where: { userId, productId },
    });
    return ResponseWrapper.success({ favorited: !!existing }, '获取收藏状态成功');
  }

  async remove(userId: number, productId: number) {
    if (!userId || !productId) {
      throw new BadRequestException('缺少 userId 或 productId');
    }
    const existing = await this.favoriteRepository.findOne({
      where: { userId, productId },
    });
    if (existing) {
      await this.favoriteRepository.remove(existing);
    }
    return ResponseWrapper.success({ favorited: false }, '已取消收藏');
  }

  async count(userId: number) {
    if (!userId) {
      throw new BadRequestException('缺少 userId');
    }
    const total = await this.favoriteRepository.count({ where: { userId } });
    return ResponseWrapper.success({ total }, '获取收藏数成功');
  }
}