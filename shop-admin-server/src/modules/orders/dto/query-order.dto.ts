import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsNumber, IsPositive, IsIn } from 'class-validator';
import { Transform } from 'class-transformer';

export class QueryOrderDto {
  @ApiPropertyOptional({ description: '订单号', example: 'ORD20240101001' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value))
  @IsOptional()
  @IsString()
  orderNo?: string;

  @ApiPropertyOptional({ description: '用户ID', example: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsNumber()
  @IsPositive()
  userId?: number;

  @ApiPropertyOptional({ description: '商家ID', example: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsNumber()
  @IsPositive()
  merchantId?: number;

  @ApiPropertyOptional({ description: '商品ID', example: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsNumber()
  @IsPositive()
  productId?: number;

  @ApiPropertyOptional({
    description: '订单状态',
    example: '待付款',
    enum: ['待付款', '待发货', '待收货', '已完成', '已取消', '已退款', '待售后'],
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value))
  @IsOptional()
  @IsString()
  @IsIn(['待付款', '待发货', '待收货', '已完成', '已取消', '已退款', '待售后'])
  status?: string;

  @ApiPropertyOptional({ description: '当前页码', example: 1, default: 1 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value as string) || 1)
  @IsNumber()
  @IsPositive()
  page?: number;

  @ApiPropertyOptional({ description: '每页数量', example: 10, default: 10 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value as string) || 10)
  @IsNumber()
  @IsPositive()
  pageSize?: number;
}
