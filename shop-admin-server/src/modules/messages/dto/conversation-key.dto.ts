import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

/** 定位一条会话的两个坐标（拉历史、标已读都用它） */
export class ConversationKeyDto {
  @ApiProperty({
    description: '商家ID。**0 是平台通知的哨兵值**（买家侧的官方广播会话），所以下限是 0 不是 1',
    example: 32,
  })
  @Type(() => Number)
  @IsInt({ message: 'merchantId 必须是整数' })
  // ⚠ 别改回 @Min(1)：平台通知的 merchantId=0，改成 1 会让「平台通知」页永远拉不到消息
  @Min(0, { message: 'merchantId 不合法' })
  merchantId: number;

  @ApiProperty({ description: '用户ID', example: 12 })
  @Type(() => Number)
  @IsInt({ message: 'userId 必须是整数' })
  @Min(1, { message: 'userId 不合法' })
  userId: number;
}

/** 商家端会话列表：只要 merchantId */
export class QueryConversationDto {
  @ApiProperty({ description: '商家ID', example: 32 })
  @Type(() => Number)
  @IsInt({ message: 'merchantId 必须是整数' })
  @Min(1, { message: 'merchantId 不合法' })
  merchantId: number;

  @ApiPropertyOptional({ description: '最多返回多少条会话', example: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit 必须是整数' })
  @Min(1, { message: 'limit 不合法' })
  limit?: number;
}
