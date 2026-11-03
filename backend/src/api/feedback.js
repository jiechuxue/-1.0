import request from '@/utils/request'

// 意见反馈列表（管理端）。keyword 同时匹配「反馈内容 / 联系方式 / 提交人账号或昵称」，
// status 支持 pending 待处理 / processing 处理中 / done 已处理，
// type 支持 bug / suggest / purchase / other。后端只放行 admin，其他角色 1003。
export const getFeedbackList = (params) => {
  return request.get('/feedbacks', { params })
}

// 反馈详情：比列表多出提交人账号、手机号与处置人信息
export const getFeedbackDetail = (id) => {
  return request.get(`/feedbacks/${id}`)
}

// 处置反馈：{ status: 'processing' | 'done', reply }
// processing 标记处理中（reply 选填）；done 回复并结案（reply 必填，会展示在买家端）。
// 已结案的反馈不能重复处置。
export const replyFeedback = (id, data) => {
  return request.post(`/feedbacks/${id}/reply`, data)
}
