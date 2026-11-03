// 买家端售后接口
//
// 后端 /after-sales/mine* 会**强制**按当前登录买家（buyerId）收口，
// 所以这里不传任何 userId / buyerId —— 传了也没用，反而误导。
// 提交申请走的是 /orders/:id/after-sale（见 api/order.js 的 applyAfterSale），
// 「打回后重新申请」复用的也是同一个接口。
import request from '@/utils/request'

// 我的售后列表
export const getMyAfterSales = (params) => {
  return request.get('/after-sales/mine', { params })
}

// 我的售后详情（含商家的处理意见 / 打回理由）
export const getMyAfterSaleDetail = (id) => {
  return request.get(`/after-sales/mine/${id}`)
}
