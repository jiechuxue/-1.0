import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class UpdateBrandStatusDto {
  /** 审核结论：approved=通过（进入可选字典），rejected=驳回 */
  @ApiProperty({ description: '审核结论', example: 'approved' })
  @IsIn(['approved', 'rejected'], {
    message: '审核结论只能是 approved 或 rejected',
  })
  status: string;
}