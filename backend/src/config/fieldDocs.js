/**
 * 管理后台「系统文档 → 字段说明」的内容数据源。
 *
 * ⚠ 这里的内容是对照**后端实体（shop-admin-server/src/modules/&#42;/entities/*.entity.ts）
 * 和前端列表页的真实列名**手写维护的。后端加字段 / 改含义时，这里要跟着改 ——
 * 页面本身不做任何自动推导，改了实体不改这里不会报错，只会让文档悄悄过期。
 *
 * 结构约定（页面按这个结构渲染，不要随意改字段名）：
 *   DOC_GROUPS[]            → 二级菜单栏的每一项
 *     .key                  → 分组唯一标识
 *     .title                → 菜单文字
 *     .desc                 → 展开后顶部的一句话说明
 *     .icon                 → 菜单图标（component，见 views/docs/index.vue 的导入）
 *     .columns[]            → 字段表格的行
 *        .name              → 界面上看到的列名 / 字段名
 *        .source            → 对应的后端字段（多个用 ` / ` 分隔；没有的写 `—`）
 *        .type              → 数据类型（可选）
 *        .required          → 是否必填（可选，布尔）
 *        .desc              → 含义解释
 *        .values[]          → 枚举取值（可选），页面会渲染成 tag
 *     .rules[]              → 该组的补充规则（可选），逐条列出
 *     .flow[]               → 状态流转（可选），{ from, to[], note }
 */

/* ============================================================
 * 一、通用约定：跨模块的全局规则，放在最前面
 * ============================================================ */
const COMMON_COLUMNS = [
  {
    name: 'id',
    source: 'id',
    type: 'int',
    desc: '各表自增主键，仅用于系统内部定位，不对外展示给买家。列表里的「ID」列就是它。'
  },
  {
    name: 'createdAt',
    source: 'createdAt',
    type: 'datetime(6)',
    desc: '记录创建时间，服务端自动写入（TypeORM @CreateDateColumn）。数据库存的是本地时间（+08:00），接口序列化成 UTC 串，前端统一换算成北京时间显示。'
  },
  {
    name: 'updatedAt',
    source: 'updatedAt',
    type: 'datetime(6)',
    desc: '记录最后更新时间，服务端自动维护（TypeORM @UpdateDateColumn）。任何字段被改动都会刷新它。'
  }
]

const COMMON_RULES = [
  '接口统一返回 `{ code, data, message }` 三段式：`code` 为 **200** 表示成功（`BusinessCode.SUCCESS = 200`），其余为业务错误码（完整对照见「错误码」菜单）。',
  '**金额字段一律是 `decimal(10,2)`**，后端用 transformer 自动把 MySQL 返回的字符串转成 number，所以前端拿到的是数字而不是字符串。精度两位小数，不要用浮点相加去核对总额。',
  '**时间字段绝不能直接渲染**：接口给的是 UTC ISO 串（形如 `2026-10-03T15:46:53.000Z`），而库里存的是本地时间（+08:00）。前端统一走 `src/utils/format.js` 的 `formatTime()` / `formatDate()` 换算，否则会少 8 小时。',
  '**密码与验证码类字段绝不出现在接口响应里**：项目没有启用 `ClassSerializerInterceptor`，实体上的 `@Exclude()` 只是声明、并不生效，真正的剔除是在 Service 返回前手工做的（如 UsersService 的 `stripResetSecret`）。新增敏感字段时务必照做。',
  '数据库表名一律用**复数**：`users` / `products` / `orders` / `carts` / `addresses` / `uploads` / `messages` / `reviews` / `home_settings`。'
]

/* ============================================================
 * 二、各业务模块的字段表
 * ============================================================ */
