// 意见反馈（买家端）
//
// ⚠ 后端归属一律取登录态：不接受 body / query 里的 userId
// （见 feedbacks.controller.ts 的说明 —— 以前靠 ?userId 传参，
//  任何人换个数字就能读到别人的反馈）。
import request from '@/utils/request'

/**
 * 提交意见反馈：POST /feedbacks
 * type: bug 功能异常 / suggest 产品建议 / purchase 购买问题 / other 其他
 * content: 问题描述（必填，最多 500 字）
 * images?: 截图 URL 列表（最多 4 张，先调 /upload/file 拿 url）
 * contact?: 联系方式（选填）
 */
export const submitFeedback = (data) => {
  return request.post('/feedbacks', data)
}

/**
 * 我的反馈列表：GET /feedbacks/mine
 * 响应 { list, total, page, pageSize }，新的在前。
 * list 项含 { id, type, content, images, contact, status, reply, repliedAt, createdAt }
 */
export const getMyFeedbacks = (params) => {
  return request.get('/feedbacks/mine', { params })
}

/** 反馈详情：GET /feedbacks/:id（买家只能看自己提交的那条） */
export const getFeedbackDetail = (id) => {
  return request.get(`/feedbacks/${id}`)
}
