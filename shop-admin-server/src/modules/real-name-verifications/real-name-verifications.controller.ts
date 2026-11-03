import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RealNameVerificationsService } from './real-name-verifications.service';
import {
  CreateRealNameVerificationDto,
  QueryRealNameVerificationDto,
  ReviewRealNameVerificationDto,
} from './dto/create-real-name-verification.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

/**
 * 买家实名认证。
 *
 * 两类使用者共用一张表：
 *   - 用户端（任何登录用户）：`GET mine` 看自己的状态、`POST` 提交 / 重新提交；
 *   - 管理端（role=admin）：列表 / 详情 / 审核。
 *
 * 与 merchant-applications（商家入驻）的区别：入驻是「开店资格」，本模块是
 * 「自然人身份核验」，买家也能做 —— 所以入口挂在设置页，与管理端的商家申请**不共用**。
 */
@ApiTags('RealNameVerifications')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('real-name-verifications')
export class RealNameVerificationsController {
  constructor(
    private readonly service: RealNameVerificationsService,
  ) {}

  /**
   * ⚠ `mine` 必须声明在 `@Get(':id')` **之前**：Nest 按声明顺序匹配，
   * 放后面的话 `/real-name-verifications/mine` 会先命中 `:id`，`+id` 变成 NaN。
   */
  @Get('mine')
  @ApiOperation({
    summary: '我的实名认证状态',
    description:
      '返回当前账号的认证记录（含脱敏身份证号与审核进度）；从未提交过时 record 为 null。',
  })
  findMine(@CurrentUser('id') userId: number) {
    return this.service.findMine(userId);
  }

  @Post()
  @ApiOperation({
    summary: '提交 / 重新提交实名认证',
    description:
      '一账号一条记录：首次为新建，被驳回后在原记录上覆盖重提（追加日志、submitCount+1）。已通过或审核中不可重复提交。',
  })
  submit(
    @Body() dto: CreateRealNameVerificationDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.service.submit(userId, dto);
  }

  @Get()
  @ApiOperation({
    summary: '实名认证列表（仅管理员）',
    description: '支持状态与关键词（姓名 / 账号名）筛选。列表不返回身份证号。',
  })
  findAll(
    @Query() query: QueryRealNameVerificationDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.service.findAll(query, userId);
  }

  @Get(':id')
  @ApiOperation({
    summary: '实名认证详情（仅管理员）',
    description: '返回脱敏身份证号、证件照与操作日志。仅管理员可看。',
  })
  findOne(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.service.findOne(+id, userId);
  }

  @Post(':id/review')
  @ApiOperation({
    summary: '审核实名认证（仅管理员）',
    description:
      'approve 通过 = 同时把 realName 回写到 users（我的信息 / 设置 / 入驻页据此展示）。reject 驳回必须填理由。已审核过的不能重复处理。',
  })
  review(
    @Param('id') id: string,
    @Body() dto: ReviewRealNameVerificationDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.service.review(+id, dto, userId);
  }
}
