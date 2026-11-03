import { Controller, Get, Post, Body, Param, Query, UseGuards, Patch } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ReviewsService } from './reviews.service';
import { CreateReviewDto } from './dto/create-review.dto';
import {
  QueryAdminReviewDto,
  HandleReviewDto,
} from './dto/admin-review.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

/**
 * 守卫刻意不挂在类上：读取评价是游客也能看的能力（先看评价再决定买不买），
 * 只有「发布评价」需要登录态（评价挂在当前账号下）。
 */
@ApiTags('Reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  /** 公开接口：按商品查评价列表（含平均分、总条数与各档条数） */
  @Get('product/:productId')
  @ApiOperation({
    summary: '获取商品的评价列表',
    description:
      '根据商品ID分页返回评价（无需登录），附带平均分 avgRating 与总条数 totalCount。' +
      'tier 为档位筛选：all(默认) / good(4~5星) / mid(3星) / bad(1~2星)，' +
      '非法值一律按 all 处理；tiers 字段恒为全量各档条数，不随 tier 缩水。',
  })
  findByProduct(
    @Param('productId') productId: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('tier') tier?: string,
  ) {
    return this.reviewsService.findByProduct(
      +productId,
      page ? Number(page) : 1,
      pageSize ? Number(pageSize) : 10,
      tier,
    );
  }

  /**
   * 批量好评率映射（公开）。
   * ⚠ 必须声明在 `product/:productId` 之前：Nest 按声明顺序匹配，
   * 放后面的话 `/reviews/rating-map` 会被当成 productId = 'rating-map'。
   */
  @Get('rating-map')
  @ApiOperation({
    summary: '获取全部商品的好评率映射',
    description:
      '一次查询返回 { [productId]: { total, good, avg } }，供搜索结果页排序与展示；' +
      '没有评价的商品不会出现在映射里（前端按取不到就不显示处理）。',
  })
  ratingMap() {
    return this.reviewsService.ratingMap();
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '发布评价',
    description: '发布一条商品评价，userId 由服务端绑定为当前登录用户',
  })
  create(
    @Body() createReviewDto: CreateReviewDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.reviewsService.create(createReviewDto, userId);
  }

  /**
   * 商家端：本店商品收到的全部评价（登录态）。
   * 归属按商品表的 merchantId 过滤；tier=good/mid/bad/all，keyword 按商品名模糊。
   */
  @Get('merchant/mine')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '商家端评价列表',
    description:
      '返回当前登录商家（店员解析到所属店铺）全部商品收到的评价，' +
      '附 summary（总数/均分/好评/中评/差评，不随筛选缩水）。' +
      '支持 page/pageSize 分页、tier 档位筛选、keyword 按商品名模糊搜索。',
  })
  merchantMine(
    @CurrentUser('id') currentUserId: number,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('tier') tier?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.reviewsService.merchantMine(
      currentUserId,
      page ? Number(page) : 1,
      pageSize ? Number(pageSize) : 10,
      tier,
      keyword,
    );
  }

  /* ================= 管理端 ================= */

  /**
   * 管理端评价列表。
   *
   * ⚠ 路径必须写成 `admin/list` 而不是 `admin`：Nest 按声明顺序匹配路由，
   * 裸 `admin` 会被后面的 `:id` 之类的动态段抢走。
   */
  @Get('admin/list')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '获取全站评价列表（管理端）',
    description:
      '管理端看全站评价（含已隐藏的），支持关键词（商品名 / 评价内容 / 评价者昵称）、' +
      '档位（all/good/mid/bad）与状态（visible/hidden）筛选。仅管理员。',
  })
  adminList(
    @Query() query: QueryAdminReviewDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.reviewsService.adminList(query, userId);
  }

  @Patch('admin/:id/handle')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '处置评价（管理端）',
    description:
      'action=hide 隐藏违规评价（买家端与商家端立即不可见）、action=restore 恢复展示。' +
      '隐藏不删行，处置人 / 时间 / 说明都会留档。仅管理员。',
  })
  adminHandle(
    @Param('id') id: string,
    @Body() dto: HandleReviewDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.reviewsService.adminHandle(+id, dto, userId);
  }
}