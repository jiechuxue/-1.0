import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsIn,
  MaxLength,
} from 'class-validator';

/**
 * 地址创建入参
 */
export class CreateAddressDto {
  @ApiPropertyOptional({ description: '用户ID', example: 1 })
  @IsOptional()
  @IsNumber()
  userId?: number;

  /**
   * 归属商家 id（商家端「店铺设置 → 地址簿」）。与 userId 互斥二选一。
   *
   * ⚠ 前端不必自己传：走 `POST /addresses/merchant` 时服务端按当前登录账号
   *   强制回填（见 AddressController），传了也会被覆盖。
   */
  @ApiPropertyOptional({ description: '归属商家ID', example: 32 })
  @IsOptional()
  @IsNumber()
  merchantId?: number;

  /**
   * 用途：发货 / 退货。
   * ⚠ 必须进 DTO：ValidationPipe 开了 whitelist，没声明的字段会被**静默剔除**，
   *   前端传了也存不进去且不报错。
   */
  @ApiPropertyOptional({
    description: '用途：shipping 发货地址 / return 退货地址',
    example: 'shipping',
    default: 'shipping',
  })
  @IsOptional()
  @IsIn(['shipping', 'return'], { message: '用途只能是 shipping / return' })
  type?: string;

  @ApiProperty({ description: '收货人姓名', example: '张三' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name: string;

  @ApiProperty({ description: '联系电话', example: '13800138000' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phone: string;

  @ApiProperty({ description: '省份', example: '广东省' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  province: string;

  @ApiProperty({ description: '城市', example: '深圳市' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  city: string;

  @ApiProperty({ description: '区/县', example: '南山区' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  district: string;

  @ApiProperty({ description: '详细地址', example: '科技园南路88号' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  detail: string;

  @ApiPropertyOptional({
    description: '是否默认地址',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  /**
   * 地图选点定位坐标（可空）。
   * ⚠ 必须写进 DTO：ValidationPipe 开了 whitelist，DTO 里没有的字段会被**静默剔除**，
   * 前端传了也存不进去（而且不报错，很难查）。
   */
  @ApiPropertyOptional({ description: '纬度（地图选点）', example: 22.5431 })
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional({ description: '经度（地图选点）', example: 114.0579 })
  @IsOptional()
  @IsNumber()
  longitude?: number;
}
