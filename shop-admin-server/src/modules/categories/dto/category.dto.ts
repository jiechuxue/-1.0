import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ description: '分类名（同级唯一）', example: '手机数码' })
  @IsString()
  @IsNotEmpty({ message: '分类名不能为空' })
  @MaxLength(50, { message: '分类名最多 50 个字符' })
  name: string;

  /** 不传 / 传 null = 新建一级分类；传 id = 在该一级下建二级 */
  @ApiPropertyOptional({ description: '父分类 id（不传表示一级分类）', example: 1 })
  @IsOptional()
  @IsInt({ message: '父分类 id 必须是整数' })
  parentId?: number | null;

  @ApiPropertyOptional({ description: '图标名（一级分类用，Element Plus 图标组件名）' })
  @IsOptional()
  @IsString()
  @MaxLength(40, { message: '图标名最多 40 个字符' })
  icon?: string | null;

  @ApiPropertyOptional({ description: '排序值，越小越前（不传排到最后）', example: 10 })
  @IsOptional()
  @IsInt({ message: '排序必须是整数' })
  @Min(0, { message: '排序不能是负数' })
  sort?: number;

  @ApiPropertyOptional({ description: '备注说明', example: '手机、平板、穿戴等数码产品' })
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: '备注最多 200 个字符' })
  description?: string | null;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ description: '分类名（同级唯一）', example: '手机数码' })
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: '分类名不能为空' })
  @MaxLength(50, { message: '分类名最多 50 个字符' })
  name?: string;

  @ApiPropertyOptional({ description: '父分类 id（null = 改为一级）' })
  @IsOptional()
  @IsInt({ message: '父分类 id 必须是整数' })
  parentId?: number | null;

  @ApiPropertyOptional({ description: '图标名（一级分类用）' })
  @IsOptional()
  @IsString()
  @MaxLength(40, { message: '图标名最多 40 个字符' })
  icon?: string | null;

  @ApiPropertyOptional({ description: '排序值，越小越前' })
  @IsOptional()
  @IsInt({ message: '排序必须是整数' })
  @Min(0, { message: '排序不能是负数' })
  sort?: number;

  @ApiPropertyOptional({ description: '是否启用' })
  @IsOptional()
  @IsBoolean({ message: 'enabled 必须是布尔值' })
  enabled?: boolean;

  @ApiPropertyOptional({ description: '备注说明' })
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: '备注最多 200 个字符' })
  description?: string | null;

  /**
   * 改名时是否把商品上挂着的旧名一起改掉（默认 true）。
   *
   * 关掉它只改字典 —— 商品上的文本还是旧名，等于「分类改了名，商品却掉队」，
   * 一般只在前端想手动分批迁移时才用。
   */
  @ApiPropertyOptional({
    description: '改名时同步更新商品上的分类名（默认 true）',
    example: true,
  })
  @IsOptional()
  @IsBoolean({ message: 'syncProducts 必须是布尔值' })
  syncProducts?: boolean;
}
