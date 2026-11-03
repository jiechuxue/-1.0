import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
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
    description: '联系人姓名（与实名同义；前端「联系人」一项走 realName 字段，缺省时服务端用实名顶上）',
    example: '张三',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(20, { message: '联系人最多 20 个字' })
  contactName?: string;

  @ApiPropertyOptional({
    description: '实名（开店主体本人；前端不再单独收集，不传时服务端用联系人顶上）',
    example: '张三',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString({ message: '请填写实名' })
  @MinLength(2, { message: '实名至少 2 个字' })
  @MaxLength(20, { message: '实名最多 20 个字' })
  @Matches(/^[\u4e00-\u9fa5a-zA-Z·\s]+$/, {
    message: '实名请填写中文或英文真实姓名',
  })
  realName?: string;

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
}
