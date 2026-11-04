// 商品分类 —— 与网页端 vue-project/src/config/categories.js 保持同一份数据
//
// 差异只在 icon：网页端用 Element Plus 图标组件，小程序端没有那套组件库，
// 所以改成 emoji 字符。好处是零依赖、任何端都能渲染；坏处是各端字形略有差异，
// 但对「一眼区分 12 个分类」来说完全够用。
//
// name  —— 必须与网页端路由 name 一致（后续做分类页时按它匹配商品）
// label —— 完整文案，「 / 」分隔的部分就是子类目
// alias —— 后端 category 是自由文本，靠别名兜住各种写法
export const CATEGORIES = [
  {
    name: 'computer',
    label: '电脑 / 办公 / 文具',
    short: '电脑办公',
    icon: '💻',
    alias: ['电子', '3C', '计算机', '笔记本', '台式机', '显示器', '外设', '办公用品', '平板', '主机', '键盘', '鼠标', '打印机'],
  },
  {
    name: 'Furniture',
    label: '家具 / 家居 / 厨具',
    short: '家居家具',
    icon: '🛋️',
    alias: ['家装', '家纺', '日用', '厨卫', '沙发', '床垫', '床品', '桌椅', '书桌', '柜子', '灯具', '窗帘', '枕头'],
  },
  {
    name: 'phone',
    label: '手机 / 通讯 / 数码',
    short: '手机数码',
    icon: '📱',
    alias: ['智能手机', '穿戴', '耳机', '影音', '相机', '音箱', '手表', '充电器', '手机壳', '游戏机'],
  },
  {
    name: 'food',
    label: '食品 / 鲜花 / 酒水',
    short: '食品酒水',
    icon: '☕',
    alias: ['生鲜', '零食', '饮料', '粮油', '水果', '蔬菜', '茶叶', '白酒', '啤酒', '红酒', '牛奶', '坚果', '咖啡', '矿泉水', '调料'],
  },
  {
    name: 'Clothing',
    label: '女装 / 男装 / 配饰',
    short: '服饰配饰',
    icon: '👜',
    alias: ['服饰', '服装', '鞋靴', '箱包', '连衣裙', '衬衫', '牛仔裤', '外套', '羽绒服', '毛衣', '卫衣', '西装', '帽子', '围巾'],
  },
  {
    name: 'Baby',
    label: '母婴 / 童装 / 玩具',
    short: '母婴玩具',
    icon: '🧸',
    alias: ['婴儿', '儿童', '孕产', '奶粉', '纸尿裤', '童装', '玩具', '婴儿车', '奶瓶', '湿巾'],
  },
  {
    name: 'Beauty',
    label: '美妆 / 个护 / 健康',
    short: '美妆个护',
    icon: '💄',
    alias: ['护肤', '彩妆', '洗护', '保健品', '面膜', '口红', '眼霜', '香水', '洗发水', '牙膏', '洗面奶', '防晒霜'],
  },
  {
    name: 'book',
    label: '图书 / 文具 / 运动',
    short: '图书运动',
    icon: '📖',
    alias: ['书籍', '运动户外', '健身', '小说', '教材', '教辅', '篮球', '足球', '羽毛球', '瑜伽', '跑步'],
  },
  {
    name: 'Pet',
    label: '宠物 / 定制 / 户外',
    short: '宠物户外',
    icon: '🐾',
    alias: ['猫', '狗', '露营', '猫粮', '狗粮', '猫砂', '宠物窝', '牵引绳'],
  },
  {
    name: 'appliance',
    label: '家用电器 / 厨房电器 / 生活电器',
    short: '家用电器',
    icon: '🧊',
    alias: ['冰箱', '洗衣机', '厨电', '空调', '电视', '微波炉', '电饭煲', '吸尘器', '热水器', '油烟机', '电风扇', '空气净化器'],
  },
  {
    name: 'shoes',
    label: '鞋靴 / 男鞋 / 女鞋',
    short: '鞋靴',
    icon: '👟',
    alias: ['运动鞋', '皮鞋', '凉鞋', '靴子', '拖鞋', '球鞋', '高跟鞋', '帆布鞋', '马丁靴'],
  },
  {
    name: 'luggage',
    label: '箱包皮具 / 旅行箱 / 女包',
    short: '箱包皮具',
    icon: '🧳',
    alias: ['箱包', '拉杆箱', '手包', '双肩包', '单肩包', '钱包', '手提包', '行李箱', '公文包'],
  },
  {
    name: 'daily',
    label: '日用百货 / 清洁 / 收纳',
    short: '日用百货',
    icon: '🧺',
    alias: ['清洁', '收纳', '日用品', '纸巾', '洗手液', '垃圾袋', '衣架', '洗洁精', '拖把', '毛巾'],
  },
]

/** 去重 + 小写化，便于大小写不敏感的子串匹配（3C / 3c） */
const unique = (list) => [...new Set(list.map((s) => String(s).trim().toLowerCase()).filter(Boolean))]

/** 每个分类的匹配关键字 = label 用「 / 」拆出的子类目 + 别名 */
export const CATEGORY_KEYWORDS = CATEGORIES.reduce((map, item) => {
  const fromLabel = String(item.label).split('/')
  map[item.name] = unique([...fromLabel, ...(item.alias || [])])
  return map
}, {})

export const findCategory = (name) => CATEGORIES.find((item) => item.name === name)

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

/** 商品是否属于该分类；name 为空时一律为 true（首页展示全部） */
export const matchCategory = (product, name) => {
  const keywords = CATEGORY_KEYWORDS[name]
  if (!keywords || !keywords.length) return true
  const categories = productCategories(product)
  if (!categories.length) return false
  return keywords.some((keyword) => categories.some((value) => value.includes(keyword)))
}