const ORDER_COLUMNS = [
  { name: 'ID', source: 'id', type: 'int', desc: '订单主键。列表不显示，详情接口用它查询。' },
  { name: '订单号', source: 'orderNo', type: 'varchar(50)', required: true, desc: '对外业务单号，全局唯一。买家、商家、客服都用它定位一笔订单。支持模糊搜索。' },
  { name: '买家', source: 'userId → user', type: 'int', required: true, desc: '下单用户。列表显示昵称，没昵称退回用户名；账号已注销时显示裸 ID。昵称/手机走接口附带的 `order.user` 对象。' },
  { name: '商家ID', source: 'merchantId', type: 'int', required: true, desc: '订单归属商家。超级管理员可看全量，商家账号只能看自己名下的。' },
  { name: '商品ID', source: 'productId', type: 'int', required: true, desc: '下单商品的内部主键。' },
  { name: '商品名', source: 'productName', type: 'varchar(200)', required: true, desc: '**下单当时的快照**。商品后续改名不影响本单，历史订单永远显示当时那个名字。' },
  { name: '商品编号', source: 'productNo', type: 'varchar(50)', required: true, desc: '商品对上架的对外编号（products.productId），同样按下单当时快照存储。' },
  { name: '所选规格', source: 'specName', type: 'varchar(100)', desc: '下单时选中的商品品种名；无品种商品为空串，详情里显示「无规格」。' },
  { name: '单价', source: 'price', type: 'decimal(10,2)', required: true, desc: '所选规格的**成交快照价**，不是商品当前挂牌价。' },
  { name: '数量', source: 'quantity', type: 'int', required: true, desc: '购买件数，默认 1。一笔订单只对应一种商品，同一商品的不同规格会拆成不同订单。' },
  { name: '总金额', source: 'totalAmount', type: 'decimal(10,2)', required: true, desc: '订单最终金额。正常情况下等于「单价 × 数量」，若有运费或活动优惠则以本字段为准。' },
  {
    name: '状态',
    source: 'status',
    type: 'varchar(20)',
    required: true,
    desc: '订单当前环节，决定操作列可用按钮。默认「待付款」。',
    values: ['待付款', '待发货', '待收货', '已完成', '已取消']
  },
  {
    name: '支付方式',
    source: 'paymentMethod',
    type: 'varchar(20)',
    desc: '付款渠道。库里存英文标识，页面翻成中文显示。',
    values: ['wechat / wxpay = 微信支付', 'alipay = 支付宝', 'card = 银行卡', 'balance = 余额支付']
  },
  { name: '支付单号', source: 'paymentNo', type: 'varchar(100)', desc: '形如 `PAY` + 毫秒时间戳。**由后端在订单被标记为待发货时自动生成**，不需要手工填。页面会顺带反解出真实付款时刻。' },
  { name: '收货地址', source: 'addressId → address', type: 'int', desc: '关联收货地址。地址被买家删除后本字段仍有值，但 `order.address` 为 null，页面会提示「地址已删除」。' },
  { name: '备注', source: 'remark', type: 'text', desc: '买家下单时填写的备注；没填为 null。' },
  { name: '下单时间', source: 'createdAt', type: 'datetime(6)', desc: '订单创建时刻，页面同时附带「几分钟前」的相对时间。' },
  { name: '最后更新', source: 'updatedAt', type: 'datetime(6)', desc: '订单最后一次状态变更或字段更新的时刻。' }
]

const ORDER_FLOW = [
  { from: '待付款', to: ['待发货', '已取消'], note: '买家提交订单。库存已被下单占用，但钱还没到账。' },
  { from: '待发货', to: ['待收货', '已取消'], note: '确认收款后进入。标记时后端自动写入支付单号。' },
  { from: '待收货', to: ['已完成'], note: '商家已发货。此步之后不能再取消订单。' },
  { from: '已完成', to: [], note: '交易结束。终态。' },
  { from: '已取消', to: [], note: '订单作废。终态。' }
]

const ORDER_RULES = [
  '**状态只能逐级向前推进，不能回退**。例如「待收货」无法退回「待发货」——后端 `validateStatusTransition` 会直接拒绝。',
  '**删除「待付款」订单会回补库存**；已付款之后的订单删除**不**回补库存（视为真实成交消耗）。',
  '把「待付款」标记为已付款时，后端自动写入 `paymentNo = \'PAY\' + Date.now()`，无需手工填。',
  '「已完成」与「已取消」是终态，操作列只剩删除按钮。'
]

