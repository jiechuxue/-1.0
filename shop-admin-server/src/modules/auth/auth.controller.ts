import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { MerchantSetupDto } from './dto/merchant-setup.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { SmsCodeDto } from './dto/sms-code.dto';
import { SmsLoginDto } from './dto/sms-login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import {
  AuthUserVo,
  LoginResponseVo,
  MerchantFirstLoginVo,
} from './vo/auth.vo';
import { JwtAuthGuard } from '../../common/guards';
import { CurrentUser } from '../../common/decorators';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * 账号密码登录
   */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '账号密码登录',
    description: '后台管理员 / 作者使用账号密码登录，成功后返回 JWT 令牌',
  })
  @ApiBody({ type: LoginDto })
  @ApiOkResponse({
    description:
      '登录成功返回 token；若该用户账号有已通过、未开通的入驻申请，则返回 firstLogin 提示（不带 token），前端据此引导开通商家',
    type: LoginResponseVo,
  })
  @ApiUnauthorizedResponse({ description: '账号或密码错误' })
  @ApiBadRequestResponse({ description: '入参校验失败' })
  login(
    @Body() dto: LoginDto,
  ): Promise<LoginResponseVo | MerchantFirstLoginVo> {
    return this.authService.login(dto);
  }

  /**
   * 小程序微信登录
   */
  @Post('wechat-login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '小程序微信登录',
    description: '小程序使用微信授权码登录，自动创建或获取用户',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: '微信授权码' },
        nickname: { type: 'string', description: '用户昵称(可选)' },
        avatar: { type: 'string', description: '用户头像URL(可选)' },
      },
      required: ['code'],
    },
  })
  @ApiOkResponse({ description: '登录成功', type: LoginResponseVo })
  @ApiBadRequestResponse({ description: '登录失败' })
  wechatLogin(
    @Body() body: { code: string; nickname?: string; avatar?: string },
  ): Promise<LoginResponseVo> {
    return this.authService.wechatLogin(body.code, body.nickname, body.avatar);
  }

  /**
   * 注册账号
   * 通过 clientType 区分注册端：
   *  - clientType='admin'：管理后台端注册，产生管理员账号
   *  - clientType='user' ：用户端注册，产生普通用户账号
   *  角色由服务端强制设定，两端账号互不相通。
   */
  @Post('register')
  @ApiOperation({
    summary: '注册账号',
    description:
      '通过 clientType 区分注册端：admin=管理后台端注册（产生管理员账号），user=用户端注册（产生普通用户账号）。角色由服务端强制设定，两端账号互不相通。',
  })
  @ApiCreatedResponse({ description: '注册成功', type: AuthUserVo })
  @ApiBadRequestResponse({ description: '用户名已存在或入参校验失败' })
  register(@Body() dto: RegisterDto): Promise<AuthUserVo> {
    return this.authService.register(dto);
  }

  /**
   * 入驻申请通过后开通商家（公开）
   *
   * 商家端登录页在拿到 `firstLogin` 提示后调用：校验申请人账号密码与注册码，
   * 新建一个独立的商家账号，并与原用户账号双向绑定。
   */
  @Post('merchant-setup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '首次登录开通商家',
    description:
      '入驻申请通过后，申请人用原用户账号登录商家端 → 登录页就地展开注册码输入框 → 校验通过后新建 role=merchant 账号并直接返回登录态。新商家用户名由服务端自动生成、密码沿用原账号密码；原用户账号保持不变（仍可登录用户端），两账号通过 linkedUserId / linkedMerchantId 双向绑定。注册码一次性，开通成功即失效。',
  })
  @ApiOkResponse({ description: '开通成功，返回登录态', type: LoginResponseVo })
  @ApiBadRequestResponse({
    description:
      '账号状态不合适 / 没有待开通的申请 / 注册码不正确 / 商家用户名已被占用 / 入参校验失败',
  })
  merchantSetup(@Body() dto: MerchantSetupDto): Promise<LoginResponseVo> {
    return this.authService.setupMerchantAccount(dto);
  }

  /**
   * 找回密码（公开接口，不需要登录）
   *
   * 需要登录才能改密码的话，这条路径本身就失去意义了 ——
   * 忘记密码的人恰恰是登不进来的那批人。
   */
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '找回密码（用管理员发放的验证码）',
    description:
      'account 支持用户名或邮箱；code 为管理员在后台「用户管理 → 重置密码」生成的一次性验证码（6 位数字，30 分钟内有效，用后即废）。仅普通用户账号（role=user）可走此通道。',
  })
  @ApiOkResponse({ description: '密码重置成功' })
  @ApiBadRequestResponse({
    description: '账号不存在 / 验证码错误或已过期 / 角色不符 / 入参校验失败',
  })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  /**
   * 发送短信验证码（公开接口）
   *
   * 手机号登录 / 注册共用这一个入口：号码没注册过就在 sms-login 里自动建号。
   * 未接短信服务商期间，非生产环境会把验证码放在响应的 devCode 里。
   */
  @Post('sms-code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '发送短信验证码',
    description:
      '60 秒内同一手机号只能发一次；验证码 5 分钟有效，最多输错 5 次。未接入短信服务商，非生产环境在 devCode 里直接返回验证码。',
  })
  @ApiOkResponse({ description: '发送成功（含过期时间与 devCode）' })
  @ApiBadRequestResponse({ description: '手机号格式不对 / 发送过于频繁' })
  sendSmsCode(@Body() dto: SmsCodeDto) {
    return this.authService.sendSmsCode(dto.phone.trim());
  }

  /**
   * 手机号 + 验证码登录（公开接口）
   *
   * 手机号未注册时自动创建普通用户账号，因此注册与登录是同一个入口。
   */
  @Post('sms-login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '手机号验证码登录',
    description:
      '验证码正确即登录；手机号未注册过会自动创建账号（role=user）。返回结构与 /auth/login 一致。',
  })
  @ApiBody({ type: SmsLoginDto })
  @ApiOkResponse({ description: '登录成功', type: LoginResponseVo })
  @ApiBadRequestResponse({ description: '验证码错误 / 过期 / 次数超限' })
  @ApiUnauthorizedResponse({ description: '账号已注销 / 被禁用 / 角色不符' })
  smsLogin(@Body() dto: SmsLoginDto): Promise<LoginResponseVo> {
    return this.authService.smsLogin(dto);
  }

  /**
   * 登录态修改密码（全角色可用）：验证原密码后写入新密码。
   * 与 reset-password（管理员验证码、仅 role=user）互补 —— 商家/店员账号
   * 没有找回通道，这是唯一的自助改密入口。成功后前端应强制重新登录。
   */
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: '修改密码（登录态）',
    description: '验证原密码后设置新密码（6~32 位）。所有角色可用；成功后请清除前端登录态重新登录。',
  })
  @ApiOkResponse({ description: '密码修改成功' })
  @ApiBadRequestResponse({ description: '原密码不正确 / 新密码与原密码相同 / 入参校验失败' })
  changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser('id') currentUserId: number,
  ) {
    return this.authService.changePassword(currentUserId, dto);
  }

  /**
   * 注销账号（登录态，仅普通买家）。
   *
   * 不是物理删除：行保留、资料匿名化、deletedAt 打标，历史订单/售后仍可追溯。
   * 成功后前端必须清本地登录态并回登录页 —— 这个 token 从下一次请求起就失效了。
   */
  @Delete('account')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: '注销账号',
    description:
      '买家自助注销：停用账号、匿名化用户名与联系方式、清空购物车/收藏/关注/优惠券/地址，历史订单保留。注销后无法登录，已签发 token 立即失效。',
  })
  @ApiOkResponse({ description: '注销成功' })
  @ApiBadRequestResponse({ description: '商家/管理员账号不支持自助注销' })
  deleteAccount(@CurrentUser('id') currentUserId: number) {
    return this.authService.deleteAccount(currentUserId);
  }

  /**
   * 获取商家注册码（需认证）
   * 供管理后台在「用户管理」页展示商家注册码，再分发给商家用于商家端注册
   */
  @Get('merchant-register-code')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: '获取商家注册码',
    description:
      '返回服务端配置的商家端注册码（环境变量 MERCHANT_REGISTER_CODE），供后台分发给商家使用。enabled=false 表示未配置注册码，商家注册未开放。',
  })
  @ApiOkResponse({ description: '获取成功' })
  @ApiUnauthorizedResponse({ description: 'Token缺失或无效' })
  merchantRegisterCode(): { registerCode: string; enabled: boolean } {
    return this.authService.getMerchantRegisterCode();
  }

  /**
   * 我的商家码（商家自助，需认证）
   *
   * 与上面的「商家注册码」不是一回事：
   *  - 商家注册码：全局唯一、注册商家时**必填**的门槛码；
   *  - 商家码（本接口）：每家店一个，注册商家时**选填**，填了就成为该店的员工账号。
   */
  @Get('my-merchant-code')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: '获取本店商家码',
    description:
      '返回当前商家（员工账号则落到其所属店主）的商家码。generated=false 表示尚未生成，前端可调 POST 生成。仅商家账号可调用。',
  })
  @ApiOkResponse({ description: '获取成功' })
  getMyMerchantCode(@CurrentUser('id') userId: number) {
    return this.authService.getMyMerchantCode(userId);
  }

  /**
   * 生成 / 重新生成本店商家码（商家自助，需认证）
   */
  @Post('my-merchant-code')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: '生成商家码',
    description:
      '为当前商家生成一个新的商家码（已有则覆盖，旧码立即失效）。仅商家账号可调用。',
  })
  @ApiOkResponse({ description: '生成成功' })
  generateMyMerchantCode(@CurrentUser('id') userId: number) {
    return this.authService.generateMyMerchantCode(userId);
  }

  /**
   * 获取当前登录用户信息（需认证）
   */
  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: '获取当前用户信息' })
  @ApiOkResponse({ description: '获取成功', type: AuthUserVo })
  @ApiUnauthorizedResponse({ description: 'Token缺失或无效' })
  profile(@CurrentUser('id') userId: number): Promise<AuthUserVo> {
    return this.authService.profile(userId);
  }

  /**
   * 更新当前登录用户的个人信息（需认证）
   *
   * 与 `GET profile` 同路径、不同方法：读用 GET、改用 PATCH。
   * 商家端「设置 → 个人信息」用它保存名称 / 手机号 / 邮箱 / 地址。
   */
  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: '更新个人信息',
    description:
      '更新当前登录账号的名称（商家=店铺名）/ 手机号 / 邮箱 / 地址。字段选填：不传 = 保持原值，传空串 = 清空。改不了角色、归属商家、权限、启用状态与密码。',
  })
  @ApiOkResponse({ description: '更新成功，返回更新后的用户信息', type: AuthUserVo })
  @ApiBadRequestResponse({ description: '入参校验失败 / 邮箱已被占用' })
  @ApiUnauthorizedResponse({ description: 'Token缺失或无效' })
  updateProfile(
    @CurrentUser('id') userId: number,
    @Body() dto: UpdateProfileDto,
  ): Promise<AuthUserVo> {
    return this.authService.updateProfile(userId, dto);
  }
}
