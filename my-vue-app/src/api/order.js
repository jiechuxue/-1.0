import request from '@/utils/request'

// 获取订单列表（商家传 merchantId 仅看自家订单）
export const getOrderList = (params) => {
  return request.get('/orders', { params })
}

// 获取订单详情
export const getOrderDetail = (id) => {
  return request.get(`/orders/${id}`)
}

// 更新订单状态（商家发货等操作）。
// 发货时第三个参数带上物流，例如：
//   updateOrderStatus(id, '待收货', { carrier: '顺丰速运', trackingNo: 'SF123' })
export const updateOrderStatus = (id, status, extra) => {
  return request.patch(`/orders/${id}/status`, { status, ...(extra || {}) })
}