const PRODUCT_COLUMNS = [
  { name: 'ID', source: 'id', type: 'int', desc: '商品主键。' },
  { name: '商品名称', source: 'name', type: 'varchar(200)', required: true, desc: '商品标题，最长 200 字。' },
  { name: '商品编号', source: 'productId', type: 'varchar(50)', required: true, desc: '对上架的对外编号，**全局唯一**（不是主键 id，别混）。' },
  { name: '商家ID', source: 'merchantId', type: 'int', required: true, desc: '商品归属商家。商家本人才能编辑自己的商品，超管只能查看（除非是自家商品）。' },
  { name: '价格', source: 'price', type: 'decimal(10,2)', required: true, desc: '商品挂牌价。有品种（specs）的商品，各品种可各自定价，此字段为默认价。' },
  { name: '库存', source: 'stock', type: 'int', required: true, desc: '可售数量，默认 0。**库存为 0 的商品后端不允许上架**（返回 1001）：在架时改成 0 会被自动下架，下架时点上架会被拒。' },
  {
    name: '上架状态',
    source: 'status',
    type: 'varchar(20)',
    desc: '是否在售。历史数据里出现过 on/off、online/offline、true/false、1/0 多种形态，前端统一归一后判定，**取不到值时按「在架」处理**。',
    values: ['on = 上架', 'off = 下架']
  },
  { name: '上架时间', source: 'shelfAt', type: 'datetime(3)', desc: '**每次由下架变为上架时刷新**，下架后保留最后一次的上架时间。精度给到毫秒，避免秒级四舍五入导致写入与读回对不上。' },
  {
    name: '封禁下架标记',
    source: 'delistedByBan',
    type: 'tinyint(1)',
    desc: '是否**因所属商家被封禁**而被系统下架。封禁时连带下架的商品会打上这个标记，**解封时只恢复带标记的这批**；商家自己下架的（缺货、暂停售卖）不会被翻上来。商家或管理员显式改过上架状态后，标记立即清零。',
    values: ['1 = 封禁牵连下架', '0 = 否']
  },
  {
    name: '商品种类',
    source: 'category / categories',
    desc: '**双字段并存**：`category` 是单值（服务端保证等于 `categories[0]`），`categories` 是多值 JSON 数组。老数据只有前者且可能不一致，所以前端两列都读、合并去重后再用，主种类排最前。一件商品最多挂 5 个种类。',
    values: ['电脑办公', '家居家具', '手机数码', '食品酒水', '服饰配饰', '母婴玩具', '美妆个护', '图书运动', '宠物户外']
  },
  { name: '状况', source: 'condition', type: 'varchar(20)', desc: '商品新旧程度。列表列名刻意叫「状况」而不是「状态」，避免和上架状态混淆。', values: ['new = 新品', 'used = 二手'] },
  { name: '商品图片', source: 'image / images', desc: '`images[0]` 为主图，`image` 是主图的冗余单值字段（兼容老逻辑）。上限 **5 张**，与后端 FilesInterceptor 的 maxCount 一致。' },
  { name: '商品介绍图', source: 'descriptionImages', type: 'json', desc: '详情页往下滚动时读的说明图组（尺寸/参数/材质长图），与上方图册的 `images` 职责不同。详情页用 `fit="contain"` 整幅展示、不裁切。无介绍图时为 null。' },
  { name: '商品品种', source: 'specs', type: 'json', desc: '规格扁平列表，每项 `{ name, price, stock, image? }`。详情页据此展示品种选择并联动价格/库存。无品种时为 null。' },
  { name: '组合套餐', source: 'bundles', type: 'json', desc: '商家在本商品下配置的组合，每项 `{ name, price?, items:[...] }`。items 里是关联商品的**快照**（productId/productNo/productName/merchantId/price/stock/image/quantity）。' },
  { name: '商品描述', source: 'description', type: 'text', desc: '商品详情正文，长文本。' }
]

