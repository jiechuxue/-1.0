/**
 * 管理端本地存储的唯一出口（带命名空间前缀）
 * ============================================================================
 * 背景：管理端与用户端、商家端可能部署在**同一个域名**下（例如
 * `http://x.x.x.x/` 用户端、`http://x.x.x.x/macher/` 商家端、管理端另一个子路径）。
 *
 * localStorage 按 **origin**（协议 + 域名 + 端口）隔离，**路径不参与隔离** ——
 * 只要同域，三端就共用同一份存储。若都用裸键 `token`，谁后登录谁覆盖，
 * 另一端下一次请求就会带着别人的 token，表现为「A 站登录着，去 B 站登录后 A 站被顶掉」。
 *
 * 约定（三端各一个前缀，互不干扰）：
 *   用户端  user.token / user.userId
 *   商家端  macher.token / macher.userId / macher.merchantId / macher.username
 *   管理端  admin.token / admin.userId / admin.username / admin.nickname / admin.role
 *
 * ⚠ 新增管理端本地存储请统一走这里，不要再直接调 localStorage。
 */
export const PREFIX = 'admin.'

/** 存储键名（不含前缀） */
export const KEYS = {
  token: 'token',
  userId: 'userId',
  username: 'username',
  nickname: 'nickname',
  role: 'role'
}

const withPrefix = (key) => PREFIX + key

export const storage = {
  get(key, fallback = null) {
    try {
      const value = localStorage.getItem(withPrefix(key))
      return value === null ? fallback : value
    } catch {
      // 隐私模式 / 站点数据被禁用：当成没有值，别让整页崩掉
      return fallback
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(withPrefix(key), String(value ?? ''))
    } catch {
      /* 写入失败只影响下次能否恢复，本次会话照常 */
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

export const getToken = () => storage.get(KEYS.token, '') || ''

export const isLoggedIn = () => !!getToken()

export const getUserId = () => storage.get(KEYS.userId, '') || ''

export const getUsername = () => storage.get(KEYS.username, '') || ''

export const getNickname = () => storage.get(KEYS.nickname, '') || ''

export const getRole = () => storage.get(KEYS.role, '') || ''

/** 是否为超管（菜单与数据范围据此放宽） */
export const isSuperAdmin = () => getRole() === 'admin'

/** 登录成功后写入凭据与身份 */
export const saveAuth = ({ accessToken, userId, username, nickname, role }) => {
  storage.set(KEYS.token, accessToken ?? '')
  storage.set(KEYS.userId, userId ?? '')
  storage.set(KEYS.username, username ?? '')
  // 昵称：管理员账号通常没设，留空即可（工作台会退回 username 显示）
  storage.set(KEYS.nickname, nickname ?? '')
  storage.set(KEYS.role, role ?? '')
}

/**
 * 清空登录态。
 * ⚠ 之前退出只删了 token / userId，username / nickname / role 会留到下一个账号 ——
 * 表现为「换了管理员登录，顶栏还显示上一个人」，所以这里必须全清。
 */
export const clearAuth = () => {
  Object.values(KEYS).forEach((key) => storage.remove(key))
}
