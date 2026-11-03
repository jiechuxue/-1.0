import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsNumber, IsPositive } from 'class-validator';
import { Transform } from 'class-transformer';

export class QueryCartDto {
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
}
