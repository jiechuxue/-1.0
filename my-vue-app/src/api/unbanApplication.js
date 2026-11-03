import request from '@/utils/request'

/**
 * 解禁申请（商家端）
 *
 * 两个提交入口，对应商家被封禁的两种时点：
 *  - 登录时被拦下：账号已封禁，登不进来，只能在登录页凭账号密码提交（applyUnbanApplication）
 *  - 已登录后被封禁：Token 仍有效，在首页横幅里提交（submitUnbanApplication）
 */
export default {
  // 提交解禁申请（已登录商家，身份由 Token 决定）
  submit(data) {
    return request.post('/unban-applications', data)
  },
  // 提交解禁申请（未登录：用账号 + 密码现场核验身份）
  apply(data) {
    return request.post('/unban-applications/apply', data)
  },
  // 我的解禁申请记录（判断申请进度：审核中 / 已驳回 / 已通过）
  getMine() {
    return request.get('/unban-applications/mine')
  }
}
