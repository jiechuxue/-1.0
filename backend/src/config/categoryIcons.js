import {
  Monitor,
  Iphone,
  HomeFilled,
  Food,
  Handbag,
  Sugar,
  MagicStick,
  Reading,
  Guide,
  Refrigerator,
  ShoppingBag,
  Suitcase,
  Goods,
  Headset,
  Camera,
  Watch,
  Printer,
  Van,
  Soccer,
  Bowl,
  MilkTea,
  Brush,
  Scissor,
  Umbrella,
  Box,
  Grid
} from '@element-plus/icons-vue'

/**
 * 一级分类的图标库。
 *
 * 后端 `categories.icon` 存的是 **Element Plus 组件名**（PascalCase，如 'Iphone'），
 * 与菜单图标那套小写别名是两回事 —— 分类图标种类多、且要在卡片上直接渲染，
 * 用组件名最省一层映射。改图标只需在下面 options 里挑一个。
 */
export const CATEGORY_ICON_OPTIONS = [
  { value: 'Grid', label: '通用', icon: Grid },
  { value: 'Monitor', label: '电脑', icon: Monitor },
  { value: 'Iphone', label: '手机', icon: Iphone },
  { value: 'Headset', label: '数码配件', icon: Headset },
  { value: 'Camera', label: '摄影', icon: Camera },
  { value: 'Watch', label: '穿戴', icon: Watch },
  { value: 'HomeFilled', label: '家居', icon: HomeFilled },
  { value: 'Refrigerator', label: '家电', icon: Refrigerator },
  { value: 'Bowl', label: '厨房', icon: Bowl },
  { value: 'Food', label: '食品', icon: Food },
  { value: 'MilkTea', label: '饮品', icon: MilkTea },
  { value: 'Handbag', label: '服饰', icon: Handbag },
  { value: 'MagicStick', label: '美妆', icon: MagicStick },
  { value: 'Brush', label: '个护', icon: Brush },
  { value: 'Sugar', label: '母婴', icon: Sugar },
  { value: 'Soccer', label: '运动', icon: Soccer },
  { value: 'Reading', label: '图书', icon: Reading },
  { value: 'Guide', label: '宠物户外', icon: Guide },
  { value: 'Suitcase', label: '箱包', icon: Suitcase },
  { value: 'ShoppingBag', label: '鞋靴', icon: ShoppingBag },
  { value: 'Scissor', label: '日用', icon: Scissor },
  { value: 'Umbrella', label: '生活', icon: Umbrella },
  { value: 'Van', label: '出行', icon: Van },
  { value: 'Printer', label: '办公', icon: Printer },
  { value: 'Box', label: '其他', icon: Box }
]

/** 组件名 → 组件。未收录的名字统一退回 Goods，不会渲染成空白 */
const ICON_MAP = CATEGORY_ICON_OPTIONS.reduce((map, item) => {
  map[item.value] = item.icon
  return map
}, {})

export const resolveCategoryIcon = (name) => ICON_MAP[name] || Goods

export const categoryIconLabel = (name) =>
  CATEGORY_ICON_OPTIONS.find((o) => o.value === name)?.label || '默认图标'
