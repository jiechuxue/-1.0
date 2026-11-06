// 商家入驻申请（用户端）
//
// 后端 /merchant-applications/mine 强制按当前登录账号收口，不传 userId。
// 注意：本项目的响应拦截器成功时返回的是**整体包装对象** { code, data, message }，
// 所以调用方取业务数据要写 res.data（与 api/order.js 那批保持一致）。
import request from '@/utils/request'

// 提交入驻申请：{ shopName, contactName, phone, creditCode, shopAddress, businessLicense, category, intro? }
export const applyMerchant = (data) => {
  return request.post('/merchant-applications', data)
}

// 我的申请记录（按时间倒序，最新一条即当前状态）
export const getMyMerchantApplications = () => {
  return request.get('/merchant-applications/mine')
}
