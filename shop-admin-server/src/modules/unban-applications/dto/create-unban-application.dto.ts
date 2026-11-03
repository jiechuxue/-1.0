import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';

/** 解禁申请状态白名单：controller / service / 前端共用同一份口径 */
export const UNBAN_APPLICATION_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;

/** 审核动作白名单 */
export const UNBAN_APPLICATION_ACTIONS = ['approve', 'reject'] as const;

/**
 * 已登录商家提交解禁申请（走 Token，不需要再输密码）。
 * 字段与「未登录提交」（ApplyUnbanApplicationDto）保持一致，只少一组账号密码。
 */
export class CreateUnbanApplicationDto {
  @ApiProperty({
    description: '申请说明：整改情况 / 申诉理由',
    example: '已下架违规商品并完成整改，申请解封。',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: '请填写申请说明' })
  @MaxLength(500, { message: '申请说明最多 500 个字' })
  reason: string;

  @ApiPropertyOptional({
    description: '联系电话（选填，不填则用账号本身的手机号）',
    example: '13800138000',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @Matches(/^1[3-9]\d{9}$/, { message: '请填写 11 位有效的手机号' })
  phone?: string;
}
