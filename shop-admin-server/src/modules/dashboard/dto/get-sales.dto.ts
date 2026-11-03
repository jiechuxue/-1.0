import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsNumber, IsPositive } from 'class-validator';
import { Transform } from 'class-transformer';

export class GetSalesDto {
  @ApiPropertyOptional({
    description: '统计近 N 天（含今天），默认 7，上限 365',
    example: 7,
    default: 7,
  })
  @IsOptional()
  @Transform(({ value }) => parseInt(value as string))
  @IsNumber()
  @IsPositive()
  days?: number;
}