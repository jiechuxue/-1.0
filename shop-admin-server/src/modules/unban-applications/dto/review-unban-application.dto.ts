import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { UNBAN_APPLICATION_ACTIONS } from './create-unban-application.dto';

export class ReviewUnbanApplicationDto {
  @ApiProperty({
    description:
      '审核动作：approve 通过（**同时自动解封账号**并恢复封禁时下架的商品）/ reject 驳回',
    enum: UNBAN_APPLICATION_ACTIONS,
    example: 'approve',
  })
  @IsString()
  @IsIn(UNBAN_APPLICATION_ACTIONS as unknown as string[])
  action: string;

  @ApiPropertyOptional({
    description: '审核备注；驳回时必填（会展示给商家）',
    example: '整改材料不足，请补充后重新提交',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: '审核备注最多 200 个字' })
  remark?: string;
}
