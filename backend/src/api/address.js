import request from '@/utils/request'

// 收货地址列表（管理端查看指定用户）。
// 后端 GET /addresses 支持 userId / keyword / type / 分页筛选；
// 这里只按 userId 取，返回 { list, total, page, pageSize }
export const getAddressList = (params) => {
  return request.get('/addresses', { params })
}
