import request from '@/utils/request'

export default {
  /**
   * 本店店员列表（仅店主）。
   * 返回的 list 里 permissions 为 null = 未分配（等效全部权限），[] = 已收回全部权限。
   */
  list() {
    return request.get('/users/staff')
  },
  /**
   * 设置某个店员的权限（整数组覆盖）。
   * 传空数组即收回全部权限，该店员登录后只剩工作台。
   */
  updatePermissions(id, permissions) {
    return request.patch(`/users/staff/${id}/permissions`, { permissions })
  },
  /**
   * 编辑店员资料（昵称 / 手机号，可只传要改的项）。
   */
  updateProfile(id, data) {
    return request.patch(`/users/staff/${id}`, data)
  },
  /**
   * 停用 / 启用店员：isActive=true 启用，false 停用（停用后无法登录，名下数据保留）。
   */
  setActive(id, isActive) {
    return request.patch(`/users/staff/${id}/active`, { isActive })
  },
  /**
   * 某店员的经营明细：最近上架商品 / 处理订单 / 处理售后 + 三类总数。
   */
  work(id) {
    return request.get(`/users/staff/${id}/work`)
  }
}
