import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsPositive,
  IsInt,
  MaxLength,
  IsIn,
  Min,
  IsArray,
  IsObject,
  Max,
  ArrayMaxSize,
  ArrayNotEmpty,
} from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * 一个商品最多能挂几个种类。
 * 与前端标签输入框的上限保持一致（product/index.vue 的 MAX_CATEGORIES），
 * 改这里要同步改那边，否则用户会在界面上被拦、却不知道为什么接口其实能收更多。
 */
export const MAX_PRODUCT_CATEGORIES = 5;

/**
 * 一个商品最多能挂几张介绍图。
 * 与前端上传上限保持一致（my-vue-app 的 products/index.vue 里的 MAX_DESCRIPTION_IMAGES），
 * 改这里要同步改那边，否则用户会在界面上被拦、却不知道为什么接口其实能收更多。
 */
export const MAX_DESCRIPTION_IMAGES = 5;

/**
 * 一个商品最多能填几个颜色。
 * 与前端颜色标签输入框的上限保持一致（my-vue-app 的 products/index.vue 的 MAX_COLORS）。
 */
export const MAX_PRODUCT_COLORS = 10;

export class CreateProductDto {
  @ApiProperty({ description: '商品名称', example: '苹果手机 iPhone 15 Pro' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({
    description:
      '商家ID（可选，由服务端自动绑定为当前登录用户，传入会被忽略）',
    example: 1,
  })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  merchantId?: number;

  @ApiProperty({ description: '商品ID', example: 'PROD-001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  productId: string;

  @ApiProperty({ description: '商品价格（实际售价）', example: 5999.0 })
  @IsNumber()
  @Min(0)
  price: number;

  /**
   * 划线价（原价），用于买家端展示「原价」营造优惠感。
   * ⚠ 平台规则：需 ≥ price 才有意义，否则服务层 400「划线价不能低于售价」；
   *   0 / 空 = 不设划线价（买家端不画删除线）。
   */
  @ApiPropertyOptional({
    description: '划线价（原价，需 ≥ 售价；0/空 = 不设）',
    example: 6999.0,
  })
  @IsOptional()
  @Transform(({ value }) => (value === '' || value === null ? undefined : Number(value)))
  @IsNumber()
  @Min(0)
  originalPrice?: number;

  /**
   * 单用户限购件数：同一买家对该商品累计可购上限。
   * ⚠ 0 / 空 / null 都表示不限购（别把 0 误读成禁购），买家端下单前按已购量拦截只对 >0 生效。
   */
  @ApiPropertyOptional({
    description: '单用户限购件数（0/空 = 不限）',
    example: 2,
  })
  @IsOptional()
  @Transform(({ value }) => (value === '' || value === null ? null : Number(value)))
  @IsInt()
  @Min(0)
  perLimit?: number;

  /**
   * 品牌 id：指向全局共享品牌字典（Brand 表），需先经过审核。
   */
  @ApiPropertyOptional({ description: '品牌 id（Brand 表）', example: 3 })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  brandId?: number;

  @ApiPropertyOptional({ description: '毛利率（% ，0-100）', example: 30 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  margin?: number;

  @ApiPropertyOptional({
    description: '商品介绍',
    example: '最新款苹果手机，搭载A17芯片',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description: '商品状况',
    example: 'new',
    enum: ['new', 'used', 'refurbished'],
    default: 'new',
  })
  @IsOptional()
  @IsString()
  @IsIn(['new', 'used', 'refurbished'])
  condition?: string;

  /**
   * 商品种类（单值列）。
   * ⚠ 这一列是**派生值**：服务端会把它收敛为 categories 的第一项，
   *   传进来的值只在「只传了 category、没传 categories」时才起作用。
   *   保留它是为了兼容老客户端与前台按单列展示的地方（用户端详情页标签）。
   */
  @ApiPropertyOptional({ description: '商品种类（单值，等价于 categories[0]）', example: '电子产品' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  category?: string;

  /**
   * 商品多种类。一个商品可以同时属于多个种类，前台按「任一命中」展示：
   * src/config/categories.js 的 matchCategory 会拿 category 与 categories 两列的文本
   * 去比对分类关键字，所以这里每多挂一个种类，商品就会多出现在一个分类页里。
   *
   * ⚠ 之前这个字段只有 @IsOptional()，等于完全没有校验：传字符串、传对象、
   *   传 100 个超长元素都能过（`whitelist` 只保证字段名合法，不管内容）。
   *   空数组也不拦，会被存成 category=null + categories=null 的「空种类」商品。
   */
  @ApiPropertyOptional({
    description: `商品多种类（最多 ${MAX_PRODUCT_CATEGORIES} 个，如 ['电子产品','手机']）`,
    example: ['电子产品', '手机'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_PRODUCT_CATEGORIES)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(50, { each: true })
  categories?: string[];

  @ApiPropertyOptional({ description: '商品颜色', example: '黑色' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  color?: string;

  @ApiPropertyOptional({
    description: `商品颜色列表（最多 ${MAX_PRODUCT_COLORS} 个，如 ["黑色","红色"]）`,
    example: ['黑色', '红色'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_PRODUCT_COLORS)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(50, { each: true })
  colors?: string[];

  @ApiPropertyOptional({ description: '商品库存', example: 100, default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  stock?: number;

  @ApiPropertyOptional({
    description: '商品主图URL',
    example: '/uploads/2024/01/01/abc123.jpg',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  image?: string;

  @ApiPropertyOptional({
    description: '商品多图URL数组',
    example: [
      '/uploads/2024/01/01/abc123.jpg',
      '/uploads/2024/01/01/def456.jpg',
    ],
  })
  @IsOptional()
  images?: string[];

  /**
   * 商品介绍图。
   * ⚠ 校验只做「类型 + 条数 + 单条长度」，**空串与重复项交给 service 清洗**：
   *   上传组件在中途取消、或同一张图被传两次都会留下脏数据，
   *   与其在这里报 400 让商家对着一个「删不掉的坏图」发愁，不如静默收敛。
   */
  @ApiPropertyOptional({
    description: `商品介绍图URL数组（详情页「商品介绍」栏，最多 ${MAX_DESCRIPTION_IMAGES} 张）`,
    example: ['/uploads/2024/01/01/detail1.jpg'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_DESCRIPTION_IMAGES)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  descriptionImages?: string[];

  @ApiPropertyOptional({
    description:
      '商品品种（规格）列表：每项 { name, price, originalPrice?, stock, image? }，无品种商品可省略',
    example: [
      { name: '黑色 128G', price: 1399, originalPrice: 1599, stock: 12, image: '/uploads/x.jpg' },
      { name: '白色 128G', price: 1449, stock: 0 },
    ],
  })
  @IsOptional()
  @IsArray()
  @IsObject({ each: true })
  specs?: Array<Record<string, any>>;

  @ApiPropertyOptional({
    description:
      '商品组合套餐：每项 { name, price?, items:[{productId,productNo,productName,merchantId,price,stock,image?,quantity?}] }',
    example: [
      {
        name: '超值办公套装',
        price: 5999,
        items: [{ productId: 1, productNo: 'PROD-001', productName: '机械键盘', merchantId: 2, price: 299, stock: 10, quantity: 1 }],
      },
    ],
  })
  @IsOptional()
  @IsArray()
  @IsObject({ each: true })
  bundles?: Array<Record<string, any>>;

  @ApiPropertyOptional({
    description: '商品状态：on=上架, off=下架',
    example: 'on',
    enum: ['on', 'off'],
    default: 'on',
  })
  @IsOptional()
  @IsString()
  @IsIn(['on', 'off'])
  status?: string;
}
