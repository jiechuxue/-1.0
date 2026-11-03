import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getUserInfo, updateUserInfo } from '@/api/user'
import { fromNow, formatDate } from '@/utils/format'
import { getUserId } from '@/utils/auth'
import { toDisplayUrl } from '@/utils/image'

const GENDER_LABEL = { male: '男', female: '女' }
const ROLE_LABEL = { user: '普通用户', admin: '管理员', merchant: '商家' }

/** 当前登录用户 id；未登录返回 null（登录态判定统一走 utils/auth） */
const readUserId = () => getUserId() || null

/** 后端 GET/PATCH /users/:id 会把 password（bcrypt 哈希）也返回，没必要留在内存里 */
const stripSecret = (user) => {
  if (!user) return null
  const { password, sessionKey, openid, unionid, ...rest } = user
  return rest
}

/**
 * 用户资料 store —— 个人信息页 / 安全设置页 / 顶部头像共用的唯一数据源。
 *
 * 为什么要有这层：原来两页各拉各的、各改各的，于是「在安全设置页改了邮箱，
 * 基本信息页还是旧值」，顶部头像更是写死的 CDN 链接，改完头像完全不生效。
 */
export const useUserStore = defineStore('user', () => {
  const profile = ref(null)
  const loading = ref(false)
  // 并发去重：多个组件同时挂载时只发一次请求
  let inflight = null

  const isLogin = computed(() => !!readUserId())

  const fetchProfile = async (force = false) => {
    if (!isLogin.value) return null
    if (profile.value && !force) return profile.value
    if (inflight) return inflight

    loading.value = true
    inflight = (async () => {
      try {
        const res = await getUserInfo(readUserId())
        profile.value = stripSecret(res.data)
        return profile.value
      } finally {
        loading.value = false
        inflight = null
      }
    })()
    return inflight
  }

  /**
   * 提交修改。刻意用后端返回的实体的整体覆盖本地对象（而不是本地 merge）：
   * 后端可能会有回写字段，本地 merge 容易漏（订单模块就栽过这个坑）。
   */
  const patchProfile = async (payload) => {
    if (!isLogin.value) throw { message: '登录信息已失效，请重新登录' }
    const res = await updateUserInfo(readUserId(), payload)
    profile.value = stripSecret(res.data) || profile.value
    return profile.value
  }

  const clear = () => {
    profile.value = null
    inflight = null
  }

  /* ---------- 展示用派生值 ---------- */

  const displayName = computed(
    () => profile.value?.nickname?.trim() || profile.value?.username || '未设置昵称',
  )
  /**
   * 头像地址。库里存的可能是 `http://127.0.0.1:3000/uploads/xxx.jpg`
   * （上传时后端按请求 Host 拼的地址，浏览器根本连不上），
   * 这里统一归一化成同源 `/uploads/xxx.jpg`，交给 nginx 反代取图。
   * 详见 utils/image.js 的说明。
   */
  const avatar = computed(() => toDisplayUrl(profile.value?.avatar))
  /** 无头像时的占位字符 */
  const initial = computed(() => (displayName.value || '?').trim().charAt(0).toUpperCase())
  const genderLabel = computed(() => GENDER_LABEL[profile.value?.gender] || '未设置')
  const roleLabel = computed(() => ROLE_LABEL[profile.value?.role] || profile.value?.role || '—')
  const joinedAt = computed(() => formatDate(profile.value?.createdAt))
  const lastLoginText = computed(() => fromNow(profile.value?.lastLoginAt))

  return {
    profile,
    loading,
    isLogin,
    fetchProfile,
    patchProfile,
    clear,
    displayName,
    avatar,
    initial,
    genderLabel,
    roleLabel,
    joinedAt,
    lastLoginText,
  }
})
