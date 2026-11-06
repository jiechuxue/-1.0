import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';

/** 申请单状态白名单：controller / service / 前端共用同一份口径 */
export const MERCHANT_APPLICATION_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;

/** 审核动作白名单 */
export const MERCHANT_APPLICATION_ACTIONS = ['approve', 'reject'] as const;

export class CreateMerchantApplicationDto {
  @ApiProperty({ description: '店铺名称', example: '星河数码专营店' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: '请填写店铺名称' })
  @MaxLength(50, { message: '店铺名称最多 50 个字' })
  shopName: string;

  @ApiPropertyOptional({
    description: '联系人姓名（只用于日常联系，不再作为实名）',
    example: '张三',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(20, { message: '联系人最多 20 个字' })
  contactName?: string;

  @ApiProperty({
    description: '统一社会信用代码（18 位，营业执照上的代码）',
    example: '91330106MA2B7XYZ1K',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  // 新客户端（Web）必填，老客户端（手机端）尚未收集时允许缺省
  @IsOptional()
  @IsString()
  @Matches(/^[0-9A-Z]{18}$/, {
    message: '统一社会信用代码为 18 位字母或数字',
  })
  creditCode?: string;

  @ApiProperty({
    description: '店铺地址（省市区 + 详细地址）',
    example: '浙江省杭州市西湖区文三路 90 号',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: '店铺地址最多 200 个字' })
  shopAddress?: string;

  @ApiProperty({
    description: '营业执照图片地址（上传后返回的完整 URL）',
    example: 'http://127.0.0.1:3000/uploads/license-01.jpg',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(500)
  businessLicense?: string;

  @ApiPropertyOptional({
    description: '身份证照片地址（上传后返回的完整 URL）',
    example: 'http://127.0.0.1:3000/uploads/idcard-01.jpg',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(500)
  idCardImage?: string;

  @ApiPropertyOptional({
    description: '人脸照片地址（本人自拍 / 手持身份证，上传后返回的完整 URL）',
    example: 'http://127.0.0.1:3000/uploads/face-01.jpg',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(500)
  faceImage?: string;

  @ApiProperty({ description: '联系电话（11 位手机号）', example: '13800138000' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/^1[3-9]\d{9}$/, { message: '请填写 11 位有效的手机号' })
  phone: string;

  @ApiProperty({ description: '主营类目', example: '手机数码' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: '请选择主营类目' })
  @MaxLength(50)
  category: string;

  @ApiPropertyOptional({ description: '店铺简介 / 经营说明（选填）' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: '店铺简介最多 200 个字' })
  intro?: string;

  /* ================= 品牌认证申请（选填） ================= */

  @ApiPropertyOptional({
    description:
      '品牌认证申请：品牌名称（选填）。填了就必须同时上传认证材料（brandAuthFile）',
    example: '星河',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: '品牌名称最多 100 个字' })
  brandName?: string;

  @ApiPropertyOptional({
    description: '品牌认证材料地址（图片或文档，上传后返回的完整 URL）',
    example: 'http://127.0.0.1:3000/uploads/brand-auth.pdf',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(500)
  brandAuthFile?: string;

  @ApiPropertyOptional({
    description: '品牌认证材料类型：image=图片 / document=文档',
    enum: ['image', 'document'],
    example: 'document',
  })
  @IsOptional()
  @IsIn(['image', 'document'], { message: '材料类型只能是 image 或 document' })
  brandAuthFileType?: string;
}
