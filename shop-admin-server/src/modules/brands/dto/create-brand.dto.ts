import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateBrandDto {
  /** 品牌名（全局唯一，跨商家共享字典） */
  @ApiProperty({ description: '品牌名', example: '小米' })
  @IsString()
  @IsNotEmpty({ message: '品牌名不能为空' })
  @MaxLength(100, { message: '品牌名最多 100 个字符' })
  name: string;

  /**
   * 品牌授权书图片地址（选填，部分平台要求提供）。
   * 先传 /products/upload/image 拿到相对 URL 再放这里。
   */
  @ApiPropertyOptional({
    description: '品牌授权图地址（选填，先 /products/upload/image 拿 URL）',
    example: '/uploads/1783402082752-88888888.jpg',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: '授权图地址最多 500 个字符' })
  authImage?: string;
}