import request from '@/utils/request'

// 管理端：品牌审核列表（按 status 可筛：pending/approved/rejected/all）。
// 返回数组（非分页，品牌总量小，一次拉全）
export const listAllBrands = (status) => {
  const params = status && status !== 'all' ? { status } : {}
  return request.get('/brands/all', { params })
}

// 管理端：审核品牌（approved=通过 / rejected=驳回）
// remark 仅驳回时用：品牌来自入驻申请时，理由会同步写进入驻申请的审核意见
export const reviewBrand = (id, status, remark) => {
  return request.patch(`/brands/${id}/status`, {
    status,
    ...(remark ? { remark } : {})
  })
}