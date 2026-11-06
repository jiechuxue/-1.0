import { ApiProperty } from '@nestjs/swagger';

/**
 * 登录用户基础信息
 */
export class AuthUserVo {
  @ApiProperty({ description: 'User ID', example: 1 })
  id: number;

  @ApiProperty({ description: 'Username', example: 'admin' })
  username: string;

  @ApiProperty({
    description: 'Avatar URL',
    example: 'https://cdn.example.com/avatar/1.png',
    required: false,
    nullable: true,
  })
  avatar?: string;

  @ApiProperty({
    description: 'Role code',
    example: 'admin',
    enum: ['admin', 'author', 'user'],
  })
  role: string;

  @ApiProperty({
    description:
      '归属商家 id（有效商家作用域）：店主为自身 id，员工账号为所属店主 id，非商家账号为 null。前端按它决定「看/管哪家店」',
    example: 32,
    required: false,
    nullable: true,
  })
  merchantId?: number | null;

  @ApiProperty({
    description: '昵称 / 店铺名（profile 接口返回）',
    required: false,
    nullable: true,
  })
  nickname?: string | null;

  @ApiProperty({
    description:
      '实名（真实姓名）。只有店主有：入驻申请时填的实名，注册开店时自动带入；' +
      '店员 / 普通用户为 null。商家端「设置 → 个人信息」只读展示',
    required: false,
    nullable: true,
  })
  realName?: string | null;

  @ApiProperty({
    description:
      '手机号（profile 接口返回，供「设置 → 个人信息」回填；登录响应不带）',
    example: '13800138000',
    required: false,
    nullable: true,
  })
  phone?: string | null;

  @ApiProperty({
    description: '邮箱（profile 接口返回，同时是找回密码的账号锚点）',
    example: 'shop@example.com',
    required: false,
    nullable: true,
  })
  email?: string | null;

  @ApiProperty({
    description: '详细地址（profile 接口返回）',
    required: false,
    nullable: true,
  })
  address?: string | null;

  @ApiProperty({
    description:
      '店铺详细地址（不含省市）。与上面的 `address`（个人收货地址）是两列 —— ' +
      '买家端店铺页展示的完整地址 = province + city + storeAddress',
    example: '科技园南路 88 号',
    required: false,
    nullable: true,
  })
  storeAddress?: string | null;

  @ApiProperty({
    description:
      '门店纬度（地图选点）。与 longitude **成对**才有意义，单给一个算没定位',
    example: 22.5431,
    required: false,
    nullable: true,
  })
  latitude?: number | null;

  @ApiProperty({
    description: '门店经度（地图选点）',
    example: 114.0579,
    required: false,
    nullable: true,
  })
  longitude?: number | null;

  @ApiProperty({
    description:
      '账号是否启用。false = 已被封禁（封禁即 isActive:false）。仅 profile 接口返回；商家端据它在首页提示解禁申请',
    example: true,
    required: false,
  })
  isActive?: boolean;

  @ApiProperty({
    description: '封禁理由（未被封禁时为 null）',
    required: false,
    nullable: true,
  })
  banReason?: string | null;

  @ApiProperty({
    description: '封禁时间（未被封禁时为 null）',
    required: false,
    nullable: true,
  })
  bannedAt?: Date | null;

  @ApiProperty({
    description:
      '是否**店主**（商家账号且不挂在别人店下）。员工账号为 false —— 商家端据此决定「店员管理」这类店主专属入口要不要出现',
    example: true,
    required: false,
  })
  isOwner?: boolean;

  @ApiProperty({
    description:
      '员工账号的功能权限（模块 key 数组）。店主恒为 null（天然全部权限）；员工为 null 表示「未分配 = 全部权限」，[] 表示已收回全部权限（只剩工作台）。商家端据此过滤侧边菜单与拦截路由',
    example: ['products', 'orders'],
    required: false,
    nullable: true,
  })
  permissions?: string[] | null;

  /* ===== 个人资料（买家端「我的信息」页用）=====
   * 这些字段 users 表里本来就有，之前没往 profile 里带，页面只能全显示「未设置」。
   */

