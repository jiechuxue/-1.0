import request from '@/utils/request'

// 获取商品列表（分页 + 筛选）
export const getProductList = (params) => {
  return request.get('/products', { params })
}

// 获取商品详情
export const getProductDetail = (id) => {
  return request.get(`/products/${id}`)
}

// 创建商品
export const createProduct = (data) => {
  return request.post('/products', data)
}

// 更新商品
export const updateProduct = (id, data) => {
  return request.patch(`/products/${id}`, data)
}

// 上架 / 下架（走后端专门的 PATCH /products/:id/status）
// 用专用端点而不是「整行铺开再改 status」的通用更新，有三个好处：
//   1. 只提交状态一个字段，不会把列表里可能已过期的价格/库存/种类一起写回去覆盖别人的改动；
//   2. 服务端会校验 status 取值、商品归属，并在库存为 0 时明确拒绝「上架」；
//   3. 「由下架变上架」时由服务端刷新 shelfAt，前端伪造不了上架时间。
export const updateProductStatus = (id, status) => {
  return request.patch(`/products/${id}/status`, { status })
}

// 删除商品
export const deleteProduct = (id) => {
  return request.delete(`/products/${id}`)
}

// 上传商品图片（通用，无需商品ID，适用于新建商品时）
export const uploadImage = (formData) => {
  return request.post('/products/upload/image', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

// 批量上传图片（字段名 files，单次最多 5 张）。返回 data 为 [{ url, filename, ... }]
export const uploadImages = (formData) => {
  return request.post('/products/upload/images', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

// 为指定商品上传主图
export const uploadProductImage = (id, formData) => {
  return request.post(`/products/${id}/upload/image`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}
