import { getUserList, getUserInfo } from '@/api/user'

/**
 * 审核人 / 处理人 / 发送人：实体里只存了账号 id，页面要显示人名。
 *
 * 这些 id 绝大多数是管理员账号，总量很小 —— 先拉一次 role=admin 的列表整体缓存，
 * 命中不了再按 id 单查（例如售后单的处理人是商家店员，不在 admin 列表里）。
 * 查不到一律返回空串，由页面显示「ID x」，**不编造名字**。
 *
 * ⚠ 缓存是模块级的：同一次会话里反复开详情不会重复打接口。
 */
const cache = new Map()
let adminLoaded = false
let adminLoading = null

const nameOf = (u) => (u ? u.nickname || u.username || '' : '')

const loadAdmins = () => {
  if (adminLoaded) return Promise.resolve()
  if (!adminLoading) {
    adminLoading = getUserList({ role: 'admin', page: 1, pageSize: 100 })
      .then((res) => {
        ;(res?.list || []).forEach((u) => {
          cache.set(Number(u.id), nameOf(u))
        })
        adminLoaded = true
      })
      .catch(() => {
        // 拉不到不算失败：下面会按 id 逐个兜底查
      })
      .finally(() => {
        adminLoading = null
      })
  }
  return adminLoading
}

/**
 * 批量解析 id → 名字。
 * @param {(number|string|null|undefined)[]} ids
 * @returns {Promise<Map<number, string>>} 查不到的名字是空串
 */
export const resolveUserNames = async (ids = []) => {
  const uniq = [
    ...new Set(
      ids
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n > 0)
    )
  ]
  const map = new Map()
  if (!uniq.length) return map

  await loadAdmins()
  uniq.forEach((id) => {
    if (cache.has(id)) map.set(id, cache.get(id))
  })

  await Promise.all(
    uniq
      .filter((id) => !map.has(id))
      .map(async (id) => {
        try {
          const u = await getUserInfo(id)
          const name = nameOf(u)
          cache.set(id, name)
          map.set(id, name)
        } catch (e) {
          // 账号可能已被删除，留空让页面退化成显示 ID
          map.set(id, '')
        }
      })
  )

  return map
}
