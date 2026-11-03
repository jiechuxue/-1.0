import request from '@/utils/request'

// 管理端：发送平台通知（广播）。data = { content, target: 'buyers'|'merchants'|'all' }
// 返回 { sent: N }，表示实际送达的账号数
export const sendNotice = (data) => {
  return request.post('/messages/broadcast', data)
}

// 管理端：平台通知历史（最新 50 条，含送达数）
export const getNoticeHistory = () => {
  return request.get('/messages/broadcasts')
}