import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  IsPositive,
  IsIn,
  IsBoolean,
} from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * 用户查询入参
 */
export class QueryUserDto {
  @ApiPropertyOptional({
    description: '关键词(模糊搜索用户名/昵称)',
    example: 'john',
  })
  @IsOptional()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({
    description: '账号状态：active=正常 / banned=已封禁（不传则不按状态筛选）',
    example: 'banned',
    enum: ['active', 'banned'],
  })
  @IsOptional()
  // HTTP query 没有「不传」以外的空值概念，`status=` 会解析成空串 ——
  // 空串既不等于 undefined 也不是合法枚举，不归一化就会被 @IsIn 拦成 1001
  @Transform(({ value }) => (value === '' || value === null ? undefined : value))
  @IsIn(['active', 'banned'], { message: '状态只能是 active 或 banned' })
  status?: string;

  @ApiPropertyOptional({ description: '角色', example: 'user' })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional({ description: '商家ID', example: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsNumber()
  @IsPositive()
  merchantId?: number;

  @ApiPropertyOptional({
    description: '商家细分：true=店主（merchantId 为空）/ false=店员（merchantId 非空）。只对商家列表有意义',
    example: true,
    enum: [true, false],
  })
  @IsOptional()
  // HTTP query 没有布尔类型，`?isOwner=true` 进来是字符串，统一转成真正的 boolean；
  // 未传 / 空串一律收敛成 undefined（不筛），与 status 的处理保持同一套写法
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return undefined;
  })
  @IsBoolean({ message: 'isOwner 只能是 true 或 false' })
  isOwner?: boolean;

  @ApiPropertyOptional({ description: '当前页码', example: 1, default: 1 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value as string) || 1)
  @IsNumber()
  @IsPositive()
  page?: number;

  @ApiPropertyOptional({ description: '每页数量', example: 10, default: 10 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value as string) || 10)
  @IsNumber()
  @IsPositive()
  pageSize?: number;
}
