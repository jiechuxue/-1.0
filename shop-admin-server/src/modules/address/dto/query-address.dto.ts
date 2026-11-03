import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsNumber, IsPositive, IsIn } from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * 地址查询入参
 */
export class QueryAddressDto {
  @ApiPropertyOptional({ description: '用户ID', example: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsNumber()
  @IsPositive()
  userId?: number;

  /**
   * 归属商家 id —— 商家端「店铺设置 → 地址簿」列表用它做隔离。
   * ⚠ 不传就是「不过滤归属」，所以这个字段只有服务端按当前登录账号回填过的
   *   商家路由才会带上 —— 客户端自己传也拿不到别人的地址簿。
   */
  @ApiPropertyOptional({ description: '归属商家ID', example: 32 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsNumber()
  @IsPositive()
  merchantId?: number;

  /**
   * 用途过滤：shipping 发货 / return 退货。
   * ⚠ 带 `@IsIn`：传了空串会被 1001 拒绝，前端要按「不传」而不是「传 ''」处理
   *   （本项目可选字段的统一口径）。
   */
  @ApiPropertyOptional({
    description: '用途过滤：shipping 发货 / return 退货',
    example: 'shipping',
  })
  @IsOptional()
  @IsString()
  @IsIn(['shipping', 'return'], { message: '用途只能是 shipping / return' })
  type?: string;

  @ApiPropertyOptional({
    description: '关键词(模糊搜索姓名/电话/详细地址)',
    example: '张三',
  })
  @IsOptional()
  @IsString()
  keyword?: string;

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
