import request from '@/utils/request'

// 售后单列表。
// 后端 /after-sales 由登录账号角色收口：商家只能看自己，管理员（本后台）可跨商家查看，
// 还能额外按 merchantId 筛选。参数里的 keyword 匹配「售后单号 / 订单号 / 买家名」。
export const getAfterSaleList = (params) => {
  return request.get('/after-sales', { params })
}

// 售后单详情（含商家的处理意见 / 打回理由）
export const getAfterSaleDetail = (id) => {
  return request.get(`/after-sales/${id}`)
}

// ⚠ 本后台（管理员）**只读**：不提供 POST /after-sales/:id/process 的封装。
// 「同意 / 打回 / 完成 / 关闭」四个动作归商家在商家端执行，后端 process() 也据此收口，
// 管理员即便手拼请求也会被拒（1003）。
