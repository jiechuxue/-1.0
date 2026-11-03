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
import { FeedbacksService } from './feedbacks.service';
import {
  CreateFeedbackDto,
  QueryFeedbackDto,
  QueryAdminFeedbackDto,
  ReplyFeedbackDto,
} from './dto/feedback.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('Feedbacks')
@UseGuards(JwtAuthGuard)
@Controller('feedbacks')
export class FeedbacksController {
  constructor(private readonly feedbacksService: FeedbacksService) {}

  @Post()
  @ApiOperation({
    summary: '提交意见反馈（买家端）',
    description:
      '归属取自登录态（JWT），**不接受请求体里的 userId** —— 与 mine / 详情保持一致，否则换个 userId 就能冒名提交',
  })
  create(
    @Body() dto: CreateFeedbackDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.feedbacksService.create(dto, userId);
  }

  /**
   * ⚠ `mine` 必须声明在 `@Get(':id')` **之前**：Nest 按声明顺序匹配，
   * 放后面的话 `/feedbacks/mine` 会先命中 `:id`，`+id` 变成 NaN。
   */
  @Get('mine')
  @ApiOperation({
    summary: '我的反馈列表（买家端）',
    description: '按登录账号过滤，新的在前。归属看 JWT，不接收 userId 参数',
  })
  mine(@Query() query: QueryFeedbackDto, @CurrentUser('id') userId: number) {
    return this.feedbacksService.mine(query, userId);
  }

  @Get()
  @ApiOperation({
    summary: '获取反馈列表（管理端）',
    description:
      '分页获取全部反馈，支持关键词（内容 / 联系方式 / 提交人）与类型、状态筛选。仅管理员',
  })
  findAll(
    @Query() query: QueryAdminFeedbackDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.feedbacksService.findAll(query, userId);
  }

  @Get(':id')
  @ApiOperation({
    summary: '反馈详情',
    description: '管理员可见提交人账号；买家只能看自己提交的那条',
  })
  findOne(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.feedbacksService.findOne(+id, userId);
  }

  @Post(':id/reply')
  @ApiOperation({
    summary: '处置反馈（仅管理员）',
    description:
      'processing 标记处理中（回复选填）/ done 回复并结案（回复必填）。已结案的反馈不能重复处置',
  })
  reply(
    @Param('id') id: string,
    @Body() dto: ReplyFeedbackDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.feedbacksService.reply(+id, dto, userId);
  }
}
