/**
 * 图片地址归一化（商家端）
 * ============================================================================
 * 后端 `POST /api/upload/file` 返回的是**完整 URL**（upload.service.ts 用
 * `${protocol}://${host}/uploads/xxx.jpg` 拼的，host 取自请求头）。经过
 * 「浏览器 → nginx → 后端」的代理链路时，host 常常是 `127.0.0.1:3000` 或容器名，
 * 于是商家头像、@IsUrl 校验过的字段就存成了：
 *
 *     http://127.0.0.1:3000/uploads/xxx.jpg
 *
 * 文件在服务器上确实存在，但**浏览器连不上 127.0.0.1**，图片就裂了。
 * 这里把「本机/容器地址」和「/uploads/ 但域名不是当前域」的地址，收敛成
 * 同源相对路径 `/uploads/xxx`，交给站点 nginx 的 /uploads 反代取图。
 */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]', 'host.docker.internal'])
const isLoopback = (hostname) => LOOPBACK_HOSTS.has(String(hostname || '').toLowerCase())

const UPLOAD_PATH_PREFIX = '/uploads/'

export const toDisplayUrl = (raw) => {
  const url = String(raw ?? '').trim()
  if (!url) return ''
  if (url.startsWith('data:') || url.startsWith('blob:')) return url
  if (url.startsWith('/')) return url
  if (url.startsWith('//')) return url

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return url
  }

  const sameOrigin = typeof window !== 'undefined' && parsed.origin === window.location.origin
  const isUpload = parsed.pathname.startsWith(UPLOAD_PATH_PREFIX)

  if (!sameOrigin && (isLoopback(parsed.hostname) || isUpload)) {
    return parsed.pathname + parsed.search
  }
  return url
}
