/**
 * 新用户「补充资料」引导 —— 数据落地的唯一入口。
 *
 * 为什么要单独一个模块：
 *   这个页面收集的东西分成两类，处置方式完全不同，散在页面里最容易写错。
 *
 *   1) 后端认的（昵称 / 头像 / 性别 / 生日 / 省 / 市）
 *      → 走 PATCH /auth/profile，和「我的信息」页同一套字段，
 *        用户第二次进「我的信息」看到的是同一份数据，不会出现两套真相。
 *
 *   2) 后端不认的（兴趣标签 / 月均预算 / 购物偏好 / 消息提醒）
 *      users 表没有这些列，DTO 开了 whitelist 会把未声明字段**静默剔除**，
 *      传上去既不报错也存不住 —— 与其假装提交成功，不如明确落在本地，
 *      等后端加了列再整体迁过去（那时只要改这个文件）。
 *
 * 「有没有引导过」用本地标记判断，而不是硬看昵称有没有填：
 *   用户点了「稍后再说」也算一次决策，不能每次冷启动都再弹一遍。
 */

/** 引导结果：'done' 填完了 / 'skipped' 主动跳过 */
export const K_DONE = 'onboarding_done'

/** 补充偏好（后端无对应列，先落本地） */
export const K_PREFS = 'onboarding_prefs'

/** 登录时发现是新用户 → 置位，冷启动进首页时据此把人拉回引导页 */
export const K_PENDING = 'onboarding_pending'

const DEFAULT_PREFS = {
  interests: [],
  budget: '',
  shopping: [],
  remind: { coupon: true, logistics: true, priceDrop: false },
}

/** 读本地偏好，缺字段用默认值补齐（旧版本存过的数据也能直接读） */
export function loadPrefs() {
  let saved = null
  try {
    saved = uni.getStorageSync(K_PREFS)
  } catch (e) {
    saved = null
  }
  const p = saved && typeof saved === 'object' ? saved : {}
  return {
    interests: Array.isArray(p.interests) ? p.interests : [...DEFAULT_PREFS.interests],
    budget: typeof p.budget === 'string' ? p.budget : DEFAULT_PREFS.budget,
    shopping: Array.isArray(p.shopping) ? p.shopping : [...DEFAULT_PREFS.shopping],
    remind: { ...DEFAULT_PREFS.remind, ...(p.remind && typeof p.remind === 'object' ? p.remind : {}) },
  }
}

export function savePrefs(prefs) {
  const next = {
    interests: Array.isArray(prefs && prefs.interests) ? prefs.interests : [],
    budget: (prefs && prefs.budget) || '',
    shopping: Array.isArray(prefs && prefs.shopping) ? prefs.shopping : [],
    remind: { ...DEFAULT_PREFS.remind, ...((prefs && prefs.remind) || {}) },
  }
  try {
    uni.setStorageSync(K_PREFS, next)
  } catch (e) {
    /* 本地存满时静默失败：偏好属于锦上添花，不该阻断「进入首页」 */
  }
  return next
}

/** 引导是否已有结论（填完或主动跳过都算） */
export function isOnboarded() {
  const v = uni.getStorageSync(K_DONE)
  return v === 'done' || v === 'skipped'
}

/** 收尾：done / skipped */
export function markOnboarded(result = 'done') {
  try {
    uni.setStorageSync(K_DONE, result === 'skipped' ? 'skipped' : 'done')
    uni.removeStorageSync(K_PENDING)
  } catch (e) {}
}

/**
 * 这个账号要不要去补资料。
 *
 * @param {object} user 登录接口返回的 user（可能是空的，此时按「新用户」处理）
 * @returns {boolean}
 *
 * 判断顺序写死成这三步，顺序反了都会误伤：
 *   ① 没登录 → 不引导（登录页自己会跳转）
 *   ② 已有结论 → 不引导（永远不重复打扰，包括主动跳过的）
 *   ③ 已有昵称的老账号 → 不引导（上线前就存在的老用户不该被新功能拦一次）
 */
export function needsOnboarding(user) {
  if (!uni.getStorageSync('token')) return false
  if (isOnboarded()) return false
  if (user && String(user.nickname || '').trim()) return false
  return true
}

/** 置位「有待完成的引导」，返回 true 表示确实需要引导 */
export function startOnboarding(user) {
  if (!needsOnboarding(user)) return false
  try {
    uni.setStorageSync(K_PENDING, true)
  } catch (e) {}
  return true
}

/** 是否有「登录时判定为新用户、但引导还没走完」的待办 */
export function isPendingOnboarding() {
  return !!uni.getStorageSync(K_PENDING) && !isOnboarded()
}

/** 把用户送去引导页：reLaunch 是为了不让「返回」退回到登录页 */
export function goOnboarding() {
  uni.reLaunch({
    url: '/pages/onboarding/index',
    fail: () => uni.reLaunch({ url: '/pages/index/index' }),
  })
}