const PRODUCT_RULES = [
  '**「库存为 0 不能上架」是后端强校验**，前端所有「上架」入口都要先过这一关，否则用户点了要么没反应、要么必然失败。',
  '**「在架」不能把库存改成 0**：改为 0 会被自动下架，表单里有橙色提示。',
  '商品种类必须与商城端 `vue-project/src/config/categories.js` 的 `short` 名保持一致。历史上两边各造过一套值（电子产品/手机/服装…），结果选任何一项都筛不出商品。新增分类**必须两端一起改**。',
  '商家端 `my-vue-app` 目前还残留一份旧分类清单，尚未与本表对齐 —— 对齐前不要以商家端的下拉项为准。',
  '**封禁商家会连带下架其在架商品并打上 `delistedByBan` 标记**，解封时只自动恢复带标记的这批；商家自己下架的、以及库存为 0 的商品保持下架。'
]

const USER_COLUMNS = [
  { name: 'ID', source: 'id', type: 'int', desc: '用户主键。' },
  { name: '用户名', source: 'username', type: 'varchar(50)', required: true, desc: '登录账号，全局唯一。' },
  { name: '密码', source: 'password', type: 'varchar(255)', desc: '**加密后存储，任何接口都不会返回**。' },
  { name: '手机号', source: 'phone', type: 'varchar(20)', desc: '买家联系方式。收货电话缺失时，订单详情会退回取这里。' },
  { name: '邮箱', source: 'email', type: 'varchar(100)', desc: '全局唯一，可为空。' },
  {
    name: '角色',
    source: 'role',
    type: 'varchar(20)',
    desc: '决定登录端与可见数据范围。**权限判定实际写在 Service 里**，`roles.guard.ts` 是空实现、`@Roles()` 装饰器并不生效。商家这一档还要结合 `merchantId` 才能分清**店主 / 店员** —— 后端列表与详情会直接给出派生字段 `isOwner`，前端不用自己推。',
    values: [
      'admin = 超级管理员',
      'user = 普通用户',
      'merchant + merchantId 为空 = **店主**：自己开的店，持有并保管商家码',
      'merchant + merchantId 非空 = **店员**：用商家码加入该店，操作的是同一份店铺数据'
    ]
  },
  {
    name: '昵称 / 店铺名',
    source: 'nickname',
    type: 'varchar(100)',
    desc: '**同一个字段，两种叫法**：普通用户是「昵称」（微信授权登录时自动带入，订单列表的「买家」列优先显示它）；商家是**「店铺名」**，会出现在用户端商品详情的店铺入口上（为空时买家端回退显示用户名）。'
  },
  { name: '头像', source: 'avatar', type: 'varchar(255)', desc: '头像图片地址。' },
  { name: '简介', source: 'bio', type: 'text', desc: '个人简介。' },
  { name: '生日', source: 'birthday', type: 'date', desc: '只存日期（YYYY-MM-DD），清空传 null。' },
  { name: '账号状态', source: 'isActive', type: 'boolean', desc: '是否启用，默认 true。禁用后无法登录。' },
  { name: '积分', source: 'points', type: 'int', desc: '用户积分，默认 0。' },
  { name: '归属商家', source: 'merchantId', type: 'int', desc: '**店主为空、店员指向所属店主的 id**。全站取数口径 `merchantId ?? id` —— 店员不是另一家店，只是同一家店的另一个操作人。普通用户为空。' },
  { name: '商家码', source: 'merchantCode', type: 'varchar(32)', desc: '**每家店一个 8 位码**，注册商家时**选填**、填了即成为该店店员。码属于「店」不属于账号，只存在店主这条记录上（店员账号该列为空），**生成后不可更改**、再生成会被拒（1001）。' },
  {
    name: '店员权限',
    source: 'permissions',
    type: 'json',
    desc: '仅店员账号有意义。**只做界面级控制**（菜单可见性 + 路由拦截），后端接口层不校验。店主恒为 `null`。',
    values: [
      'null = 未分配，等效全部功能（新店员的默认）',
      '[] = 被收回全部权限，登录后只剩工作台',
      '数组 = 允许这几个模块'
    ]
  },
  { name: '封禁理由', source: 'banReason', type: 'varchar(255)', desc: '封禁时填写的理由。商家登录被拦（2002）与解禁申请里都会回显，所以**有值即表示「因封禁而停用」**。' },
  { name: '封禁时间', source: 'bannedAt', type: 'datetime', desc: '最近一次被封禁的时刻，解封时与 banReason 一并清空。' },
  { name: '最后登录', source: 'lastLoginAt', type: 'datetime', desc: '最后一次成功登录的时刻。' },
  { name: '重置码', source: 'resetCode', type: 'varchar(20)', desc: '**管理员现场生成的 6 位数字**，30 分钟有效、用过即废。接口绝不返回（Service 层显式剔除）。' },
  { name: '重置码过期', source: 'resetCodeExpiresAt', type: 'datetime', desc: '重置码的失效时刻（生成后 30 分钟）。' },
  { name: '注册时间', source: 'createdAt', type: 'datetime(6)', desc: '账号创建时刻。' },
  { name: '最后更新', source: 'updatedAt', type: 'datetime(6)', desc: '账号最后被修改的时刻。' }
]

