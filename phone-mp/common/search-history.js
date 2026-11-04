/**
 * 搜索历史（本地）
 *
 * 后端**没有**搜索历史表，所以历史只存在本机：
 * 买家在搜索页每次出结果时记一条，供下次进入快速点选。
 * 这不算「造数据」——记的是真实搜过的词，只是存本机（换设备看不到）。
 *
 * ⚠ uni 的 H5 存储：字符串存裸值，对象/数组会包一层 {type, data} 信封，
 *   这里只读写数组，交给 uni 自己处理格式，别手动 JSON.stringify。
 */

const KEY = 'search_history'
const MAX = 10

/**
 * 兼容旧数据：历史里可能存过 URL 编码的词（`%E8%8B%B1%E5%AF%AF…`）。
 * 读的时候解一次，老用户的历史不用手动清也会变回中文；
 * 不含 %XX 的词原样返回，解码失败也原样返回，不吞字。
 */
const decodeWord = (w) => {
  const s = String(w || '')
  if (!/%[0-9A-Fa-f]{2}/.test(s)) return s
  try {
    return decodeURIComponent(s)
  } catch (e) {
    return s
  }
}

/** 读历史列表（新 → 旧） */
export const listHistory = () => {
  try {
    const raw = uni.getStorageSync(KEY)
    return Array.isArray(raw) ? raw.map(decodeWord).filter(Boolean) : []
  } catch (e) {
    return []
  }
}

/**
 * 记一条搜索词。
 * 同一关键词再次搜索不新增，去重后挪到最前，最多保留 MAX 条。
 */
export const addHistory = (kw) => {
  const word = String(kw || '').trim()
  if (!word) return
  try {
    const next = [word, ...listHistory().filter((it) => it !== word)].slice(0, MAX)
    uni.setStorageSync(KEY, next)
  } catch (e) {
    /* 存储写满等情况静默失败，不影响搜索主流程 */
  }
}

/** 删一条 */
export const removeHistory = (kw) => {
  const word = String(kw || '').trim()
  if (!word) return
  try {
    const next = listHistory().filter((it) => it !== word)
    uni.setStorageSync(KEY, next)
    return next
  } catch (e) {
    return listHistory()
  }
}

/** 清空 */
export const clearHistory = () => {
  try {
    uni.removeStorageSync(KEY)
  } catch (e) {
    /* 忽略 */
  }
}