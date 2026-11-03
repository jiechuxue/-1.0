import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ProductReportsService } from './product-reports.service';
import { CreateProductReportDto } from './dto/create-product-report.dto';
import { QueryProductReportDto } from './dto/query-product-report.dto';
import { ReviewProductReportDto } from './dto/review-product-report.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('ProductReports')
@UseGuards(JwtAuthGuard)
@Controller('product-reports')
export class ProductReportsController {
  constructor(
    private readonly productReportsService: ProductReportsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: '举报商品（用户端）',
    description:
      '普通用户（role=user）对单件商品提交举报：选举报类型 + 补充说明。同一商品同一账号待处理时不允许重复举报',
  })
  create(
    @Body() dto: CreateProductReportDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.productReportsService.create(dto, userId);
  }

  /**
   * ⚠ `mine` 必须声明在 `@Get(':id')` **之前**：Nest 按声明顺序匹配，
   * 放后面的话 `/product-reports/mine` 会先命中 `:id`，`+id` 变成 NaN。
   */
  @Get('mine')
  @ApiOperation({
    summary: '我的举报记录（用户端）',
    description: '当前账号提交过的举报，按时间倒序',
  })
  findMine(@CurrentUser('id') userId: number) {
    return this.productReportsService.findMine(userId);
  }

  @Get()
  @ApiOperation({
    summary: '获取举报列表（管理端）',
    description:
      '分页获取全部举报，支持关键词（商品名/举报人/举报类型）与状态筛选。仅管理员',
  })
  findAll(
    @Query() query: QueryProductReportDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.productReportsService.findAll(query, userId);
  }

  @Get(':id')
  @ApiOperation({
    summary: '获取举报详情（管理端）',
    description: '仅管理员',
  })
  findOne(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.productReportsService.findOne(+id, userId);
  }

  @Post(':id/review')
  @ApiOperation({
    summary: '审核举报（仅管理员）',
    description:
      'approve 举报成立 / reject 驳回（必填理由）。仅为记录审核结论，不自动下架商品。已审核过的举报不能重复处理',
  })
  review(
    @Param('id') id: string,
    @Body() dto: ReviewProductReportDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.productReportsService.review(+id, dto, userId);
  }
}