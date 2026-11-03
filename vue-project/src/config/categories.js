// src/config/categories.js
// 商品分类的唯一数据源：侧边栏、分类页标题、商品过滤都从这里取，避免多处硬编码
import {
  Monitor,
  House,
  Iphone,
  CoffeeCup,
  Handbag,
  Bicycle,
  MagicStick,
  Reading,
  Umbrella,
  Refrigerator,
  Goods,
  Suitcase,
  Box,
} from '@element-plus/icons-vue'

/**
 * name  —— 必须与 router 中的路由 name 一致
 * label —— 侧边栏 / 分类页标题用的完整文案，用「 / 」分隔的就是该分类的子类目
 * short —— 顶部导航用的紧凑文案
 * alias —— 后端 category 字段可能出现的其他写法（后端是自由文本，没有枚举，只能靠别名兜）
 */
export const CATEGORIES = [
  {
    name: 'computer',
    label: '电脑 / 办公 / 文具',
    short: '电脑办公',
    icon: Monitor,
    alias: ['电子', '3C', '计算机', '笔记本', '台式机', '显示器', '外设', '办公用品', '平板', '主机', '键盘', '鼠标', '打印机'],
  },
  {
    name: 'Furniture',
    label: '家具 / 家居 / 厨具',
    short: '家居家具',
    icon: House,
    alias: ['家装', '家纺', '日用', '厨卫', '沙发', '床垫', '床品', '桌椅', '书桌', '柜子', '灯具', '窗帘', '枕头'],
  },
  {
    name: 'phone',
    label: '手机 / 通讯 / 数码',
    short: '手机数码',
    icon: Iphone,
    alias: ['智能手机', '穿戴', '耳机', '影音', '相机', '音箱', '手表', '充电器', '手机壳', '游戏机'],
  },
  {
    name: 'food',
    label: '食品 / 鲜花 / 酒水',
    short: '食品酒水',
    icon: CoffeeCup,
    alias: ['生鲜', '零食', '饮料', '粮油', '水果', '蔬菜', '茶叶', '白酒', '啤酒', '红酒', '牛奶', '坚果', '咖啡', '矿泉水', '调料'],
  },
  {
    name: 'Clothing',
    label: '女装 / 男装 / 配饰',
    short: '服饰配饰',
    icon: Handbag,
    alias: ['服饰', '服装', '鞋靴', '箱包', '连衣裙', '衬衫', '牛仔裤', '外套', '羽绒服', '毛衣', '卫衣', '西装', '帽子', '围巾'],
  },
  {
    name: 'Baby',
    label: '母婴 / 童装 / 玩具',
    short: '母婴玩具',
    icon: Bicycle,
    alias: ['婴儿', '儿童', '孕产', '奶粉', '纸尿裤', '童装', '玩具', '婴儿车', '奶瓶', '湿巾'],
  },
  {
    name: 'Beauty',
    label: '美妆 / 个护 / 健康',
    short: '美妆个护',
    icon: MagicStick,
    alias: ['护肤', '彩妆', '洗护', '保健品', '面膜', '口红', '眼霜', '香水', '洗发水', '牙膏', '洗面奶', '防晒霜'],
  },
  {
    name: 'book',
    label: '图书 / 文具 / 运动',
    short: '图书运动',
    icon: Reading,
    alias: ['书籍', '运动户外', '健身', '小说', '教材', '教辅', '篮球', '足球', '羽毛球', '瑜伽', '跑步'],
  },
  {
    name: 'Pet',
    label: '宠物 / 定制 / 户外',
    short: '宠物户外',
    icon: Umbrella,
    alias: ['猫', '狗', '露营', '猫粮', '狗粮', '猫砂', '宠物窝', '牵引绳'],
  },
  {
    name: 'appliance',
    label: '家用电器 / 厨房电器 / 生活电器',
    short: '家用电器',
    icon: Refrigerator,
    alias: ['冰箱', '洗衣机', '厨电', '空调', '电视', '微波炉', '电饭煲', '吸尘器', '热水器', '油烟机', '电风扇', '空气净化器'],
  },
  {
    name: 'shoes',
    label: '鞋靴 / 男鞋 / 女鞋',
    short: '鞋靴',
    icon: Goods,
    alias: ['运动鞋', '皮鞋', '凉鞋', '靴子', '拖鞋', '球鞋', '高跟鞋', '帆布鞋', '马丁靴'],
  },
  {
    name: 'luggage',
    label: '箱包皮具 / 旅行箱 / 女包',
    short: '箱包皮具',
    icon: Suitcase,
    alias: ['箱包', '拉杆箱', '手包', '双肩包', '单肩包', '钱包', '手提包', '行李箱', '公文包'],
  },
  {
    name: 'daily',
    label: '日用百货 / 清洁 / 收纳',
    short: '日用百货',
    icon: Box,
    alias: ['清洁', '收纳', '日用品', '纸巾', '洗手液', '垃圾袋', '衣架', '洗洁精', '拖把', '毛巾'],
  },
]

