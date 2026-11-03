import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsPositive,
  IsInt,
  Min,
  MaxLength,
} from 'class-validator';

export class CreateCartDto {
  /**
   * ⚠ 已废弃：服务端按登录账号强制收口，传了也不生效（见 cart.controller.ts）。
   * 降级为可选，避免旧客户端因为少传这个字段被 400。
   */
  @ApiPropertyOptional({ description: '已废弃：服务端按登录账号强制收口', example: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsNumber()
  @IsPositive()
  userId?: number;

  @ApiProperty({ description: '商品ID', example: 1 })
  @IsNumber()
  @IsPositive()
  productId: number;

  @ApiProperty({ description: '商家ID', example: 1 })
  @IsNumber()
  @IsPositive()
  merchantId: number;

  @ApiProperty({ description: '商品名称', example: '苹果手机 iPhone 15 Pro' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  productName: string;

  @ApiProperty({ description: '商品编号', example: 'PROD-001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  productNo: string;

  @ApiPropertyOptional({
    description: '所选品种名（无品种商品留空），用于区分同商品不同品种',
    example: '黑色 128G',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  specName?: string;

  @ApiProperty({ description: '商品单价', example: 5999.0 })
  @IsNumber()
  @Min(0)
  price: number;

  @ApiPropertyOptional({ description: '购买数量', example: 1, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;

  @ApiPropertyOptional({ description: '商品图片', example: '/uploads/2024/01/01/abc.jpg' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  image?: string;

  @ApiPropertyOptional({ description: '商品库存', example: 100, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;
}
