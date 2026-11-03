import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  IsIn,
  IsArray,
  ArrayMaxSize,
} from 'class-validator';
import { AFTER_SALE_TYPES } from '../../after-sales/dto/query-after-sale.dto';

/**
 * 申请售后。
 *
 * `reason` 刻意**不做 @IsIn 枚举**：用户端给的是几个固定原因，但也允许自行填写
 * （买家的情形永远比预设多一条）。所以这里只卡长度，语义完整性交给商家看内容判断。
 * 真正的归属与状态校验在 OrdersService.applyAfterSale 里做。
 *
 * `type` 相反，必须是三个白名单值之一：它决定商家端的处理路径
 * （仅退款点头即完成；退货退款/换货要先等买家寄回），不能由前端随便编。
 */
export class AfterSaleDto {
  @ApiProperty({
    description: '售后原因（固定选项或自定义填写）',
    example: '商品破损或有瑕疵',
    maxLength: 50,
  })
  @IsString()
  @IsNotEmpty({ message: '请选择或填写售后原因' })
  @MaxLength(50, { message: '售后原因最多 50 个字' })
  reason: string;

  @ApiPropertyOptional({
    description: '问题补充说明（可选）',
    example: '外包装完好，但机身左上角有明显凹痕',
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: '补充说明最多 200 个字' })
  detail?: string;

  @ApiPropertyOptional({
    description: '售后类型：refund 仅退款 / return 退货退款 / exchange 换货',
    enum: AFTER_SALE_TYPES,
    default: 'refund',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @IsIn(AFTER_SALE_TYPES as unknown as string[], {
    message: '售后类型不支持',
  })
  type?: string;

  @ApiPropertyOptional({
    description: '凭证图片 URL 列表（先调 /after-sales/upload/images 上传拿到 url）',
    type: [String],
    maxItems: 5,
  })
  @IsOptional()
  @IsArray({ message: '凭证图片格式不正确' })
  @ArrayMaxSize(5, { message: '凭证图片最多上传 5 张' })
  @IsString({ each: true, message: '凭证图片格式不正确' })
  @MaxLength(300, { each: true, message: '凭证图片地址过长' })
  images?: string[];
}
