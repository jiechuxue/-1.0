import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsIn,
  IsInt,
  IsPositive,
  IsOptional,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

/** 举报状态白名单：controller / service / 前端共用同一份口径 */
export const PRODUCT_REPORT_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;

/** 审核动作白名单 */
export const PRODUCT_REPORT_ACTIONS = ['approve', 'reject'] as const;

/**
 * 举报类型白名单（中文短文案，直接落库展示）。
 * ⚠ 用户端商品详情页的 REPORT_REASONS 必须与这里保持一致（见 goods-detail/index.vue）。
 */
export const PRODUCT_REPORT_REASONS = [
  '虚假宣传/与描述不符',
  '假冒/侵权',
  '违禁品',
  '违法违规内容',
  '欺诈/诱导交易',
  '其他',
] as const;

export class CreateProductReportDto {
  @ApiProperty({ description: '被举报商品 id', example: 1 })
  @Transform(({ value }) => Number(value))
  @IsInt()
  @IsPositive({ message: '商品参数有误' })
  productId: number;

  @ApiProperty({
    description: '举报类型',
    enum: PRODUCT_REPORT_REASONS,
    example: '假冒/侵权',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: '请选择举报类型' })
  @IsIn(PRODUCT_REPORT_REASONS as unknown as string[], {
    message: '举报类型不合法',
  })
  reason: string;

  @ApiPropertyOptional({ description: '补充说明（选填，最多 500 字）' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: '补充说明最多 500 个字' })
  detail?: string;
}