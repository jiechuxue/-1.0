import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsEmail,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsUrl,
  IsDateString,
  MaxLength,
  MinLength,
  IsIn,
} from 'class-validator';

/**
 * 用户创建入参
 */
export class CreateUserDto {
  @ApiProperty({ description: '用户名', example: 'john_doe' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(32)
  username: string;

  @ApiProperty({ description: '密码', example: 'P@ssw0rd123' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(32)
  password: string;

  @ApiPropertyOptional({ description: '邮箱', example: 'john@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({
    description: '性别',
    example: 'male',
    enum: ['male', 'female'],
  })
  @IsOptional()
  @IsIn(['male', 'female'])
  gender?: string;

  @ApiPropertyOptional({
    description: '昵称；角色为商家时即「店铺名」（用户端展示用）',
    example: '张三',
    minLength: 2,
    maxLength: 20,
  })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: '昵称至少 2 个字符' })
  @MaxLength(20, { message: '昵称最多 20 个字符' })
  nickname?: string;

  @ApiPropertyOptional({ description: '手机号', example: '13800138000' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({
    description: '头像URL',
    example: 'https://example.com/avatar.jpg',
  })
  @IsOptional()
  @IsString()
  @IsUrl()
  @MaxLength(100)
  avatar?: string;

  @ApiPropertyOptional({
    description: '个人简介',
    example: '我是John，来自北京',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  bio?: string;

  @ApiPropertyOptional({
    description: '生日（ISO 日期，清空请传 null）',
    example: '1995-06-01',
  })
  @IsOptional()
  @IsDateString()
  birthday?: string;

  /**
   * 省份 / 城市。
   * ⚠ User 实体里本来就有 province / city 两列（原属微信字段组），但 DTO 里一直没声明，
   *   而 main.ts 的 ValidationPipe 开了 `whitelist: true` —— 未声明的字段会被**静默剔除**，
   *   所以「个人中心保存了省市」这件事在过去会表现为「接口 200 但什么都没存进去」。
   *   长度与实体对齐（均为 100）。
   *
   * ⚠ `@IsNotEmpty()` 是刻意加的：只写 `@IsString + @MaxLength` 时**空字符串是合法值**，
   *   会写进库变成 `''`，于是同一列里 NULL 与 '' 两种「空」并存
   *   （判断「有没有设置过所在地」时 `if (province)` 与 `if (province !== null)` 会得出不同结论）。
   *   加约束后语义收敛成：要么是有效省市，要么传 `null` 表示清空 —— 与 gender / nickname / email 一致。
   */
  @ApiPropertyOptional({ description: '省份（清空请传 null）', example: '广东省' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  province?: string;

  @ApiPropertyOptional({ description: '城市（清空请传 null）', example: '深圳市' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ description: '区县（清空请传 null）', example: '南山区' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  district?: string;

  @ApiPropertyOptional({
    description: '是否激活',
    example: true,
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    description: '角色',
    example: 'user',
    default: 'user',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  role?: string;

  @ApiPropertyOptional({ description: '积分', example: 0, default: 0 })
  @IsOptional()
  @IsNumber()
  points?: number;

  @ApiPropertyOptional({ description: '商家ID', example: 1 })
  @IsOptional()
  @IsNumber()
  merchantId?: number;
}
