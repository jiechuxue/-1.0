/**
 * 时间格式化工具
 *
 * 背景（重要）：
 *   数据库里存的是本地时间（MySQL 时区 SYSTEM / +08:00），例如 2026-09-22 13:53:19。
 *   但 TypeORM 查出 Date 后，经 JSON 序列化会转成 UTC 字符串：2026-09-22T05:53:19.007Z。
 *   如果前端把这个字符串直接渲染出来，界面时间会比真实时间少 8 小时（显示 05:53）。
 *
 *   因此所有时间字段统一走 formatTime：先 new Date() 解析出真实时刻，
 *   再按浏览器本地时区输出，保证界面时间与系统时间一致。
 */

const pad = (n) => String(n).padStart(2, '0')

/** 把可能是 Date / 时间戳 / 字符串的值解析成 Date，失败返回 null */
const toDate = (value) => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'number') {
    const d = new Date(value)
    return Number.isNaN(d.getTime()) ? null : d
  }
  if (typeof value === 'string') {
    const d = new Date(value)
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}

/**
 * 格式化为本地时间：2026-09-22 13:53:19
 * 空值返回 '—'，无法解析的值原样返回（避免把普通文本吃掉）
 */
export const formatTime = (value) => {
  if (value === null || value === undefined || value === '') return '—'
  const date = toDate(value)
  if (!date) return String(value)
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  )
}

/**
 * 格式化为本地日期：2026-09-22
 */
export const formatDate = (value) => {
  if (value === null || value === undefined || value === '') return '—'
  const date = toDate(value)
  if (!date) return String(value)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * 判断某个值是否是时间型数据（Date 实例，或能解析成时间且原串长得像时间的字符串）
 * 用于详情弹窗里自动识别时间字段
 */
export const isTimeLike = (value) => {
  if (value instanceof Date) return true
  if (typeof value !== 'string') return false
  // 只认 ISO 风格，避免把 "2026" 这种普通数字串误判成时间
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value)) return false
  return toDate(value) !== null
}
