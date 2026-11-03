/**
 * 图片地址归一化（管理端）
 * ============================================================================
 * 为什么需要这层：
 *   后端 `POST /api/upload/file` 返回的是**完整 URL**，由 upload.service.ts 用
 *   `${protocol}://${host}/uploads/xxx.jpg` 拼出来，host 取自请求头。在
 *   「浏览器 → nginx → 后端」的代理链路里，host 往往是 `127.0.0.1:3000` 或容器名，
 *   于是库里存的商品图 / 头像就成了：
 *
 *       http://127.0.0.1:3000/uploads/1756800000000-123456789.jpg
 *
 *   文件确实在服务器上（“后端有路径”），但 **浏览器连不上 127.0.0.1**（那是别人的机器），
 *   所以图片位置空白、控制台 ERR_CONNECTION_REFUSED。
 *
 * 做法：把「本机/容器地址 + /uploads/」的绝对地址收敛成**同源相对路径** `/uploads/xxx`，
 * 交给站点 nginx 的 /uploads 反代取图。历史脏数据无需改库即可修复；
 * 真正放在 CDN 上的外链（host 不是本机、路径不是 /uploads）保持原样。
 */

const API_BASE = import.meta.env.VITE_BASE_API || '/api'
/** `/api` → `''`（同源）；`http://h:3000/api` → `http://h:3000` */
const SERVER_BASE = API_BASE.replace(/\/api\/?$/, '')

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]', 'host.docker.internal'])
const isLoopback = (hostname) => LOOPBACK_HOSTS.has(String(hostname || '').toLowerCase())

const UPLOAD_PATH_PREFIX = '/uploads/'

/** 展示用图片地址：相对路径补服务端前缀，不可达的绝对地址收敛成同源相对路径 */
export const resolveImage = (raw) => {
  const url = String(raw ?? '').trim()
  if (!url) return ''
  if (url.startsWith('data:') || url.startsWith('blob:')) return url
  // 已经是同源相对路径
  if (url.startsWith('/')) return SERVER_BASE + url
  // 协议相对 //host/path —— 原样
  if (url.startsWith('//')) return url

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    // 不是合法 URL（历史脏数据里的裸文件名），原样交给 <img> 自己报错
    return url
  }

  const sameOrigin = typeof window !== 'undefined' && parsed.origin === window.location.origin
  const isUpload = parsed.pathname.startsWith(UPLOAD_PATH_PREFIX)

  // 指回本机的地址，或后端上传目录但域名与当前访问域名不一致 → 统一走同源
  if (!sameOrigin && (isLoopback(parsed.hostname) || isUpload)) {
    return SERVER_BASE + parsed.pathname + parsed.search
  }

  return url
}

/** 给 CSS background-image 用的写法（统一成 url("...")） */
export const toBackgroundUrl = (raw) => {
  const resolved = resolveImage(raw)
  return resolved ? `url("${resolved}")` : ''
}
