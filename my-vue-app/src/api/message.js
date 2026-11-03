import request from '@/utils/request'

/**
 * 站内消息（用户 ↔ 商家客服会话）
 * 注意：request.js 的响应拦截器已经解包 res.data，
 * 所以下面每个方法拿到的就是 data 本身（数组 / 对象），不用再 .data。
 */

/** 会话列表（商家端）：每个用户一条，含用户名称、最后一条消息、未读条数 */
export const getConversations = (params) => {
  return request.get('/messages/conversations', { params })
}

/** 某条会话的历史消息（按时间正序） */
export const getHistory = (params) => {
  return request.get('/messages/history', { params })
}

/** 发送消息：商家端回复时只需给 userId，merchantId 由登录态决定 */
export const sendMessage = (data) => {
  return request.post('/messages', data)
}

/** 标记会话已读（把用户发来的未读标成已读） */
export const markConversationRead = (data) => {
  return request.patch('/messages/read', data)
}
