/**
 * 商品分类（商品种类）的唯一数据源
 *
 * 取值与商城端 `vue-project/src/config/categories.js` 里的 `short` 名保持一致。
 * 2026-09-24 对齐：原来是「电子产品 / 手机 / 服装 / 食品 / 其他」，
 * 与库里真实数据完全对不上 —— 选任何一项都筛不出商品（库里用的是「手机数码」「服饰配饰」这类）。
 *
 * ⚠ 这里的第一段常量现在是**兜底值**：分类字典已经搬到数据库（categories 表），
 *   由「系统管理 → 分类管理」维护。页面启动时会调 loadCategoryDict() 从
 *   `/api/categories` 拉一次，拉到就用接口的（分类管理里新增/改名/停用立刻生效），
 *   拉不到才回落到下面的常量 —— 所以后台挂了也不会出现「分类下拉是空的」。
 */
import { ref } from 'vue'
import { getCategoryTree } from '@/api/category'

export const PRODUCT_CATEGORIES = [
  '电脑办公',
  '家居家具',
  '手机数码',
  '食品酒水',
  '服饰配饰',
  '母婴玩具',
  '美妆个护',
  '图书运动',
  '宠物户外',
  '家用电器',
  '鞋靴',
  '箱包皮具',
  '日用百货'
]

/** 筛选下拉用：首项「全部」对应空值（空值不参与后端筛选） */
export const CATEGORY_OPTIONS = [
  { label: '全部', value: '' },
  ...PRODUCT_CATEGORIES.map((name) => ({ label: name, value: name }))
]

/**
 * 一个商品最多能挂几个种类。
 * 必须与后端 `MAX_PRODUCT_CATEGORIES`（shop-admin-server/src/modules/products/dto/create-product.dto.ts）
 * 一致：不一致时界面会放过去、接口再回一个 1001，用户看到的是「填写没问题却保存失败」。
 */
export const MAX_PRODUCT_CATEGORIES = 5

/** 清洗一份种类列表：去空白、去空串、去重、截断到上限 */
export const cleanCategories = (list) =>
  [
    ...new Set(
      (Array.isArray(list) ? list : [])
        .map((item) => String(item ?? '').trim())
        .filter(Boolean)
    )
  ].slice(0, MAX_PRODUCT_CATEGORIES)

/**
 * 统一取商品身上的全部种类。
 * 后端有 category（单值，服务端保证等于 categories[0]）与 categories（多值）两列，
 * 老数据只有前者、甚至两列不一致，所以两列都要看、合并去重后再用，主种类排在最前。
 *
 * ⚠ 只接受「一件商品」作为入参。不要拿表单对象调用它 —— 表单里可能残留上次
 *    回填的 category，用户删掉的种类会被它救回来（提交上去就是删不掉）。
 */
export const productCategories = (row) => {
  const bag = []
  if (row?.category) bag.push(row.category)
  if (Array.isArray(row?.categories)) bag.push(...row.categories)
  return cleanCategories(bag)
}

/**
 * 二级分类（2026-10-07）：先选大分类、再选小分类。
 * key 是大分类名（= PRODUCT_CATEGORIES 里的值），value 是小分类树叶名列表。
 * 取值与商城端 `vue-project/src/config/categories.js` 的 SUB_CATEGORIES 各子项 `name`
 * 保持一致，并在三个项目里各存一份 —— 新增分类要三处一起改。
 */
