import request from '@/utils/request'

// 商品举报列表（管理端）。keyword 匹配「商品名称 / 举报人 / 举报类型」，
// status 支持 pending / approved / rejected。后端只放行 admin，其他角色 1003。
export const getProductReportList = (params) => {
  return request.get('/product-reports', { params })
}

// 举报详情
export const getProductReportDetail = (id) => {
  return request.get(`/product-reports/${id}`)
}

// 审核：action = approve 举报成立 / reject 驳回（remark 必填，会留档）
// 仅记录审核结论，不自动下架商品。
export const reviewProductReport = (id, data) => {
  return request.post(`/product-reports/${id}/review`, data)
}