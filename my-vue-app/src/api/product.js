import request from '@/utils/request'

// 获取商品列表（商家传 merchantId 仅看自家）
export const getProductList = (params) => {
  return request.get('/products', { params })
}

// 商家端自有商品列表（需登录）：店主看本店全部，店员只看自己上架/编辑的商品，
// 作用域由后端按当前登录身份强制收口，前端无需传 merchantId
export const getMyProductList = (params) => {
  return request.get('/products/mine', { params })
}

// 获取商品详情
export const getProductDetail = (id) => {
  return request.get(`/products/${id}`)
}

// 只取商品图（售后详情等页面的「补一张商品图」场景）：
// 商品可能早已下架 / 被删除，这里用 silent 吞掉「商品不存在」的红条 ——
// 拿不到图就安静降级成「无图」，不该打扰正在处理售后的人。
export const getProductImage = (id) => {
  return request.get(`/products/${id}`, { silent: true })
}

// 创建商品（merchantId 由服务端自动绑定为当前登录商家）
export const createProduct = (data) => {
  return request.post('/products', data)
}

// 更新商品（仅可更新自家商品，后端校验归属）
export const updateProduct = (id, data) => {
  return request.patch(`/products/${id}`, data)
}

// 删除商品（仅可删除自家商品，后端校验归属）
export const deleteProduct = (id) => {
  return request.delete(`/products/${id}`)
}

// 通用图片上传（新建商品时使用）
export const uploadImage = (formData) => {
  return request.post('/products/upload/image', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

// 批量图片上传（商品多图，最多 5 张/次）。返回 data 为 [{ url, filename, ... }]
export const uploadImages = (formData) => {
  return request.post('/products/upload/images', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

// 品牌选择（全局共享字典，已过审 + 自己的待审核）：返回 [{ id, name, authImage, status }]
export const getBrands = () => {
  return request.get('/brands')
}

// 提交新品牌（进入待审核，返回该品牌记录）
export const createBrand = (data) => {
  return request.post('/brands', data)
}
