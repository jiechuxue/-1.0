import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  IsPositive,
  IsIn,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class QueryProductDto {
  @ApiPropertyOptional({
    description: '关键词(模糊搜索商品名称)',
    example: 'iPhone',
  })
  @IsOptional()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({ description: '商家ID', example: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsNumber()
  @IsPositive()
  merchantId?: number;

  @ApiPropertyOptional({
    description: '商品状况',
    example: 'new',
    enum: ['new', 'used', 'refurbished'],
  })
  @IsOptional()
  @IsString()
  condition?: string;

  @ApiPropertyOptional({ description: '商品种类', example: '电子产品' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    description: '商品状态：on=上架, off=下架',
    example: 'on',
    enum: ['on', 'off'],
  })
  @IsOptional()
  @IsString()
  @IsIn(['on', 'off'])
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
