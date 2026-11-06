import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Exclude } from 'class-transformer';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true, length: 50 })
  username: string;

  @Column({ length: 255 })
  @Exclude()
  password: string;

  @Column({ unique: true, nullable: true, length: 100 })
  email: string;

  @Column({ nullable: true, length: 20 })
  phone: string;

  @Column({ nullable: true, length: 255 })
  avatar: string;

  @Column({ nullable: true, type: 'text' })
  bio: string;

  /** 生日（date 类型，只存日期）；前端传 'YYYY-MM-DD'，清空传 null */
  @Column({ type: 'date', nullable: true })
  birthday: string;

  @Column({ default: true })
  isActive: boolean;

  /**
   * 自助注销账号的时间（null = 正常账号）。
   *
   * 注销做的是「停用 + 匿名化」，不物理删行：订单 / 售后 / 会话都挂着 userId，
   * 删行会让商家的历史单据变成孤儿。真正的判断依据就是这个字段：
   *   · 登录被拒（AuthService.login）
   *   · 已签发的 token 立即失效（JwtStrategy.validate 查它）
   * 与封禁（isActive=false + banReason）区分开，两者的提示文案和后续路径不一样。
   *
   * ⚠ `type: 'datetime'` 必须显式写：`Date | null` 联合类型在 emitDecoratorMetadata
   *   下会推导成 Object，TypeORM 直接启动失败。
   */
  @Column({ nullable: true, type: 'datetime' })
  deletedAt: Date | null;

  @Column({ default: 'user', length: 20 })
  role: string;

  @Column({ default: 0 })
  points: number;

  /**
   * 归属商家 id（店主自己的 id）。
   *
   * - 店主（自己开店的商家）：为 null，一切按自己的 id 算；
   * - 员工账号（注册时填了某商家的「商家码」）：指向**所属店主**的 id，
   *   于是「看/管哪家店的数据」统一按这个口径收口，而不是账号自己的 id。
   * 全站判定用 `effectiveMerchantId = user.merchantId ?? user.id`。
   */
  @Column({ nullable: true })
  merchantId: number;

  /**
   * 商家码。
   *
   * 管理员（或商家自己）生成的一段短码，注册商家时**选填**填入：
   * 填了就归属于该商家、成为员工账号；不填就是独立商家（自己开店）。
   * 与全局的「商家注册码」（环境变量 MERCHANT_REGISTER_CODE，注册**必填**）是两回事。
   *
   * ⚠ `type: 'varchar'` 必须显式写：`string | null` 联合类型在
   *   `emitDecoratorMetadata` 下会推导成 Object，TypeORM 认不出（同 bannedBy）。
   */
  @Column({ type: 'varchar', length: 32, nullable: true, unique: true })
  merchantCode: string | null;

  /**
   * 员工账号的功能权限（模块 key 数组，见 `common/utils/staff-permissions.util.ts`）。
   *
   * - **店主账号不使用此字段**（恒为 null）：店主天然拥有全部权限，店主能改的只有员工；
   * - **员工账号**：`null` = 还没被店主调整过 → 按「全部权限」处理（与历史上
   *   「用商家码注册进来就能管店」的行为保持一致）；`[]` = 店主把权限全部取消
   *   （只剩工作台）；非空数组 = 允许访问的模块。
   *
   * ⚠ 只做**界面级**控制（菜单可见性 + 路由拦截），后端接口层不校验 —— 与
   *   商家端约定的口径一致；真要收口到接口层得在 products/orders/after-sales/messages
   *   四个 service 里各加一道判定。
   */
  @Column({ type: 'json', nullable: true })
  permissions: string[] | null;

  /**
   * 该账号在管理后台侧边栏「只能看到的菜单 id 子集」（数组）。null = 不限制（看全量菜单）。
   *
   * 给特殊账号（如商城客服）用：只保留数组里列到的菜单项（连同它们的分组/子树结构），
   * 其余菜单在侧边栏一律隐藏。只做**界面级**收起 —— 与 permission 的口径一致，
   * 路由仍可经网址直达。
   */
  @Column({ type: 'json', nullable: true })
  menusVisibleIds: number[] | null;

  @Column({ nullable: true })
  lastLoginAt: Date;

  // ========== 封禁（管理员对商家的处置） ==========
  /**
   * 封禁理由 —— 「封禁」这个动作的必填项，原因见 UsersService.banMerchant 的注释。
   *
   * 与 `isActive` 的关系：封禁 = `isActive: false` + 这三个字段有值。
   * 解封时三者一并清空，所以「有理由」就等价于「因为封禁而停用」，
   * 不必再额外加一个 isBanned 列（两个状态位并存一定会出现不一致）。
   */
  @Column({ type: 'varchar', length: 255, nullable: true })
  banReason: string | null;

  /** 封禁时间 */
  @Column({ nullable: true, type: 'datetime' })
  bannedAt: Date | null;

  /**
   * 执行封禁的管理员 ID（详情页据此说明是谁处置的）。
   *
   * ⚠ `type: 'int'` 必须显式写：`number | null` 这种联合类型在
   *   `emitDecoratorMetadata` 下会被推导成 `Object`，TypeORM 认不出
   *   （启动时直接抛 DataTypeNotSupportedError: Data type "Object" ... is not supported）。
   *   同一实体的 `resetCode` / `bannedAt` 也都因为同样的原因带了显式 type。
   */
  @Column({ nullable: true, type: 'int' })
  bannedBy: number | null;

  // ========== 找回密码：管理员发放的一次性验证码 ==========
  /**
   * 重置密码验证码（6 位数字）。
   * 由管理员在后台「用户管理 → 重置密码」生成后线下告知用户，用完立即清空。
   *
   * ⚠ 这两个字段**不能出现在任何接口响应里**：本项目没启用
   *   `ClassSerializerInterceptor`，`@Exclude()` 不生效，所以是在
   *   `UsersService` 返回前显式剔除（见 `stripResetSecret`）。
   */
  @Column({ type: 'varchar', length: 20, nullable: true })
  resetCode: string | null;

  /** 验证码过期时间（生成后 30 分钟） */
  @Column({ nullable: true, type: 'datetime' })
  resetCodeExpiresAt: Date | null;

  // ========== 微信相关字段 ==========
  @Column({ unique: true, nullable: true })
  openid: string; // 微信openid

  @Column({ nullable: true, unique: true })
  unionid: string; // 微信unionid

  @Column({ nullable: true, length: 50 })
  sessionKey: string; // 微信session_key

  @Column({ nullable: true, length: 100 })
  // 显示名。普通用户 = 微信昵称；商家 = **店铺名**（用户端商品详情的店铺入口取它，
  // 为空时回退 username）。没有独立 shopName 列，避免两个名字各说各话。
  nickname: string;

  @Column({ nullable: true, length: 10 })
  gender: string; // male, female, unknown

  @Column({ nullable: true, length: 100 })
  country: string; // 国家

  @Column({ nullable: true, length: 100 })
  province: string; // 省份

  @Column({ nullable: true, length: 100 })
  city: string; // 城市

  @Column({ type: 'varchar', length: 100, nullable: true })
  district: string | null; // 区县（所在地第三级，用户端「我的信息」维护）

  /**
   * 详细地址（门牌 / 街道，选填）。
   *
   * 与上面的 country / province / city 是两回事：那三个是微信登录带回的**归属地**
   * 行政区划，这里是用户自己填的**收货 / 联系地址**，商家在「设置 → 个人信息」里维护。
   */
  @Column({ type: 'varchar', length: 255, nullable: true })
  address: string | null;

  /**
   * 实名（真实姓名）—— 只有**店主**会有值。
   *
   * 来源：入驻申请时填的「实名」，审核通过、店主在商家端注册开店成功时
   * 由 `auth.service#register` 落到这里（见 grantedApplication 分支）。
   *
   * 与 `nickname` 是两码事，所以单开一列、**不覆盖店铺名**：nickname 是店铺对外的
   * 展示名（买家端商品详情用），实名是开店主体的真实姓名，管理端核对身份时看它。
   * 员工账号 / 普通用户 / 管理员恒为 null（申请通过后开店才会带上）。
   */
  @Column({ type: 'varchar', length: 20, nullable: true })
  realName: string | null;

  @Column({ default: true })
  isSubscribed: boolean; // 是否订阅

  /* ===== 店铺资料（买家端「店铺详情」页）=====
   * ⚠ 上面那个 address 是**用户的详细地址**（收货用），别拿它当店铺地址存，
   *   否则店主改自己的收货地址会把店铺地址一起改掉。所以单开一列。
   */

  /** 店铺详细地址（不含省市，页面拼 province + city + 这个） */
  @Column({ type: 'varchar', length: 255, nullable: true })
  storeAddress: string | null;

  /** 营业开始时间 HH:mm，如 '09:00' */
  @Column({ type: 'varchar', length: 5, nullable: true })
  openTime: string | null;

  /** 营业结束时间 HH:mm，如 '22:00' */
  @Column({ type: 'varchar', length: 5, nullable: true })
  closeTime: string | null;

  /** 平台官方认证店铺（店铺页展示「官方认证」角标）*/
  @Column({ default: false })
  isVerified: boolean;

  /** 门店类型，如「线下体验店」「官方旗舰」（店铺页地址卡副标题用）*/
  @Column({ type: 'varchar', length: 30, nullable: true })
  storeType: string | null;

  /**
   * 营业执照图片 URL（相对路径 /uploads/xxx）。
   *
   * ⚠ 敏感证照不上买家端店铺页公开展示，仅供店主本人在「店铺信息」留存、
   * 管理端 / 网关核对主体资质时查看 —— 参考 `credCode` / `businessLicense` 的
   * profile 透出口径：存货、可编辑，但**不**在公开店铺接口里返回。
   */
  @Column({ type: 'varchar', length: 255, nullable: true })
  businessLicense: string | null;

  /** 统一社会信用代码（营业执照上的 18 位主体代码，店主留存、管理端核验用） */
  @Column({ type: 'varchar', length: 20, nullable: true })
  creditCode: string | null;

  /**
   * 门店经纬度 —— 「查看地址」能在地图上精确标点、算距离都靠它。
   * ⚠ 可空：老店铺没填，页面就只展示文字地址，不做假定位。
   * ⚠ 两个必须显式写 type:'double'，写成 number|不写 type 会被反射成 Object、后端起不来。
   */
  @Column({ type: 'double', nullable: true })
  latitude: number | null;

  @Column({ type: 'double', nullable: true })
  longitude: number | null;

  /* ===== 入驻申请开通商家后，商家账号 ↔ 原用户账号的双向绑定 =====
   *
   * 申请人在用户端提交入驻申请（申请单挂在原用户账号下），审核通过后到商家端
   * 用**原用户账号**登录并开通，系统会新建一个独立的商家账号：
   *   · 新商家账号的 `linkedUserId` 指向原用户账号 id；
   *   · 原用户账号的 `linkedMerchantId` 指向新商家账号 id。
   *
   * 两个账号各自独立（用户名 / 密码 / 角色都不冲突）：原账号仍是 role='user'，
   * 可以继续登录用户端；新账号 role='merchant'，只能登录商家端。
   * 绑定关系只做追溯用，不参与登录判定。
   *
   * ⚠ `type: 'int'` 必须显式写：`number | null` 在 emitDecoratorMetadata 下
   *   会被推导成 Object，TypeORM 直接启动失败（同 bannedBy）。
   */
  @Column({ type: 'int', nullable: true })
  linkedUserId: number | null;

  @Column({ type: 'int', nullable: true })
  linkedMerchantId: number | null;

  /**
   * 注册方式（这个账号最初是怎么来的）。
   *
   * 取值见 auth.service / users.service 各建号入口：wechat / phone / password /
   * merchant_apply / merchant_code / merchant_staff / admin_create；
   * qq 等第三方登录为**预留值**（当前未接入 QQ 授权，先占位、将来加了直接用它）。
   * 列是自由 varchar，前端文案见管理端 users/index.vue 的 REGISTER_METHOD。
   * 是**注册那一刻**的客观记录，与当下登录方式解耦 —— 手机号注册后再绑微信，
   * registerMethod 仍是 phone。老账号（本字段上线前建的）为 null，管理端按「历史账号」显示。
   */
  @Column({ type: 'varchar', length: 30, nullable: true })
  registerMethod: string | null;

  @Column({ nullable: true })
  subscribeAt: Date; // 订阅时间

  @Column({ nullable: true })
  unsubscribeAt: Date; // 取消订阅时间

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
