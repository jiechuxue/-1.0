import request from '@/utils/request'

// 售后列表（商家端由后端按登录账号强制只看本店）
export const getAfterSaleList = (params) => {
  return request.get('/after-sales', { params })
}

// 售后详情
export const getAfterSaleDetail = (id) => {
  return request.get(`/after-sales/${id}`)
}

// 处理售后：action = approve 同意 / reject 打回（驳回后买家可修改重提）/ finish 完成 / close 关闭
export const processAfterSale = (id, data) => {
  return request.post(`/after-sales/${id}/process`, data)
}
