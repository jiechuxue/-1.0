import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  IsPositive,
  IsIn,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { MERCHANT_APPLICATION_STATUSES } from './create-merchant-application.dto';

export class QueryMerchantApplicationDto {
  @ApiPropertyOptional({
    description: '关键词：申请单号 / 店铺名称 / 联系人 / 联系电话 / 申请人',
    example: '星河',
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
    description: '申请状态',
    enum: MERCHANT_APPLICATION_STATUSES,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @IsIn(MERCHANT_APPLICATION_STATUSES as unknown as string[])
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
