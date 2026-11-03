import request from '@/utils/request'

// 获取订单列表
export const getOrderList = (params) => {
  return request.get('/orders', { params })
}

// 获取订单详情
export const getOrderDetail = (id) => {
  return request.get(`/orders/${id}`)
}

// 创建订单
export const createOrder = (data) => {
  return request.post('/orders', data)
}

// 更新订单
export const updateOrder = (id, data) => {
  return request.patch(`/orders/${id}`, data)
}

// 更新订单状态。第三个参数可选：发货（→ 待收货）时一并保存物流，
// 例如 updateOrderStatus(id, '待收货', { carrier: '顺丰速运', trackingNo: 'SF123' })
export const updateOrderStatus = (id, status, extra) => {
  return request.patch(`/orders/${id}/status`, { status, ...(extra || {}) })
}

// 删除订单
export const deleteOrder = (id) => {
  return request.delete(`/orders/${id}`)
}
