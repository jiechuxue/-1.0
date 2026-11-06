import request from '@/utils/request'

// 售后列表（商家端由后端按登录账号强制只看本店）
export const getAfterSaleList = (params) => {
  return request.get('/after-sales', { params })
}

// 售后详情
export const getAfterSaleDetail = (id) => {
  return request.get(`/after-sales/${id}`)
}

/**
 * 按订单号查该订单的售后单（订单详情页「关联售后」用）。
 *
 * 后端没有 `orderId` 精确查询参数，但有 keyword 检索（售后单号 / 订单号 / 买家名）。
 * 订单号是快照列且带唯一前缀，用它检索足够准；返回后前端再按 orderNo 精确过滤一次，
 * 避免「订单号恰好是别人买家名的一部分」这种脏命中。
 * 500ms 超时降级由调用方兜：查不到就当作无售后，不影响订单本身展示。
 */
export const getAfterSalesByOrderNo = async (orderNo) => {
  if (!orderNo) return []
  const res = await getAfterSaleList({ keyword: orderNo, page: 1, pageSize: 20 })
  const list = res?.list ?? []
  return list.filter((item) => item.orderNo === orderNo)
}

// 处理售后：action = approve 同意 / reject 打回（驳回后买家可修改重提）/ finish 完成 / close 关闭
export const processAfterSale = (id, data) => {
  return request.post(`/after-sales/${id}/process`, data)
}
