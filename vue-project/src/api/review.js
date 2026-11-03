// src/api/review.js
import request from '@/utils/request'

// 按商品查评价列表（返回 data: { list, total, totalCount, avgRating, page, pageSize }）
export const getReviewsByProduct = (productId, params = {}) => {
  return request.get(`/reviews/product/${productId}`, { params })
}

// 发布评价
export const createReview = (data) => {
  return request.post('/reviews', data)
}