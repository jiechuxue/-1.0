import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { MERCHANT_APPLICATION_ACTIONS } from './create-merchant-application.dto';

export class ReviewMerchantApplicationDto {
  @ApiProperty({
    description: '审核动作：approve 通过（生成专属商家注册码）/ reject 驳回',
    enum: MERCHANT_APPLICATION_ACTIONS,
    example: 'approve',
  })
  @IsString()
  @IsIn(MERCHANT_APPLICATION_ACTIONS as unknown as string[])
  action: string;

  @ApiPropertyOptional({
    description: '审核备注；驳回时必填（会展示给申请人）',
    example: '资料不全，请补充后重新提交',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: '审核备注最多 200 个字' })
  remark?: string;
}
