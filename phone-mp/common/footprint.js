/**
 * 浏览足迹（本地）
 *
 * 后端**没有**浏览记录表，所以足迹只能存在本机：
 * 买家在商品详情页停留时记一条，足迹页按天读出来。
 * 这不算「造数据」——记的是真实发生过的浏览行为，
 * 只是存储位置在本地而不是服务端（换设备看不到，这是本方案的既有代价）。
 *
 * ⚠ uni 的 H5 存储：字符串存裸值，对象/数组会包一层 {type, data} 信封，
 *   这里只读写数组，交给 uni 自己处理格式，别手动 JSON.stringify。
 */

const KEY = 'footprints'
const MAX = 100

/** 读原始列表（新 → 旧） */
export const listFootprints = () => {
  try {
    const raw = uni.getStorageSync(KEY)
    return Array.isArray(raw) ? raw : []
  } catch (e) {
    return []
  }
}

/**
 * 记一条浏览。
 * 同一商品再次浏览不新增，只更新时间和（可能变了的）价格/规格，并挪到最前。
 */
export const addFootprint = (item) => {
  if (!item || !item.productId) return
  const now = Date.now()
  const row = {
    productId: Number(item.productId),
    name: String(item.name || ''),
    specName: String(item.specName || ''),
    price: Number(item.price) || 0,
    image: String(item.image || ''),
    viewedAt: now,
  }
  try {
    const rest = listFootprints().filter((it) => Number(it.productId) !== row.productId)
    const next = [row, ...rest].slice(0, MAX)
    uni.setStorageSync(KEY, next)
  } catch (e) {
    /* 存储写满等情况静默失败，不影响浏览主流程 */
  }
}

/** 删一条 */
export const removeFootprint = (productId) => {
  try {
    const next = listFootprints().filter((it) => Number(it.productId) !== Number(productId))
    uni.setStorageSync(KEY, next)
    return next
  } catch (e) {
    return listFootprints()
  }
}

/** 清空 */
export const clearFootprints = () => {
  try {
    uni.removeStorageSync(KEY)
  } catch (e) {
    /* 忽略 */
  }
}

/** 按「今天 / 昨天 / 本周更早」分组的展示口径（只保留最近 30 天） */
export const groupFootprints = () => {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startOfYesterday = startOfToday - 24 * 3600 * 1000
  const startOf7 = startOfToday - 6 * 24 * 3600 * 1000
  const startOf30 = startOfToday - 29 * 24 * 3600 * 1000

  const groups = []
  const push = (label, items) => {
    if (items.length) groups.push({ label, items })
  }

  const all = listFootprints().filter((it) => Number(it.viewedAt) >= startOf30)
  push('今天', all.filter((it) => it.viewedAt >= startOfToday))
  push('昨天', all.filter((it) => it.viewedAt >= startOfYesterday && it.viewedAt < startOfToday))
  push('本周更早', all.filter((it) => it.viewedAt >= startOf7 && it.viewedAt < startOfYesterday))
  push('更早', all.filter((it) => it.viewedAt < startOf7))
  return groups
}
