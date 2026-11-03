import {
  Controller,
  Get,
  Post,
  Body,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { FavoritesService } from './favorites.service';
import { CreateFavoriteDto } from './dto/create-favorite.dto';
import { QueryFavoriteDto } from './dto/query-favorite.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

/**
 * 商品收藏（买家端）。
 *
 * ⚠ `userId` **一律取登录态**，不接受 body / query 传值 —— 与 coupons 模块口径一致。
 * 以前这里信任客户端传的 userId：任意登录账号只要把 userId 换成别人的，
 * 就能读别人的收藏夹、替别人收藏、取消别人的收藏。
 * 现在 DTO 里的 userId 降级为可选（传了也不生效），旧客户端不会被 400。
 */
@ApiTags('Favorites')
@UseGuards(JwtAuthGuard)
@Controller('favorites')
export class FavoritesController {
  constructor(private readonly favoritesService: FavoritesService) {}

  @Post()
  @ApiOperation({ summary: '收藏 / 取消收藏', description: '同一用户同一商品已收藏则取消，否则新增' })
  toggle(
    @Body() createFavoriteDto: CreateFavoriteDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.favoritesService.toggle({ ...createFavoriteDto, userId });
  }

  @Get()
  @ApiOperation({ summary: '获取收藏列表', description: '按当前登录账号获取收藏的商品列表' })
  findAll(@Query() query: QueryFavoriteDto, @CurrentUser('id') userId: number) {
    return this.favoritesService.findAll({ ...query, userId });
  }

  @Get('status')
  @ApiOperation({ summary: '获取收藏状态', description: '查询当前账号是否已收藏某商品' })
  status(
    @Query('productId') productId: string,
    @CurrentUser('id') userId: number,
  ) {
    return this.favoritesService.status(userId, +productId);
  }

  @Get('count')
  @ApiOperation({ summary: '获取收藏数量', description: '按当前登录账号统计收藏的商品数量' })
  count(@CurrentUser('id') userId: number) {
    return this.favoritesService.count(userId);
  }

  @Delete()
  @ApiOperation({ summary: '取消收藏', description: '按当前登录账号与商品ID取消收藏' })
  remove(
    @Body('productId') productId: number,
    @CurrentUser('id') userId: number,
  ) {
    return this.favoritesService.remove(userId, productId);
  }
}