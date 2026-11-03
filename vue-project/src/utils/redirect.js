/**
 * `?redirect=` 参数的安全取值。
 *
 * 登录页与路由守卫都靠它决定「登录完跳哪」。只接受**站内绝对路径**：
 *  - `//evil.com` 是协议相对地址，浏览器会当成跨站跳转（开放重定向）；
 *  - 绝对 URL（`https://…`）同样不是站内路径。
 * 两种都必须挡回默认地址，否则一个精心构造的登录链接就能把用户带去钓鱼站。
 */
export const safeRedirect = (value, fallback = '/Main/home') => {
  if (typeof value !== 'string') return fallback
  // 必须是以单个 '/' 开头的路径；'//' 开头、以及含协议的都排除
  if (!value.startsWith('/') || value.startsWith('//')) return fallback
  return value
}
