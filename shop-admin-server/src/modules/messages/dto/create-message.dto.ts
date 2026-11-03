import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * 发送消息
 * ---------------------------------------------------------------------------
 * 只传「内容 + 对方是谁」：
 *   - 用户端发送 → 给 merchantId（userId 由登录态决定，不用传）
 *   - 商家端回复 → 给 userId（merchantId 就是商家自己的账号 id）
 * 发送方角色一律由服务端按账号 role 判定，客户端传什么都不采纳。
 */
export class CreateMessageDto {
  @ApiPropertyOptional({ description: '商家ID（用户端发送时必填）', example: 32 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'merchantId 必须是整数' })
  @Min(1, { message: 'merchantId 不合法' })
  merchantId?: number;

  @ApiPropertyOptional({ description: '用户ID（商家端回复时必填）', example: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'userId 必须是整数' })
  @Min(1, { message: 'userId 不合法' })
  userId?: number;

  @ApiPropertyOptional({
    description: '消息标题（选填）。平台公告类是「标题 + 正文」两段，普通聊天不填',
    example: '订单已发货',
  })
  @IsOptional()
  @IsString({ message: '标题必须是字符串' })
  @MaxLength(100, { message: '标题最多 100 个字' })
  title?: string;

  @ApiProperty({ description: '消息内容', example: '这个商品还有货吗？' })
  @IsString({ message: '消息内容必须是字符串' })
  // ⚠ 空字符串会被这里拦下（本项目踩过「@IsOptional 不放过空串」的坑，
  //   所以内容字段不加 @IsOptional）
  @IsNotEmpty({ message: '消息内容不能为空' })
  @MaxLength(1000, { message: '单条消息最多 1000 字' })
  content: string;
}
