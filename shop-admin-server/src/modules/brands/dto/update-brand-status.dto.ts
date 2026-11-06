import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateBrandStatusDto {
  /** 审核结论：approved=通过（进入可选字典），rejected=驳回 */
  @ApiProperty({ description: '审核结论', example: 'approved' })
  @IsIn(['approved', 'rejected'], {
    message: '审核结论只能是 approved 或 rejected',
  })
  status: string;

  /**
   * 驳回理由（选填）：品牌来自入驻申请时，该理由会写进入驻申请的审核意见，
   * 申请人能在「我的入驻申请」里直接看到。
   */
  @ApiPropertyOptional({ description: '驳回理由（品牌来自入驻申请时同步展示给申请人）' })
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: '驳回理由最多 500 字' })
  remark?: string;
}