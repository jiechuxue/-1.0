// 买家实名认证
//
// ⚠ 后端归属一律取登录态（见 real-name-verifications.controller.ts）。
import request from '@/utils/request'

/**
 * 我的实名认证状态：GET /real-name-verifications/mine
 * 响应 { record: null | {...} }，从未提交过时 record 为 null。
 * record 含 { id, status(pending/approved/rejected), realName, idCardNo(脱敏),
 * idCardFront, idCardBack, faceVerified, submitCount, rejectReason, logs, ... }
 */
export const getMyRealName = () => {
  return request.get('/real-name-verifications/mine')
}

/**
 * 提交 / 重新提交实名认证：POST /real-name-verifications
 * realName 真实姓名、idCardNo 18 位身份证号、
 * idCardFront / idCardBack 为证件照地址（先调 POST /upload/file 拿 url）、
 * faceVerified 选填。
 * 驳回后在原记录上覆盖重提。
 */
export const submitRealName = (data) => {
  return request.post('/real-name-verifications', data)
}
