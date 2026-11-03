// 关注店铺（买家端）
//
// 后端整类挂了 JwtAuthGuard，userId 取自登录态，接口本身不接受 userId 参数。
import request from '@/utils/request'

// 我关注的店铺列表 → [{ merchantId, name, avatar, bio, followedAt }]
export const getFollowedShops = () => {
  return request.get('/shop-follows')
}

// 某家店我有没有关注 + 这家店的总关注数 → { followed, followers }
export const getFollowStatus = (merchantId) => {
  return request.get(`/shop-follows/${merchantId}`)
}

// 关注店铺（重复关注不报错，直接返回已关注）
export const followShop = (merchantId) => {
  return request.post(`/shop-follows/${merchantId}`)
}

// 取消关注（没关注过也不报错）
export const unfollowShop = (merchantId) => {
  return request.delete(`/shop-follows/${merchantId}`)
}
