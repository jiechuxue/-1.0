import request from '@/utils/request'

// 管理端：优惠券列表（商家券附店铺名），分页 + 状态/关键词/归属筛选
// 仅管理员可访问（后端按角色校验）
// params.origin：'mall' = 平台券、'shop' = 商家券、不传 = 全部
//   —— 对应侧边栏「优惠券」下的两个二级菜单（平台券 / 商家券）
export const getCouponList = (params) => {
  return request.get('/coupons/admin/list', { params })
}

// 管理端：发布一张面向全商城的平台券（merchantId 恒为 null）
export const createCoupon = (data) => {
  return request.post('/coupons/admin', data)
}

// 管理端：更新任意券
export const updateCoupon = (id, data) => {
  return request.patch(`/coupons/admin/${id}`, data)
}

// 管理端：上架 / 下架任意券
export const updateCouponStatus = (id, status) => {
  return request.patch(`/coupons/admin/${id}/status`, { status })
}

// 管理端：删除未被领取的券（已领取的需先下架）
export const deleteCoupon = (id) => {
  return request.delete(`/coupons/admin/${id}`)
}