/** 把小写化后的关键字塞进数组并去重（便于大小写不敏感的子串匹配，例如 3C / 3c） */
const unique = (list) => [...new Set(list.map((s) => String(s).trim().toLowerCase()).filter(Boolean))]

/**
 * 每个分类的匹配关键字 = label 用「 / 」拆出的子类目 + 别名
 * 例：computer -> ['电脑','办公','文具', '电子','3c','计算机',...]
 *     后端的 category 是「电子产品」时，靠 '电子' 命中
 */
export const CATEGORY_KEYWORDS = CATEGORIES.reduce((map, item) => {
  const fromLabel = String(item.label).split('/')
  map[item.name] = unique([...fromLabel, ...(item.alias || [])])
  return map
}, {})

/** 根据路由 name 找到分类配置 */
export const findCategory = (routeName) =>
  CATEGORIES.find((item) => item.name === routeName)

/** 某个路由对应的匹配关键字；非分类页返回空数组（表示不过滤） */
export const keywordsOf = (routeName) => CATEGORY_KEYWORDS[routeName] || []

/**
 * 取商品身上的全部类目文本。
 * 后端商品表有两列：category（单个字符串）与 categories（数组），两列都要看，
 * 只匹配 category 会漏掉只填了 categories 的商品。
 */
export const productCategories = (product) => {
  const bag = []
  if (product?.category) bag.push(product.category)
  if (Array.isArray(product?.categories)) bag.push(...product.categories)
  return unique(bag)
}

/**
 * 商品是否属于该分类。
 * routeName 为空或不是分类页时一律返回 true（首页展示全部商品）。
 */
export const matchCategory = (product, routeName) => {
  const keywords = keywordsOf(routeName)
  if (!keywords.length) return true

  const categories = productCategories(product)
  if (!categories.length) return false

  return keywords.some((keyword) => categories.some((value) => value.includes(keyword)))
}

/**
 * 分类页内的子类目筛选（2026-10-06）。
 * key 必须是 CATEGORIES 里的路由 name；每项 `{ name, keywords }`：
 *   name     —— 子类目显示名（分类页筛选条上的胶囊）
 *   keywords —— 匹配词，命中某个即归入该子类目，规则与顶层 matchCategory 的 includes 一致
 * 落在某子类目下的商品，前提还得先通过顶层 matchCategory（在 ProductGrid 里分层叠加）。
 */
