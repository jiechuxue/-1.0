import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { PRODUCT_REPORT_ACTIONS } from './create-product-report.dto';

export class ReviewProductReportDto {
  @ApiProperty({
    description: '审核动作：approve 举报成立 / reject 驳回（仅记录结论，不影响商品上架）',
    enum: PRODUCT_REPORT_ACTIONS,
    example: 'approve',
  })
  @IsString()
  @IsIn(PRODUCT_REPORT_ACTIONS as unknown as string[])
  action: string;

  @ApiPropertyOptional({
    description: '审核备注；驳回时必填（会展示给举报方/留档）',
    example: '已核实不构成违规，驳回',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: '审核备注最多 500 个字' })
  remark?: string;
}