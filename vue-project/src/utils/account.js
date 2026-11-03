/**
 * 账号相关的共享规则与小工具（登录页 / 注册页 / 找回密码页共用）。
 *
 * 抽出来的原因：这三个页面的校验口径必须和**后端 DTO 完全一致**，
 * 同一件事写三份必然漂移。后端 `RegisterDto` / `LoginDto` 的真实约束是：
 *   username  3-32 位
 *   password  6-32 位
 *   email     ≤64 位且必须是合法邮箱（注册页**必填**；登录页的「账号 / 邮箱」也接受它）
 * 前端按同一口径先拦一道，用户看到的是输入框下方的行内提示，
 * 而不是提交后从后端回来的英文校验报错。
 */

/* ================= 字段长度：与后端 DTO 对齐 ================= */

export const USERNAME_MIN = 3
export const USERNAME_MAX = 32
export const PASSWORD_MIN = 6
export const PASSWORD_MAX = 32

/**
 * 邮箱上限。
 * ⚠ 邮箱**必须比账号长**：注册页拿它当必填字段，登录页的「账号 / 邮箱」输入框
 *   也要能填下它。两边用同一个常量，就不会出现「能注册、登不进去」。
 *   注意后端 `RegisterDto.email` 没有长度限制，`LoginDto.username` 是 64 ——
 *   这里取 64 与之对齐。
 */
export const EMAIL_MAX = 64

/** 邮箱格式（前后端同口径，仅用于前端行内提示） */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** 看输入的是邮箱还是账号：带 @ 就当邮箱，否则当账号名 */
export const looksLikeEmail = (value) => String(value ?? '').includes('@')

/**
 * 校验「账号或邮箱」这一个输入框（登录页用）。
 *
 * 为什么会需要这个：登录框叫「账号 / 邮箱」，但一开始只套了用户名规则（3-32 位），
 * 于是**长度超过 32 的邮箱会被前端拦下、连请求都发不出去** ——
 * 而注册页允许邮箱到 64 位，等于「能注册成功、却登不进来」。
 * 返回 `null` 表示通过，否则返回错误文案。
 */
export const checkAccountField = (value) => {
  const v = String(value ?? '').trim()
  if (!v) return null // 空值交给 required 规则提示，不在这里抢话
  if (looksLikeEmail(v)) {
    if (v.length > EMAIL_MAX) return `邮箱不超过 ${EMAIL_MAX} 个字符`
    if (!EMAIL_RE.test(v)) return '邮箱格式不正确'
    return null
  }
  if (v.length < USERNAME_MIN || v.length > USERNAME_MAX) {
    return `账号长度为 ${USERNAME_MIN}-${USERNAME_MAX} 位`
  }
  return null
}

/** 校验注册页的邮箱字段：只判长度与格式，必填由 required 规则负责 */
export const checkEmailField = (value) => {
  const v = String(value ?? '').trim()
  if (!v) return null
  if (v.length > EMAIL_MAX) return `邮箱不超过 ${EMAIL_MAX} 个字符`
  if (!EMAIL_RE.test(v)) return '邮箱格式不正确'
  return null
}

/* ================= 手机号 ================= */

/**
 * 手机号：11 位中国大陆号码（1 开头，第二位 3-9）。
 *
 * ⚠ 与后端 `RegisterDto.phone` 的 `@Matches(/^1[3-9]\d{9}$/)` **同源**。
 *   后端那条**没有 `@IsOptional()` —— 手机号是必填的**（商家端注册页一直都有这个字段，
 *   用户端注册页此前漏了）。缺这个字段的后果不是「少一项信息」，而是
 *   **每一次注册都被后端拒绝**：实测不带 phone 提交固定回
 *   `{code:1001, message:'请输入正确的手机号'}`，整页 100% 不可用。
 */
export const PHONE_RE = /^1[3-9]\d{9}$/

/** 手机号位数（输入框 maxlength 与计数提示共用） */
export const PHONE_LEN = 11

/**
 * 校验手机号。返回 `null` 表示通过，否则返回错误文案。
 * 空值**直接放过**，交给表单的 required 规则提示，避免「没填却报格式不对」。
 */
export const checkPhoneField = (value) => {
  const v = String(value ?? '').trim()
  if (!v) return null
  if (!PHONE_RE.test(v)) return '请输入正确的手机号'
  return null
}

/** 只保留数字并截到 11 位（手机号输入框的实时过滤，粘贴带空格/横线也能收进来） */
export const digitsOnly = (value, max = PHONE_LEN) =>
  String(value ?? '').replace(/\D/g, '').slice(0, max)

/* ================= 「记住账号」 ================= */

/**
 * 只存用户名，**不存密码**。
 * 注册成功后也会写入一次，这样跳回登录页时用户名是填好的，不用再敲一遍。
 */
export const REMEMBER_KEY = 'rememberedUsername'

/** localStorage 在隐私模式/被禁用时会抛异常，读不到就当没记住 */
export const readRememberedUsername = () => {
  try {
    return localStorage.getItem(REMEMBER_KEY) || ''
  } catch {
    return ''
  }
}

/** 传空值即清除 */
export const writeRememberedUsername = (username) => {
  try {
    if (username) localStorage.setItem(REMEMBER_KEY, username)
    else localStorage.removeItem(REMEMBER_KEY)
  } catch {
    /* 存不进去不影响登录本身 */
  }
}

/**
 * 「记住手机号」单独一个 key。
 *
 * ⚠ 为什么不和账号共用 REMEMBER_KEY：验证码登录记住的是**手机号**，
 *   若写进同一个 key，下次切回密码登录时账号框里会冒出一串手机号，
 *   用户会以为是自己的账号 —— 而它其实只是个登录方式。
 */
export const REMEMBER_PHONE_KEY = 'rememberedPhone'

export const readRememberedPhone = () => {
  try {
    return localStorage.getItem(REMEMBER_PHONE_KEY) || ''
  } catch {
    return ''
  }
}

export const writeRememberedPhone = (phone) => {
  try {
    if (phone) localStorage.setItem(REMEMBER_PHONE_KEY, phone)
    else localStorage.removeItem(REMEMBER_PHONE_KEY)
  } catch {
    /* 同上 */
  }
}

/* ================= 密码强度 ================= */

/**
 * 0-4 分：长度 + 字符种类，**只做提示不做强制**（后端只要求 6-32 位）。
 * 0 分表示空密码。
 */
export const passwordScore = (value) => {
  const v = String(value ?? '')
  if (!v) return 0
  let score = 0
  if (v.length >= 6) score += 1
  if (v.length >= 10) score += 1
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score += 1
  if (/\d/.test(v)) score += 1
  if (/[^A-Za-z0-9]/.test(v)) score += 1
  return Math.min(score, 4)
}

/** score → 文案与样式等级（等级同时用作 CSS 类名） */
export const STRENGTH_META = {
  0: { text: '', level: '' },
  1: { text: '弱', level: 'weak' },
  2: { text: '一般', level: 'fair' },
  3: { text: '较强', level: 'good' },
  4: { text: '强', level: 'strong' },
}

export const strengthOf = (value) => STRENGTH_META[passwordScore(value)] || STRENGTH_META[0]
