import request from '@/utils/request'

/**
 * 按商品拉取评价（公开接口）。
 * 返回 data = { list, total, totalCount, avgRating, tier, tiers:{all,good,mid,bad}, page, pageSize }
 *  - totalCount / avgRating / tiers 为全量口径；total 为当前档位条数
 */
export const getProductReviews = (id, params = {}) => {
  return request.get(`/reviews/product/${id}`, { params })
}

/**
 * 管理端：全站评价列表。
 * keyword 匹配「商品名称 / 评价内容 / 评价者昵称」；
 * tier = all / good / mid / bad；status = visible / hidden（不传返回全部）。
 * 后端只放行 admin，其他角色 1003。
 */
export const getAdminReviewList = (params) => {
  return request.get('/reviews/admin/list', { params })
}

/**
 * 管理端：处置评价。
 * action = hide 隐藏（买家端与商家端立即不可见）/ restore 恢复展示。
 * remark 为处置说明，会留档。
 */
export const handleAdminReview = (id, data) => {
  return request.patch(`/reviews/admin/${id}/handle`, data)
}