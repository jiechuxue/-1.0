import request from '@/utils/request'

// 商家解禁申请列表（管理端）。keyword 匹配「申请单号 / 商家账号 / 店铺名 / 联系电话」，
// status 支持 pending / approved / rejected。后端只放行 admin，其他角色 1003。
export const getUnbanApplicationList = (params) => {
  return request.get('/unban-applications', { params })
}

// 解禁申请详情
export const getUnbanApplicationDetail = (id) => {
  return request.get(`/unban-applications/${id}`)
}

// 审核：action = approve 通过（后端**同时解封账号**并恢复封禁时下架的商品，
//                         返回体里的 restoredCount 是本次恢复上架的件数）
//              reject 驳回（remark 必填，会展示给商家）
export const reviewUnbanApplication = (id, data) => {
  return request.post(`/unban-applications/${id}/review`, data)
}
