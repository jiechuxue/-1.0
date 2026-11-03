import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';

/**
 * 店主编辑店员资料的入参。
 * 昵称 / 手机号都可选：只传要改的项。
 */
export class UpdateStaffProfileDto {
  @ApiPropertyOptional({ description: '店员昵称' })
  @IsOptional()
  @IsString({ message: '昵称必须是字符串' })
  @Length(1, 50, { message: '昵称长度需在 1-50 字符之间' })
  nickname?: string;

  @ApiPropertyOptional({ description: '店员手机号' })
  @IsOptional()
  @IsString({ message: '手机号必须是字符串' })
  @Length(0, 20, { message: '手机号过长' })
  phone?: string;
}