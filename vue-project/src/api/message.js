import request from '@/utils/request'

/**
 * 站内消息（用户 ↔ 商家会话），由商品详情页的「联系商家」发起。
 * ⚠ 本项目的响应拦截器**不解包**，返回的仍是 { code, data, message } 整体，
 *   所以调用处要写 res.data（和商家端的习惯不一样，别混）。
 *
 * 后端另有 `/messages/default-merchant`（最近下单的商家）接口，保留未用。
 * `/messages/merchants`（全部商家）在下面重新导出了：商品详情页「联系商家」
 * 跳进消息中心时，用户可能与那个商家**还没说过话**（会话列表里查不到），
 * 需要它按 merchantId 补出商家名与头像。
 */

/** 全部商家（含 name / avatar）：会话列表里查不到的商家，用它补展示信息 */
export const getMerchants = () => {
  return request.get('/messages/merchants')
}

/** 我的全部会话（按商家分组，带最后一条与未读数）——「客服」聊天页用 */
export const getMyConversations = () => {
  return request.get('/messages/my-conversations')
}

/** 某个商家与我的历史消息（按时间正序） */
export const getHistory = (params) => {
  return request.get('/messages/history', { params })
}

/** 发送消息：用户端只需给 merchantId，userId 由登录态决定 */
export const sendMessage = (data) => {
  return request.post('/messages', data)
}

/** 把商家发来的消息标成已读 */
export const markConversationRead = (data) => {
  return request.patch('/messages/read', data)
}

/** 平台客服账号 id（/messages/ai/status）：客服按钮弹「平台客服」会话窗用 */
export const getAiStatus = () => {
  return request.get('/messages/ai/status')
}
