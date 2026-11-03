// 商品可见性判定 —— 与网页端 vue-project/src/stores/search.js 同一套规则
//
// 这两个函数的取舍很关键，抄错了会让买家看到不该看的东西，或让商品凭空消失：
//   1. /products 是公开接口，商家后台也用同一个接口，所以**下架商品后端照样返回**
//      （商家得看得到才能重新上架）→ 「只给买家看在架商品」只能在前端收口。
//   2. 缺字段一律按"没问题"处理。绝不能把取不到的 stock 当成 0，
//      否则一次接口字段缺失就会把整站商品标成售罄。
import { matchCategory } from './categories'

/** 商品是否还有货；stock 取不到时按有货处理 */
export const isInStock = (product) => {
  const value = Number(product?.stock)
  if (!Number.isFinite(value)) return true
  return value > 0
}

/** 商品是否在售（上架）；status 取不到时按在架处理 */
export const isOnShelf = (product) => {
  const status = product?.status
  if (typeof status !== 'string') return true
  return status === 'on'
}

/** 买家可见的全部商品：在架 + 有货（不带分类过滤） */
export const visibleProducts = (list) =>
  (Array.isArray(list) ? list : []).filter(isOnShelf).filter(isInStock)

/** 当前分类下买家可见的商品 */
export const listByCategory = (list, categoryName) =>
  visibleProducts(list).filter((item) => matchCategory(item, categoryName))

/** 商品可被搜到的文本（名称 / 编号 / 描述 / 类目） */
export const searchableText = (product) =>
  [
    product?.name,
    product?.productId,
    product?.description,
    product?.category,
    ...(Array.isArray(product?.categories) ? product.categories : []),
  ]
    .filter((v) => typeof v === 'string' && v)
    .join(' ')
    .toLowerCase()
