import axios from 'axios'
import { ElMessage } from 'element-plus'
import { clearAccountScope } from '@/config/permissions'
import { setAccountProfile } from '@/utils/account'
import { getToken, clearAuth } from '@/utils/storage'

const request = axios.create({
  baseURL: '/api',
  timeout: 15000
})

// 防重复错误提示：同一消息在短时间内只弹一次
let lastErrMsg = ''
let lastErrTime = 0
const showToast = (msg) => {
  if (!msg) return
  const now = Date.now()
  if (msg === lastErrMsg && now - lastErrTime < 1500) return
  lastErrMsg = msg
  lastErrTime = now
  ElMessage.error(msg)
}

// 清除登录态并跳转登录页（通过事件触发，避免在此处 import router 造成循环依赖）
const handleLogout = () => {
  // 先按当前 userId 清账号专属的权限缓存，再清凭据（顺序不能反）
  clearAccountScope()
  // 资料缓存同理：不清的话下一个账号进来顶栏会显示上一个的名称
  setAccountProfile(null)
  clearAuth()
  // 用 hash 路由跳转，避免整页刷新丢状态
  // 注意：子路径部署（如 /macher）下，直接 location.href='/login' 会跳到根路径
  // 因此用 hash 方式（#/login），既兼容子路径又不会整页刷新丢状态
  if (!window.location.hash.startsWith('#/login')) {
    window.location.hash = `#/login?redirect=${encodeURIComponent(window.location.hash.replace(/^#/, '') || '/')}`
  }
}

// 请求拦截器：自动携带 token
request.interceptors.request.use(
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
request.interceptors.response.use(
  response => {
    const res = response.data
    // 后端业务码：200 成功
    if (res.code !== 200) {
      // 2002 = 账号被封禁：登录页会弹出「提交解禁申请」对话框来承接这条信息，
      // 再弹一条红条提示是重复打扰（那条对话框本身就是提示）
      // silent = 调用方主动吞掉提示（如详情页补商品图，商品已被删是正常情况）
      if (res.code !== 2002 && !response.config?.silent) {
        showToast(res.message || '请求失败')
      }
      // token 无效/过期
      if (res.code === 1002) {
        handleLogout()
      }
      return Promise.reject(res)
    }
    // 解包 data，简化业务层取数
    return res.data
  },
  error => {
    // silent 请求失败时不打扰用户，交给调用方的 catch 兜底
    if (error.config?.silent) return Promise.reject(error)
    // 超时
    if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      showToast('请求超时，请检查网络后重试')
    } else if (error.response) {
      const status = error.response.status
      if (status === 401) {
        showToast('登录已过期，请重新登录')
        handleLogout()
      } else if (status >= 500) {
        showToast('服务器异常，请稍后重试')
      } else {
        showToast(error.response.data?.message || `请求失败(${status})`)
      }
    } else {
      showToast('网络连接失败，请检查网络')
    }
    return Promise.reject(error)
  }
)

export default request
