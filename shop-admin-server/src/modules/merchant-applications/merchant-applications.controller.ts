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
import { MerchantApplicationsService } from './merchant-applications.service';
import { CreateMerchantApplicationDto } from './dto/create-merchant-application.dto';
import { QueryMerchantApplicationDto } from './dto/query-merchant-application.dto';
import { ReviewMerchantApplicationDto } from './dto/review-merchant-application.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('MerchantApplications')
@UseGuards(JwtAuthGuard)
@Controller('merchant-applications')
export class MerchantApplicationsController {
  constructor(
    private readonly merchantApplicationsService: MerchantApplicationsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: '提交商家入驻申请（用户端）',
    description:
      '普通用户（role=user）提交开店资料。同一账号待审核 / 已通过未用码时不允许重复提交',
  })
  create(
    @Body() dto: CreateMerchantApplicationDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.merchantApplicationsService.create(dto, userId);
  }

  /**
   * ⚠ `mine` 必须声明在 `@Get(':id')` **之前**：Nest 按声明顺序匹配，
   * 放后面的话 `/merchant-applications/mine` 会先命中 `:id`，`+id` 变成 NaN。
   */
  @Get('mine')
  @ApiOperation({
    summary: '我的入驻申请（用户端）',
    description: '当前账号提交过的申请记录，按时间倒序',
  })
  findMine(@CurrentUser('id') userId: number) {
    return this.merchantApplicationsService.findMine(userId);
  }

  @Get()
  @ApiOperation({
    summary: '获取入驻申请列表（管理端）',
    description:
      '分页获取全部入驻申请，支持关键词（申请单号/店铺/联系人/电话/申请人）与状态筛选。仅管理员',
  })
  findAll(
    @Query() query: QueryMerchantApplicationDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.merchantApplicationsService.findAll(query, userId);
  }

  @Get(':id')
  @ApiOperation({
    summary: '获取入驻申请详情（管理端）',
    description: '仅管理员',
  })
  findOne(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.merchantApplicationsService.findOne(+id, userId);
  }

  @Post(':id/review')
  @ApiOperation({
    summary: '审核入驻申请（仅管理员）',
    description:
      'approve 通过（生成一次性专属商家注册码）/ reject 驳回（必填理由）。已审核过的申请不能重复处理',
  })
  review(
    @Param('id') id: string,
    @Body() dto: ReviewMerchantApplicationDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.merchantApplicationsService.review(+id, dto, userId);
  }
}
