import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export const USER_COUPON_STATUS = ['usable', 'used', 'expired'] as const;

/**
 * 我的券列表筛选。
 * ⚠ `userId` 仅为**兼容老前端**保留（用户端 / uni-app 仍在传），服务端**一律忽略**，
 *   实际按 token 里的当前登录账号收口（见 CouponsService#mine）。
 *   若这里再要求「必传且与 token 一致」，改口径时就得同时动三端，容易漏。
 */
export class QueryUserCouponDto {
  @ApiPropertyOptional({ description: '已废弃：服务端按登录账号强制收口，传了也不生效' })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsNumber()
  @IsPositive()
  userId?: number;

  @ApiPropertyOptional({
    description: '状态：usable / used / expired，不传返回全部',
    enum: USER_COUPON_STATUS,
  })
  @IsOptional()
  @IsString()
  @IsIn(USER_COUPON_STATUS as unknown as string[], {
    message: '状态不支持',
  })
  status?: string;
}

/** 领取（`userId` 同 QueryUserCouponDto：兼容保留、服务端忽略） */
export class ClaimCouponDto {
  @ApiPropertyOptional({ description: '已废弃：服务端按登录账号强制收口，传了也不生效' })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  userId?: number;

  @ApiPropertyOptional({ description: '领取数量，默认 1', example: 1 })
  @IsOptional()
  @IsInt()
  @IsPositive()
  quantity?: number;
}

/** 兑换码（`userId` 同 QueryUserCouponDto：兼容保留、服务端忽略） */
export class RedeemCouponDto {
  @ApiPropertyOptional({ description: '已废弃：服务端按登录账号强制收口，传了也不生效' })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  userId?: number;

  @ApiProperty({ description: '兑换码', example: 'HE2026' })
  @IsString()
  @IsNotEmpty({ message: '请输入兑换码' })
  @MaxLength(30, { message: '兑换码最多 30 个字符' })
  code: string;
}

/** 下单时校验券的入参（供 OrdersService 调用） */
export class ValidateCouponDto {
  userId: number;
  userCouponId: number;
  /** 参与计算的商品金额（单价 × 数量） */
  goodsAmount: number;
  /** 商品类目，用于 scope = category 的券 */
  category?: string;
}

/** 券类型：与 coupon.entity 的 COUPON_TYPES 一致 */
const COUPON_TYPES = ['fixed', 'percent'] as const;
/** 适用范围：与 coupon.entity 的 COUPON_SCOPES 一致 */
const COUPON_SCOPES = ['all', 'category'] as const;
/** 券状态：上架 on / 下架 off */
const COUPON_STATUS = ['on', 'off'] as const;
/** 券归属：平台券 mall（merchantId 为 null）/ 商家券 shop（merchantId 非 null） */
const COUPON_ORIGINS = ['mall', 'shop'] as const;

/**
 * 商家新建优惠券。merchantId 由服务端按当前登录身份强制绑定，前端无需传。
 * value 语义跟随 type：fixed 存减额（如 20 = 减 20 元），percent 存折扣（如 8.5 = 8.5 折）。
 */
export class CreateCouponDto {
  @ApiProperty({ description: '券名', example: '新人立减券' })
  @IsString()
  @IsNotEmpty({ message: '请输入券名' })
  @MaxLength(100, { message: '券名最多 100 个字符' })
  title: string;

  @ApiProperty({ description: '券类型', enum: ['fixed', 'percent'], example: 'fixed' })
  @IsString()
  @IsIn(COUPON_TYPES as unknown as string[], { message: '券类型不支持' })
  type: string;

  @ApiProperty({ description: '面值：满减存金额、折扣存几折', example: 8.5 })
  @IsNumber()
  @IsPositive({ message: '面值需大于 0' })
  value: number;

  @ApiProperty({ description: '使用门槛（订单金额需达到）', example: 100 })
  @IsNumber()
  @Min(0)
  minAmount: number;

  @ApiProperty({ description: '适用范围', enum: ['all', 'category'], example: 'all' })
  @IsString()
  @IsIn(COUPON_SCOPES as unknown as string[], { message: '适用范围不支持' })
  scope: string;