const USER_WECHAT_COLUMNS = [
  { name: 'openid', source: 'openid', type: 'varchar', desc: '微信小程序用户唯一标识，全局唯一。' },
  { name: 'unionid', source: 'unionid', type: 'varchar', desc: '微信开放平台统一标识，跨应用识别同一用户。' },
  { name: 'sessionKey', source: 'sessionKey', type: 'varchar(50)', desc: '微信会话密钥，**属于敏感字段，不可外泄**。' },
  { name: '性别', source: 'gender', type: 'varchar(10)', desc: '微信资料性别。', values: ['male', 'female', 'unknown'] },
  { name: '国家 / 省份 / 城市', source: 'country / province / city', type: 'varchar(100)', desc: '微信授权携带的所在地信息。' },
  { name: '是否订阅', source: 'isSubscribed', type: 'boolean', desc: '用户是否订阅了服务通知，默认 true。' },
  { name: '订阅时间', source: 'subscribeAt', type: 'datetime', desc: '首次订阅的时刻。' },
  { name: '取消订阅时间', source: 'unsubscribeAt', type: 'datetime', desc: '最后一次取消订阅的时刻。' }
]

const USER_RULES = [
  '**有两套「码」不要混**：`MERCHANT_REGISTER_CODE`（`.env` 里，全局固定长期有效，商家注册用）与用户的 `resetCode`（现场生成的 6 位数字，一次性）。',
  '重置码的权限在 **Service** 里判：仅 `admin` 且仅对 `role === \'user\'` 的用户可发。给商家发码会被拒。',
  '用户列表的搜索支持 `role` / `keyword` / `merchantId` / `page` / `pageSize` 组合筛选。'
]

/* ============================================================
 * 三、其余模块（商家端 / 用户端使用，管理后台只读参考）
 * ============================================================ */