export const SUBCATEGORIES = {
  电脑办公: ['电脑整机', '笔记本', '平板', '显示器', '外设', '办公耗材'],
  家居家具: ['客厅', '卧室', '餐厅', '书桌书柜', '灯具家纺'],
  手机数码: ['手机', '平板', '穿戴', '影音', '相机', '配件'],
  食品酒水: ['生鲜果蔬', '零食', '饮料', '酒水茶咖'],
  服饰配饰: ['女装', '男装', '裤装', '外套', '毛衣', '配饰'],
  母婴玩具: ['奶粉辅食', '纸尿裤', '童装', '玩具', '出行用品'],
  美妆个护: ['护肤', '彩妆', '个护清洁', '香水'],
  图书运动: ['图书', '文具', '运动健身'],
  宠物户外: ['宠物食品', '宠物用品', '户外装备'],
  家用电器: ['冰箱', '洗衣机', '空调', '电视', '厨房电器', '生活电器'],
  鞋靴: ['运动鞋', '皮鞋', '休闲鞋', '凉拖', '女鞋'],
  箱包皮具: ['旅行箱', '双肩包', '单肩包', '钱包', '公文包'],
  日用百货: ['清洁用品', '纸品', '收纳', '家清工具', '洗护日用'],
}

/** 给 el-cascader 用的两级选项树：value/label = 大分类名，children = 叶子 */
export const CATEGORY_TREE = Object.entries(SUBCATEGORIES).map(([label, subs]) => ({
  value: label,
  label,
  children: subs.map((s) => ({ value: s, label: s })),
}))

/** 全部已知小分类名（叶子）集合，用于回填时只点亮已知叶子 */
export const SUBCATEGORY_SET = new Set(Object.values(SUBCATEGORIES).flat())

/**
 * 运行时分类字典（接口版）。
 *
 * 上面那些常量只在接口拿不到时兜底；页面里绑定/判断请一律走下面这几个 ref，
 * 这样「分类管理」里新增或改名后，商品编辑页的下拉不用刷新就能跟上。
 * 由 layouts/AdminLayout.vue 在挂载时调 loadCategoryDict() 载入一次。
 */
export const categoryTree = ref(CATEGORY_TREE)
export const categoryOptions = ref(CATEGORY_OPTIONS)
export const categoryNames = ref(PRODUCT_CATEGORIES)

const subcategorySet = ref(SUBCATEGORY_SET)
const subcategoryParentMap = ref(
  Object.entries(SUBCATEGORIES).reduce((map, [parent, subs]) => {
    for (const sub of subs) map[sub] = parent
    return map
  }, {})
)

/** 是否是个二级（叶子）分类名 */
export const isSubcategory = (name) => subcategorySet.value.has(name)

/** 某个小分类名属于哪个大分类；不在表里返回 undefined */
export const parentOfSubcategory = (sub) => subcategoryParentMap.value[sub]

/** 接口返回的树 → cascader 选项 + 各种索引，一次性替换掉上面的 ref */
const applyCategoryTree = (list) => {
  const names = []
  const options = [{ label: '全部', value: '' }]
  const tree = []
  const subSet = new Set()
  const parentMap = {}

  for (const cat of list) {
    const name = String(cat?.name ?? '').trim()
    if (!name) continue
    names.push(name)
    options.push({ label: name, value: name })

    const children = (cat.children || [])
      .map((k) => String(k?.name ?? '').trim())
      .filter(Boolean)

    tree.push({
      value: name,
      label: name,
      children: children.map((sub) => ({ value: sub, label: sub }))
    })
    for (const sub of children) {
      subSet.add(sub)
      // 同名子分类（「平板」在电脑办公 / 手机数码下都有）取先出现的那个，
      // 与商品只存名字的既有口径一致
      if (parentMap[sub] === undefined) parentMap[sub] = name
    }
  }
  if (!names.length) return

  categoryNames.value = names
  categoryOptions.value = options
  categoryTree.value = tree
  subcategorySet.value = subSet
  subcategoryParentMap.value = parentMap
}

let dictLoading = null
/**
 * 从后端拉分类字典（幂等：并发调用共用同一个请求）。
 * 失败就静默保留兜底常量 —— 分类下拉不该因为一次接口抖动变成空列表。
 */
export const loadCategoryDict = () => {
  if (dictLoading) return dictLoading
  dictLoading = getCategoryTree()
    .then((list) => {
      if (Array.isArray(list)) applyCategoryTree(list)
      return true
    })
    .catch(() => false)
    .finally(() => {
      dictLoading = null
    })
  return dictLoading
}
