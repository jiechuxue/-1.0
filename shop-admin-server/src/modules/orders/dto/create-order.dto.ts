import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsPositive,
  IsInt,
  IsArray,
  ValidateNested,
  Min,
  MaxLength,
  IsIn,
} from 'class-validator';

/**
 * 多商品结算里的一条明细（购物车勾选多件一起下单）。
 *
 * ⚠ 全局 ValidationPipe 开了 whitelist，没有校验装饰器的字段会被直接剥掉，
 *   所以这里的每个字段都必须带装饰器 —— 少一个，前端传的值就会静默消失
 *   （表现为「订单里商品名/编号全是空」）。
 * ⚠ 商品图不在这里传：一律由服务端按商品 id 查一次快照，
 *   避免客户端伪造一个不属于该商品的图写进订单凭证。
 */
export class OrderItemDto {
  @ApiProperty({ description: '商品ID（products.id 数字主键）', example: 1 })
  @IsNumber()
  @IsPositive()
  productId: number;

  @ApiPropertyOptional({
    description: '商品名称快照（省略时服务端按商品补齐）',
    example: '苹果手机 iPhone 15 Pro',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  productName?: string;

  @ApiPropertyOptional({ description: '商品编号快照', example: 'SP2026001' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  productNo?: string;

  @ApiPropertyOptional({ description: '所选品种名', example: '黑色 128G' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  specName?: string;

  @ApiProperty({ description: '该条明细的单品价', example: 5999.0 })
  @IsNumber()
  @Min(0)
  price: number;

  @ApiProperty({ description: '该条明细的数量', example: 1 })
  @IsInt()
  @Min(1)
  quantity: number;
}

export class CreateOrderDto {
  @ApiProperty({ description: '用户ID', example: 1 })
  @IsNumber()
  @IsPositive()
  userId: number;

  @ApiProperty({ description: '商家ID', example: 1 })
  @IsNumber()
  @IsPositive()
  merchantId: number;

  @ApiProperty({ description: '商品ID', example: 1 })
  @IsNumber()
  @IsPositive()
  productId: number;

  @ApiProperty({ description: '商品名称', example: '苹果手机 iPhone 15 Pro' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  productName: string;

  @ApiPropertyOptional({
    description: '商品编号（部分商品未设置商家编号，订单快照可留空/省略）',
    example: 'PROD-001',
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  productNo?: string;

  @ApiPropertyOptional({
    description: '所选品种名（无品种商品留空），随订单快照',
    example: '黑色 128G',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  specName?: string;

  @ApiProperty({ description: '商品单价', example: 5999.0 })
  @IsNumber()
  @Min(0)
  price: number;

  @ApiProperty({ description: '购买数量', example: 1 })
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiPropertyOptional({ description: '支付方式', example: 'wechat', enum: ['wechat', 'alipay', 'card', 'cash', 'member'] })
  @IsOptional()
  @IsString()
  @IsIn(['wechat', 'alipay', 'card', 'cash', 'member'])
  paymentMethod?: string;

  @ApiPropertyOptional({ description: '收货地址ID', example: 1 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  addressId?: number;

  @ApiPropertyOptional({ description: '订单备注', example: '尽快发货' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string;

  /**
   * 使用的优惠券（user_coupons.id）。
   * 可不传 —— 不传就是原价下单，和加优惠券之前的行为完全一致。
   * 传了则由 OrdersService 校验归属/门槛/有效期，并算出抵扣额。
   */
  @ApiPropertyOptional({ description: '使用的优惠券ID（user_coupons.id）', example: 1 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  couponId?: number;

  /**
   * 多商品明细（购物车勾选多件一起结算时传）。
   *
   * 不传就按上面的单商品字段下单 —— 行为与加多商品之前完全一致，
   * 老客户端 / 老接口调用方无需任何改动。
   * 传了则以 items 为准做库存校验与金额计算，上面的单件字段（productId/price/quantity）
   * 仍用于订单表兼容列（取第一条明细），保持商家端与统计的读取口径不变。
   */
  @ApiPropertyOptional({
    description: '多商品明细；不传则按单商品字段下单',
    type: [OrderItemDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items?: OrderItemDto[];

  @ApiPropertyOptional({
    description: '配送方式：express 快递配送 / pickup 门店自取',
    example: 'express',
    enum: ['express', 'pickup'],
  })
  @IsOptional()
  @IsString()
  @IsIn(['express', 'pickup'])
  deliveryType?: string;

  /* ===== 门店自取快照：仅 deliveryType=pickup 时有意义，由前端按店铺公开资料传 ===== */

  @ApiPropertyOptional({ description: '自提门店名（快照）', example: '鲜果直营店' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  storeName?: string;

  @ApiPropertyOptional({ description: '自提门店地址（快照）', example: '深圳市南山区科技园' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  storeAddress?: string;

  @ApiPropertyOptional({ description: '自提门店纬度', example: 22.532641 })
  @IsOptional()
  @IsNumber()
  storeLatitude?: number;

  @ApiPropertyOptional({ description: '自提门店经度', example: 113.936577 })
  @IsOptional()
  @IsNumber()
  storeLongitude?: number;

  /* ===== 发票：不传 / none 就是不开发票，与加发票之前的行为一致 ===== */

  @ApiPropertyOptional({
    description: '发票类型：none 不开发票 / personal 个人 / company 单位',
    example: 'personal',
    enum: ['none', 'personal', 'company'],
  })
  @IsOptional()
  @IsString()
  @IsIn(['none', 'personal', 'company'])
  invoiceType?: string;

  @ApiPropertyOptional({ description: '发票抬头', example: '张三' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  invoiceTitle?: string;

  @ApiPropertyOptional({ description: '纳税人识别号（单位抬头时填）', example: '91440300MA5xxxxx' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  invoiceTaxNo?: string;

  @ApiPropertyOptional({ description: '电子发票接收邮箱', example: 'zhangsan@example.com' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  invoiceEmail?: string;
}
