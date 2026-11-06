/**
 * 订单口径字典（商家端）
 * ============================================================================
 * 订单状态在「订单列表」「订单详情」两处都要用到。以前各自写了一份 map，
 * 结果列表页漏了「待售后」（售后流程会写进来的状态），筛选里根本选不到。
 * 统一收到这里，两边 import 同一份。
 *
 * 状态取值与后端一致（见 shop-admin-server/src/modules/orders/entities/order.entity.ts）：
 *   待付款 / 待发货 / 待收货 / 已完成 / 已取消 / 已退款 / 待售后
 * 「已退款」和「待售后」都不是人工流转出来的：
 *   - 已退款：售后流程走到「已完成」时由 AfterSalesService.syncOrderStatus 写入；
 *   - 待售后：买家申请售后时由 OrdersService.applyAfterSale 写入。
 */
import {
  Money,
  Van,
  Box,
  CircleCheck,
  CircleClose,
  Warning
} from '@element-plus/icons-vue'

/** 状态筛选顺序：按业务发生的先后排，不是字母序 */
export const ORDER_STATUS_OPTIONS = [
  '待付款',
  '待发货',
  '待收货',
  '已完成',
  '已取消',
  '已退款',
  '待售后'
]

export const ORDER_STATUS_TYPE = {
  待付款: 'warning',
  待发货: 'danger',
  待收货: 'primary',
  已完成: 'success',
  已取消: 'info',
  已退款: 'info',
  待售后: 'warning'
}

/** 一句话说明「这个状态下商家该做什么」，详情页与列表都靠它给结论 */
export const ORDER_STATUS_HINT = {
  待付款: '买家尚未付款，请勿安排发货',
  待发货: '买家已付款，请尽快安排发货',
  待收货: '货物运输中，等待买家确认收货',
  已完成: '交易已完成，款项已结算',
  已取消: '订单已取消，无需处理',
  已退款: '退款已完成，请核对退款金额',
  待售后: '买家已申请售后，请尽快在售后管理处理'
}

/**
 * 状态主题色 + 图标：详情页的状态卡用它上色，与「售后详情」同一套视觉语言。
 * 颜色写死不依赖 color-mix，兼容老内核。
 */
export const ORDER_STATUS_META = {
  待付款: {
    color: '#e6a23c',
    soft: '#fdf6ec',
    deep: '#b88230',
    ring: 'rgba(230, 162, 60, .5)',
    icon: Money
  },
  待发货: {
    color: '#f04b4b',
    soft: '#fef0f0',
    deep: '#c03c3c',
    ring: 'rgba(240, 75, 75, .5)',
    icon: Box
  },
  待收货: {
    color: '#2563eb',
    soft: '#eef4fe',
    deep: '#1e4fbc',
    ring: 'rgba(37, 99, 235, .5)',
    icon: Van
  },
  已完成: {
    color: '#2fa84f',
    soft: '#eaf6ed',
    deep: '#26863f',
    ring: 'rgba(47, 168, 79, .5)',
    icon: CircleCheck
  },
  已取消: {
    color: '#8a95a5',
    soft: '#f3f4f6',
    deep: '#6e7784',
    ring: 'rgba(138, 149, 165, .5)',
    icon: CircleClose
  },
  已退款: {
    color: '#8a95a5',
    soft: '#f3f4f6',
    deep: '#6e7784',
    ring: 'rgba(138, 149, 165, .5)',
    icon: Warning
  },
  待售后: {
    color: '#e6a23c',
    soft: '#fdf6ec',
    deep: '#b88230',
    ring: 'rgba(230, 162, 60, .5)',
    icon: Warning
  }
}

export const orderStatusType = (status) => ORDER_STATUS_TYPE[status] || 'info'
export const orderStatusHint = (status) =>
  ORDER_STATUS_HINT[status] || '订单状态待更新'
export const orderStatusMeta = (status) =>
  ORDER_STATUS_META[status] || ORDER_STATUS_META['已取消']

/** 把状态主题铺成 CSS 变量，供 --c / --c-soft / --c-deep / --c-ring 消费 */
export const orderChipStyle = (status) => {
  const meta = orderStatusMeta(status)
  return {
    '--c': meta.color,
    '--c-soft': meta.soft,
    '--c-deep': meta.deep,
    '--c-ring': meta.ring
  }
}

/**
 * 订单流转阶段：用于详情页顶部的四段进度条。
 * 只描述「正常正向流程」，异常出口（已取消 / 已退款）单独判：
 *   - 已取消：在第 1~2 段之间中断；
 *   - 已退款：正向流程走完后由售后写入，进度条按「已完成」收尾并标注。
 * 待售后是「进行中」的旁支，进度条停在当前段并给出跳转售后的入口。
 */
export const ORDER_STAGES = [
  { key: 'created', label: '已下单' },
  { key: 'paid', label: '已付款' },
  { key: 'shipped', label: '已发货' },
  { key: 'received', label: '已收货' }
]

/**
 * 由订单算出「走到第几段」。
 * 返回 index = 已完成的最后一段下标（-1 表示停在订单提交前，正常不会出现）。
 *
 * 注意「待付款」只完成「已下单」；「待发货」说明钱已付，完成到「已付款」。
 */
export const orderStageIndex = (order) => {
  if (!order) return -1
  const s = order.status
  if (order.receivedAt || s === '已完成' || s === '待售后') return 3
  if (order.shippedAt || s === '待收货') return 2
  // 待发货 / 已退款：钱已付（已退款说明付过款）
  if (s === '待发货' || s === '已退款') return 1
  if (s === '待付款') return 0
  // 已取消：下单即取消，停在第 1 段
  if (s === '已取消') return 0
  return 0
}

/** 已取消 / 已退款属于「流程外出口」，进度条要单独说明，不能装作正常走完 */
export const isClosedOrder = (status) =>
  status === '已取消' || status === '已退款'

export const PAYMENT_TEXT = {
  wechat: '微信支付',
  alipay: '支付宝',
  card: '银行卡',
  cash: '现金 / 到付',
  member: '会员余额'
}

export const paymentText = (method) =>
  PAYMENT_TEXT[method] || method || '未支付'

export const DELIVERY_TEXT = {
  express: '快递配送',
  pickup: '门店自取'
}

/* ========== 展示辅助 ========== */
export const money = (n) =>
  Number(n || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

export const formatTime = (t) => {
  if (!t) return '-'
  const date = new Date(t)
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('zh-CN')
}

export const addressText = (addr) => {
  if (!addr) return '-'
  return [addr.province, addr.city, addr.district, addr.detail]
    .filter(Boolean)
    .join(' ')
}

/**
 * 已下单多久：待发货 / 待付款这类「等商家动作」的状态，商家需要知道压了多久。
 * 超过 24 小时给 warn，超过 48 小时给 late。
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

/** 待发货超期判定：≥24h 提醒，≥48h 加重（与列表页口径一致） */
export const urgencyLevel = (from, now = Date.now()) => {
  if (!from) return 'normal'
  const start = new Date(from).getTime()
  if (Number.isNaN(start)) return 'normal'
  const hours = (now - start) / (60 * 60 * 1000)
  if (hours >= 48) return 'late'
  if (hours >= 24) return 'warn'
  return 'normal'
}
