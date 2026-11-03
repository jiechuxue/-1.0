import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

/** 店主停用 / 启用店员的入参：isActive=true 启用，false 停用 */
export class SetStaffActiveDto {
  @ApiProperty({ description: 'true=启用，false=停用' })
  @IsBoolean({ message: 'isActive 必须是布尔值' })
  isActive: boolean;
}