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
 *  - clientType='merchant' → 注册为**店员账号**（必须填所属店铺的商家码）；店主账号不在本接口产生，
 *                            入驻申请通过后在商家端登录页凭注册码激活（见 /auth/merchant-setup）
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
      '商家码（clientType=merchant 时**必填**）。商家端注册页只创建店员账号：填入所属店铺的商家码后，注册出的账号即该店铺的员工（merchantId 指向店主）。店主账号由「入驻申请通过 + 商家端登录页激活」产生，不在注册页创建',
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
