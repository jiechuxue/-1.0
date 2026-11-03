/**
 * 商品页「定时自动刷新」。
 *
 * 用户要求：每 1 分钟自动刷新一次网页 —— 但**只在商品页**生效。
 * 挂载点是 `ProductGrid.vue`（首页 + 所有分类页共用它），
 * 购物车 / 确认订单 / 订单 / 设置这些页面不挂载，所以**不会被刷新打断**：
 * 那几页有用户正在填的内容（数量、收货地址、备注、表单），重载会把它们清掉。
 *
 * 三个「不刷」的闸门（见 shouldSkipRefresh）：
 *   ① 标签页在后台（刷了也没人看，回来时还会突然后跳）
 *   ② 焦点在输入框里（可能正在打字）
 *   ③ 有弹窗 / 下拉浮层开着（用户正在做选择）
 * 命中任意一条就跳过这一轮，60 秒后自然还有下一轮 —— 不是取消，只是推迟。
 *
 * 刷新会保留滚动位置：整页重载把人弹回顶部，是这套功能最容易招骂的地方。
 */

import { onMounted, onUnmounted } from 'vue'

/** 刷新间隔：用户明确要「每 1 分钟」 */
export const AUTO_REFRESH_MS = 60 * 1000

/** 刷新前存滚动位置 / 刷新标记，重载后由 restoreScrollAfterRefresh() 消费 */
const SCROLL_KEY = 'auto-refresh:scroll-y'
const PENDING_KEY = 'auto-refresh:pending'

const readSession = (key) => {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

const writeSession = (key, value) => {
  try {
    if (value === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, value)
  } catch {
    /* 隐私模式等场景 sessionStorage 不可用：退化成「不记滚动位置」，刷新本身照常 */
  }
}

/**
 * 现在这轮刷新该不该跳过。
 * 导出是为了能被测试直接断言 —— 定时器本身没法在几秒内跑完 60 秒，
 * 但「什么情况下不该刷」是可以立刻验证的。
 */
export const shouldSkipRefresh = () => {
  // ① 页面不可见（切到别的标签页 / 最小化）
  if (document.visibilityState !== 'visible') return true

  // ② 正在输入：搜索框、表单、可编辑区域
  const el = document.activeElement
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return true

  // ③ 有浮层开着：Element Plus 的对话框 / 抽屉 / 下拉浮层
  //    （用「存在即跳过」的粗判据 —— 漏判的代价是打断用户，误判的代价只是这轮不刷）
  if (document.querySelector('.el-overlay, .el-dialog, .el-drawer, .el-popper')) return true

  return false
}

/** 记下滚动位置再重载；重载后由 restoreScrollAfterRefresh() 还原 */
const reloadKeepingScroll = () => {
  writeSession(SCROLL_KEY, String(Math.round(window.scrollY)))
  writeSession(PENDING_KEY, '1')
  window.location.reload()
}

/** 取出「上一次刷新留下的滚动位置」，取完即清，避免影响之后的正常访问 */
const takePendingScroll = () => {
  if (readSession(PENDING_KEY) !== '1') return 0
  const y = Number(readSession(SCROLL_KEY)) || 0
  writeSession(PENDING_KEY, null)
  writeSession(SCROLL_KEY, null)
  return y
}

/**
 * 重载后还原滚动位置。
 * ⚠ 不能只 scrollTo 一次：商品是异步拉回来的，页面高度会分几次长起来，
 * 第一次调用时 document 还只有骨架屏那么高，scrollTo 会被钳到 0。
 * 所以边滚边重试，直到真的到达目标位置（或重试次数用完，不影响使用）。
 */
export const restoreScrollAfterRefresh = () => {
  const target = takePendingScroll()
  if (target <= 0) return

  let tries = 0
  const tick = () => {
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    const reached = Math.min(target, maxScroll)
    window.scrollTo(0, reached)
    if (reached < target && ++tries < 15) setTimeout(tick, 200)
  }
  tick()
}

/**
 * 在商品页开启定时刷新。组件卸载（离开商品页）时自动停表 ——
 * 这正是「只在商品页刷新」的实现方式：不需要维护一份路由白名单，
 * 页面本身在不在，决定了这个定时器在不在。
 */
export function useAutoRefresh(intervalMs = AUTO_REFRESH_MS) {
  let timer = null

  const stop = () => {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  const start = () => {
    stop()
    timer = setInterval(() => {
      if (!shouldSkipRefresh()) reloadKeepingScroll()
    }, intervalMs)
  }

  // 从后台切回来时重新计时：否则「切走 55 秒再切回来」会立刻挨一记刷新
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') start()
  }

  onMounted(() => {
    start()
    document.addEventListener('visibilitychange', onVisibilityChange)
  })

  onUnmounted(() => {
    stop()
    document.removeEventListener('visibilitychange', onVisibilityChange)
  })
}
