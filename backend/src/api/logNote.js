import request from '@/utils/request'

/**
 * 「系统文档 → 系统日志 → 日志说明」里手动新增的条目。
 *
 * 存在后端 `log_notes` 表（不是浏览器 localStorage），所有管理员共享，
 * 换设备 / 清缓存都不会丢。
 */

/** 列表；传 groupKey 可只取某个分组的条目 */
export const getLogNotes = (groupKey) =>
  request.get('/log-notes', { params: groupKey ? { groupKey } : {} })

/** 新增一条；返回后端落库后的行（带 id） */
export const createLogNote = (data) => request.post('/log-notes', data)

/** 删除一条 */
export const deleteLogNote = (id) => request.delete(`/log-notes/${id}`)
