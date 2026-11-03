// src/api/cart.js
import request from '@/utils/request'

/**
 * ⚠ 后端已收口：购物车所有接口的归属**一律取登录态**，
 * 请求里传的 userId 会被忽略（见 cart.controller.ts）。
 * 以前 `DELETE /cart/checked/:userId` 把 userId 放在 URL 路径里且不校验归属，
 * 任意登录用户换个 userId 就能清空别人的购物车 —— 现在已修。
 * 所以这里的封装**不再传 userId**。
 */

// ✅ 获取购物车列表
export const getCartList = (params) => {
  return request.get('/cart', { params })
}

// ✅ 加入购物车
export const addToCart = (data) => {
  return request.post('/cart', data)
}

// ✅ 更新购物车商品信息
export const updateCartItem = (id, data) => {
  return request.patch(`/cart/${id}`, data)
}

// ✅ 更新商品数量
export const updateCartQuantity = (id, quantity) => {
  return request.patch(`/cart/${id}/quantity`, { quantity })
}

// ✅ 更新勾选状态
export const updateCartChecked = (id, checked) => {
  return request.patch(`/cart/${id}/checked`, { checked })
}

// ✅ 全选/取消全选
export const updateAllChecked = (checked) => {
  return request.patch('/cart/all/checked', { checked })
}

// ✅ 删除购物车商品
export const removeCartItem = (id) => {
  return request.delete(`/cart/${id}`)
}

// ✅ 删除选中的商品
export const removeCheckedItems = () => {
  return request.delete('/cart/checked')
}

// ✅ 清空购物车
export const clearCart = () => {
  return request.delete('/cart/clear')
}
