/**
 * 商家「店员权限」的模块清单 —— 全后端唯一的权限 key 定义。
 *
 * 与商家端 `my-vue-app/src/config/permissions.js` 里的清单**一一对应**：
 * 前端拿它渲染勾选框、过滤侧边菜单，后端拿它校验写库的入参合法。
 * 加权限项时两边都要改（key 用 camelCase，与商家端路由语义对齐）。
 *
 * ⚠ 「工作台」不在清单里：它是所有店员都能进的落地页，不参与授权。
 */
export const STAFF_PERMISSION_KEYS = [
  'products', // 商品管理
  'orders', // 订单列表
  'aftersales', // 售后管理
  'messages', // 消息中心
  'reviews', // 评价管理
  // ⚠ 原「shopCode（商家码）」已**移出**授权清单：商家码是店主专属（商家端菜单 / 路由
  // 走 ownerOnly，店员看不到），不是「店主可下放给店员的授权」，放进清单语义正好相反。
  // 库里若还存着旧的 'shopCode'，normalizeStaffPermissions 会当作非法 key 过滤掉。
] as const;

export type StaffPermission = (typeof STAFF_PERMISSION_KEYS)[number];

/** 全部权限（店主 / 未设置权限的员工的等效权限） */
export const ALL_STAFF_PERMISSIONS: StaffPermission[] = [
  ...STAFF_PERMISSION_KEYS,
];

/**
 * 把库里的 `permissions` 原始值收敛成好用的两种形态：
 *   - `null`  → 还没被调整过 = 全部权限
 *   - 数组    → 只保留合法 key 并去重（脏数据不至于让权限判断失灵）
 *
 * 注意「空数组」是有效值（店主把所有勾都取消了 = 只剩工作台），
 * 所以调用方**不能用真值判断**，必须用 `=== null` 区分「未设置」与「空」。
 */
export function normalizeStaffPermissions(
  raw: unknown,
): StaffPermission[] | null {
  if (!Array.isArray(raw)) return null;
  const valid = raw.filter((k): k is StaffPermission =>
    (STAFF_PERMISSION_KEYS as readonly string[]).includes(k as string),
  );
  return [...new Set(valid)];
}

/** 该账号是否是**店主**：商家角色且不挂靠在别人店下（merchantId 为空） */
export function isShopOwner(user: {
  role?: string;
  merchantId?: number | null;
}): boolean {
  return user?.role === 'merchant' && !user?.merchantId;
}
