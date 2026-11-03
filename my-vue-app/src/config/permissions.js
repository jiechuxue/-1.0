import { ref } from 'vue'
import { storage, getUserId } from '@/utils/storage'

/**
 * 商家端「店员权限」清单 —— 与后端 `STAFF_PERMISSION_KEYS`
 * （shop-admin-server/src/common/utils/staff-permissions.util.ts）**一一对应**，
 * 加权限项时两边都要改。
 *
 * 只做**界面级**控制：侧边菜单可见性 + 路由拦截。后端接口层不校验（口径见后端注释）。
 * 「工作台」刻意不在清单里 —— 它是所有店员都能进的落地页，不参与授权。
 */
export const STAFF_PERMISSIONS = [
  { key: 'products', label: '商品管理', desc: '上架、编辑、下架本店商品与组合套餐' },
  { key: 'orders', label: '订单列表', desc: '查看本店订单并推进发货状态' },
  { key: 'aftersales', label: '售后管理', desc: '处理买家的退款 / 退货申请' },
  { key: 'messages', label: '消息中心', desc: '查看并回复买家咨询' },
  { key: 'reviews', label: '评价管理', desc: '查看买家对本店商品的评价与评分分布' }
  // ⚠ 「商家码」不在这份清单里：它由**身份**控制（菜单/路由 ownerOnly）—— 店主专属，
  // 店员看不到。它不是「店主可下放的授权」，放进这份分配清单会语义相反。
]

export const ALL_PERMISSION_KEYS = STAFF_PERMISSIONS.map((p) => p.key)

/**
 * 身份键按「当前登录账号」隔离（带 `用户id` 后缀）。
 *
 * 同一个浏览器可能同时开着店主号 + 店员号两个标签页（同源共享同一份 localStorage）：
 * 若用全局裸键，两个账号会互相覆盖 —— 店员页刷新后读到店主刚写的 `isOwner='1'`，
 * 身份就变成店主、菜单全放开了。按用户 id 分区后，不同账号各写各的、互不影响。
 *
 * 键名本身由 storage 统一加 `macher.` 前缀，与同源下的买家端彻底隔离。
 */
const scopeSuffix = () => String(getUserId() || '')
const OWNER_KEY = () => `isOwner:${scopeSuffix()}`
const PERMS_KEY = () => `staffPermissions:${scopeSuffix()}`

const readStored = () => {
  const raw = storage.get(PERMS_KEY())
  // 空串 / 无值 = 未知（老登录态）→ 按「全部权限」处理，不拦人
  if (raw === null || raw === '') return null
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * 当前账号身份。用 `ref` 是为了让菜单能跟着变 ——
 * 布局挂载后会拉一次 profile 刷新（店主的权限改动，店员下一次开页面就生效）。
 *
 * `isOwner` 默认按 true 兜底：老登录态没有这个字段时宁可放行，
 * 也不该把正常员工误判成「没权限」而把菜单砍空。
 */
export const isOwner = ref(storage.get(OWNER_KEY(), '') !== '0')

/** 给路由守卫用的存储判定：仅在明确的「店员」键（'0'）下拦截店主专属页 */
export const isOwnerStored = () => storage.get(OWNER_KEY(), '') !== '0'
export const myPermissions = ref(readStored())

/**
 * 登录成功 / 拉到 profile 后调用，把「是否店主 + 本人权限」落进内存与本地存储。
 */
export function applyAccountScope(user) {
  if (!user) return
  // 后端返回了 isOwner 就以它为准；老接口没这个字段时按 merchantId 推：
  // 员工存的 merchantId 是**店主 id**，跟自己的 id 不相等
  const owner =
    typeof user.isOwner === 'boolean'
      ? user.isOwner
      : !user.merchantId || Number(user.merchantId) === Number(user.id)
  isOwner.value = owner
  storage.set(OWNER_KEY(), owner ? '1' : '0')

  // 店主天然全部权限，不存数组（存了反而要额外维护「店主权限」这份数据）
  const perms = owner
    ? null
    : Array.isArray(user.permissions)
      ? user.permissions
      : null
  myPermissions.value = perms
  if (perms === null) {
    storage.remove(PERMS_KEY())
  } else {
    storage.set(PERMS_KEY(), JSON.stringify(perms))
  }
}

/**
 * 该模块 / 路由当前账号能不能进。
 *
 * `myPermissions === null` 表示「未分配」→ 按全部权限处理（新店员的默认口径）。
 */
export function canAccess(key) {
  if (!key) return true
  if (isOwner.value) return true
  if (myPermissions.value === null) return true
  return myPermissions.value.includes(key)
}

/** 退出登录时清掉，避免下一个账号沿用上一个的权限 */
export function clearAccountScope() {
  storage.remove(OWNER_KEY())
  storage.remove(PERMS_KEY())
  isOwner.value = true
  myPermissions.value = null
}

export const permissionLabel = (key) =>
  STAFF_PERMISSIONS.find((p) => p.key === key)?.label || key
