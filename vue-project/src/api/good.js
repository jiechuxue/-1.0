// src/api/good.js
import request from '@/utils/request'

/**
 * 拉「全量商品」时用的 pageSize。
 *
 * 这个项目有多处需要「拿全部商品」：商品列表过滤、购物车 / 确认订单页的实时库存校正。
 * 各处曾经各写一个数（1000 / 100），结果 pageSize=100 的那两处对第 101 件之后的商品
 * 永远拿不到实时库存 —— 不报错、不提示，只是那件商品的库存校正静默失效，
 * 用户要到提交订单才被后端按真实库存拒掉。统一到这里，改一处即可。
 *
 * 后端 QueryProductDto 对 pageSize 没有上限校验，给一个远大于实际商品规模的数即可。
 */
export const PRODUCT_PAGE_SIZE = 1000

// 获取商品列表
export const getProductList = (params) => {
  return request.get('/products', { params })
}

// 搜索商品
export const searchProducts = (keyword) => {
  return request.get('/products', {
    params: { keyword }
  })
}

// 获取商品详情
export const getProductDetail = (id) => {
  return request.get(`/products/${id}`)
}

// 按分类获取商品
export const getProductByCategory = (category) => {
  return request.get('/products', {
    params: { category }
  })
}

// 热销榜：后端按真实成交量（订单数量之和，排除已取消）排序，只回在架且有货的商品
export const getHotProducts = (limit = 3) => {
  return request.get('/products/hot', {
    params: { limit }
  })
}

// 商家店铺公开资料（前台店铺页头部用：店名 / 头像 / 签名）
export const getMerchantInfo = (id) => {
  return request.get(`/products/shop/${id}`)
}