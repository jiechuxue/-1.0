/**
 * 登录态的**唯一出口**。
 *
 * 之前「是否登录」这件事在四个地方各写了一遍，而且口径不一致：
 * 路由守卫与 request.js 看 `token`，商品详情页的购买按钮看 `userId`。
 * 两者一旦不同步（例如 token 过期被清、但 userId 还在），就会出现
 * 「守卫放行了、按钮却说没登录」这种自相矛盾的表现，很难定位。
 *
 * 约定：
 * - 登录 = localStorage 里有 token（后端所有鉴权接口都只认 Authorization）。
 * - userId 只是给「按 userId 查自己数据」的接口用的参数，**不代表登录态**。
 *
 * ⚠ 键名必须带 `user.` 前缀（store 命名空间见下方 KEY_PREFIX）。
 * 三个前端（用户端 /、商家端 /macher/、管理端）可能部署在**同一个域名**下，
 * 而 localStorage 是按 origin 隔离的 —— **路径不参与隔离**。若都用裸键 `token`，
 * 后登录的一端会把前面那一端的 token 覆盖掉，表现为「A 站登录着，去 B 站登录后 A 站被顶掉」。
 * 现在三端各用各的前缀：user. / macher. / admin.，互不干扰。
 */
export const KEY_PREFIX = 'user.'

const TOKEN_KEY = `${KEY_PREFIX}token`
const USER_ID_KEY = `${KEY_PREFIX}userId`

/** 原始 token（请求拦截器需要），未登录返回空串 */
export const getToken = () => localStorage.getItem(TOKEN_KEY) || ''

/** 是否已登录 */
export const isLoggedIn = () => !!getToken()

/** 当前用户 id，未登录 / 值损坏返回 0 */
export const getUserId = () => {
  const id = Number(localStorage.getItem(USER_ID_KEY))
  return Number.isFinite(id) && id > 0 ? id : 0
}

/** 登录成功后写入凭据 */
export const saveAuth = (accessToken, userId) => {
  localStorage.setItem(TOKEN_KEY, accessToken)
  localStorage.setItem(USER_ID_KEY, String(userId))
}

/** 清空凭据（退出登录 / token 失效） */
export const clearAuth = () => {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_ID_KEY)
}

/**
 * 「去登录页，并带着回跳地址」的统一写法。
 *
 * 为什么必须带 fullPath 而不是 path：商品详情页靠 `?id=` 才定位得到商品，
 * 丢了 query 登录回来只会看到一个「商品不存在」的详情页。
 * 路由守卫、头部入口、详情页的购买按钮全部走这一个函数，格式才不会各写一套。
 */
export const loginTarget = (fullPath) => ({
  path: '/login',
  query: { redirect: fullPath },
})
