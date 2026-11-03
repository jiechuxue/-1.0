/**
 * 图片地址归一化（用户端）
 * ============================================================================
 * 问题背景：
 *   后端 `POST /api/upload/file` 返回的是**完整 URL**，由 upload.service.ts 用
 *   `${protocol}://${host}${relativePath}` 拼出来。这个 host 取自请求头 —— 在
 *   「浏览器 → vite/nginx → 后端」这种代理链路里，host 往往是 `127.0.0.1:3000`
 *   或容器名，于是数据库的 avatar / 商品图字段存成了：
 *
 *       http://127.0.0.1:3000/uploads/1756800000000-123456789.jpg
 *
 *   这张图在后端机器上确实存在（“后端有路径”），但**浏览器访问不到** 127.0.0.1
 *   （那是用户自己的电脑），所以头像位置空白、控制台报 ERR_CONNECTION_REFUSED。
 *
 * 解决思路：
 *   渲染时把「本地/不可达主机 + /uploads/ 路径」的绝对地址，改写成**同源相对路径**
 *   `/uploads/xxx.jpg`，交给站点 nginx 的 /uploads 反代去取（容器与宝塔都配了这段）。
 *   这样既修好了历史脏数据（无需改库），也不影响真正放在 CDN 上的外链图片。
 */

/** 这些主机名只可能指向「运行后端的那台机器 / 容器」，浏览器一定访问不到 */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]', 'host.docker.internal'])

/** 后端静态资源统一挂在这个前缀下（见 shop-admin-server upload.service.ts） */
const UPLOAD_PATH_PREFIX = '/uploads/'

const isLoopback = (hostname) => LOOPBACK_HOSTS.has(String(hostname || '').toLowerCase())

/**
 * 展示用图片地址：把不可达的绝对地址收敛成同源相对路径。
 *
 * - '' / null / undefined        → ''（交给组件的兜底插槽/占位图）
 * - data: / blob:                → 原样返回（本地预览）
 * - /uploads/x.jpg（已相对）      → 原样返回
 * - http://127.0.0.1:3000/uploads/x.jpg → /uploads/x.jpg
 * - https://cdn.xxx.com/a.jpg    → 原样返回（真外链不动）
 */
export const toDisplayUrl = (raw) => {
  const url = String(raw ?? '').trim()
  if (!url) return ''
  if (url.startsWith('data:') || url.startsWith('blob:')) return url
  // 已经是同源相对路径
  if (url.startsWith('/')) return url
  // 协议相对 //host/path
  if (url.startsWith('//')) return url

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    // 不是合法 URL（比如脏数据里的裸文件名），原样交给 <img>，由它自己报错
    return url
  }

  const isUpload = parsed.pathname.startsWith(UPLOAD_PATH_PREFIX)
  const isOwnOrigin =
    typeof window !== 'undefined' && parsed.origin === window.location.origin

  // 情况 A：指回本机/容器的地址 —— 一律改走同源
  if (isLoopback(parsed.hostname) && !isOwnOrigin) {
    return parsed.pathname + parsed.search
  }

  // 情况 B：是同源后端的上传目录，但域名和当前访问域名不一致
  // （例如换过域名、或存的是旧 IP）—— 同样改走同源，交给 /uploads 反代
  if (isUpload && !isOwnOrigin) {
    return parsed.pathname + parsed.search
  }

  return url
}

/**
 * 写库用的图片地址：后端 avatar 字段有 `@IsUrl()` + `@MaxLength(100)` 校验，
 * 必须传**完整 URL**，不能传 /uploads/x.jpg。
 *
 * 但也不能把 127.0.0.1 存进库（下一个用户还是看不到）。
 * 折中：把上传返回的地址收敛成「当前站点 origin + 路径」，
 * 这样库里存的是用户浏览器真能打开的地址，且长度可控（去掉长域名也不影响）。
 */
export const toStoredUrl = (raw) => {
  const url = String(raw ?? '').trim()
  if (!url) return ''
  if (url.startsWith('data:') || url.startsWith('blob:')) return ''
  if (typeof window === 'undefined') return url

  const relative = toDisplayUrl(url)
  if (relative.startsWith('/')) {
    return `${window.location.origin}${relative}`
  }
  return url
}
