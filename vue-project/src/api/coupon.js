// src/api/coupon.js
import request from '@/utils/request'

/**
 * ✅ 我的优惠券：GET /coupons/mine
 * 响应 { code, data: { list, total, counts }, message }，list 项字段：
 * { id(即 user_coupons.id，下单时传给 couponId), couponId, status,
 *   title, type(fixed/percent), value, minAmount, scope, category, startAt, endAt }
 * status 传 'usable' 只返回可用券。
 *
 * ⚠ `userId` 后端已改为**取登录态、忽略前端传值**（防越权，见 coupons.controller.ts 注释），
 * 所以这里**不传 userId**。
 */
export const getMyCoupons = (status) => {
  const params = {}
  if (status) params.status = status
  return request.get('/coupons/mine', { params })
}

/**
 * 可领取的优惠券列表：GET /coupons
 * ⚠ 这个接口**不做强制鉴权** —— 游客也该知道商城有哪些券。
 * 但登录后会带上 token（请求拦截器自动加），服务端按登录身份**把已领满 perUserLimit 的券过滤掉**：
 * 领券中心的语义是「还能领的券」，领完的券在 /coupons/mine（我的券包）里。
 * 响应 { list, total }，list 项含 { id, title, type, value, minAmount, scope,
 * category, totalCount, claimedCount, remaining, soldOut, myClaimed, startAt, endAt, remark }
 */
export const getAvailableCoupons = () => {
  return request.get('/coupons')
}

/**
 * 领取优惠券：POST /coupons/:id/claim
 * userId 由服务端按登录态取，前端不传。
 */
export const claimCoupon = (id, quantity = 1) => {
  return request.post(`/coupons/${id}/claim`, { quantity })
}

/**
 * 兑换码兑换优惠券：POST /coupons/redeem
 * userId 由服务端按登录态取，前端不传。
 */
export const redeemCoupon = (code) => {
  return request.post('/coupons/redeem', { code })
}
