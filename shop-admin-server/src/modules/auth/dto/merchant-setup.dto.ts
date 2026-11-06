import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength, MaxLength } from 'class-validator';

/**
 * 入驻申请开通商家（商家端首次登录时提交）。
 *
 * 申请人用**原用户账号**在商家端登录，服务端识别到「已通过、码未核销」的入驻申请后，
 * 登录页会在密码框下方就地展开一个「商家注册码」输入框（不弹窗）。
 * 用户填码再点一次登录，前端把下面三个字段一起提交：
 *   - 申请人账号 / 密码：复用登录表单里的那份，用来再次确认是本人；
 *   - 注册码：审核通过时发放的专属码，与申请单上的 grantedCode 必须一致。
 *
 * 开通成功后：服务端**新建一个独立的商家账号**（用户名自动生成，密码沿用原账号密码），
 * 原用户账号保持 role='user' 可继续登录用户端；两账号通过 linkedUserId / linkedMerchantId
 * 双向绑定，注册码一次性核销。前端拿到登录态后直接进商家工作台。
 */
export class MerchantSetupDto {
  @ApiProperty({
    description: '提交入驻申请的用户账号（用户名或邮箱）',
    example: 'user01',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  applicantUsername: string;

  @ApiProperty({ description: '提交入驻申请的用户账号密码', example: '123456' })
  @IsString()
  @MinLength(6)
  @MaxLength(32)
  applicantPassword: string;

  @ApiProperty({
    description: '入驻申请审核通过后发放的专属注册码',
    example: 'MA20261106ABC123',
  })
  @IsString()
  @MaxLength(64)
  registerCode: string;
}
