/**
 * 列表分页偏好
 * 记住「每页多少条」，刷新页面或重新进入列表页时沿用上次的选择（存 localStorage）。
 * 商品 / 订单 / 用户 三个列表页共用同一份偏好，统一改到一起改。
 */

const PAGE_SIZE_KEY = 'adminPageSize'

// 必须与各页 el-pagination 的 :page-sizes 保持一致；
// 否则存进去的值会被判为非法，加载时静默回退默认值
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]
const DEFAULT_PAGE_SIZE = 10

/** 读取记住的每页条数，非法值（被改坏 / 不在选项内）回退默认 */
export function loadPageSize() {
  const size = Number(localStorage.getItem(PAGE_SIZE_KEY))
  return PAGE_SIZE_OPTIONS.includes(size) ? size : DEFAULT_PAGE_SIZE
}

/** 用户切换每页条数时写回，非法值直接忽略 */
export function savePageSize(size) {
  const next = Number(size)
  if (!PAGE_SIZE_OPTIONS.includes(next)) return
  localStorage.setItem(PAGE_SIZE_KEY, String(next))
}
