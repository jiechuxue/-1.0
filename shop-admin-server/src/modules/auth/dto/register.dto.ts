import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  MinLength,
  MaxLength,
  IsOptional,
  IsEmail,
  IsEnum,
  Matches,
} from 'class-validator';
import { ClientType } from './client-type.enum';

/**
 * 账号注册入参
 *
 * 角色由服务端根据 clientType 强制设定，客户端不可直接指定 role：
 *  - clientType='admin'    → 注册为后台管理员账号（role=admin，仅管理后台端可注册/登录）
 *  - clientType='merchant' → 注册为商家账号（role=merchant，仅商家端可注册/登录）
 *  - clientType='user'     → 注册为普通用户账号（role=user，仅用户端可注册/登录）
 */
export class RegisterDto {
  @ApiProperty({ description: '用户名', example: 'author01' })
  @IsString()
  @MinLength(3)
  @MaxLength(32)
  username: string;

  @ApiProperty({ description: '密码', example: 'P@ssw0rd', minLength: 6 })
  @IsString()
  @MinLength(6)
  @MaxLength(32)
  password: string;

  @ApiPropertyOptional({ description: '邮箱', example: 'author@school.edu' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ description: '手机号（必填）', example: '13800138000' })
  @Matches(/^1[3-9]\d{9}$/, { message: '请输入正确的手机号' })
  phone: string;

  @ApiPropertyOptional({
    description:
      '商家注册码。仅 clientType=merchant（商家端注册）时必填，其他端无需提供。两种来源都认：① 全局注册码；② 入驻申请审核通过后发放的专属码 —— 用专属码注册时手机号**必须与申请时填写的一致**，注册出的账号即该申请的店主',
    example: 'MERA2026',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  registerCode?: string;

  @ApiPropertyOptional({
    description:
      '商家码（**选填**）。仅 clientType=merchant 时有效：填入某商家的商家码，注册出的账号就归属该商家、成为**员工账号**（merchantId 指向所属店主）；不填则为独立商家（自己开店，即店主）。注意：用「入驻申请专属注册码」开店时**不能**填这一栏。与必填的 registerCode 是两个不同的码',
    example: '8F3K2M9Q',
  })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  merchantCode?: string;

  @ApiPropertyOptional({
    description:
      '客户端类型：admin=管理后台端注册（产生后台管理员账号）；merchant=商家端注册（产生商家账号）；user=用户端注册（产生普通用户账号）。默认 user',
    enum: ClientType,
    default: ClientType.USER,
    example: ClientType.USER,
  })
  @IsOptional()
  @IsEnum(ClientType)
  clientType?: ClientType = ClientType.USER;
}
