/**
 * 店员「功能权限」清单 —— 管理后台只读展示用
 * ------------------------------------------------------------
 * key 的唯一定义在后端 `shop-admin-server/src/common/utils/staff-permissions.util.ts`
 * （STAFF_PERMISSION_KEYS），商家端有一份带业务行为的副本
 * `my-vue-app/src/config/permissions.js`（渲染勾选框 + 控制菜单）。
 *
 * 这里是**第三份**，只管「叫什么」：管理后台详情弹窗要显示某个店员被开了哪几项，
 * 翻译表格必须自己也有一份，否则要么显示英文 key、要么去 copy 后端常量。
 * ⚠ 加 / 改权限项时三处都要同步，顺序保持一致。
 *
 * 后台不提供勾选入口：分配权限是**店主在商家端「店员管理」页**的事，
 * 这里只读，别做成管理员也能改（改完商家端不知道，两边会对不上）。
 */

export const STAFF_PERMISSIONS = [
  { key: 'products', label: '商品管理', desc: '上架、编辑、下架本店商品与组合套餐' },
  { key: 'orders', label: '订单列表', desc: '查看本店订单并推进发货状态' },
  { key: 'aftersales', label: '售后管理', desc: '处理买家的退款 / 退货申请' },
  { key: 'messages', label: '消息中心', desc: '查看并回复买家咨询' }
  // ⚠ 「商家码」不在这份清单里（与后端 STAFF_PERMISSION_KEYS 同步移除）：
  // 它是**店主专属**（商家端菜单 / 路由走 ownerOnly，店员看不到），
  // 不是可分配项。所以店员的权限项是 4 项，详情里「已开放 N / 5 项」的分母跟着变成 4。
]

export const ALL_STAFF_PERMISSION_KEYS = STAFF_PERMISSIONS.map((p) => p.key)

/**
 * permissions 字段的三态口径（与后端 normalizeStaffPermissions 一致）：
 *   - 非数组（null / 缺字段）→「未被限制」= 全部权限，是新店员的默认值
 *   - []                    → 店主把勾全取消了，该店员只剩工作台
 *   - 数组                  → 只有列出的那几项
 */
export const permissionLabel = (key) =>
  (STAFF_PERMISSIONS.find((p) => p.key === key) || {}).label || key
