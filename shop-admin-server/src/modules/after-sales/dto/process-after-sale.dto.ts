import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * 商家处理售后单。
 *
 * 四个动作各自对应一条状态流转（真正的合法性由 AfterSalesService.transition 判定）：
 *   approve 同意 —— 仅退款直接完成；退货退款/换货进入「处理中」（等买家寄回）
 *   reject  拒绝 —— 必填理由，进终态「已拒绝」
 *   finish  完成 —— 仅「处理中」可用：确认收到退货 / 换货已寄出
 *   close   关闭 —— 买家撤销或重复申请时，商家主动关掉
 */
export const AFTER_SALE_ACTIONS = [
  'approve',
  'reject',
  'finish',
  'close',
] as const;

export class ProcessAfterSaleDto {
  @ApiProperty({ description: '处理动作', enum: AFTER_SALE_ACTIONS })
  @IsIn(AFTER_SALE_ACTIONS as unknown as string[], {
    message: '不支持的处理动作',
  })
  action: string;

  @ApiPropertyOptional({
    description: '处理意见 / 拒绝理由（拒绝时必填，其余可选）',
    example: '已收到退回商品，退款将在 1-3 个工作日到账',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: '处理意见最多 500 个字' })
  reply?: string;
}
