import request from '@/utils/request'

// 近 N 天逐日销售额与订单数（仅管理员）
export const getSalesStats = (days) => {
  return request.get('/dashboard/sales', { params: { days } })
}