import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  IsPositive,
  IsIn,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { PRODUCT_REPORT_STATUSES } from './create-product-report.dto';

export class QueryProductReportDto {
  @ApiPropertyOptional({
    description: '关键词：商品名称 / 举报人 / 举报类型',
    example: '手机',
  })
  // ⚠ @IsOptional() 不放过空串：前端把输入框清空后发过来的是 ''，
  //   必须先 @Transform 成 undefined，否则 @IsIn 之类的校验会拿空串去比
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({
    description: '举报状态',
    enum: PRODUCT_REPORT_STATUSES,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @IsIn(PRODUCT_REPORT_STATUSES as unknown as string[])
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