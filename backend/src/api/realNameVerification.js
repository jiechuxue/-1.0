import request from '@/utils/request'

// 实名认证列表（管理端）。keyword 匹配「真实姓名 / 账号名」，status 支持
// pending / approved / rejected。后端只放行 admin，其他角色 1003。
// ⚠ 列表接口**不返回身份证号**（连脱敏的都不给），要看号走详情。
export const getRealNameVerificationList = (params) => {
  return request.get('/real-name-verifications', { params })
}

// 实名认证详情。管理端详情是**唯一**会返回完整身份证号的接口 ——
// 管理员需要拿它和证件照逐位核对，所以这个弹窗里的号码不要外传 / 截图。
export const getRealNameVerificationDetail = (id) => {
  return request.get(`/real-name-verifications/${id}`)
}

// 审核：action = approve 通过（后端**同时把真实姓名回写到 users.realName**，
//                          用户端「我的信息 / 设置」随即显示「已认证」，
//                          且入驻申请页会自动带入这个姓名）
//              reject 驳回（remark 必填，会展示给用户看，告诉他要改哪里）
export const reviewRealNameVerification = (id, data) => {
  return request.post(`/real-name-verifications/${id}/review`, data)
}