const OTHER_COLUMNS = [
  { name: '购物车 carts', source: 'userId / productId / merchantId / productName / productNo / specName / quantity / image / stock / checked', desc: '用户端加购数据。`checked` 标记是否勾选结算，`stock` 是加购时的库存快照（用于提示失效）。' },
  { name: '收货地址 addresses', source: 'userId / name / phone / province / city / district / detail / isDefault', desc: '收货地址簿。`isDefault` 标记默认地址；订单只存 `addressId`，地址被删后订单仍保留快照语义的关联编号。' },
  { name: '商品评价 reviews', source: 'productId / userId / merchantId / orderId / rating / content / images / status / handledBy / handledAt / handleRemark', desc: '买家评价。`rating` 为评分，`images` 为评价图组；通过 `orderId` 关联到具体订单。`status` 为展示状态（visible 正常 / hidden 已被平台管理员隐藏，隐藏后买家端与商家端都不可见）；`handledBy` / `handledAt` / `handleRemark` 记录处置人、处置时间与处置说明（隐藏不删行，可随时恢复）。' },
  { name: '客服消息 messages', source: 'userId / merchantId / senderRole / content / isRead', desc: '跨端客服会话。`senderRole` 区分发送方（user / merchant），`isRead` 标记已读。前端用轮询拉取。' },
  { name: '上传文件 uploads', source: 'filename / originalName / mimetype / size / url / path / type / userId / relatedId / relatedType', desc: '文件上传记录。`url` 是可访问地址，`relatedId` / `relatedType` 反向关联业务对象。' },
  { name: '首页配置 home_settings', source: 'settings / updatedAt', desc: '首页运营配置，整份以 JSON 存在 `settings` 单列里，管理后台「首页运营」与「限时秒杀」两页读写它。`settings.sale` 是**秒杀场次数组** `[{ startTime, endTime, productIds }]`，每场独立时段与商品；旧版单场字段（`sale.startTime` / `sale.endTime` / `sale.productIds`）只为兼容保留，保存时自动回写成第一场。' }
]

const OTHER_RULES = [
  '以上模块管理后台目前**只读或未开放入口**，字段说明供联调时对照使用。',
  '`home_settings` 是**单行表**：只保留一份配置，保存即整份覆盖。',
  '客服消息的管理后台入口在「消息」模块，采用轮询而非长连接。'
]

/* ============================================================
 * 四、错误码（对照后端 BusinessCode 枚举，逐条核对过）
 * ============================================================ */
const ERROR_CODES = [
  { code: '200', meaning: '成功', desc: '`BusinessCode.SUCCESS`。业务处理成功，`data` 为实际数据。', level: 'ok' },
  { code: '1001', meaning: '参数错误', desc: '`BAD_REQUEST`。DTO 校验不过或违反业务规则，`message` 里带具体原因。例如「库存为 0 不允许上架」「商品种类超出上限」。', level: 'warn' },
  { code: '1002', meaning: '未授权', desc: '`UNAUTHORIZED`。**HTTP 401 会被映射成它**，所以实际表现就是「Token 无效或已过期」。JwtAuthGuard 抛 UnauthorizedException 走的就是这条。', level: 'warn' },
  { code: '1003', meaning: '禁止访问', desc: '`FORBIDDEN`，对应 HTTP 403。登录了但没权限做这件事。', level: 'warn' },
  { code: '1004', meaning: '资源不存在', desc: '`NOT_FOUND`。**注意：404 被统一包成了 HTTP 200 + code 1004**，只看状态码判断不出来，必须读 `code`。', level: 'warn' },
  { code: '1005', meaning: '服务器内部错误', desc: '`INTERNAL_ERROR`，异常过滤器的默认兜底码。未预期异常都会落到这里。', level: 'danger' },
  { code: '2001', meaning: '登录失败', desc: '`LOGIN_FAILED`。用户名或密码错误。', level: 'warn' },
  { code: '2002', meaning: '账号被禁用', desc: '`ACCOUNT_DISABLED`。`users.isActive = false` 的账号无法登录。', level: 'warn' },
  { code: '2003', meaning: '账号已存在', desc: '`ACCOUNT_EXISTS`。注册时用户名或邮箱重复。', level: 'warn' },
  { code: '2004', meaning: '账号不存在', desc: '`ACCOUNT_NOT_FOUND`。', level: 'warn' },
  { code: '2005', meaning: 'Token 无效或过期', desc: '`TOKEN_INVALID`。⚠ 实际链路里 Token 失效多由 JwtAuthGuard 抛出、走 HTTP 401 映射成 **1002**，所以 2005 未必会出现 —— 判断时两个都要兼容。', level: 'warn' },
  { code: '2006', meaning: '权限不足', desc: '`PERMISSION_DENIED`。项目里 `@Roles()` 装饰器**是空实现、不生效**，真正的权限判定写在 Service 里，所以这个码由业务代码手动返回。', level: 'warn' },
  { code: '3001', meaning: '操作失败', desc: '`OPERATION_FAILED`。业务动作执行失败。', level: 'warn' },
  { code: '3002', meaning: '数据不存在', desc: '`DATA_NOT_FOUND`。', level: 'warn' },
  { code: '3003', meaning: '数据已存在', desc: '`DATA_EXISTS`。', level: 'warn' },
  { code: '3004', meaning: '数据被占用', desc: '`DATA_IN_USE`。关联数据还在引用，不能删除。', level: 'warn' },
  { code: '3005', meaning: '重复操作', desc: '`DUPLICATE_OPERATION`。同一动作被重复提交。', level: 'warn' },
  { code: 'HTTP 5xx', meaning: '系统错误走真实状态码', desc: '`HttpExceptionFilter` 对 500 及以上**不包装**，直接返回对应 HTTP 状态码（与业务码是两套机制）。', level: 'danger' }
]

