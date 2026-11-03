/**
 * 商品分类（商品种类）的唯一数据源
 *
 * 取值与用户端 `vue-project/src/config/categories.js` 里每个分类的 `short` 名保持一致。
 * 2026-09-24 对齐：原来是「电子产品 / 手机 / 电脑 / 服饰 / 家居 / 食品 / 其他」，
 * 与库里真实数据对不上 —— 用户端的分类匹配是拿商品身上的种类文本去 includes 关键字，
 * 挂一套前台没有的词，商品就等于从所有分类页里消失。
 *
 * ⚠ 这个文件在三个项目里各有一份（用户端 / 商家端 / 管理后台 backend/src/config/categories.js），
 *   没有共享包可依赖，**新增分类要三处一起改**。
 */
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

/** 一个商品最多能挂几个种类：与后端 MAX_PRODUCT_CATEGORIES 一致，改一处要同步另一处 */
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
 * ⚠ 只接受「一件商品」作为入参，不要拿表单对象调用它（表单里可能残留回填的 category，
 *   会把用户刚删掉的种类救回来）。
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
 * 取值与用户端 `vue-project/src/config/categories.js` 的 SUB_CATEGORIES 各子项 `name` 对齐 ——
 * 商户存进商品的小分类名必能归到商城对应子类筛选，无需改商城的 keywords 数组。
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

/** 某个小分类名属于哪个大分类；不在表里返回 undefined */
export const parentOfSubcategory = (sub) =>
  Object.keys(SUBCATEGORIES).find((b) => SUBCATEGORIES[b].includes(sub))
