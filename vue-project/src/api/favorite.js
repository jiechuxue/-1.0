// 商品收藏（买家端）
//
// ⚠ 后端已收口：favorites 的 userId **一律取登录态**（见 favorites.controller.ts
// 的 @CurrentUser('id')），请求体 / query 里传的 userId 会被忽略。
// 所以这里的封装**不带 userId** —— 照着旧签名传 userId 会让人误以为它在生效。
import request from '@/utils/request'

/**
 * 收藏 / 取消收藏（同一个接口 toggle）。
 * data 需带：productId、merchantId、productName、productNo、price
 * 另有选填：specName（品种名）、image（封面图）
 * 返回 { favorited: boolean, favorite? }
 */
export const toggleFavorite = (data) => {
  return request.post('/favorites', data)
}

// 我的收藏列表 → { list, total }
export const getFavoriteList = (params) => {
  return request.get('/favorites', { params })
}

// 某个商品是否已收藏 → { favorited: boolean }
export const getFavoriteStatus = (productId) => {
  return request.get('/favorites/status', { params: { productId } })
}

// 收藏总数（角标用）→ { total }
export const getFavoriteCount = () => {
  return request.get('/favorites/count')
}

// 取消收藏
export const removeFavorite = (productId) => {
  return request.delete('/favorites', { data: { productId } })
}
