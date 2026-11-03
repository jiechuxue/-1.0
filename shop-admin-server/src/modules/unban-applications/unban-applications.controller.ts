import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { UnbanApplicationsService } from './unban-applications.service';
import { CreateUnbanApplicationDto } from './dto/create-unban-application.dto';
import { ApplyUnbanApplicationDto } from './dto/apply-unban-application.dto';
import { QueryUnbanApplicationDto } from './dto/query-unban-application.dto';
import { ReviewUnbanApplicationDto } from './dto/review-unban-application.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

/**
 * 商家解禁申请。
 *
 * ⚠ 刻意**不在类上加 `@UseGuards(JwtAuthGuard)`**：这里的 `POST /apply` 是公开接口 ——
 * 账号被封禁的人根本登不进来，要求先登录才能申诉等于把这条路堵死
 * （同理见 auth.controller 的 reset-password）。所以守卫逐个方法加，
 * 让「哪个接口要登录」在代码里一眼可见，不依赖 `@Public()` 这类需要在守卫里
 * 二次解析的元数据（本项目的 JwtAuthGuard 并没有实现它，加了也不会生效）。
 */
@ApiTags('UnbanApplications')
@Controller('unban-applications')
export class UnbanApplicationsController {
  constructor(
    private readonly unbanApplicationsService: UnbanApplicationsService,
  ) {}

  /** 公开：登录被「账号已封禁」拦下的商家在这里提交申诉 */
  @Post('apply')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '提交解禁申请（无需登录）',
    description:
      '供「登录时提示账号已被封禁」的商家使用：用用户名 + 密码现场核验身份，通过后创建申诉单。账号必须处于封禁状态、且没有待审核的申请。',
  })
  apply(@Body() dto: ApplyUnbanApplicationDto) {
    return this.unbanApplicationsService.createByCredentials(dto);
  }

  /** 需登录：已在使用中的商家被管理员封禁后就近提交 */
  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: '提交解禁申请（已登录商家）',
    description:
      '账号已被封禁但 Token 仍有效的商家，在商家端首页提交申诉。仅 role=merchant 且当前处于封禁状态可提交。',
  })
  create(
    @Body() dto: CreateUnbanApplicationDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.unbanApplicationsService.createByAccount(userId, dto);
  }

  /**
   * ⚠ `mine` 必须声明在 `@Get(':id')` **之前**：Nest 按声明顺序匹配，
   * 放后面的话 `/unban-applications/mine` 会先命中 `:id`，`+id` 变成 NaN。
   */
  @Get('mine')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: '我的解禁申请（商家端）',
    description: '当前账号提交过的解禁申请，按时间倒序',
  })
  findMine(@CurrentUser('id') userId: number) {
    return this.unbanApplicationsService.findMine(userId);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: '获取解禁申请列表（管理端）',
    description:
      '分页获取全部解禁申请，支持关键词（申请单号/账号/店铺名/电话）与状态筛选。仅管理员',
  })
  findAll(
    @Query() query: QueryUnbanApplicationDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.unbanApplicationsService.findAll(query, userId);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: '获取解禁申请详情（管理端）', description: '仅管理员' })
  findOne(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.unbanApplicationsService.findOne(+id, userId);
  }

  @Post(':id/review')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: '审核解禁申请（仅管理员）',
    description:
      'approve 通过 = **同时解除该商家账号的封禁**（并恢复封禁时下架的商品，件数记入 restoredCount）/ reject 驳回（必填理由）。已审核过的申请不能重复处理。',
  })
  review(
    @Param('id') id: string,
    @Body() dto: ReviewUnbanApplicationDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.unbanApplicationsService.review(+id, dto, userId);
  }
}
