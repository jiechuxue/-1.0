import request from '@/utils/request'

// 商家入驻申请列表（管理端）。keyword 匹配「申请单号 / 店铺名称 / 联系人 / 联系电话 / 申请人」，
// status 支持 pending / approved / rejected。后端只放行 admin，其他角色 1003。
export const getMerchantApplicationList = (params) => {
  return request.get('/merchant-applications', { params })
}

// 入驻申请详情
export const getMerchantApplicationDetail = (id) => {
  return request.get(`/merchant-applications/${id}`)
}

// 审核：action = approve 通过（后端现场生成一次性专属商家注册码）
//              reject 驳回（remark 必填，会展示给申请人）
export const reviewMerchantApplication = (id, data) => {
  return request.post(`/merchant-applications/${id}/review`, data)
}
