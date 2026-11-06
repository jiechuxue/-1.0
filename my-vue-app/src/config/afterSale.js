/**
 * 售后口径字典（商家端）
 * ============================================================================
 * 售后单的「类型 / 状态 / 可执行动作 / 主题色」在列表页和详情页都要用到。
 * 以前这些常量只写在列表页的弹窗里，详情一旦独立成页面就必然出现两份拷贝 ——
 * 改一处忘另一处时，最典型的表现是「列表标待处理、详情标已打回」。
 * 所以统一收在这里，两边 import 同一份。
 *
 * 取值与后端 after-sales 模块严格对齐（见 shop-admin-server/src/modules/
 * after-sales/entities/after-sale.entity.ts 和 after-sales.service.ts）：
 *   类型：refund 仅退款 / return 退货退款 / exchange 换货
 *   状态：pending 待处理 / processing 处理中 / completed 已完成
 *         rejected 已打回 / closed 已关闭
 *   动作：approve 同意 / reject 打回 / finish 确认完成 / close 关闭
 */
import {
  Bell,
  Loading,
  CircleCheck,
  CircleClose,
  Remove
} from '@element-plus/icons-vue'

/* ------------------------------------------------------------------ 类型 */
export const AS_TYPE_OPTIONS = [
  { value: 'refund', label: '仅退款', desc: '钱退给买家，货不用寄回' },
  { value: 'return', label: '退货退款', desc: '买家寄回商品，收到后退款' },
  { value: 'exchange', label: '换货', desc: '买家寄回，商家补发同款' }
]

const TYPE_MAP = Object.fromEntries(AS_TYPE_OPTIONS.map((t) => [t.value, t]))
export const typeLabel = (type) => TYPE_MAP[type]?.label || type || '-'
export const typeDesc = (type) => TYPE_MAP[type]?.desc || ''
export const typeTagType = (type) =>
  ({ refund: 'danger', return: 'warning', exchange: 'primary' })[type] || 'info'

/** 换货不涉及退款：金额列/金额区要按「无需退款」处理，不能显示 ¥0.00 让人误会 */
export const isExchange = (type) => type === 'exchange'

/* ------------------------------------------------------------------ 状态 */
export const AS_STATUS_OPTIONS = [
  'pending',
  'processing',
  'completed',
  'rejected',
  'closed'
]

export const AS_STATUS_LABEL = {
  pending: '待处理',
  processing: '处理中',
  completed: '已完成',
  // 「打回」而不是「已拒绝」：驳回后买家能改完重新申请，这是一条活路而不是终点
  rejected: '已打回',
  closed: '已关闭'
}

export const statusLabel = (status) => AS_STATUS_LABEL[status] || status || '-'

export const statusTagType = (status) =>
  ({
    pending: 'warning',
    processing: 'primary',
    completed: 'success',
    rejected: 'danger',
    closed: 'info'
  })[status] || 'info'

/**
 * 每个状态的主题色 / 图标 / 一句话提示。
 * 颜色写死而不走 color-mix，是为了兼容老内核（详情页的状态徽标、
 * 概览条、时间线圆点三处共用同一份主题）。
 */
export const AS_STATUS_META = {
  pending: {
    color: '#e6a23c',
    soft: '#fdf6ec',
    deep: '#b88230',
    ring: 'rgba(230, 162, 60, .5)',
    glow: 'rgba(230, 162, 60, .16)',
    icon: Bell,
    hint: '买家已提交申请，请尽快处理'
  },
  processing: {
    color: '#409eff',
    soft: '#ecf5ff',
    deep: '#337ecc',
    ring: 'rgba(64, 158, 255, .5)',
    glow: 'rgba(64, 158, 255, .16)',
    icon: Loading,
    hint: '已同意，等待买家寄回后确认收货'
  },
  completed: {
    color: '#67c23a',
    soft: '#f0f9eb',
    deep: '#529b2e',
    ring: 'rgba(103, 194, 58, .5)',
    glow: 'rgba(103, 194, 58, .16)',
    icon: CircleCheck,
    hint: '售后已办结，无需再处理'
  },
  rejected: {
    color: '#f56c6c',
    soft: '#fef0f0',
    deep: '#c45656',
    ring: 'rgba(245, 108, 108, .5)',
    glow: 'rgba(245, 108, 108, .16)',
    icon: CircleClose,
    hint: '已打回，买家可修改原因后重新申请'
  },
  closed: {
    color: '#909399',
    soft: '#f4f4f5',
    deep: '#73767a',
    ring: 'rgba(144, 147, 153, .5)',
    glow: 'rgba(144, 147, 153, .16)',
    icon: Remove,
    hint: '售后单已关闭，进入终态'
  }
}

export const statusMeta = (status) => AS_STATUS_META[status] || AS_STATUS_META.pending

/** 把状态主题铺成 CSS 变量，供 .is-themed 容器内的 --c / --c-soft 等消费 */
export const chipStyle = (status) => {
  const meta = statusMeta(status)
  return {
    '--c': meta.color,
    '--c-soft': meta.soft,
    '--c-deep': meta.deep,
    '--c-ring': meta.ring,
    '--c-glow': meta.glow
  }
}

/** 终态：completed / rejected / closed 之后不再接受任何处理动作 */
export const FINAL_STATUSES = ['completed', 'rejected', 'closed']

