import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

/** 更新菜单（编辑属性；或只传其中几项做局部更新） */
export class UpdateMenuDto {
  @ApiPropertyOptional({ description: '菜单显示名', example: '用户管理' })
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: '菜单名最多 100 个字符' })
  label?: string;

  @ApiPropertyOptional({
    description: '图标名（字符串，前端映射成图标组件）',
    example: 'user',
  })
  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '图标名最多 50 个字符' })
  icon?: string;

  @ApiPropertyOptional({ description: '父级菜单 id（分组可改挂到别的分组，顶层可传 null/0）' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  parentId?: number;

  @ApiPropertyOptional({ description: '同级排序（小在前）', example: 1 })
  @IsOptional()
  @IsInt()
  sort?: number;

  @ApiPropertyOptional({ description: '是否在侧边栏显示' })
  @IsOptional()
  @IsBoolean()
  visible?: boolean;
}