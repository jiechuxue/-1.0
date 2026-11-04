import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  MaxLength,
  IsEmail,
  IsIn,
  Matches,
  ValidateIf,
  IsNumber,
  Min,
  Max,
} from 'class-validator';

/**
 * 「设置 → 个人信息」自助更新入参（商家端 / 其他已登录账号通用）。
 *
 * 四个字段**全部选填**，语义是「传了才改」：
 *  - 不传某个字段 = 保持原值；
 *  - 传空串 = 清空该项（服务端统一转成 null）。
 *
 * 「空串 = 清空」这层是必须的：`email` 列有 unique 约束，若把空串原样入库，
 * 第二个清空邮箱的账号就会撞上第一个（`Duplicate entry ''`）而报 500。
 *
 * 格式校验放在 DTO、空值语义放在 service，两边各管一段 —— 这样
 * 「传 '' 来清空」不会被格式校验误伤（靠 @ValidateIf 跳过空串）。
 */
export class UpdateProfileDto {
  @ApiPropertyOptional({
    description: '名称。商家账号 = 店铺名（买家端商品详情的店铺入口会展示它）',
    example: '狼蛛旗舰店',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: '名称最多 100 个字符' })
  nickname?: string;

  @ApiPropertyOptional({ description: '手机号', example: '13800138000' })
  @IsOptional()
  @ValidateIf((o: UpdateProfileDto) => !!o.phone)
  @Matches(/^1[3-9]\d{9}$/, { message: '请输入正确的手机号' })
  phone?: string;

  @ApiPropertyOptional({ description: '邮箱', example: 'shop@example.com' })
  @IsOptional()
  @ValidateIf((o: UpdateProfileDto) => !!o.email)
  @IsEmail({}, { message: '请输入正确的邮箱' })
  email?: string;

  @ApiPropertyOptional({
    description: '详细地址（街道 / 门牌，选填）',
    example: '浙江省杭州市余杭区文一西路 969 号',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255, { message: '地址最多 255 个字符' })
  address?: string;

  /**
   * 店铺详细地址（**不含省市**，页面按 province + city + 它拼出完整地址）。
   *
   * ⚠ 刻意与上面的 `address` 分开：address 是**个人收货 / 联系地址**，
   *   早先商家端「店铺设置」写的是它，结果店主改一次收货地址就把店铺对外展示的
   *   地址一起改掉了（users.entity 的注释也在强调这事）。
   *   买家端店铺页取的是 storeAddress，所以这里必须是独立字段。
   */
  @ApiPropertyOptional({
    description: '店铺详细地址（街道 / 门牌，不含省市）',
    example: '南山区科技园南路 88 号',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255, { message: '店铺地址最多 255 个字符' })
  storeAddress?: string;

  /**
   * 门店坐标（地图选点）；两者要成对出现，留一个等于没定位。
   *
   * ⚠ 这里刻意做**值域校验**：纬度不可能超过 ±90°、经度不可能超过 ±180°。
   *   库里就有一家店把经纬度写反了（lat=113.95 / lng=22.535，实际是深圳的
   *   lng/lat），`UsersService#buildShopLocation` 里还得反过来纠一遍。
   *   与其事后纠脏数据，不如在入口就拒掉：前端传错顺序会直接拿到一句人话报错。
   */
  @ApiPropertyOptional({ description: '门店纬度（地图选点）', example: 22.5431 })
  @IsOptional()
  @IsNumber({}, { message: '纬度必须是数字' })
  @Min(-90, { message: '纬度必须在 -90 ~ 90 之间' })
  @Max(90, { message: '纬度必须在 -90 ~ 90 之间' })
  latitude?: number;

  @ApiPropertyOptional({ description: '门店经度（地图选点）', example: 114.0579 })
  @IsOptional()
  @IsNumber({}, { message: '经度必须是数字' })
  @Min(-180, { message: '经度必须在 -180 ~ 180 之间' })
  @Max(180, { message: '经度必须在 -180 ~ 180 之间' })
  longitude?: number;

  /* ===== 个人资料（买家端「我的信息」页）=====
   * users 表本来就有这些列，之前没往 DTO 里放，页面只能显示「未设置」。
   * ⚠ ValidationPipe 开了 whitelist，DTO 里没声明的字段会被**静默剔除** ——
   *   前端传了也存不进去、还不报错，所以每一个都要在这里声明。
   */

  @ApiPropertyOptional({ description: '性别', example: '女' })
  @IsOptional()
  @IsIn(['男', '女', '保密'], { message: '性别只能是 男 / 女 / 保密' })
  gender?: string;

  @ApiPropertyOptional({
    description: '生日，格式 YYYY-MM-DD；传空字符串表示清空',
    example: '1958-08-15',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$|^$/, { message: '生日格式应为 YYYY-MM-DD' })
  birthday?: string;

  @ApiPropertyOptional({
    description: '个性签名（页面上按 60 字计数）',
    example: '愿爸妈身体健康，平安喜乐',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60, { message: '个性签名最多 60 个字' })
  bio?: string;

  @ApiPropertyOptional({ description: '国家', example: '中国' })
  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '国家最多 50 个字符' })
  country?: string;

  @ApiPropertyOptional({ description: '省', example: '河南省' })
  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '省最多 50 个字符' })
  province?: string;

