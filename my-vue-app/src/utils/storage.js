/**
 * 商家端本地存储的唯一出口（带命名空间前缀）
 * ============================================================================
 * 背景：商家端以**子路径** /macher/ 与买家端（根路径 /）部署在同一个域名下。
 *
 * localStorage 是按 **origin**（协议 + 域名 + 端口）隔离的，**路径不参与隔离**。
 * 所以 /macher/ 和 / 共享同一份 localStorage —— 两边原本都用裸键 `token` / `userId`，
 * 谁后登录谁把对方的值覆盖掉：
 *
 *   ① 买家端登录 → localStorage.token = 买家 token
 *   ② 商家端登录 → localStorage.token = 商家 token（买家那笔被覆盖）
 *   ③ 买家端下一个请求带上商家 token → 后端鉴权失败 / 角色不符 → 被踢回登录页
 *
 * 后端是纯无状态 JWT（签发后不落库、没有单会话限制），所以「顶号」不是后端踢人，
 * 而是前端共用键造成的串号。解法：商家端所有键统一加 `macher.` 前缀，与买家端隔离。
 *
 * ⚠ 新增任何商家端本地存储，都必须走这里，不要再直接调 localStorage。
 */
export const PREFIX = 'macher.'

/** 存储键名（不含前缀） */
export const KEYS = {
  token: 'token',
  userId: 'userId',
  merchantId: 'merchantId',
  username: 'username',
  uiFontSize: 'uiFontSize',
  uiMenuLayout: 'uiMenuLayout'
}

const withPrefix = (key) => PREFIX + key

export const storage = {
  /** 读字符串，不存在返回 fallback */
  get(key, fallback = null) {
    try {
      const value = localStorage.getItem(withPrefix(key))
      return value === null ? fallback : value
    } catch {
      // 隐私模式 / 存储被禁用：当成没有值，别让整页崩掉
      return fallback
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(withPrefix(key), String(value))
    } catch {
      /* 写入失败不影响本次会话（内存里仍有值） */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(withPrefix(key))
    } catch {
      /* 忽略 */
    }
  }
}

/* ============================ 登录态 ============================ */

/** 原始 token（请求拦截器需要），未登录返回空串 */
export const getToken = () => storage.get(KEYS.token, '') || ''

/** 是否已登录 */
export const isLoggedIn = () => !!getToken()

/** 当前账号 id，未登录 / 值损坏返回 0 */
export const getUserId = () => {
  const id = Number(storage.get(KEYS.userId))
  return Number.isFinite(id) && id > 0 ? id : 0
}

/**
 * 「有效商家 id」：店主 = 自己，员工账号 = 所属店主。
 * 商品 / 订单 / 售后 / 会话都按它取本店数据，**不能用 userId**。
 * 老登录态没写 merchantId 时回退到 userId，不至于整页空白。
 */
export const getMerchantId = () => {
  const id = Number(storage.get(KEYS.merchantId))
  if (Number.isFinite(id) && id > 0) return id
  return getUserId()
}

export const getUsername = () => storage.get(KEYS.username, '') || ''

/** 登录成功后写入凭据 */
export const saveAuth = ({ accessToken, userId, merchantId, username }) => {
  storage.set(KEYS.token, accessToken ?? '')
  storage.set(KEYS.userId, userId ?? '')
  storage.set(KEYS.merchantId, merchantId ?? userId ?? '')
  storage.set(KEYS.username, username ?? '')
}

/** 清空登录态（退出登录 / token 失效 / 改密码后强制重登） */
export const clearAuth = () => {
  storage.remove(KEYS.token)
  storage.remove(KEYS.userId)
  storage.remove(KEYS.merchantId)
  storage.remove(KEYS.username)
}