  @ApiPropertyOptional({ description: 'scope=category 时指定的类目', example: '手机数码' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  category?: string;

  @ApiPropertyOptional({ description: '发放总量，0 表示不限量', example: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  totalCount?: number;

  @ApiPropertyOptional({ description: '每人限领张数', example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  perUserLimit?: number;

  @ApiPropertyOptional({ description: '兑换码（有值即可兑换领取）', example: 'VIP2026' })
  @IsOptional()
  @IsString()
  @MaxLength(30, { message: '兑换码最多 30 个字符' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  code?: string;

  @ApiPropertyOptional({ description: '生效时间（ISO），不传长期有效' })
  @IsOptional()
  @IsString()
  startAt?: string;

  @ApiPropertyOptional({ description: '失效时间（ISO）' })
  @IsOptional()
  @IsString()
  endAt?: string;

  @ApiPropertyOptional({ description: '备注', example: '仅限活动期间' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  remark?: string;

  /**
   * 是否「新客自动发放」券：true = 新用户注册成功时自动进他的券包，无需手动领取。
   *
   * ⚠ 只对**平台券**有效（商家建券时本字段不生效、商家端也不暴露此开关）——
   *   「给新顾客发券」是平台级的拉新动作。
   */
  @ApiPropertyOptional({
    description: '是否为新客自动发放券（仅平台券有效）',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  autoGrant?: boolean;
}

/** 商家更新券：全部可选（只在传了才改） */
export class UpdateCouponDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  title?: string;

  @ApiPropertyOptional({ enum: ['fixed', 'percent'] })
  @IsOptional()
  @IsString()
  @IsIn(COUPON_TYPES as unknown as string[], { message: '券类型不支持' })
  type?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @IsPositive({ message: '面值需大于 0' })
  value?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  minAmount?: number;

  @ApiPropertyOptional({ enum: ['all', 'category'] })
  @IsOptional()
  @IsString()
  @IsIn(COUPON_SCOPES as unknown as string[], { message: '适用范围不支持' })
  scope?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  totalCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  perUserLimit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  code?: string;

  /**
   * ⚠ 清空有效期要显式传 `null`：`@IsOptional()` 只放过 null / undefined，
   *   而 service 里 `undefined` = 「不修改」、`null` / `''` = 「清空」。
   *   前端原来「清空时间范围就干脆不传字段」→ 旧有效期永远删不掉。
   */
  @ApiPropertyOptional({ description: '生效时间（ISO）；传 null 或空串表示清空' })
  @IsOptional()
  @IsString()
  startAt?: string | null;

  @ApiPropertyOptional({ description: '失效时间（ISO）；传 null 或空串表示清空' })
  @IsOptional()
  @IsString()
  endAt?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  remark?: string;

  /**
   * 是否「新客自动发放」券（仅平台券有效）。
   *
   * ⚠ 改这个开关**不会**补发给已经注册过的老用户 —— 它只对开关打开之后
   *   新注册的用户生效（否则要给历史用户补发，得单独做一个补发功能）。
   */
  @ApiPropertyOptional({
    description: '是否为新客自动发放券（仅平台券有效）',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  autoGrant?: boolean;
}

/** 商家券列表筛选 */
export class QueryMerchantCouponDto {
  @ApiPropertyOptional({
    description: '状态：on / off，不传返回全部',
    enum: ['on', 'off'],
  })
  @IsOptional()
  // ⚠ 前端「全部」选项发的是 `status=`（空串），HTTP query 里空串既不是 undefined
  //   也不是合法枚举，不归一化就会被 @IsIn 拦成 1001「状态不支持」——
  //   表现是管理端/商家端券列表**首次进入和点重置时必失败**（同 users/after-sales 的写法）
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @IsIn(COUPON_STATUS as unknown as string[], { message: '状态不支持' })
  status?: string;

  @ApiPropertyOptional({ description: '券名模糊搜索' })
  @IsOptional()
  // 同理 `keyword=` 归一化，避免库里/前端出现纯空白关键词时匹配不到任何东西
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({ description: '页码', example: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string, 10) : 1))
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ description: '每页条数', example: 10 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string, 10) : 10))
  @IsInt()
  @Min(1)
  pageSize?: number;
}

/**
 * 管理端券列表筛选：在商家券筛选的基础上多一个「归属」维度。
 *
 * 管理端把「优惠券」拆成了「平台券 / 商家券」两个二级菜单，分别带
 * `origin=mall` / `origin=shop` 来收口列表。
 *
 * ⚠ 单独建类、而不是直接给 `QueryMerchantCouponDto` 加字段：后者同时被
 *   `GET /coupons/merchant/mine` 复用，而商家端没有「归属」这个概念（永远只有本店的券），
 *   加过去会在商家接口上多出一个永远不生效的参数，误导调用方。
 */
export class QueryAdminCouponDto extends QueryMerchantCouponDto {
  @ApiPropertyOptional({
    description: '券归属：mall=平台券，shop=商家券，不传返回全部',
    enum: COUPON_ORIGINS,
  })
  @IsOptional()
  // 同 status/keyword：菜单未指定归属时前端可能发空串，不归一化会被 @IsIn 拦成 1001
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @IsIn(COUPON_ORIGINS as unknown as string[], { message: '券归属不支持' })
  origin?: string;
}
