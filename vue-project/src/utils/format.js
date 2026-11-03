// 展示层格式化工具

const pad = (n) => String(n).padStart(2, '0')

/**
 * 把后端返回的时间格式化为 yyyy-MM-dd HH:mm
 * 后端返回 ISO 字符串（2026-09-21T02:35:31.000Z）或 MySQL DATETIME 字符串，
 * 空值 / 非法值统一返回 fallback，避免页面上出现 Invalid Date。
 */
export const formatDateTime = (value, fallback = '—') => {
  if (!value) return fallback
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return fallback
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 只到日期：yyyy-MM-dd */
export const formatDate = (value, fallback = '—') => {
  if (!value) return fallback
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return fallback
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 相对时间：刚刚 / 3 分钟前 / 2 天前，超过 30 天回落到具体日期 */
export const fromNow = (value, fallback = '—') => {
  if (!value) return fallback
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return fallback
  const diff = Date.now() - d.getTime()
  if (diff < 0) return formatDateTime(value, fallback)
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return '刚刚'
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  if (diff < 30 * day) return `${Math.floor(diff / day)} 天前`
  return formatDate(value, fallback)
}
