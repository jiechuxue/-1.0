import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';

/** 手机号 + 短信验证码登录（手机号未注册则自动创建账号） */
export class SmsLoginDto {
  @ApiProperty({ description: '11 位中国大陆手机号', example: '13800000000' })
  @IsString()
  @Matches(/^1[3-9]\d{9}$/, { message: '请输入正确的 11 位手机号' })
  phone: string;

  @ApiProperty({ description: '短信验证码（6 位数字）', example: '483920' })
  @IsString()
  @Length(6, 6, { message: '验证码为 6 位数字' })
  code: string;
}