/* ------------------------------------------------------------------ 动作 */
/**
 * 当前状态下可用的动作，顺序即按钮呈现顺序（次要 → 主要）。
 * 与后端 resolveNextStatus 的规则一致：
 *   pending    → 同意 / 打回 / 关闭
 *   processing → 确认完成 / 关闭
 *   终态        → 无
 */
export const availableActions = (status) => {
  if (status === 'pending') return ['close', 'reject', 'approve']
  if (status === 'processing') return ['close', 'finish']
  return []
}

export const ACTION_TEXT = {
  approve: '同意申请',
  reject: '打回申请',
  finish: '确认完成',
  close: '关闭售后单'
}

export const AS_ACTION_META = {
  approve: {
    title: '同意售后申请',
    label: '处理意见',
    placeholder: '可填写给买家的说明（选填）',
    required: false
  },
  reject: {
    title: '打回售后申请',
    label: '打回理由',
    placeholder: '请说明打回原因，买家会看到并可修改后重新申请',
    required: true
  },
  finish: {
    title: '确认完成售后',
    label: '处理说明',
    placeholder: '如：已收到退回商品 / 换货已寄出（选填）',
    required: false
  },
  close: {
    title: '关闭售后单',
    label: '关闭原因',
    placeholder: '如：买家已撤销申请（选填）',
    required: false
  }
}

export const AS_ACTION_SUCCESS = {
  approve: '已同意售后申请',
  reject: '已打回，买家可修改原因后重新申请',
  finish: '售后单已完成',
  close: '售后单已关闭'
}

/**
 * 动作提示：把「这一步之后会发生什么」说清楚。
 * 售后动作会联动订单状态与库存（后端 syncOrderStatus / maybeRestoreStock），
 * 这些联动对商家是隐形的，不提前说明就会出现「订单列表里那单怎么变了」的困惑。
 */
export const actionTip = (action, record) => {
  if (!record) return ''
  if (action === 'approve') {
    return isExchange(record.type) || record.type === 'return'
      ? '同意后转为「处理中」，等买家寄回商品；收到货再点「确认完成」。'
      : '仅退款同意后直接转为「已完成」，订单会同时标记为「已退款」。'
  }
  if (action === 'reject') {
    return '打回后本单进入终态、不再处理，订单会复原到申请前的状态；买家仍可修改原因后重新申请。'
  }
  if (action === 'finish') {
    return record.type === 'exchange'
      ? '确认后售后单转为「已完成」，订单复原到申请前的状态（换货不涉及退款）。'
      : '确认后售后单转为「已完成」，订单标记为「已退款」，退回的商品会归还库存。'
  }
  if (action === 'close') {
    return '关闭后本单进入终态、不可再处理；若订单还停在「待售后」会一并复原。'
  }
  return ''
}

/* ------------------------------------------------------------------ 展示辅助 */
export const formatTime = (t) => {
  if (!t) return '-'
  const date = new Date(t)
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('zh-CN')
}

export const formatMoney = (v) =>
  Number(v || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

/** 列表/详情的「退款金额」文案：换货不涉及退款，用文字而不是 ¥0.00 */
export const amountText = (record) => {
  if (!record) return '-'
  if (isExchange(record.type)) return '无需退款'
  return `¥${formatMoney(record.amount)}`
}

/**
 * 凭证图存的是 JSON 数组字符串，解析失败按「无图」处理，
 * 不让脏数据把整个详情页打崩。
 */
export const parseImages = (images) => {
  if (!images) return []
  if (Array.isArray(images)) return images.filter(Boolean)
  try {
    const arr = JSON.parse(images)
    return Array.isArray(arr) ? arr.filter(Boolean) : []
  } catch (e) {
    return []
  }
}

/**
 * 相对时长（如「3 小时」「2 天」）：待处理单要给商家一个「拖了多久」的直观感受。
 * 不足 1 小时按分钟给，避免新单一律显示「0 小时」。
 */
export const elapsedText = (from, now = Date.now()) => {
  if (!from) return ''
  const start = new Date(from).getTime()
  if (Number.isNaN(start)) return ''
  const diff = Math.max(0, now - start)
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return '刚刚'
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟`
  if (diff < day) return `${Math.floor(diff / hour)} 小时`
  return `${Math.floor(diff / day)} 天`
}

/** 待处理单的处理紧迫度：24 小时内为常态，超过 2 天给「偏久」的提醒 */
export const urgencyLevel = (from, now = Date.now()) => {
  if (!from) return 'normal'
  const start = new Date(from).getTime()
  if (Number.isNaN(start)) return 'normal'
  const hours = (now - start) / (60 * 60 * 1000)
  if (hours >= 48) return 'late'
  if (hours >= 24) return 'warn'
  return 'normal'
}

/**
 * 「下一步该做什么」的引导文案，详情页右侧的处理卡用它。
 * 只在待处理 / 处理中给具体动作，终态只说明无需处理。
 */
export const nextStepHint = (record) => {
  if (!record) return ''
  if (record.status === 'pending') {
    return record.type === 'refund'
      ? '核对订单与凭证后点「同意申请」即完成退款；若理由不成立，可「打回申请」并写明原因。'
      : '先确认商品是否可退换，点「同意申请」后本单进入「处理中」，等买家寄回商品。'
  }
  if (record.status === 'processing') {
    return '收到买家寄回的商品并核对无误后，点「确认完成」结单；退货 / 换货会在此时归还库存。'
  }
  return '该售后单已结束，无需再操作。'
}
