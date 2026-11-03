/**
 * 用户角色配置 —— 「用户管理」下三个二级列表的唯一数据源
 * ------------------------------------------------------------
 * 侧边栏菜单（layouts/AdminLayout.vue）、列表页（views/users/index.vue）、
 * 浏览器标签页标题（router/index.js）都从这里取，避免三处各写一份文案。
 *
 * - 数组顺序 = 侧边栏里的展示顺序
 * - 第一项同时是「没带 ?role= 时」的兜底角色（从仪表盘点进来、手输 /admin/users）
 */

export const USER_ROLES = [
  { key: 'user', label: '普通用户', tagType: 'primary' },
  { key: 'merchant', label: '商家', tagType: 'warning' },
  { key: 'admin', label: '管理员', tagType: 'danger' }
]

export const USER_ROLE_KEYS = USER_ROLES.map((r) => r.key)

// 缺省角色：访问 /admin/users 不带 role 时展示哪一类
export const DEFAULT_USER_ROLE = USER_ROLES[0].key

// 把路由上的 role 收敛成合法值，非法/缺失一律回落默认角色，
// 这样「页面能进来但菜单没高亮」的情况不会出现
export const normalizeUserRole = (role) =>
  USER_ROLE_KEYS.includes(role) ? role : DEFAULT_USER_ROLE

export const userRoleLabel = (key) =>
  (USER_ROLES.find((r) => r.key === key) || {}).label || key

export const userRoleTagType = (key) =>
  (USER_ROLES.find((r) => r.key === key) || {}).tagType || 'info'
