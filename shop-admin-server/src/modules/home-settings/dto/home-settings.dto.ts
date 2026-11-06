import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class HomeSettingsBlockDto {
  @IsBoolean()
  enabled: boolean;

  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  productIds: number[];

  /**
   * 在 productIds 中被单独隐藏的商品（管理端列表里逐行「显示 / 隐藏」）。
   * 只影响首页展示，不影响 productIds 本身，便于随时重新显示。
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  hiddenProductIds?: number[];
}

export class NewArrivalsSettingsDto extends HomeSettingsBlockDto {
  @IsInt()
  @Min(1)
  @Max(90)
  days: number;
}

/**
 * 一个秒杀场次：自己的时段 + 自己的商品。
 * 不同场次可以卖完全不同的商品 —— 这是「限时秒杀改成场次列表」的核心。
 */
export class FlashSaleSessionDto {
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  startTime: string;

  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  endTime: string;

  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  productIds: number[];
}

export class FlashSaleSettingsDto {
  @IsBoolean()
  enabled: boolean;

  /**
   * 场次列表（新版）：每场独立时段、独立商品。
   * 最多 12 场 —— 一天按 2 小时一场也就这个量级，再多用户端反而没法选。
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => FlashSaleSessionDto)
  sessions?: FlashSaleSessionDto[];

  /**
   * 下面三个是**旧版字段**，只为兼容历史数据与老客户端保留：
   *   - 读接口会把它们归一成一场 sessions（见 HomeSettingsService.normalizeSale）；
   *   - 写接口会把第一场回写成这三个字段，老版本用户端至少还能看到第一场。
   * 新代码不要再直接读它们。
   */
  @IsOptional()
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  startTime?: string;

  @IsOptional()
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  endTime?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  productIds?: number[];
}

export class CarouselItemDto {
  @IsString()
  @MaxLength(500)
  image: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  link?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  alt?: string;

  /** 管理端备注，仅后台可见，不参与用户端渲染 */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  remark?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sort?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class HomeSettingsDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => HomeSettingsBlockDto)
  hot: HomeSettingsBlockDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => NewArrivalsSettingsDto)
  new: NewArrivalsSettingsDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => FlashSaleSettingsDto)
  sale: FlashSaleSettingsDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CarouselItemDto)
  carousel?: CarouselItemDto[];
}