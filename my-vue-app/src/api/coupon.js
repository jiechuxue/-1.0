import request from '@/utils/request'

// 商家自有优惠券列表（需登录）：店主看本店全部，店员归到所属店主，
// 作用域由后端按当前登录身份强制收口，前端无需传 merchantId
export const getCoupons = (params) => {
  return request.get('/coupons/merchant/mine', { params })
}

// 新建券（merchantId 由服务端自动绑定为当前登录商家）
export const createCoupon = (data) => {
  return request.post('/coupons/merchant', data)
}

// 更新券（仅可更新本店券，后端校验归属）
export const updateCoupon = (id, data) => {
  return request.patch(`/coupons/merchant/${id}`, data)
}

// 上架 / 下架券（仅可操作本店券）
export const changeCouponStatus = (id, status) => {
  return request.patch(`/coupons/merchant/${id}/status`, { status })
}

// 删除券（未被领取的券才能删；已领取的需先下架）
export const removeCoupon = (id) => {
  return request.delete(`/coupons/merchant/${id}`)
}