export const SUB_CATEGORIES = {
  computer: [
    { name: '电脑整机', keywords: ['电脑', '台式机', '一体机', '主机'] },
    { name: '笔记本', keywords: ['笔记本', '平板', '2in1'] },
    { name: '平板', keywords: ['笔记本', '平板', '2in1'] },
    { name: '显示器', keywords: ['显示器', '屏幕'] },
    { name: '外设', keywords: ['键盘', '鼠标', '摄像头', '麦克风'] },
    { name: '办公耗材', keywords: ['打印机', '复印机', '硒鼓', '墨水', '办公用品', '文具'] },
  ],
  Furniture: [
    { name: '客厅', keywords: ['沙发', '茶几', '电视柜'] },
    { name: '卧室', keywords: ['床垫', '床品', '枕头', '四件套', '衣柜'] },
    { name: '餐厅', keywords: ['餐桌', '餐椅', '餐具'] },
    { name: '书桌书柜', keywords: ['书桌', '书柜', '置物架'] },
    { name: '灯具家纺', keywords: ['灯具', '台灯', '窗帘', '毯'] },
  ],
  phone: [
    { name: '手机', keywords: ['手机'] },
    { name: '平板', keywords: ['平板', '手表', '手环'] },
    { name: '穿戴', keywords: ['平板', '手表', '手环'] },
    { name: '影音', keywords: ['耳机', '音箱', '音响', '麦克风'] },
    { name: '相机', keywords: ['相机', '单反', '微单', '镜头'] },
    { name: '配件', keywords: ['充电器', '充电宝', '数据线', '手机壳'] },
  ],
  food: [
    { name: '生鲜果蔬', keywords: ['生鲜', '水果', '蔬菜', '肉'] },
    { name: '零食', keywords: ['零食', '坚果', '糖果', '饼干', '巧克力'] },
    { name: '饮料', keywords: ['饮料', '牛奶', '酸奶', '果汁', '矿泉水'] },
    { name: '酒水茶咖', keywords: ['白酒', '啤酒', '红酒', '茶叶', '咖啡'] },
  ],
  Clothing: [
    { name: '女装', keywords: ['女装', '连衣裙', '半身裙', '裙子'] },
    { name: '男装', keywords: ['男装', '衬衫', '西装', '夹克', '卫衣'] },
    { name: '裤装', keywords: ['牛仔裤', '长裤', '短裤', '工装裤'] },
    { name: '外套', keywords: ['外套', '羽绒服', '大衣', '毛衣', '针织'] },
    { name: '毛衣', keywords: ['外套', '羽绒服', '大衣', '毛衣', '针织'] },
    { name: '配饰', keywords: ['帽子', '围巾', '手套', '项链', '耳环', '首饰'] },
  ],
  Baby: [
    { name: '奶粉辅食', keywords: ['奶粉', '辅食', '米粉'] },
    { name: '纸尿裤', keywords: ['纸尿裤', '拉拉裤', '湿巾'] },
    { name: '童装', keywords: ['童装', '童鞋', '婴童'] },
    { name: '玩具', keywords: ['玩具', '积木', '拼图', '毛绒'] },
    { name: '出行用品', keywords: ['婴儿车', '推车', '安全座椅', '奶瓶'] },
  ],
  Beauty: [
    { name: '护肤', keywords: ['护肤', '面霜', '精华', '面膜', '眼霜', '水乳'] },
    { name: '彩妆', keywords: ['彩妆', '口红', '粉底', '眼影', '眼线'] },
    { name: '个护清洁', keywords: ['洗发水', '护发素', '沐浴露', '牙膏', '香皂'] },
    { name: '香水', keywords: ['香水', '香氛'] },
  ],
  book: [
    { name: '图书', keywords: ['图书', '书籍', '小说', '文学', '教材', '教辅', '绘本'] },
    { name: '文具', keywords: ['文具', '笔记本', '钢笔'] },
    { name: '运动健身', keywords: ['运动', '健身', '瑜伽', '跑步', '篮球', '足球', '羽毛球', '哑铃'] },
  ],
  Pet: [
    { name: '宠物食品', keywords: ['猫粮', '狗粮', '宠物粮'] },
    { name: '宠物用品', keywords: ['猫砂', '宠物窝', '牵引绳', '宠物玩具'] },
    { name: '户外装备', keywords: ['露营', '帐篷', '睡袋', '登山'] },
  ],
  appliance: [
    { name: '冰箱', keywords: ['冰箱', '冷柜'] },
    { name: '洗衣机', keywords: ['洗衣机', '干衣机'] },
    { name: '空调', keywords: ['空调'] },
    { name: '电视', keywords: ['电视', '投影机'] },
    { name: '厨房电器', keywords: ['微波炉', '电饭煲', '烤箱', '空气炸锅', '电磁炉'] },
    { name: '生活电器', keywords: ['吸尘器', '扫地机器人', '净化器', '加湿器', '电风扇', '热水器', '油烟机'] },
  ],
  shoes: [
    { name: '运动鞋', keywords: ['运动鞋', '球鞋', '跑鞋', '篮球鞋'] },
    { name: '皮鞋', keywords: ['皮鞋'] },
    { name: '休闲鞋', keywords: ['帆布鞋', '板鞋', '马丁靴', '乐福鞋'] },
    { name: '凉拖', keywords: ['凉鞋', '拖鞋'] },
    { name: '女鞋', keywords: ['高跟鞋', '单鞋', '靴子', '雪地靴'] },
  ],
  luggage: [
    { name: '旅行箱', keywords: ['旅行箱', '行李箱', '拉杆箱'] },
    { name: '双肩包', keywords: ['双肩包', '背包', '电脑包'] },
    { name: '单肩包', keywords: ['单肩包', '手提包', '托特包', '斜挎包'] },
    { name: '钱包', keywords: ['钱包', '卡包', '手包', '皮带', '皮具'] },
    { name: '公文包', keywords: ['公文包'] },
  ],
  daily: [
    { name: '清洁用品', keywords: ['清洁', '洗洁精', '洗衣液', '消毒液', '洁厕', '拖把'] },
    { name: '纸品', keywords: ['纸巾', '卷纸', '抽纸', '湿巾'] },
    { name: '收纳', keywords: ['收纳', '收纳箱', '衣架', '储物盒'] },
    { name: '家清工具', keywords: ['垃圾袋', '手套', '抹布'] },
    { name: '洗护日用', keywords: ['洗手液', '香皂', '毛巾', '牙刷'] },
  ],
}
