import axios from 'axios'
import request from "@/utils/request"

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

/**
 * 校验「当前密码」是否正确。
 *
 * ⚠ 刻意用裸 axios 而不是 utils/request 实例：
 * 密码错误时若走 request.js，其响应拦截器会按业务码处置，可能连带清登录态；
 * 「原密码输错一次」不该把用户踢出登录，所以这里绕开那层拦截。
 *
 * ⚠ 关键：**必须判断业务码，不能只看 HTTP 状态码**。
 * 本后端把业务失败也包在 HTTP 200 里返回（形如 { code: 1002, message: '用户名或密码错误' }），
 * 所以 axios 的「非 2xx 才 reject」在这里完全失效 —— 密码错了也会 resolve，
 * 改密就会在没验证通过的情况下执行（实测踩过这个坑）。
 *
 * 说明：后端没有 /auth/change-password 之类的校验接口，只有 POST /auth/login。
 * 副作用是验证成功会刷新 lastLoginAt —— 对「改密前先验证身份」这个场景语义上说得通。
 *
 * clientType 必须与账号角色匹配（后端做三端隔离校验），否则密码正确也会被拒。
 */
export const verifyPassword = async (username, password, role = 'user') => {
  const clientType = ['user', 'admin', 'merchant'].includes(role) ? role : 'user'
  const res = await axios.post(
    `${BASE_URL}/auth/login`,
    { username, password, clientType },
    // 不用非 2xx 抛错来判定：后端业务失败也是 200，统一在这里自己判
    { timeout: 10000, validateStatus: () => true },
  )
  const body = res?.data
  const bizOk = body && (body.code === 200 || body.code === 0)
  const httpOk = res.status >= 200 && res.status < 300

  if (httpOk && bizOk) return body

  // 登录接口对「凭据错误」统一回「用户名或密码错误」。在「验证当前密码」这个语境下，
  // 这个措辞会让人以为是自己账号打错了，换成更贴合场景的说法。
  // 其余业务提示（例如「该账号为后台管理员账号，请到管理后台端登录」）原样透出，信息量更大。
  const rawMessage = body?.message || ''
  const message = /用户名或密码错误/.test(rawMessage)
    ? '当前密码不正确，请重新输入'
    : rawMessage || '当前密码不正确'

  const error = new Error(message)
  // 标记为「校验未通过」，让调用方能和网络异常区分开
  error.verifyFailed = true
  throw error
}

export default {
  // 登录接口
  login(data) {
    return request.post('/auth/login',data)
  },
  // 注册接口
  register(data) {
    return request.post('/auth/register',data)
  },
  /**
   * 发送短信验证码（公开接口）。
   *
   * 后端 60 秒内同一手机号只能发一次，验证码 5 分钟有效、最多输错 5 次。
   * 未接入短信服务商期间，**非生产环境**会在 `devCode` 里把验证码直接返回，
   * 前端据此自动填入，省得开发时去翻后端日志。
   * 返回值：{ expiresIn, resendIn, devCode? }
   */
  sendSmsCode(phone) {
    return request.post('/auth/sms-code', { phone })
  },
  /**
   * 手机号 + 验证码登录（公开接口）。
   *
   * 手机号没注册过时后端会**自动建号**（role=user），所以这是登录与注册合一的入口。
   * 返回结构与 `/auth/login` 完全一致：{ accessToken, expiresIn, user }。
   */
  smsLogin(data) {
    return request.post('/auth/sms-login', data)
  },
  // 获取当前用户信息
  userinfo() {
    return request.get("/auth/profile")
  },
  /**
   * 找回密码：账号或邮箱 + 管理员发放的一次性重置验证码 + 新密码。
   *
   * ⚠ 这是**公开接口**（忘记密码的人恰恰登不进来），走 request 实例没问题：
   *   请求拦截器只在「有 token」时才加 Authorization 头，没有就直接发。
   *   失败提示（验证码不对 / 已过期 / 账号不存在…）由响应拦截器统一弹出，
   *   调用处 catch 里不用再弹一次。
   */
  resetPassword(data) {
    return request.post('/auth/reset-password', data)
  }
}
