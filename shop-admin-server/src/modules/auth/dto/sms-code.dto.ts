import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

/**
 * 发送短信验证码。
 *
 * 只收手机号：注册与登录共用这一个入口 ——
 * 手机号没注册过就在 `sms-login` 里自动建号（与《用户协议》里
 * 「未注册手机号验证后自动创建账号」的说法一致）。
 */
export class SmsCodeDto {
  @ApiProperty({ description: '11 位中国大陆手机号', example: '13800000000' })
  @IsString()
  @Matches(/^1[3-9]\d{9}$/, { message: '请输入正确的 11 位手机号' })
  phone: string;
}
