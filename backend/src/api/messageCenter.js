import request from '@/utils/request'

// 管理端 · 平台客服会话（消息中心 → 客服会话）
// 返回 { csMerchantId, list }，list 元素：{ userId, name, username, phone, avatar, lastMessage, lastRole, lastAt, unread }
export const getAdminConversations = () => {
  return request.get('/messages/admin-conversations')
}

// 管理端 · 某位买家的客服会话详情，服务端按「转人工」切成两段返回：
//   { csMerchantId, handedOff, handoffAt, list, aiList }
//   list   —— 转人工之后的消息，聊天框只显示这一段
//   aiList —— 转人工之前买家与 AI 客服的问答，「查看AI聊天」弹窗的正文
// 两段首尾相接、不重不漏，前端不用再自己判断哪句是 AI 时代发的。
export const getAdminHistory = ({ userId }) => {
  return request.get('/messages/admin-history', { params: { userId } })
}

// 买家与平台客服的原始全量历史（不分段）：
// 给「需要自己按别的口径过滤」的场景用，管理端客服会话页已改用 getAdminHistory。
// merchantId 依赖客服会话中心返回的真实客服账号 id（不能写死，库里重建后 id 会变）
export const getConversationHistory = ({ merchantId, userId }) => {
  return request.get('/messages/history', { params: { merchantId, userId } })
}

// 管理员以平台客服身份回复（merchantId 由后端解析，前端无需传）
export const sendAdminReply = ({ userId, content }) => {
  return request.post('/messages/admin-reply', { userId, content })
}

// 管理员打开某买家会话时标记已读
export const markAdminConversationRead = ({ userId }) => {
  return request.post('/messages/admin-read', { userId })
}