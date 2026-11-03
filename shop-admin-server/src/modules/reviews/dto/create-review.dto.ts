import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsArray,
  IsInt,
  IsPositive,
  Min,
  Max,
} from 'class-validator';

export class CreateReviewDto {
  @ApiProperty({ description: '商品ID(products.id)', example: 1 })
  @IsInt()
  @IsPositive()
  productId: number;

  @ApiPropertyOptional({ description: '订单ID(可空,用于订单关联)', example: 10 })
  @IsOptional()
  @IsInt()
  @IsPositive()
  orderId?: number;

  @ApiPropertyOptional({ description: '商家用户ID', example: 2 })
  @IsOptional()
  @IsInt()
  @IsPositive()
  merchantId?: number;

  @ApiProperty({ description: '评分 1~5', example: 5, default: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @ApiPropertyOptional({ description: '评价内容', example: '质量很好,发货很快' })
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional({ description: '评价图片URL列表', type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  images?: string[];
}