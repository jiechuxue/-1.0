import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/** 订单状态枚举（与 Order 实体的 status 保持同步，改动请两边一起改） */
export const ORDER_STATUSES = [
  '待付款',
  '待发货',
  '待收货',
  '已完成',
  '已取消',
  '已退款',
  '待售后',
] as const;

/**
 * 变更订单状态。
 *
 * 除了 status 之外还带两个可选的物流字段：商家发货（→ 待收货）时顺手把
 * 「快递公司 + 运单号」写进订单，买家端才能查到物流。
 * 两个字段都是选填 —— 既有调用方（管理端「标记已发货」、商家批量操作）不传也不会 400。
 */
export class UpdateOrderStatusDto {
  @ApiProperty({ description: '目标状态', enum: ORDER_STATUSES, example: '待收货' })
  @IsString()
  @IsNotEmpty({ message: '请指定目标状态' })
  @IsIn(ORDER_STATUSES as unknown as string[], { message: '订单状态不支持' })
  status: string;

  @ApiPropertyOptional({
    description: '快递公司（转「待收货」时填写，会随发货一并保存）',
    example: '顺丰速运',
    maxLength: 50,
  })
  // 空串一律当没填：前端清空输入框发上来的是 ''
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '快递公司最多 50 个字符' })
  carrier?: string;

  @ApiPropertyOptional({
    description: '运单号（转「待收货」时填写）',
    example: 'SF1234567890123',
    maxLength: 60,
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(60, { message: '运单号最多 60 个字符' })
  trackingNo?: string;
}
