/**
 * 商家端（商家工作台）入口地址配置。
 *
 * 为什么需要一个绝对地址：用户端与商家端是两个独立的 Vite 应用
 * （开发环境：用户端 5173 / 商家端 5175），跨应用跳转不能走前端路由，
 * 只能拼完整 URL。生产环境用 VITE_MERCHANT_PORTAL_URL 覆盖即可。
 */
const DEFAULT_PORTAL = 'http://localhost:5175'

/** 商家端根地址，去掉结尾斜杠，方便统一拼 `/#/xxx` */
export const MERCHANT_PORTAL_URL = (
  import.meta.env.VITE_MERCHANT_PORTAL_URL || DEFAULT_PORTAL
).replace(/\/+$/, '')

/**
 * 商家申请通过后的落地链接：跳到商家端登录页。
 *
 * 商家端用的是 hash 路由（createWebHashHistory），所以路径挂在 `#/` 之后：
 *   http://localhost:5175/#/login
 *
 * 刻意不带 query：带 code 的话商家端登录页会自动转去注册页（见 my-vue-app 的
 * login/index.vue），而这里按产品要求纯落地登录页，商家从登录页底部入口继续注册。
 */
export const buildMerchantLoginUrl = () => `${MERCHANT_PORTAL_URL}/#/login`