const ERROR_RULES = [
  '**判断请求是否成功要看 `code`，不能只看 HTTP 状态码**：后端把 4xx 一类的业务错误都包成了 HTTP 200。',
  '**只有 5xx 才走真实 HTTP 状态码**，其余一律 HTTP 200 + 业务码。',
  '前端 `src/utils/request.js` 的响应拦截器只做统一报错提示（`ElMessage.error(res.message)`），**不会自动登出、也不会跳登录页**。',
  '错误码定义在 `shop-admin-server/src/common/responses/business-code.enum.ts`，HTTP 状态码 → 业务码的映射在 `http-exception.filter.ts` 的 `mapHttpStatusToBusinessCode()`。',
  '两个前端（管理后台 / 商家端 / 用户端）共用同一个后端，错误码语义完全一致。'
]


/* ============================================================
 * 五、分组装配：页面按顺序渲染成二级菜单
 * ============================================================ */
export const DOC_GROUPS = [
  {
    key: 'common',
    title: '通用约定',
    desc: '所有模块共享的基础规则：响应结构、金额精度、时间时区、敏感字段处理、表名规范。',
    columns: COMMON_COLUMNS,
    rules: COMMON_RULES
  },
  {
    key: 'order',
    title: '订单字段',
    desc: 'orders 表字段与订单状态机。订单里的商品信息都是**下单当时的快照**，不随商品后续改动而变。',
    columns: ORDER_COLUMNS,
    flow: ORDER_FLOW,
    rules: ORDER_RULES
  },
  {
    key: 'product',
    title: '商品字段',
    desc: 'products 表字段。注意「上架状态」与「状况（新品/二手）」是两个完全不同的概念，不要混淆。',
    columns: PRODUCT_COLUMNS,
    rules: PRODUCT_RULES
  },
  {
    key: 'user',
    title: '用户字段',
    desc: 'users 表字段，分「基础资料」与「微信授权」两组。密码与重置码永远不会出现在接口响应里。',
    columns: USER_COLUMNS,
    extra: { title: '微信相关字段', columns: USER_WECHAT_COLUMNS },
    rules: USER_RULES
  },
  {
    key: 'other',
    title: '其它模块',
    desc: '购物车、地址、评价、客服消息、上传、首页配置的字段速查，供联调时对照。',
    columns: OTHER_COLUMNS,
    rules: OTHER_RULES
  },
  {
    key: 'error',
    title: '错误码',
    desc: '统一响应中的 `code` 取值与处理方式，对照后端 BusinessCode 枚举逐条核对。判断成功与否必须读 `code`。',
    columns: ERROR_CODES,
    rules: ERROR_RULES
  }
]

/** 默认展开第一个分组，其余收起 */
export const DEFAULT_DOC_KEY = DOC_GROUPS[0].key
