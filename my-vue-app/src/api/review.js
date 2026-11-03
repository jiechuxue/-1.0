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
 * 商家端：本店商品收到的全部评价。
 * 返回 data = { list, total, summary: { totalCount, avgRating, good, mid, bad }, tier, page, pageSize }
 *  - summary 是本店全量聚合，不随 tier / keyword 筛选缩水
 *  - 归属按商品表的 merchantId 过滤（不是评价表上的快照字段）
 */
export const getMerchantReviews = (params = {}) => {
  return request.get('/reviews/merchant/mine', { params })
}
