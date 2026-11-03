import request from '@/utils/request'

// 近 N 天逐日销售额与订单数（管理员看全站，商家凭 token 只看自家店铺）
export const getSalesStats = (days) => {
  return request.get('/dashboard/sales', { params: { days } })
}