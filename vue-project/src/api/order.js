// src/api/order.js
import request from '@/utils/request'

// ✅ 创建订单
export const createOrder = (data) => {
  return request.post('/orders', data)
}

// ✅ 获取订单列表
export const getOrderList = (params) => {
  return request.get('/orders', { params })
}

// ✅ 获取订单详情
export const getOrderInfo = (id) => {
  return request.get(`/orders/${id}`)
}

// ✅ 更新订单基础信息
export const updateOrderInfo = (id, data) => {
  return request.patch(`/orders/${id}`, data)
}

// ✅ 更新订单状态
export const updateOrderStatus = (id, status) => {
  return request.patch(`/orders/${id}/status`, { status })
}

// ✅ 删除订单
export const deleteOrder = (id) => {
  return request.delete(`/orders/${id}`)
}

/**
 * ✅ 申请售后：把该订单 + 售后诉求发给订单对应的商家。
 * 消息内容由**后端**按订单真实数据组装（前端只给 reason/detail），
 * 因此这里不需要也不能传 merchantId —— 归属校验在服务端做。
 */
export const applyAfterSale = (id, data) => {
  return request.post(`/orders/${id}/after-sale`, data)
}