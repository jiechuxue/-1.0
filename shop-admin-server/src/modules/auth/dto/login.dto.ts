import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  MinLength,
  MaxLength,
  IsNotEmpty,
  IsEnum,
  IsOptional,
} from 'class-validator';
import { ClientType } from './client-type.enum';

/**
 * 账号密码登录入参
 */
export class LoginDto {
  /**
   * 这个字段既收「用户名」也收「邮箱」。
   *
   * ⚠ 上限必须按**邮箱**来（64），不能按用户名来（32）：
   *   `RegisterDto.email` 允许到 64 位，若这里卡 32，
   *   用长邮箱注册的用户能注册成功、却永远登不进来（会被 DTO 校验挡在 1001）。
   *   用户名的 3-32 位限制由注册/改资料时的 DTO 负责，登录侧不必再卡。
   */
  @ApiProperty({
    description: '用户名 / 邮箱',
    example: 'admin',
    minLength: 3,
    maxLength: 64,
  })
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(64)
  username: string;

  @ApiProperty({
    description: '登录密码',
    example: '123456',
    minLength: 6,
    maxLength: 32,
  })
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(32)
  password: string;

  @ApiPropertyOptional({
    description:
      '客户端类型：admin=管理后台端登录（仅后台管理员账号可登录）；merchant=商家端登录（仅商家账号可登录）；user=用户端登录（仅普通用户账号可登录）。默认 user',
    enum: ClientType,
    default: ClientType.USER,
    example: ClientType.USER,
  })
  @IsOptional()
  @IsEnum(ClientType)
  clientType?: ClientType = ClientType.USER;
}
