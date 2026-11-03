import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { CouponsService } from './coupons.service';
import {
  ClaimCouponDto,
  CreateCouponDto,
  QueryAdminCouponDto,
  QueryMerchantCouponDto,
  QueryUserCouponDto,
  RedeemCouponDto,
  UpdateCouponDto,
} from './dto/coupon.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('Coupons')
@Controller('coupons')
export class CouponsController {
  constructor(private readonly couponsService: CouponsService) {}

  /**
   * 可领取的券。
   * ⚠ **不能**用 JwtAuthGuard：买家没登录也该能看见有哪些券。
   *   用 OptionalJwtAuthGuard —— 带了 token 就按**登录身份**过滤掉「已领满」的券
   *   （领完的券不该继续挂在领券中心），游客则原样返回全量。
   * ⚠ `userId` 仍兼容 query 传参（uni-app 端一直这么传），但**token 优先**：
   *   有登录态就以 token 为准，query 只在没 token 时兜底，避免前端传错人。
   */
  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  @ApiOperation({ summary: '可领取的优惠券列表' })
  listAvailable(
    @CurrentUser('id') currentUserId: number | undefined,
    @Query('userId') legacyUserId?: string,
  ) {
    const userId = currentUserId ?? (legacyUserId ? +legacyUserId : undefined);
    return this.couponsService.listAvailable(userId);
  }

  /**
   * ⚠ 「mine」「redeem」必须声明在 `@Get(':id')` 之前 ——
   * 虽然这里没有 `:id` 路由，但保持和项目其它模块一致的防御性写法，
   * 免得日后有人加 `@Get(':id')` 时把这两个吃掉。
   *
   * ⚠ 这三个买家侧接口的 `userId` **一律取登录态**，不接受 body/query 传值：
   *   以前信任客户端传的 userId，任意登录账号都能读别人的券包、替别人领券。
   *   老前端仍会传，但传了也不生效（DTO 里降级为可选，避免三端同时改口径）。
   */
  @UseGuards(JwtAuthGuard)
  @Get('mine')
  @ApiOperation({
    summary: '我的优惠券',
    description: '按当前登录账号返回券列表与可用/已用/过期三个计数',
  })
  mine(@Query() query: QueryUserCouponDto, @CurrentUser('id') userId: number) {
    return this.couponsService.mine(query, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('redeem')
  @ApiOperation({ summary: '兑换码兑换优惠券' })
  redeem(@Body() dto: RedeemCouponDto, @CurrentUser('id') userId: number) {
    return this.couponsService.redeem(dto, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/claim')
  @ApiOperation({ summary: '领取优惠券' })
  claim(
    @Param('id') id: string,
    @Body() dto: ClaimCouponDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.couponsService.claim(+id, dto, userId);
  }

  /* ==================== 商家自助发券（作用域由服务端收口到当前店铺） ==================== */

  /** ⚠ 这些「merchant/*」不能声明在「:id」之后；当前没有 @Get(':id')，但保持防御性顺序 */

  @UseGuards(JwtAuthGuard)
  @Get('merchant/mine')
  @ApiOperation({
    summary: '商家自有优惠券列表',
    description: '返回本店发放的券（店主=全店，店员归到所属店），支持状态/关键词筛选',
  })
  merchantList(@Query() query: QueryMerchantCouponDto, @CurrentUser('id') userId: number) {
    return this.couponsService.merchantList(query, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('merchant')
  @ApiOperation({
    summary: '商家新建优惠券',
    description: '新建一张本店发放的券，merchantId 由服务端绑定为当前登录商家',
  })
  merchantCreate(@Body() dto: CreateCouponDto, @CurrentUser('id') userId: number) {
    return this.couponsService.merchantCreate(dto, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('merchant/:id/status')
  @ApiOperation({
    summary: '商家上架/下架券',
    description: 'status 取 on=上架 / off=下架（商家隔离：仅可操作本店券）',
  })
  merchantChangeStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @CurrentUser('id') userId: number,
  ) {
    return this.couponsService.merchantChangeStatus(+id, status, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('merchant/:id')
  @ApiOperation({
    summary: '商家更新券',
    description: '更新本店券的基础字段（商家隔离：仅可更新本店券）',
  })
  merchantUpdate(
    @Param('id') id: string,
    @Body() dto: UpdateCouponDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.couponsService.merchantUpdate(+id, dto, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('merchant/:id')
  @ApiOperation({
    summary: '商家删除券',
    description: '删除本店未被领取的券（已领取的券需先下架，不能硬删）',
  })
  merchantRemove(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.couponsService.merchantRemove(+id, userId);
  }

  /* ==================== 平台商城券（管理端，需管理员角色） ==================== */

  @UseGuards(JwtAuthGuard)
  @Get('admin/list')
  @ApiOperation({
    summary: '管理端全部优惠券',
    description:
      '返回全量券（平台券 + 商家券，商家券附店铺名），仅管理员可访问。' +
      '支持 origin=mall/shop 按归属收口（对应管理端「平台券 / 商家券」两个二级菜单）',
  })
  adminList(@Query() query: QueryAdminCouponDto, @CurrentUser('id') userId: number) {
    return this.couponsService.adminList(query, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('admin')
  @ApiOperation({
    summary: '发布平台（商城）优惠券',
    description: '发一张面向全商城的券（merchantId 恒为 null），仅管理员可访问',
  })
  adminCreate(@Body() dto: CreateCouponDto, @CurrentUser('id') userId: number) {
    return this.couponsService.adminCreate(dto, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('admin/:id/status')
  @ApiOperation({
    summary: '管理端上/下架券',
    description: 'status 取 on=上架 / off=下架，仅管理员可访问',
  })
  adminChangeStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @CurrentUser('id') userId: number,
  ) {
    return this.couponsService.adminChangeStatus(+id, status, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('admin/:id')
  @ApiOperation({
    summary: '管理端更新券',
    description: '更新任意券的基础字段，仅管理员可访问',
  })
  adminUpdate(
    @Param('id') id: string,
    @Body() dto: UpdateCouponDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.couponsService.adminUpdate(+id, dto, userId);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('admin/:id')
  @ApiOperation({
    summary: '管理端删除券',
    description: '删除未被领取的券（已领取的需先下架），仅管理员可访问',
  })
  adminRemove(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.couponsService.adminRemove(+id, userId);
  }
}
