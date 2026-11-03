import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** 广播对象：buyers=普通用户，merchants=商家/店员，all=全部非管理员账号 */
export const BROADCAST_TARGETS = ['buyers', 'merchants', 'all'] as const;
export type BroadcastTarget = (typeof BROADCAST_TARGETS)[number];

/**
 * 平台通知（管理端发送）
 * ---------------------------------------------------------------------------
 * content 是要广播的内容；target 决定投递给哪些 role 的账号（见
 * messages.service 的 BROADCAST_TARGET_ROLES 映射）。
 */
export class BroadcastDto {
  @ApiPropertyOptional({
    description: '通知标题（选填），例如「订单已发货」「系统维护通知」',
    example: '系统维护通知',
  })
  @IsOptional()
  @IsString({ message: '通知标题必须是字符串' })
  @MaxLength(100, { message: '通知标题最多 100 个字' })
  title?: string;

  @ApiProperty({ description: '通知内容', example: '系统升级通知：今晚 23 点维护' })
  @IsString({ message: '通知内容必须是字符串' })
  // ⚠ 空字符串会被这里拦下（本项目踩过「@IsOptional 不放过空串」的坑，故不加）
  @IsNotEmpty({ message: '通知内容不能为空' })
  @MaxLength(1000, { message: '单条通知最多 1000 字' })
  content: string;

  @ApiProperty({
    description: '发送对象：buyers(普通用户) / merchants(商家) / all(全部账号)',
    example: 'all',
  })
  @IsIn(BROADCAST_TARGETS as unknown as string[], {
    message: '发送对象不合法',
  })
  target: string;
}