  @ApiProperty({
    description: '性别',
    example: '女',
    required: false,
    nullable: true,
  })
  gender?: string | null;

  @ApiProperty({
    description: '生日，统一回 YYYY-MM-DD 字符串（DB 是 date 类型，直接吐 Date 前端还得自己格式化）',
    example: '1958-08-15',
    required: false,
    nullable: true,
  })
  birthday?: string | null;

  @ApiProperty({
    description: '个性签名',
    example: '愿爸妈健康长寿',
    required: false,
    nullable: true,
  })
  bio?: string | null;

  @ApiProperty({ description: '国家', required: false, nullable: true })
  country?: string | null;

  @ApiProperty({ description: '省', example: '河南省', required: false, nullable: true })
  province?: string | null;

  @ApiProperty({ description: '市', example: '郑州市', required: false, nullable: true })
  city?: string | null;

  @ApiProperty({ description: '区县（所在地第三级）', example: '金水区', required: false, nullable: true })
  district?: string | null;

  @ApiProperty({
    description: '是否订阅消息提醒（「平台通知」页底部那个胶囊用它）',
    example: true,
    required: false,
  })
  isSubscribed?: boolean;

  /* ===== 店铺证照与经营信息（仅本人可见，不公开）===== */

  @ApiProperty({
    description: '营业执照图片地址（相对 URL）。敏感证照，仅 profile 返回给本人',
    example: '/uploads/1783402082752-88888888.jpg',
    required: false,
    nullable: true,
  })
  businessLicense?: string | null;

  @ApiProperty({
    description: '统一社会信用代码（营业执照上的 18 位）。仅本人可见',
    example: '91110108MA01ABCDEF',
    required: false,
    nullable: true,
  })
  creditCode?: string | null;

  @ApiProperty({
    description: '营业开始时间 HH:mm（买家端店铺展示营业时段用）',
    example: '09:00',
    required: false,
    nullable: true,
  })
  openTime?: string | null;

  @ApiProperty({
    description: '营业结束时间 HH:mm',
    example: '22:00',
    required: false,
    nullable: true,
  })
  closeTime?: string | null;

  @ApiProperty({
    description: '是否已绑定微信。只回布尔值 —— openid 属于账号敏感信息，不外露',
    example: true,
    required: false,
  })
  wechatBound?: boolean;
}

/**
 * 首次登录提示里的入驻申请摘要
 */
export class MerchantFirstLoginApplicationVo {
  @ApiProperty({ description: '申请单号', example: 'MA20261106000123' })
  applicationNo: string;

  @ApiProperty({ description: '店铺名称', example: '山野小卖部' })
  shopName: string;

  @ApiProperty({
    description: '申请时填写的手机号（脱敏），仅用于展示确认',
    example: '138****0000',
  })
  phoneMasked: string;
}

/**
 * 商家端「首次登录」响应。
 *
 * 入驻申请已通过、商家账号还没开时，申请人用**原用户账号**登录商家端会拿到这个结构
 * （不带 token）。前端据此弹出「开通商家」表单：校验注册码 → 现场设置新商家账号。
 * 开通完成后原用户账号保持不变，两账号双向绑定。
 */
export class MerchantFirstLoginVo {
  @ApiProperty({ description: '是否为首次登录（需要先开通商家账号）', example: true })
  firstLogin: boolean;

  @ApiProperty({ description: '申请人账号用户名', example: 'user01' })
  applicantUsername: string;

  @ApiProperty({
    description: '已通过审核、等待开通的入驻申请',
    type: () => MerchantFirstLoginApplicationVo,
  })
  application: MerchantFirstLoginApplicationVo;
}

/**
 * 登录成功响应
 */
export class LoginResponseVo {
  @ApiProperty({
    description: 'JWT 访问令牌',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.xxx.yyy',
  })
  accessToken: string;

  @ApiProperty({ description: 'Token 过期秒数', example: 7200 })
  expiresIn: number;

  @ApiProperty({ description: '用户信息', type: () => AuthUserVo })
  user: AuthUserVo;
}
