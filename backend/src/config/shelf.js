/**
 * 商品「上架 / 下架」的判定与展示规则（管理后台）。
 *
 * ⚠ 这里的判定必须和商家端 `my-vue-app/src/views/products/index.vue` 里那套
 * `getShelfStatusValue` / `isSoldOut` / `isOnShelf` 保持一致 —— 两端读的是同一个后端接口，
 * 字段形态一样，判定分叉的话同一条商品会在两个后台显示出不同的状态。
 *
 * 为什么要一长串兜底：后端不同接口历史上返回过 `on/off`、`online/offline`、
 * `true/false`、`1/0` 等形态。**取不到状态时一律按「在架」处理** ——
 * 缺字段不该让商品凭空变成下架（同 `isInStock` 的理由）。
 */

/** 搜索栏「上架状态」筛选的下拉项；'' 表示「全部」，发请求前要转成 undefined */
export const SHELF_STATUS_OPTIONS = [
  { label: '上架', value: 'on' },
  { label: '下架', value: 'off' }
]

const TRUTHY = [true, 'true', 1, 'on', 'on_sale', 'online', '上架']
const FALSY = [false, 'false', 0, 'off', 'off_sale', 'offline', '下架']

/** 把各种历史形态归一到 'on' | 'off'，认不出来按 'on' */
export const getShelfStatusValue = (value) => {
  if (TRUTHY.includes(value)) return 'on'
  if (FALSY.includes(value)) return 'off'
  return 'on'
}

/** 列表行里的状态字段名不统一，按优先级依次尝试 */
const rawStatusOf = (row) =>
  row?.status ?? row?.shelfStatus ?? row?.isOnSale ?? row?.isOnShelf

/** 商品当前是否在架 */
export const isOnShelf = (row) => getShelfStatusValue(rawStatusOf(row)) === 'on'

/** 「上架 / 下架」这个动作的文字 */
export const shelfActionText = (row) => (isOnShelf(row) ? '下架' : '上架')

/** 点击后要切到的目标状态 */
export const nextShelfStatus = (row) => (isOnShelf(row) ? 'off' : 'on')

/**
 * 是否已售罄。库存为 0 的商品后端**不允许上架**（会返回 1001），
 * 所以在架时把库存改成 0 会被自动下架、下架时点「上架」会被直接拒掉。
 * 前端所有「上架」入口都要先过这一关，免得点了没反应或者必然失败。
 */
export const isSoldOut = (row) => Number(row?.stock ?? 0) <= 0

/** 「上架」按钮要不要禁用：已经下架 + 还没货 → 点了也没意义 */
export const shelfToggleDisabled = (row) => !isOnShelf(row) && isSoldOut(row)

/** 禁用时的悬停说明（没禁用就返回空串） */
export const shelfToggleTip = (row) =>
  shelfToggleDisabled(row) ? '库存为 0，无法上架，请先补充库存' : ''

/** 列表里「状态」列的标签样式：上架=绿，下架=灰 */
export const shelfStatusTag = (row) =>
  isOnShelf(row)
    ? { label: '上架', type: 'success' }
    : { label: '下架', type: 'info' }
