import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, MinLength, MaxLength } from 'class-validator';

/**
 * 登录态修改密码：验证原密码后设置新密码。
 * 与 reset-password（管理员验证码通道，仅 role=user）互补 ——
 * 商家/店员账号没有找回通道，这是他们唯一的自助改密入口。
 */
export class ChangePasswordDto {
  @ApiProperty({ description: '原密码', example: 'oldPass123' })
  @IsString()
  @IsNotEmpty({ message: '请输入原密码' })
  oldPassword: string;

  @ApiProperty({ description: '新密码（6~32 位）', example: 'newPass123' })
  @IsString()
  @MinLength(6, { message: '新密码至少 6 位' })
  @MaxLength(32, { message: '新密码最多 32 位' })
  newPassword: string;
}
