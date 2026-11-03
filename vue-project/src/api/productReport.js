import request from '@/utils/request'

// 提交商品举报（用户端）。reason 必须是 PRODUCT_REPORT_REASONS 里的一类（中文短文案），
// detail 为选填补充说明。同一商品同一账号待处理时后端会拒绝重复提交。
export const submitProductReport = (data) => {
  return request.post('/product-reports', data)
}

// 我的举报记录（可查审核状态）
export const getMyProductReports = () => {
  return request.get('/product-reports/mine')
}