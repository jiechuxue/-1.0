import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';

/** 评价展示状态：visible 正常 / hidden 已隐藏 */
export const REVIEW_VISIBILITY = ['visible', 'hidden'] as const;

/** 管理端处置动作：hide 隐藏 / restore 恢复 */
export const REVIEW_HANDLE_ACTIONS = ['hide', 'restore'] as const;

/**
 * 管理端评价列表筛选。
 *
 * 三个维度：
 *   keyword  商品名 / 评价内容 / 评价者昵称
 *   tier     档位：all / good / mid / bad（口径与公开接口一致，见 review-tiers.ts）
 *   status   visible / hidden，不传返回全部
 */
export class QueryAdminReviewDto {
  @ApiPropertyOptional({
    description: '关键词：商品名称 / 评价内容 / 评价者昵称',
    example: '手机',
  })
  // ⚠ @IsOptional() 不放过空串：前端清空输入框后发的是 ''，先归一化成 undefined
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({
    description: '评价档位：all 全部 / good 好评 / mid 中评 / bad 差评',
    enum: ['all', 'good', 'mid', 'bad'],
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  tier?: string;

  @ApiPropertyOptional({
    description: '展示状态：visible 正常 / hidden 已隐藏',
    enum: REVIEW_VISIBILITY,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @IsIn(REVIEW_VISIBILITY as unknown as string[], { message: '评价状态不支持' })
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

/**
 * 管理端处置评价：隐藏（违规内容）或恢复展示。
 *
 * remark 选填 —— 隐藏时写清原因便于留档，商家端会看到这条说明。
 */
export class HandleReviewDto {
  @ApiPropertyOptional({
    description: '处置动作：hide 隐藏 / restore 恢复',
    enum: REVIEW_HANDLE_ACTIONS,
    example: 'hide',
  })
  @IsOptional()
  @IsString()
  @IsIn(REVIEW_HANDLE_ACTIONS as unknown as string[], { message: '处置动作不支持' })
  action?: string;

  @ApiPropertyOptional({ description: '处置说明（会展示给商家）', example: '含违规广告内容' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: '处置说明最多 500 个字' })
  remark?: string;
}
