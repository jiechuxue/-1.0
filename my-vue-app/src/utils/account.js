import { ref } from 'vue'
import { getUsername } from '@/utils/storage'

/**
 * 当前登录账号的资料（`GET /auth/profile` 的返回）。
 *
 * 为什么放一个共享 ref，而不是各页面自己读 localStorage：
 * 顶栏的用户名要在「设置 → 个人信息」保存后**立刻**变成新名称，而
 * localStorage 不是响应式的 —— 写进去顶栏也不会重算。用 ref 做中转，
 * 保存方 `setAccountProfile(res)`，顶栏的 computed 自动跟着更新。
 *
 * 布局挂载时（MerchantLayout#syncAccountScope）也会刷一次，这样刚登录
 * 进来顶栏就能显示店铺名而非账号名。
 */
export const accountProfile = ref(null)

/** 写入资料。传 null 表示清空（退出登录时用） */
export function setAccountProfile(profile) {
  accountProfile.value = profile || null
}

/**
 * 顶栏 / 欢迎语这类地方要显示的「名称」：
 * 名称（商家 = 店铺名）→ 账号名 → 兜底文案。
 */
export function displayName(fallback = '商家') {
  return accountProfile.value?.nickname || getUsername() || fallback
}
