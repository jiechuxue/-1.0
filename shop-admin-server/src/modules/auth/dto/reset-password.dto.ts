import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  MinLength,
  Length,
} from 'class-validator';

/**
 * 找回密码：管理员发放的验证码 + 新密码。
 *
 * 「账号」既可以是用户名也可以是邮箱 —— 与 `LoginDto.username` 一致
 * （登录接口本来就用 `[{ username }, { email }]` 两个 where 查）。
 */
export class ResetPasswordDto {
  @ApiProperty({ description: '用户名或邮箱', example: 'zhangsan' })
  @IsString()
  @IsNotEmpty({ message: '请输入用户名或邮箱' })
  @MaxLength(100)
  account: string;

  @ApiProperty({
    description: '管理员在后台生成的一次性重置验证码（6 位数字）',
    example: '483920',
  })
  @IsString()
  @Length(6, 6, { message: '验证码为 6 位数字' })
  code: string;

  @ApiProperty({ description: '新密码', example: 'newPass123' })
  @IsString()
  @MinLength(6, { message: '密码至少 6 位' })
  @MaxLength(32, { message: '密码最多 32 位' })
  newPassword: string;
}
