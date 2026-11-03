// src/utils/order.js
// 订单页展示用的**纯逻辑**，尽量零 Vue 依赖、好单测、可复用。
// 时间线 builder 只接收「已经用 formatDateTime 格式化好的」时间串（createTime/updateTime）+ orderNo + status，
// 由调用方（订单页）负责把组件里的时间算好传进来 —— 组件只做装配，时间推算在这里集中。

/** 把订单备注拆成「用户备注」与「收货快照」。结算时把收货信息拼进了备注，展示时需要拆开 */
export const parseRemark = (remark = '') => {
  const raw = String(remark).trim()
  if (!raw) return { note: '', receiver: '' }
  const parts = raw.split('|').map((s) => s.trim())
  const receiverPart = parts.find((p) => p.startsWith('收货：')) || ''
  const note = parts.filter((p) => p && !p.startsWith('收货：')).join(' ')
  return { note, receiver: receiverPart.replace(/^收货：/, '') }
}

/** 金额一律先四舍五入到分再显示，避免 0.1*3 这类浮点尾差（￥29.99 × 3） */
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100

/** 商品金额 = 单价 × 数量。订单表没有运费/折扣字段，差额只能来自下单时的优惠 */
export const goodsAmountOf = (order) =>
  round2((Number(order?.price) || 0) * (Number(order?.quantity) || 1))

/** 优惠 = 商品金额 - 订单总额；只有确实有差额才展示，没有就不编造优惠行 */
export const discountOf = (order) =>
  round2(goodsAmountOf(order) - (Number(order?.totalAmount) || 0))

/** 未付款时叫「应付金额」，付过款才是「实付款」——同一个字段两种口径 */
export const payLabelOf = (order) => (order?.status === 'unpaid' ? '应付金额' : '实付款')

/**
 * 物流时间线 —— **只用后端真实写入的字段**。
 *
 * ⚠ 沿革（别改回去）：这里原来是「演示数据」，拿下单时间 +12h / +36h / +56h 编出
 *   「快件已到达【杭州转运中心】」「正在派送中」这类**从未发生**的节点，
 *   运单号也是 `makeWaybill(orderNo)` 用订单号拼出来的假单号（前缀写死 SF）。
 *   与事实不符：后端 orders.service 在状态首次进入「待收货」时会真实写入
 *   carrier / trackingNo / shippedAt，进入「已完成」时写 receivedAt —— 有数据不读，
 *   反而编一套假的时间线，买家拿假单号去快递官网查必然查不到。
 *
 * 现在的原则：**有就显示，没有就写「待更新」，绝不编造**。
 * 时间由调用方用 formatDateTime 格式化好传进来（后端是 UTC ISO，直接 slice 会少 8 小时）。
 */
export const buildLogisticsSteps = ({
  createTime = '',
  shippedAt = '',
  receivedAt = '',
  carrier = '',
  trackingNo = '',
} = {}) => {
  // 运单号是「实际已发出」的硬信号：商家还没填运单号 = 货还在打包/待发货，
  // 这时说「已发货」名不副实，统一显示「正在打包」；填了运单号才算发货完成。
  // 承运商 / 运单号本身已经显示在弹窗头部，时间线里不再重复一遍（否则同一串字符出现三次）。
  const shipped = !!(carrier || trackingNo)
  const shipText = shipped
    ? `商家已发货（${carrier || '承运商未填写'}）`
    : '正在打包'

  return [
    { text: '订单已提交', time: createTime, done: true },
    { text: shipText, time: shipped ? shippedAt : '', done: shipped },
    {
      text: receivedAt ? '已确认收货' : '等待确认收货',
      time: receivedAt,
      done: !!receivedAt,
    },
  ]
}

/** 详情抽屉里的状态时间线。status 缺失（抽屉已关）时返回空数组 */
export const buildDetailSteps = ({ createTime = '', updateTime = '', status = '' } = {}) => {
  if (!status) return []

  if (status === 'canceled') {
    return [
      { text: '订单已提交', time: createTime, state: 'done' },
      { text: '订单已取消', time: updateTime, state: 'canceled' },
    ]
  }

  if (status === 'refunded') {
    return [
      { text: '订单已提交', time: createTime, state: 'done' },
      { text: '付款成功', time: '', state: 'done' },
      { text: '售后退款完成', time: updateTime, state: 'done' },
    ]
  }

  const progressMap = { unpaid: 1, shipped: 2, received: 3, completed: 4 }
  const progress = progressMap[status] ?? 1
  const nodes = ['提交订单', '付款成功', '商家发货', '确认收货']

  return nodes.map((text, i) => {
    const done = i < progress
    // createdAt 是下单时间；updatedAt 是最近一次状态变更时间，
    // 因此只把它标在「最后一个已完成节点」上，其余节点不编造时间。
    const time = i === 0 ? createTime : done && i === progress - 1 ? updateTime : ''
    return {
      text,
      time,
      state: done ? 'done' : i === progress && progress < 4 ? 'current' : 'pending',
    }
  })
}