import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * 管理端 · 平台客服会话（消息中心）
 * ---------------------------------------------------------------------------
 * 管理员在「消息中心 → 客服会话」里接替 AI 手动回复买家，或把某位买家的
 * 未读标成已读（侧边栏「消息中心」红点据此递减）。
 */
export class AdminReplyDto {
  @ApiProperty({ description: '买家用户ID', example: 12 })
  @Type(() => Number)
  @IsInt({ message: 'userId 必须是整数' })
  @Min(1, { message: 'userId 不合法' })
  userId: number;

  @ApiProperty({ description: '回复内容', example: '您好，我为您核实一下这个订单。' })
  @IsString({ message: '回复内容必须是字符串' })
  @IsNotEmpty({ message: '回复内容不能为空' })
  @MaxLength(1000, { message: '单条回复最多 1000 字' })
  content: string;
}

export class AdminReadDto {
  @ApiProperty({ description: '买家用户ID', example: 12 })
  @Type(() => Number)
  @IsInt({ message: 'userId 必须是整数' })
  @Min(1, { message: 'userId 不合法' })
  userId: number;
}

/**
 * 管理端 · 客服会话详情（消息中心 → 客服会话）
 * 拉某位买家与平台客服的会话，服务端按「转人工」切成两段返回：
 * list = 转人工之后（聊天框）、aiList = 转人工之前（AI 对话弹窗）。
 */
export class AdminHistoryQueryDto {
  @ApiProperty({ description: '买家用户ID', example: 12 })
  @Type(() => Number)
  @IsInt({ message: 'userId 必须是整数' })
  @Min(1, { message: 'userId 不合法' })
  userId: number;
}