import { PartialType } from '@nestjs/mapped-types';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsIn } from 'class-validator';
import { CreateOrderDto } from './create-order.dto';

export class UpdateOrderDto extends PartialType(CreateOrderDto) {
  @ApiPropertyOptional({
    description: '订单状态',
    example: '待付款',
    enum: ['待付款', '待发货', '待收货', '已完成', '已取消', '已退款', '待售后'],
  })
  @IsOptional()
  @IsString()
  @IsIn(['待付款', '待发货', '待收货', '已完成', '已取消', '已退款', '待售后'])
  status?: string;
}