  @ApiPropertyOptional({ description: '市', example: '郑州市' })
  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '市最多 50 个字符' })
  city?: string;

  @ApiPropertyOptional({ description: '区县', example: '金水区' })
  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '区县最多 50 个字符' })
  district?: string;

  @ApiPropertyOptional({
    description: '头像地址（先传 /products/upload/image 拿到 URL 再放这里）',
    example: '/uploads/1783402082752-265491092.jpg',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255, { message: '头像地址最多 255 个字符' })
  avatar?: string;

  /* ===== 店铺证照与经营信息（商家端「店铺信息」页，店主维护）=====
   * ⚠ 这些是**店铺主体**资料，与上面的个人资料分开维护；营业执照 / 信用代码
   * 属于敏感证照，只存不公开 —— 不在买家端店铺接口返回。
   */

  /**
   * 营业执照图片地址（先传 `/products/upload/image` 拿到 URL 再放这里）。
   * 语义沿用 avatar：不传 = 保持原值，传空串 = 清空证照。
   */
  @ApiPropertyOptional({
    description: '营业执照图片地址（先传 /products/upload/image 拿 URL）',
    example: '/uploads/1783402082752-88888888.jpg',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255, { message: '营业执照地址最多 255 个字符' })
  businessLicense?: string;

  /**
   * 统一社会信用代码：营业执照上的 18 位主体代码。
   * 只做宽松格式（允许空串清空），不校验校验位 —— 后端拿不准规则，别误伤真实号码。
   */
  @ApiPropertyOptional({
    description: '统一社会信用代码（营业执照上的 18 位）',
    example: '91110108MA01ABCDEF',
  })
  @IsOptional()
  @Matches(/^$|^[0-9A-HJ-NPQRTUWXY]{15,20}$/, {
    message: '统一社会信用代码格式不对（15~20 位大写字母与数字）',
  })
  creditCode?: string;

  /**
   * 营业开始时间 HH:mm，如 '09:00'。
   * 与 closeTime 成对填写；单独一个视为未设置。
   */
  @ApiPropertyOptional({ description: '营业开始时间 HH:mm', example: '09:00' })
  @IsOptional()
  @Matches(/^$|^([01]\d|2[0-3]):[0-5]\d$/, {
    message: '营业开始时间格式应为 HH:mm（如 09:00）',
  })
  openTime?: string;

  /** 营业结束时间 HH:mm，成对填写才有意义。 */
  @ApiPropertyOptional({ description: '营业结束时间 HH:mm', example: '22:00' })
  @IsOptional()
  @Matches(/^$|^([01]\d|2[0-3]):[0-5]\d$/, {
    message: '营业结束时间格式应为 HH:mm（如 22:00）',
  })
  closeTime?: string;
}
