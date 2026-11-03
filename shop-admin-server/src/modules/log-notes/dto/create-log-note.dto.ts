import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/**
 * 新增一条「日志说明」。
 *
 * ⚠ main.ts 的 ValidationPipe 开了 `whitelist: true`：
 *   这里没声明的字段会被**静默剔除**（不会报错，只是存不进去）。
 */
export class CreateLogNoteDto {
  @ApiPropertyOptional({
    description: '归属分组 key（对应前端 config 里的 group.key）',
    example: 'notes',
    default: 'notes',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  groupKey?: string;

  @ApiProperty({
    description: '标题',
    example: '本地调试时怎么临时提高日志级别',
  })
  @IsString()
  @IsNotEmpty({ message: '标题不能为空' })
  @MaxLength(40, { message: '标题不超过 40 个字' })
  name: string;

  @ApiProperty({
    description: '说明正文，支持 **粗体** 与 `代码`（前端负责转义后渲染）',
    example: '在 `main.ts` 里把 Logger 的级别调到 `debug` 即可。',
  })
  @IsString()
  @IsNotEmpty({ message: '说明内容不能为空' })
  @MaxLength(2000, { message: '说明内容不超过 2000 个字' })
  desc: string;
}
