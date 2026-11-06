import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { QueryUserDto } from './dto/query-user.dto';
import { BanUserDto } from './dto/ban-user.dto';
import { UpdateStaffPermissionsDto } from './dto/update-staff-permissions.dto';
import { UpdateStaffProfileDto } from './dto/update-staff-profile.dto';
import { SetStaffActiveDto } from './dto/set-staff-active.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('Users')
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @ApiOperation({
    summary: '创建用户',
    description: '在后台创建一个新的用户账号',
  })
  create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @Get('me')
  @ApiOperation({
    summary: '获取用户列表',
    description: '分页获取用户列表，支持按角色和关键词筛选',
  })
  findAll(@Query() query: QueryUserDto) {
    return this.usersService.findAll(query);
  }

  /**
   * 商家详情聚合（仅管理员）。
   *
   * 后台「用户管理 → 商家列表 → 详情」弹窗里的一整块商家信息都来自这里：
   * 店铺公开资料、商家码、经营数据（商品/订单/成交额/售后）、员工账号、入驻来源。
   * 路径刻意放在 `@Get(':id')` **之前**声明 —— 虽然两段路径不会真正冲突
   * （`:id` 只吃一段），但把更具体的路由写在前面是 Nest 的推荐姿势，免得日后
   * 有人把这里改成单段路径时踩到「被 `:id` 抢先匹配、id 解析成 NaN」。
   */
  @Get(':id/merchant-summary')
  @ApiOperation({
    summary: '获取商家详情（聚合）',
    description:
      '返回指定商家的店铺资料、商家码、经营数据统计（商品/订单/成交额/售后）、员工账号列表与入驻申请来源。仅管理员可调用，且仅对 role=merchant 生效；员工账号按所属店主（scopeId）统计。',
  })
  getMerchantSummary(
    @Param('id') id: string,
    @CurrentUser('id') operatorId: number,
  ) {
    return this.usersService.getMerchantSummary(+id, operatorId);
  }

  /**
   * 店主查看本店店员列表（商家端「店员管理」页）。
   *
   * ⚠ 刻意放在 `@Get(':id')` **之前**：'staff' 与 ':id' 都是单段路径，
   *    写后面会被 `:id` 抢先匹配、id 解析成 NaN。见 getMerchantSummary 的同类说明。
   */
  @Get('staff')
  @ApiOperation({
    summary: '本店店员列表（仅店主）',
    description:
      '返回当前登录商家的员工账号列表（不含店主自己）与各人的功能权限。仅店主可调用，员工账号调用返回 1003。列表里 permissions 为 null 表示「未分配 = 全部权限」，[] 表示已收回全部权限。',
  })
  getMyStaff(@CurrentUser('id') operatorId: number) {
    return this.usersService.getMyStaff(operatorId);
  }

  /**
   * 店主给某个店员分配功能权限（整数组覆盖写回）。
   *
   * 同样放在 `@Patch(':id')` 之前声明，理由同 `GET staff`。
   */
  @Patch('staff/:id/permissions')
  @ApiOperation({
    summary: '设置店员权限（仅店主）',
    description:
      '为指定的**本店店员**设置可访问的功能模块（products/orders/aftersales/messages/shopCode），整数组覆盖。仅店主可调用；目标账号不是本店店员时返回 1003。传空数组即收回全部权限。',
  })
  updateStaffPermissions(
    @Param('id') id: string,
    @Body() dto: UpdateStaffPermissionsDto,
    @CurrentUser('id') operatorId: number,
  ) {
    return this.usersService.updateStaffPermissions(operatorId, +id, dto);
  }

  /**
   * 店主停用 / 启用某店员（停用后该店员无法登录，名下数据保留）。
   * 与 `@Patch('staff/:id')` 同属 staff 前缀、段数不同，声明顺序不影响匹配。
   */
  @Patch('staff/:id/active')
  @ApiOperation({
    summary: '停用/启用店员（仅店主）',
    description:
      'isActive=true 启用、false 停用。停用后店员无法登录，但名下商品与历史数据保留，店主可随时再启用。仅店主可调用；目标不是本店店员返回 1003。',
  })
  setStaffActive(
    @Param('id') id: string,
    @Body() dto: SetStaffActiveDto,
    @CurrentUser('id') operatorId: number,
  ) {
    return this.usersService.setStaffActive(operatorId, +id, dto.isActive);
  }

  /**
   * 店主编辑某店员资料（昵称 / 手机号，可只传要改的项）。
   * 声明在 `@Patch(':id')` **之前**：'staff/:id' 不会被 :id 抢先匹配。
   */
  @Patch('staff/:id')
  @ApiOperation({
    summary: '编辑店员资料（仅店主）',
    description:
      '编辑本店店员的昵称 / 手机号，可只传要改的项。仅店主可调用；目标不是本店店员返回 1003。',
  })
  updateStaffProfile(
    @Param('id') id: string,
    @Body() dto: UpdateStaffProfileDto,
    @CurrentUser('id') operatorId: number,
  ) {
    return this.usersService.updateStaffProfile(operatorId, +id, dto);
  }

  /**
   * 店员经营明细：最近上架商品 / 处理订单 / 处理售后（仅店主）。
   * 放在 `@Get(':id')` 之前，避免被单段 `:id` 抢先匹配。
   */
  @Get('staff/:id/work')
  @ApiOperation({
    summary: '店员经营明细（仅店主）',
    description:
      '返回该店员最近上架的商品、最近处理的订单与售后，以及三类业务的总数。仅店主可调用；目标不是本店店员返回 1003。',
  })
  getStaffWork(
    @Param('id') id: string,
    @CurrentUser('id') operatorId: number,
  ) {
    return this.usersService.getStaffWork(operatorId, +id);
  }

  @Get(':id')
  @ApiOperation({
    summary: '获取用户详情',
    description: '根据 ID 获取单个用户的详细信息',
  })
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(+id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: '更新用户信息',
    description: '根据 ID 更新用户信息',
  })
  update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
    return this.usersService.update(+id, updateUserDto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: '删除用户',
    description: '根据 ID 删除用户账号',
  })
  remove(@Param('id') id: string) {
    return this.usersService.remove(+id);
  }

  /**
   * 生成重置密码验证码（仅管理员，见 service 内的角色判定）
   * 管理员把码线下告知用户，用户到前台「找回密码」页自行重置。
   */
  @Post(':id/reset-code')
  @ApiOperation({
    summary: '生成重置密码验证码',
    description:
      '为指定用户生成一次性重置验证码（6 位数字，30 分钟内有效，用后即废）。仅管理员可调用；商家/管理员账号不支持此通道。',
  })
  generateResetCode(
    @Param('id') id: string,
    @CurrentUser('id') operatorId: number,
  ) {
    return this.usersService.generateResetCode(+id, operatorId);
  }

  /**
   * 封禁商家。`reason` 必填（DTO 里校验），操作人由 token 决定、不从入参取。
   * 权限判定在 service 内（roles.guard 是空实现，@Roles 不生效）。
   */
  @Post(':id/ban')
  @ApiOperation({
    summary: '封禁商家',
    description:
      '停用指定商家账号（isActive=false）并记录封禁理由、时间与操作人，同时把该商家在架的商品全部下架（同一事务，返回体里的 delistedCount 是本次下架件数）。仅管理员可调用，且仅对 role=merchant 生效。封禁后该账号无法登录。',
  })
  ban(
    @Param('id') id: string,
    @Body() banUserDto: BanUserDto,
    @CurrentUser('id') operatorId: number,
  ) {
    return this.usersService.banMerchant(+id, banUserDto, operatorId);
  }

  @Post(':id/unban')
  @ApiOperation({
    summary: '解封商家',
    description:
      '恢复被封禁的商家账号（isActive=true），同时清空上次的封禁理由与操作记录。封禁时被自动下架的商品**不会**自动重新上架（由商家自行恢复），返回体里的 offShelfCount 是该商家当前仍下架的件数。仅管理员可调用。',
  })
  unban(@Param('id') id: string, @CurrentUser('id') operatorId: number) {
    return this.usersService.unbanMerchant(+id, operatorId);
  }

  /**
   * 管理员直接重置密码为固定初始值（默认 123456）。
   * 与 `:id/reset-code` 的区别：那条是发验证码让用户自己去改，这里是不经用户直接改掉。
   */
  @Post(':id/reset-password')
  @ApiOperation({
    summary: '重置用户密码',
    description:
      '把指定账号的登录密码重置为固定初始密码（123456），并作废该账号尚未使用的重置验证码。仅管理员可调用，无需传入新密码。',
  })
  resetPassword(
    @Param('id') id: string,
    @CurrentUser('id') operatorId: number,
  ) {
    return this.usersService.resetPassword(+id, operatorId);
  }

  /**
   * 管理员为商家生成「商家码」。
   *
   * 与注册时**必填**的全局「商家注册码」不同：商家码每家店一个、注册时**选填**，
   * 填了就加入该店（成为员工账号，可管理该商家的数据）。
   *
   * ⚠ 只在**还没生成过**时放行：码生成后即锁死，已有码再调会返回 1001，
   *   不提供「重新生成」（换码会让还没注册的员工手里的旧码全部作废）。
   */
  @Post(':id/merchant-code')
  @ApiOperation({
    summary: '生成商家码',
    description:
      '为指定商家生成「商家码」（每家店一个，生成后不可更改；已有码时返回 1001）。仅管理员可调用，且仅对店主账号（非员工账号）生效。注册商家时选填该码即可加入该商家、管理该商家的商品与订单。',
  })
  generateMerchantCode(
    @Param('id') id: string,
    @CurrentUser('id') operatorId: number,
  ) {
    return this.usersService.generateMerchantCode(+id, operatorId);
  }
}
