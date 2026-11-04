import { ApiProperty } from '@nestjs/swagger';
import { IsArray, ArrayNotEmpty, IsInt } from 'class-validator';

/** 批量重排：按数组顺序依次把 sort 赋为 0..n-1 */
export class ReorderMenusDto {
  @ApiProperty({
    description: '菜单 id 数组（按目标顺序），一次可传同一父级下的几个兄弟',
    example: [1, 2, 3],
  })
  @IsArray()
  @ArrayNotEmpty({ message: '排序清单不能为空' })
  @IsInt({ each: true, message: '菜单 id 必须为整数' })
  ids: number[];
}