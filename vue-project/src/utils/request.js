import axios from 'axios'
import { ElMessage } from 'element-plus'
import { clearAuth, getToken, isLoggedIn } from '@/utils/auth'

// 创建axios实例
//
// ⚠ 这里**刻意不设默认 Content-Type**（原来是 'application/json'）。
// axios 1.x 的 transformRequest 里有这么一段：
//     const contentType = headers.getContentType() || ''
//     const hasJSONContentType = contentType.indexOf('application/json') > -1
//     if (isFormData(data)) return hasJSONContentType ? JSON.stringify(formDataToJSON(data)) : data
// 也就是说，只要请求头里带着 application/json，传进去的 FormData 会被**静默转成 JSON**，
// 文件根本没进 multipart 体 —— 后端 multer 只能报「请选择要上传的文件」，
// 前端却看到请求成功发出，极难定位。（api/upload.js 的头像上传就是这么坏的。）
// 而不设它完全不影响普通请求：下面 transformRequest 对对象体仍会自动补上 application/json。
const service = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 10000,
})

// 清除登录态并跳登录
//
// ⚠ `hadToken` 这个判断很关键：只有「**原本持有 token、但它失效了**」才算会话过期，
//   才该把用户送去登录页。游客本来就没有 token —— 若这里无脑强跳，
//   一个未登录用户在首页 / 商品详情页（这些页面本来就允许游客浏览）会被
//   一个后台请求顶走，表现为「一打开首页就跳登录」，且找不到是谁跳的。
const handleLogout = () => {
  const hadToken = isLoggedIn()
  clearAuth()
  if (!hadToken) return

  const current = window.location.pathname + window.location.search
  if (!current.startsWith('/login')) {
    location.href = `/login?redirect=${encodeURIComponent(current)}`
  }
}

// 请求拦截器：自动携带token
service.interceptors.request.use(
  config => {
    const token = getToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  error => Promise.reject(error)
)

// 响应拦截器：后端统一返回 { code, data, message }
service.interceptors.response.use(
  response => {
    // 兼容后端返回空字符串的情况
    if (!response.data || response.data === '') {
      const msg = '服务端返回数据为空，请联系后端'
      ElMessage.error(msg)
      return Promise.reject({ message: msg })
    }
    const res = response.data
    // 捕获后端内部JSON解析异常
    if (res.code === 1001 && res.message?.includes('not valid JSON')) {
      console.error('后端内部数据解析失败', res)
      const msg = '服务内部数据解析异常，请联系后端开发人员'
      ElMessage.error(msg)
      return Promise.reject({ message: msg })
    }
    // 业务成功：返回整体包装对象（调用方用 res.data.xxx 取业务数据）
    if (res.code === 200 || res.code === 0) {
      return res
    }
    // 业务失败：统一提示 + reject，避免调用方把 data=null 当空列表静默
    ElMessage.error(res.message || '请求失败')
    // token 无效/过期：清登录态并跳转
    if (res.code === 1002) {
      handleLogout()
    }
    return Promise.reject(res)
  },
  error => {
    if (error.message && error.message.includes('not valid JSON')) {
      console.error('响应JSON解析失败：', error.request?.responseText)
      const msg = '接口返回格式非法'
      ElMessage.error(msg)
      return Promise.reject({ message: msg })
    }
    const res = error.response
    if (res && res.status === 401) {
      handleLogout()
      return Promise.reject({ message: '登录已过期，请重新登录' })
    }
    const msg = error?.message || (res && (res.data?.message || res.statusText)) || '网络错误'
    ElMessage.error(msg)
    return Promise.reject(error)
  }
)

export default service