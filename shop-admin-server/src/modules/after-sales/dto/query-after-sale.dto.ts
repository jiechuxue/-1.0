import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  IsPositive,
  IsIn,
} from 'class-validator';
import { Transform } from 'class-transformer';

/** 售后类型 / 状态的白名单，controller、service、前端共用同一份口径 */
export const AFTER_SALE_TYPES = ['refund', 'return', 'exchange'] as const;
export const AFTER_SALE_STATUSES = [
  'pending',
  'processing',
  'completed',
  'rejected',
  'closed',
] as const;

export class QueryAfterSaleDto {
  @ApiPropertyOptional({
    description: '关键词：售后单号 / 订单号 / 买家名称',
    example: 'AS20261004',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({
    description: '售后类型',
    enum: AFTER_SALE_TYPES,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @IsIn(AFTER_SALE_TYPES as unknown as string[])
  type?: string;

  @ApiPropertyOptional({
    description: '售后状态',
    enum: AFTER_SALE_STATUSES,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @IsIn(AFTER_SALE_STATUSES as unknown as string[])
  status?: string;

  @ApiPropertyOptional({
    description: '订单状态（如「待售后」），按关联订单的状态收口售后记录',
    example: '待售后',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  orderStatus?: string;

  @ApiPropertyOptional({
    description: '商家ID（仅管理员可用，商家端由服务端强制绑定为本人）',
    example: 32,
  })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsNumber()
  @IsPositive()
  merchantId?: number;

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
