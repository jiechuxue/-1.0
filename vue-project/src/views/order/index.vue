<!-- src/views/order/index.vue
     我的订单：全量拉取 + 前端状态过滤/分页（后端 status 过滤参数不生效），
     付款 / 取消 / 确认收货 / 再次购买 / 物流 / 详情 全部可用。 -->
<script lang="ts" setup>
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Van } from '@element-plus/icons-vue'
import {
  getOrderList,
  updateOrderStatus,
  updateOrderInfo,
  deleteOrder,
  applyAfterSale,
} from '@/api/order'
import { getMyAfterSales, getMyAfterSaleDetail } from '@/api/afterSale'
import { uploadFile } from '@/api/upload'
import { getAddressList } from '@/api/address'
import { getUserId } from '@/utils/auth'
import { formatDateTime } from '@/utils/format'
import { addToCart } from '@/api/cart'
import { useSearchStore } from '@/stores/search'
import MerchantChat from '@/components/MerchantChat.vue'
import {
  parseRemark,
  goodsAmountOf,
  discountOf,
  payLabelOf,
  buildLogisticsSteps,
  buildDetailSteps,
} from '@/utils/order'

const route = useRoute()
const router = useRouter()
const searchStore = useSearchStore()

/* ========== 状态字典 ========== */
// 后端订单状态为中文枚举，且状态机严格单向：
// 待付款 → 待发货 → 待收货 → 已完成；仅「待付款 / 待发货」可直接取消。
// 「已退款」不在这条链上：它由售后处理写入（见 AfterSalesService.syncOrderStatus），
// 所以它是终态，商品已退回 / 钱已退，不再有后续动作。
const STATUS_META: Record<string, { key: string; text: string; hint: string }> = {
  待付款: { key: 'unpaid', text: '待付款', hint: '请尽快完成付款，超时订单将自动关闭' },
  待发货: { key: 'shipped', text: '待发货', hint: '商家正在备货，请耐心等待' },
  待收货: { key: 'received', text: '待收货', hint: '商品已发出，请注意查收' },
  已完成: { key: 'completed', text: '已完成', hint: '交易已完成，感谢购买' },
  已取消: { key: 'canceled', text: '已取消', hint: '订单已取消，如有需要可重新下单' },
  已退款: { key: 'refunded', text: '已退款', hint: '售后已完成，退款将原路退回' },
  待售后: { key: 'aftersale', text: '待售后', hint: '售后处理中，商家会尽快处理，请稍候' },
}

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'unpaid', label: '待付款' },
  { key: 'shipped', label: '待发货' },
  { key: 'received', label: '待收货' },
  { key: 'completed', label: '已完成' },
  { key: 'canceled', label: '已取消' },
  { key: 'refunded', label: '已退款' },
  { key: 'aftersale', label: '待售后' },
]

const PAGE_SIZE = 8

const PAY_METHODS = [
  { value: 'wechat', label: '微信支付' },
  { value: 'alipay', label: '支付宝' },
  { value: 'card', label: '银行卡' },
]

/* 申请售后的固定原因（用户端先给几个常见的，选不中就用「其他问题」自己写）。
   ⚠ 后端不做 @IsIn 校验（见 AfterSaleDto），所以这里增删选项不需要同步改后端；
   但每条要 ≤50 字 —— 售后原因的长度上限就是 50。 */
const AFTER_SALE_REASONS = [
  '商品破损或有瑕疵',
  '商家发错货',
  '少发 / 漏发商品',
  '商品与描述不符',
  '质量问题无法使用',
  '不想要了 / 七天无理由',
  '物流一直未更新',
]

/** 「其他问题」这个胶囊的哨兵值：选中它才显示自定义输入框 */
const AFTER_SALE_CUSTOM = '__custom__'

/* 售后类型：value 必须与后端 AFTER_SALE_TYPES 完全一致（那边有 @IsIn 白名单，写错会被 400 拦下）。
   三类对应三种真实诉求，商家同意后的走向也不同（仅退款同意即退款、退货退款要等寄回、换货不涉及钱），
   所以这个选择必须让买家显式做，不能替他默认。 */
const AFTER_SALE_TYPE_OPTIONS = [
  { value: 'refund', label: '仅退款', desc: '不寄回商品，直接退款' },
  { value: 'return', label: '退货退款', desc: '寄回商品后退款' },
  { value: 'exchange', label: '换货', desc: '换一件同款，不涉及退款' },
]

/** 凭证图上限（与后端 ArrayMaxSize(5) 对齐，超了直接 400） */
const MAX_AFTER_SALE_IMAGES = 5

/* ========== 数据加载 ========== */
const rawOrders = ref<any[]>([])
const addresses = ref<any[]>([])
const loading = ref(false)

const userId = getUserId()

/**
 * 后端 /orders 支持分页但不支持按 status 过滤（传了也返回全量），
 * 因此这里循环拉全量再在前端过滤，避免默认 pageSize=10 时超出 10 笔的订单永远不可见。
 */
const fetchAllOrders = async () => {
  const size = 100
  let page = 1
  let total = Infinity
  const all: any[] = []

  while (all.length < total && page <= 20) {
    const res = await getOrderList({ userId, page, pageSize: size })
    const list = Array.isArray(res.data?.list) ? res.data.list : []
    total = Number(res.data?.total) || list.length
    all.push(...list)
    if (!list.length) break
    page += 1
  }

  // 按下单时间倒序（新单在前）
  return all.sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  )
}

const loadOrders = async () => {
  if (!userId) {
    ElMessage.warning('请先登录')
    return
  }
  loading.value = true
  try {
    rawOrders.value = await fetchAllOrders()
  } catch (err: any) {
    ElMessage.error(err?.message || '获取订单失败')
  } finally {
    loading.value = false
  }
}

const loadAddresses = async () => {
  if (!userId) return
  try {
    const res = await getAddressList({ userId, page: 1, pageSize: 100 })
    addresses.value = Array.isArray(res.data?.list) ? res.data.list : []
  } catch {
    // 地址仅用于详情展示，失败不阻断订单列表
    addresses.value = []
  }
}

/* ========== 拉取我的售后记录（决定按钮显示「申请售后」还是「查看售后」） ==========
   /after-sales/mine 强制按登录买家（buyerId）收口，所以这里不传 userId。
   与订单一样循环拉全量：售后单被分页截断时，在途单若掉到第二页，
   按钮就会错回「申请售后」——同一订单两种入口，看着像功能坏了。 */
const myAfterSales = ref<any[]>([])

const fetchMyAfterSales = async () => {
  const size = 100
  let page = 1
  let total = Infinity
  const all: any[] = []

  while (all.length < total && page <= 20) {
    const res: any = await getMyAfterSales({ page, pageSize: size })
    const list = Array.isArray(res.data?.list) ? res.data.list : []
    total = Number(res.data?.total) || list.length
    all.push(...list)
    if (!list.length) break
    page += 1
  }

  return all
}

const loadMyAfterSales = async () => {
  if (!userId) return
  try {
    myAfterSales.value = await fetchMyAfterSales()
  } catch {
    // 拉不到不影响订单本身：按钮退回「申请售后」，后端仍会拦重复申请
    myAfterSales.value = []
  }
}

/** 进行中的售后状态：同一订单有这类记录时，重复申请会被后端拦下 */
const AS_ACTIVE = ['pending', 'processing']

const AFTER_SALE_STATUS_TEXT: Record<string, string> = {
  pending: '待处理',
  processing: '处理中',
  completed: '已完成',
  rejected: '已打回',
  closed: '已关闭',
}

const AFTER_SALE_TYPE_LABEL: Record<string, string> = {
  refund: '仅退款',
  return: '退货退款',
  exchange: '换货',
}

/* 售后详情用：状态文案 + 色板 class + 说明，跟旧售后页的 STATUS_META 对齐 */
const AS_DETAIL_STATUS: Record<string, { text: string; cls: string; hint: string }> = {
  pending: { text: '待处理', cls: 'pending', hint: '申请已提交，等待商家处理' },
  processing: { text: '处理中', cls: 'processing', hint: '商家已同意，请按约定寄回商品' },
  completed: { text: '已完成', cls: 'completed', hint: '售后已完成，退款将原路退回' },
  rejected: { text: '已打回', cls: 'rejected', hint: '商家打回了申请，可修改原因后重新提交' },
  closed: { text: '已关闭', cls: 'closed', hint: '该售后单已关闭' },
}

function parseAsImages(images: unknown): string[] {
  if (!images) return []
  try {
    const arr = typeof images === 'string' ? JSON.parse(images) : images
    return Array.isArray(arr) ? arr.filter((u) => typeof u === 'string' && u) : []
  } catch {
    return []
  }
}

/** 售后详情 → 视图对象（字段口径与旧售后页 rowOf 一致） */
const asDetailOf = (raw: any) => {
  const meta = AS_DETAIL_STATUS[raw.status] || { text: raw.status || '未知', cls: 'closed', hint: '' }
  return {
    ...raw,
    typeText: AFTER_SALE_TYPE_LABEL[raw.type] || raw.type,
    statusText: meta.text,
    statusCls: meta.cls,
    statusHint: meta.hint,
    amountText: (Number(raw.amount) || 0).toFixed(2),
    createTime: formatDateTime(raw.createdAt, ''),
    processedTime: formatDateTime(raw.processedAt, ''),
    imageList: parseAsImages(raw.images),
  }
}

/* 一个订单可能挂多条售后单（被打回后重新申请），列表里只取一条最有代表性的：
   进行中优先，其次是最新那条（接口按 createdAt 倒序返回，先到的就是最新的）。 */
const afterSaleMap = computed(() => {
  const map = new Map<number, any>()
  for (const raw of myAfterSales.value) {
    const key = Number(raw.orderId)
    const cur = map.get(key)
    if (!cur) {
      map.set(key, raw)
      continue
    }
    if (!AS_ACTIVE.includes(cur.status) && AS_ACTIVE.includes(raw.status)) map.set(key, raw)
  }
  return map
})

const afterSaleOf = (orderId: number) => afterSaleMap.value.get(orderId) || null

/** 商品图/库存不在订单表里，用商品列表按 productId 关联补全 */
const productMap = computed(() => {
  const map = new Map<number, any>()
  for (const p of searchStore.productList || []) map.set(p.id, p)
  return map
})

const addressMap = computed(() => {
  const map = new Map<number, any>()
  for (const a of addresses.value) map.set(a.id, a)
  return map
})

/* ========== 视图数据 ========== */
// parseRemark / 金额 / 时间线等纯逻辑在 @/utils/order 集中维护，见顶部 import

const orderList = computed(() =>
  rawOrders.value.map((order) => {
    const meta = STATUS_META[order.status] || { key: 'all', text: order.status || '未知', hint: '' }
    const product = productMap.value.get(order.productId)
    const address = order.addressId ? addressMap.value.get(order.addressId) : null
    const remark = parseRemark(order.remark)
    // 该订单的售后单（可能没有）。有记录就意味着买家已经申请过，按钮要改口叫「查看售后」
    const as = afterSaleOf(order.id)
    return {
      id: order.id,
      orderNo: order.orderNo || `#${order.id}`,
      status: meta.key,
      statusText: meta.text,
      statusHint: meta.hint,
      // ⚠ 后端时间戳是 UTC ISO 串，库里存的是本地时间：直接 slice 会少 8 小时，
      // 必须过 formatDateTime（new Date + 本地取值）才是买家看到的那一刻
      createTime: formatDateTime(order.createdAt, ''),
      updateTime: formatDateTime(order.updatedAt, ''),
      productId: order.productId,
      merchantId: order.merchantId,
      productName: order.productName ?? '',
      productNo: order.productNo ?? '',
      // 下单时锁定的品种名（无品种商品是空串），随订单快照。
      // ⚠ 列表模板一直在渲染 order.specName，但这里以前没透传 → 那行「品种」是死代码。
      specName: order.specName ?? '',
      price: Number(order.price) || 0,
      quantity: Number(order.quantity) || 1,
      // 套餐/多商品订单：一笔订单里有多条明细（后端 items JSON），逐条展示用。
      // 图片优先用快照，商品若还在就按 productId 补一张（订单表本身不存图）
      items: (Array.isArray(order.items) ? order.items : []).map((it: any) => ({
        ...it,
        image: it.image || productMap.value.get(it.productId)?.image || '',
      })),
      totalAmount: Number(order.totalAmount) || (Number(order.price) || 0) * (Number(order.quantity) || 1),
      paymentMethod: order.paymentMethod || '',
      paymentNo: order.paymentNo || '',
      addressId: order.addressId || null,
      addressText: address
        ? `${address.province}${address.city}${address.district}${address.detail}`
        : remark.receiver,
      addressReceiver: address ? `${address.name} ${address.phone}` : '',
      note: remark.note,
      image: product?.image || '',
      stock: Number.isFinite(Number(product?.stock)) ? Number(product?.stock) : null,
      merchantName: product?.merchantName || '',
      /* 物流四件套（后端发货时真实写入）：以前没透传，于是物流弹窗只能拿订单号编假单号。
         shippedAt / receivedAt 是 UTC ISO 串，必须过 formatDateTime（'': 表示还没有这个时间）。 */
      carrier: order.carrier || '',
      trackingNo: order.trackingNo || '',
      shippedAt: formatDateTime(order.shippedAt, ''),
      receivedAt: formatDateTime(order.receivedAt, ''),
      // status 直接当 class 用（pending / processing / completed / rejected / closed）
      afterSale: as
        ? {
            id: as.id,
            no: as.afterSaleNo || '',
            status: as.status,
            statusText: AFTER_SALE_STATUS_TEXT[as.status] || as.status || '已提交',
          }
        : null,
    }
  })
)

const activeTab = ref('all')
const keyword = ref('')
const currentPage = ref(1)

const searchedList = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return orderList.value
  return orderList.value.filter((o) =>
    [o.orderNo, o.productName, o.productNo].some((v) => String(v).toLowerCase().includes(kw))
  )
})

const filteredList = computed(() =>
  activeTab.value === 'all'
    ? searchedList.value
    : searchedList.value.filter((o) => o.status === activeTab.value)
)

const pagedList = computed(() =>
  filteredList.value.slice((currentPage.value - 1) * PAGE_SIZE, currentPage.value * PAGE_SIZE)
)

/** 每个 Tab 的数量角标 */
const tabCounts = computed(() => {
  const counts: Record<string, number> = { all: searchedList.value.length }
  for (const tab of TABS) {
    if (tab.key === 'all') continue
    counts[tab.key] = searchedList.value.filter((o) => o.status === tab.key).length
  }
  return counts
})

// 过滤条件变化后回到第一页，否则会停在空白页
watch([activeTab, keyword], () => {
  currentPage.value = 1
})

// 删除订单 / 状态流转会让列表变短，末页可能已不存在，需要把页码夹回有效范围
watch(
  () => filteredList.value.length,
  (len) => {
    const maxPage = Math.max(1, Math.ceil(len / PAGE_SIZE))
    if (currentPage.value > maxPage) currentPage.value = maxPage
  }
)

// Tab 与 URL ?status= 双向同步，便于从确认订单页直跳「待付款」
watch(activeTab, (val) => {
  const next = val === 'all' ? {} : { status: val }
  if (route.query.status !== next.status) {
    router.replace({ path: '/order', query: next })
  }
})

const switchTab = (key: string) => {
  activeTab.value = key
}

/* ========== 通用操作 ========== */
const refreshing = ref(false)
const reload = async () => {
  refreshing.value = true
  await Promise.all([loadOrders(), loadAddresses(), loadMyAfterSales()])
  refreshing.value = false
}

const copyOrderNo = async (orderNo: string) => {
  try {
    await navigator.clipboard.writeText(orderNo)
    ElMessage.success('订单号已复制')
  } catch {
    ElMessage.warning('复制失败，请手动选择订单号')
  }
}

/** 复制运单号：买家拿去承运商/快递官网查询最新轨迹，比留在弹窗里干看有用 */
const copyWaybill = async () => {
  const no = waybillNo.value
  if (!no) return
  try {
    await navigator.clipboard.writeText(no)
    ElMessage.success('运单号已复制，可前往快递官网查询')
  } catch {
    ElMessage.warning('复制失败，请手动选择运单号')
  }
}

/**
 * 状态推进统一入口。
 * 后端在改状态时会一并回写 paymentNo / updatedAt 等字段，因此必须用「接口返回的订单」
 * 覆盖本地对象；否则会出现「已支付但详情里没有支付单号」这类字段缺失。
 */
const changeStatus = async (order: any, status: string, payload: Record<string, any> = {}) => {
  if (Object.keys(payload).length) {
    await updateOrderInfo(order.id, payload)
  }
  const res = await updateOrderStatus(order.id, status)
  const updated = res?.data
  const target = rawOrders.value.find((o) => o.id === order.id)
  if (target) {
    if (updated && typeof updated === 'object') {
      Object.assign(target, updated)
    } else {
      target.status = status
      target.updatedAt = new Date().toISOString()
      Object.assign(target, payload)
    }
  }
  return updated
}

/* ========== 付款 ========== */
// 弹窗只存 id，订单对象由 orderList 实时派生，
// 这样付款后后端回写的 paymentNo / paymentMethod 会立刻反映到弹窗与详情里
const payDialogVisible = ref(false)
const payingOrderId = ref<number | null>(null)
const payingOrder = computed(
  () => orderList.value.find((o) => o.id === payingOrderId.value) || null
)
const payMethod = ref('wechat')
const paying = ref(false)

const openPayDialog = (order: any) => {
  payingOrderId.value = order.id
  payMethod.value = 'wechat'
  payDialogVisible.value = true
}

const confirmPay = async () => {
  if (!payingOrder.value || paying.value) return
  paying.value = true
  try {
    const updated = await changeStatus(payingOrder.value, '待发货', { paymentMethod: payMethod.value })
    const paymentNo = updated?.paymentNo || ''
    payDialogVisible.value = false
    ElMessage.success(paymentNo ? `支付成功，支付单号 ${paymentNo}` : '支付成功')
    activeTab.value = 'shipped'
  } catch (err: any) {
    ElMessage.error(err?.message || err?.response?.data?.message || '支付失败')
  } finally {
    paying.value = false
  }
}

/* ========== 取消订单 ========== */
const cancelOrder = async (order: any) => {
  try {
    await ElMessageBox.confirm(
      `确定取消订单 ${order.orderNo} 吗？取消后不可恢复${order.status === 'shipped' ? '，已支付金额将原路退回' : ''}。`,
      '取消订单',
      { confirmButtonText: '确定取消', cancelButtonText: '再想想', type: 'warning' }
    )
    await changeStatus(order, '已取消')
    ElMessage.success('订单已取消')
  } catch (err: any) {
    if (err === 'cancel' || err === 'close') return
    ElMessage.error(err?.message || err?.response?.data?.message || '取消订单失败')
  }
}

/* ========== 确认收货 ========== */
const confirmReceive = async (order: any) => {
  try {
    await ElMessageBox.confirm(
      `请确认已收到「${order.productName}」，确认后订单将完成交易。`,
      '确认收货',
      { confirmButtonText: '确认收货', cancelButtonText: '还没收到', type: 'info' }
    )
    await changeStatus(order, '已完成')
    ElMessage.success('已确认收货，交易完成')
  } catch (err: any) {
    if (err === 'cancel' || err === 'close') return
    ElMessage.error(err?.message || err?.response?.data?.message || '确认收货失败')
  }
}

/* ========== 删除订单 ========== */
const removeOrder = async (order: any) => {
  try {
    await ElMessageBox.confirm(
      `确定删除订单 ${order.orderNo} 吗？删除后不可恢复。`,
      '删除订单',
      { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' }
    )
    await deleteOrder(order.id)
    rawOrders.value = rawOrders.value.filter((o) => o.id !== order.id)
    detailVisible.value = false
    ElMessage.success('订单已删除')
  } catch (err: any) {
    if (err === 'cancel' || err === 'close') return
    ElMessage.error(err?.message || err?.response?.data?.message || '删除订单失败')
  }
}

/* ========== 再次购买 / 重新下单 ========== */
const buyingId = ref<number | null>(null)

const buyAgain = async (order: any) => {
  if (buyingId.value) return
  if (order.stock !== null && order.stock <= 0) {
    ElMessage.warning('该商品当前无货，暂时无法购买')
    return
  }
  buyingId.value = order.id
  try {
    await addToCart({
      userId,
      merchantId: order.merchantId,
      productId: order.productId,
      productName: order.productName,
      productNo: order.productNo,
      specName: order.specName || '',
      price: order.price,
      quantity: order.quantity,
      image: order.image || '',
      stock: order.stock ?? 0,
    })
    ElMessage.success('已加入购物车')
  } catch (err: any) {
    ElMessage.error(err?.message || err?.response?.data?.message || '加入购物车失败')
  } finally {
    buyingId.value = null
  }
}

/* ========== 物流 ========== */
const logisticsVisible = ref(false)
const logisticsOrderId = ref<number | null>(null)
const logisticsOrder = computed(
  () => orderList.value.find((o) => o.id === logisticsOrderId.value) || null
)

const openLogistics = (order: any) => {
  logisticsOrderId.value = order.id
  logisticsVisible.value = true
}

const logisticsSteps = computed(() => {
  const order = logisticsOrder.value
  return buildLogisticsSteps({
    createTime: order?.createTime || '',
    shippedAt: order?.shippedAt || '',
    receivedAt: order?.receivedAt || '',
    carrier: order?.carrier || '',
    trackingNo: order?.trackingNo || '',
  })
})

/* 运单号与承运商一律取真实字段；没填就是空，模板里显示「商家未填写」。
   ⚠ 别再拿订单号拼假单号（原 makeWaybill）：买家拿它去快递官网查必然查不到。 */
const carrierName = computed(() => logisticsOrder.value?.carrier || '')
const waybillNo = computed(() => logisticsOrder.value?.trackingNo || '')

/** 头卡状态：有签收时间=已签收；有运单/承运商=运输中；否则=备货中（与轨迹口径一致） */
const lgStatus = computed(() => {
  const o = logisticsOrder.value
  if (o?.receivedAt) return { text: '已签收', tone: 'done' }
  if (o?.carrier || o?.trackingNo) return { text: '运输中', tone: 'moving' }
  return { text: '备货中', tone: 'wait' }
})

/** 最后一个已完成节点 = 当前进展所在，时间线上高亮它 */
const lastDoneIndex = computed(() => {
  let idx = -1
  logisticsSteps.value.forEach((s, i) => {
    if (s.done) idx = i
  })
  return idx
})

/* ========== 详情抽屉 ========== */
const detailVisible = ref(false)
const detailOrderId = ref<number | null>(null)
const detailOrder = computed(
  () => orderList.value.find((o) => o.id === detailOrderId.value) || null
)

const openDetail = (order: any) => {
  detailOrderId.value = order.id
  detailVisible.value = true
}

/* 跳转商品详情：订单卡片上的商品名 / 缩略图可直达对应商品。
   商品可能被商家删除（productId 缺失），此时提示而不是白跳 */
const goProduct = (order: any) => {
  if (!order?.productId) {
    ElMessage.warning('该商品已不存在')
    return
  }
  router.push({ path: '/Detail', query: { id: order.productId } })
}

/* 多商品订单里每条明细各自跳对应的商品；商品被删了只提示，不白跳 */
const goProductId = (productId?: number) => {
  if (!productId) {
    ElMessage.warning('该商品已不存在')
    return
  }
  router.push({ path: '/Detail', query: { id: productId } })
}

/* 多商品订单默认收起其余明细：只展示第一条，点「更多 N 件商品」再展开 */
const expandedOrderIds = ref(new Set<any>())
const isExpanded = (orderId: any) => expandedOrderIds.value.has(orderId)
const toggleItems = (orderId: any) => {
  if (expandedOrderIds.value.has(orderId)) expandedOrderIds.value.delete(orderId)
  else expandedOrderIds.value.add(orderId)
}

// round2 / goodsAmountOf / discountOf / payLabelOf 已抽到 @/utils/order（见顶部 import）

/**
 * 从详情抽屉里发起会话。
 * ⚠ 必须**先关抽屉再开会话窗**：抽屉是 element-plus 的 overlay，z-index 约 2000，
 * 而 MerchantChat 定的是 1500 —— 同时开着聊天窗会被抽屉压在下层，看着像「点了没反应」。
 */
const openChatFromDetail = () => {
  const order = detailOrder.value
  if (!order?.merchantId) {
    ElMessage.warning('该订单暂未关联商家，无法发起会话')
    return
  }
  detailVisible.value = false
  openChat(order)
}

/** 详情里的状态时间线：只对有明确时间依据的节点展示时间 */
const detailSteps = computed(() => {
  const order = detailOrder.value
  return buildDetailSteps({
    createTime: order?.createTime || '',
    updateTime: order?.updateTime || '',
    status: order?.status || '',
  })
})

/* ========== 联系商家（订单聊天） ========== */
// 复用商品详情页那套站内会话窗（components/MerchantChat.vue），
// 会话按 merchantId 归档，从订单进来和在商品页进来看到的是同一段历史。
const chatOpen = ref(false)
const chatOrderId = ref<number | null>(null)
const chatOrder = computed(() => orderList.value.find((o) => o.id === chatOrderId.value) || null)

const openChat = (order: any) => {
  if (!order.merchantId) {
    ElMessage.warning('该订单暂未关联商家，无法发起会话')
    return
  }
  chatOrderId.value = order.id
  chatOpen.value = true
}

/* ========== 申请售后 ==========
   本质上就是「把该订单 + 售后诉求发一条站内消息给这个订单的商家」。
   消息内容由后端按订单真实数据组装（前端只给 type/reason/detail/images），
   所以这里不传 merchantId，也不拼订单信息 —— 归属校验在服务端做。 */
const afterSaleVisible = ref(false)
const afterSaleOrderId = ref<number | null>(null)
const afterSaleSubmitting = ref(false)
const afterSaleForm = reactive({
  type: 'refund',
  reason: '',
  customReason: '',
  detail: '',
})

/* 凭证图同样做「列表负责展示、afterSaleImages 手动收真实 URL」的解耦：
   picture-card 列表里的 file.url 是 URL.createObjectURL 生成的 blob 地址（本次会话有效），
   不能拿去提交 —— 存进库里刷新后就成死链了。真实 URL 在上传成功时手动收进来。 */
const afterSaleUploadList = ref<any[]>([])
const afterSaleImages = ref<string[]>([])
const afterSaleUploading = ref(false)

// 与详情抽屉 / 聊天窗同一个套路：弹窗只存 id，订单对象由 orderList 实时派生，
// 这样列表刷新后弹窗里的订单信息不会留着一份旧快照
const afterSaleOrder = computed(
  () => orderList.value.find((o) => o.id === afterSaleOrderId.value) || null
)

const isCustomAfterSale = computed(() => afterSaleForm.reason === AFTER_SALE_CUSTOM)

/** 真正要发给商家的原因：选「其他」时取手填的那个 */
const finalAfterSaleReason = computed(() =>
  isCustomAfterSale.value ? afterSaleForm.customReason.trim() : afterSaleForm.reason
)

const canSubmitAfterSale = computed(() => {
  const reason = finalAfterSaleReason.value
  return !!reason && reason.length <= 50
})

const beforeAfterSaleUpload = (file: File) => {
  if (file.size > 10 * 1024 * 1024) {
    ElMessage.warning('图片不能超过 10MB')
    return false
  }
  return true
}

const handleAfterSaleUpload = async (options: any) => {
  afterSaleUploading.value = true
  try {
    const res: any = await uploadFile(options.file, (p: number) => {
      options.onProgress?.({ percent: p })
    })
    const url = res?.data?.url
    if (!url) throw new Error('上传成功但没有拿到图片地址')
    afterSaleImages.value.push(url)
    options.onSuccess(res)
  } catch (err: any) {
    options.onError?.(err)
    if (!err?.response) ElMessage.error(err?.message || '图片上传失败')
  } finally {
    afterSaleUploading.value = false
  }
}

const handleAfterSaleImageRemove = (file: any) => {
  const url = file?.response?.data?.url
  if (!url) return
  const i = afterSaleImages.value.indexOf(url)
  if (i > -1) afterSaleImages.value.splice(i, 1)
}

const handleAfterSaleExceed = () => {
  ElMessage.warning(`最多上传 ${MAX_AFTER_SALE_IMAGES} 张凭证图片`)
}

const openAfterSale = (order: any) => {
  if (!order.merchantId) {
    ElMessage.warning('该订单暂未关联商家，无法申请售后')
    return
  }
  afterSaleOrderId.value = order.id
  // 类型不给默认值等于偷偷替买家做主，重置回最保守的「仅退款」并让他自己确认
  afterSaleForm.type = 'refund'
  afterSaleForm.reason = ''
  afterSaleForm.customReason = ''
  afterSaleForm.detail = ''
  afterSaleUploadList.value = []
  afterSaleImages.value = []
  afterSaleVisible.value = true
}

const submitAfterSale = async () => {
  const order = afterSaleOrder.value
  if (!order) return

  // 原因必填（后端也会拦，但先在前端说清楚，省得白跑一趟网络）
  if (!finalAfterSaleReason.value) {
    ElMessage.warning(isCustomAfterSale.value ? '请填写遇到的问题' : '请选择售后原因')
    return
  }
  if (finalAfterSaleReason.value.length > 50) {
    ElMessage.warning('售后原因最多 50 个字')
    return
  }
  if (afterSaleUploading.value) {
    ElMessage.warning('凭证图还在上传，请稍候')
    return
  }

  afterSaleSubmitting.value = true
  try {
    await applyAfterSale(order.id, {
      type: afterSaleForm.type,
      reason: finalAfterSaleReason.value,
      detail: afterSaleForm.detail.trim() || undefined,
      images: afterSaleImages.value.length ? [...afterSaleImages.value] : undefined,
    })
    ElMessage.success('售后申请已发送给商家，可在「我的订单-待售后」中查看进度')
    afterSaleVisible.value = false
    // 这单的按钮要立刻从「申请售后」变成「查看售后」；不刷新的话买家会以为没提交上，再按一次
    await loadMyAfterSales()
  } catch (err: any) {
    // 错误提示由 request 拦截器统一弹出；弹窗保持打开，方便改完重试
  } finally {
    afterSaleSubmitting.value = false
  }
}

/* ========== 按钮组 ========== */
/** 各状态下的基础按钮；「申请/查看售后」的取舍交给下面的 getActions 统一处理 */
const baseActions = (order: any) => {
  switch (order.status) {
    case 'unpaid':
      return [
        { label: '立即付款', type: 'primary', act: 'pay' },
        { label: '取消订单', type: 'danger', act: 'cancel' },
        { label: '联系商家', type: 'default', act: 'chat' },
        { label: '订单详情', type: 'default', act: 'detail' },
      ]
    case 'shipped':
      return [
        { label: '查看物流', type: 'default', act: 'logistics' },
        { label: '取消订单', type: 'danger', act: 'cancel' },
        { label: '申请售后', type: 'default', act: 'aftersale' },
        { label: '联系商家', type: 'default', act: 'chat' },
        { label: '订单详情', type: 'default', act: 'detail' },
      ]
    case 'received':
      return [
        { label: '确认收货', type: 'primary', act: 'receive' },
        { label: '查看物流', type: 'default', act: 'logistics' },
        { label: '申请售后', type: 'default', act: 'aftersale' },
        { label: '联系商家', type: 'default', act: 'chat' },
        { label: '订单详情', type: 'default', act: 'detail' },
      ]
    case 'completed':
      return [
        { label: '再次购买', type: 'primary', act: 'buy' },
        { label: '申请售后', type: 'default', act: 'aftersale' },
        { label: '联系商家', type: 'default', act: 'chat' },
        { label: '订单详情', type: 'default', act: 'detail' },
        { label: '删除订单', type: 'danger', act: 'delete' },
      ]
    case 'canceled':
      return [
        { label: '重新下单', type: 'primary', act: 'buy' },
        { label: '联系商家', type: 'default', act: 'chat' },
        { label: '订单详情', type: 'default', act: 'detail' },
        { label: '删除订单', type: 'danger', act: 'delete' },
      ]
    case 'refunded':
      // 钱已退，订单定格：不再给「申请售后」——同一笔交易重复申请只会被后端去重拦下
      return [
        { label: '再次购买', type: 'primary', act: 'buy' },
        { label: '联系商家', type: 'default', act: 'chat' },
        { label: '订单详情', type: 'default', act: 'detail' },
        { label: '删除订单', type: 'danger', act: 'delete' },
      ]
    case 'aftersale':
      // 待售后：申请已经交出去了，按钮不再给「申请售后」，只看进度（内联详情弹窗）
      return [
        { label: '查看售后', type: 'primary', act: 'viewAfterSale' },
        { label: '联系商家', type: 'default', act: 'chat' },
        { label: '订单详情', type: 'default', act: 'detail' },
      ]
    default:
      return [{ label: '联系商家', type: 'default', act: 'chat' }, { label: '订单详情', type: 'default', act: 'detail' }]
  }
}

/**
 * 按钮组出口：凡是有售后记录的订单，把「申请售后」换成「查看售后」。
 *
 * 为什么整体换掉而不是两个都留：这是买家最容易按到的地方，可同一单再点「申请售后」
 * 后端只会回一句「该订单已有进行中的售后申请」，按了等于白按；
 * 换成「查看售后」按钮始终有去处，也把「被打回 → 重新申请」这条唯一的回头路
 * 收口到本页的售后详情弹窗（会用上次填过的内容预填）。
 */
const getActions = (order: any) =>
  baseActions(order).map((btn) =>
    btn.act === 'aftersale' && order.afterSale
      ? { label: '查看售后', type: 'default', act: 'viewAfterSale' }
      : btn
  )

/* ========== 查看售后（内联详情弹窗） ==========
   独立售后页已并入本页：不再跳转，「查看售后」直接在订单页里把这条售后单的详情摊开。
   列表一行先渲染快照，弹窗打开时再拉一次详情接口拿最新状态（商家可能刚处理完）。 */
const asDetailVisible = ref(false)
const asDetailLoading = ref(false)
const asDetail = ref<any>(null)

const viewAfterSale = async (order: any) => {
  const id = order.afterSale?.id
  if (!id) {
    ElMessage.warning('未找到该售后的详情')
    return
  }
  asDetailVisible.value = true
  asDetailLoading.value = true
  asDetail.value = order.afterSale
  try {
    const res: any = await getMyAfterSaleDetail(id)
    if (res.data) asDetail.value = asDetailOf(res.data)
    else asDetailVisible.value = false
  } catch {
    // 失败就沿用列表快照，不打断查看
  } finally {
    asDetailLoading.value = false
  }
}

/** 打回后重新申请：复用上面的「申请售后」弹窗，用上次填过的内容预填 */
const openAfterSaleReapply = (detail: any) => {
  if (!detail?.orderId) {
    ElMessage.warning('该售后单缺少关联订单，暂无法重新申请')
    return
  }
  afterSaleOrderId.value = Number(detail.orderId)
  afterSaleForm.type = AFTER_SALE_TYPE_OPTIONS.some((t) => t.value === detail.type)
    ? detail.type
    : 'refund'
  if (AFTER_SALE_REASONS.includes(detail.reason)) {
    afterSaleForm.reason = detail.reason
    afterSaleForm.customReason = ''
  } else {
    afterSaleForm.reason = AFTER_SALE_CUSTOM
    afterSaleForm.customReason = detail.reason || ''
  }
  afterSaleForm.detail = detail.detail || ''
  afterSaleUploadList.value = []
  afterSaleImages.value = []
  afterSaleVisible.value = true
}

const handleAction = (btn: any, order: any) => {
  switch (btn.act) {
    case 'pay':
      return openPayDialog(order)
    case 'cancel':
      return cancelOrder(order)
    case 'receive':
      return confirmReceive(order)
    case 'delete':
      return removeOrder(order)
    case 'logistics':
      return openLogistics(order)
    case 'buy':
      return buyAgain(order)
    case 'chat':
      return openChat(order)
    case 'aftersale':
      return openAfterSale(order)
    case 'viewAfterSale':
      return viewAfterSale(order)
    case 'detail':
      return openDetail(order)
  }
}

/* ========== 初始化 ========== */
onMounted(async () => {
  const statusFromUrl = String(route.query.status || '')
  if (TABS.some((t) => t.key === statusFromUrl)) activeTab.value = statusFromUrl

  if (!userId) {
    ElMessage.warning('请先登录')
    router.replace({ path: '/login', query: { redirect: '/order' } })
    return
  }

  loading.value = true
  await Promise.all([
    loadOrders(),
    loadAddresses(),
    // 决定按钮是「申请售后」还是「查看售后」，失败不影响订单本身
    loadMyAfterSales(),
    // 用于补全商品图与库存；失败不影响订单本身
    searchStore.fetchProducts().catch(() => {}),
  ])
  loading.value = false
})
</script>

<template>
  <div class="order-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">我的订单</h1>
        <p class="page-sub">共 {{ orderList.length }} 笔订单</p>
      </div>
      <button class="refresh-btn" :disabled="refreshing" @click="reload">
        {{ refreshing ? '刷新中...' : '刷新' }}
      </button>
    </header>

    <!-- Tabs -->
    <div class="tabs">
      <button
        v-for="tab in TABS"
        :key="tab.key"
        type="button"
        class="tab-item"
        :class="{ active: activeTab === tab.key }"
        @click="switchTab(tab.key)"
      >
        {{ tab.label }}
        <span v-if="tabCounts[tab.key]" class="tab-badge">{{ tabCounts[tab.key] }}</span>
      </button>
    </div>

    <!-- 订单号 / 商品搜索 -->
    <div class="toolbar">
      <el-input
        v-model="keyword"
        placeholder="按订单号 / 商品名称筛选"
        clearable
        class="search-input"
      />
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <el-skeleton v-for="i in 3" :key="i" :rows="3" animated />
    </div>

    <!-- 订单列表 -->
    <div v-else class="order-list">
      <article v-for="order in pagedList" :key="order.id" class="order-card">
        <!-- 订单头 -->
        <div class="order-header">
          <div class="order-meta">
            <button class="order-no" title="点击复制订单号" @click="copyOrderNo(order.orderNo)">
              {{ order.orderNo }}
            </button>
            <span class="order-time">{{ order.createTime }}</span>
          </div>
          <span class="order-status" :class="order.status">{{ order.statusText }}</span>
          <!-- 有售后记录时补一个标记：买家才知道按钮为什么从「申请售后」变成了「查看售后」 -->
          <span v-if="order.afterSale" class="as-flag" :class="order.afterSale.status">
            售后{{ order.afterSale.statusText }}
          </span>
        </div>

        <!-- 商品 -->
        <div class="order-body">
          <!-- 多商品（套餐）订单：默认只露第一条，其余收在「更多 N 件商品」里，避免卡片被明细撑得过长 -->
          <div v-if="order.items.length" class="order-items">
            <div class="order-item-line">
              <button
                type="button"
                class="product-img product-link"
                :title="`查看${order.items[0].productName || '商品'}`"
                @click="goProductId(order.items[0].productId)"
              >
                <img
                  v-if="order.items[0].image"
                  :src="order.items[0].image"
                  :alt="order.items[0].productName"
                  loading="lazy"
                  decode="async"
                />
                <span v-else class="img-placeholder">{{ order.items[0].productName?.[0] || '商' }}</span>
              </button>
              <div class="product-info">
                <button
                  type="button"
                  class="product-name product-link"
                  @click="goProductId(order.items[0].productId)"
                >
                  <span class="pn-text">{{ order.items[0].productName }}</span>
                  <span class="view-go">查看商品 ›</span>
                </button>
                <div v-if="order.items[0].specName" class="product-spec">
                  品种：{{ order.items[0].specName }}
                </div>
                <div v-if="order.items[0].productNo" class="product-sub">
                  编号：{{ order.items[0].productNo }}
                </div>
              </div>
              <div class="product-price-col">
                <span class="price">￥{{ (Number(order.items[0].price) || 0).toFixed(2) }}</span>
                <span class="count">×{{ order.items[0].quantity }}</span>
              </div>
            </div>

            <!-- 展开后展示的其余明细（首条已在上面，不重复） -->
            <template v-if="isExpanded(order.id)">
              <div v-for="(item, i) in order.items.slice(1)" :key="i + 1" class="order-item-line">
                <button
                  type="button"
                  class="product-img product-link"
                  :title="`查看${item.productName || '商品'}`"
                  @click="goProductId(item.productId)"
                >
                  <img
                    v-if="item.image"
                    :src="item.image"
                    :alt="item.productName"
                    loading="lazy"
                    decode="async"
                  />
                  <span v-else class="img-placeholder">{{ item.productName?.[0] || '商' }}</span>
                </button>
                <div class="product-info">
                  <button
                    type="button"
                    class="product-name product-link"
                    @click="goProductId(item.productId)"
                  >
                    <span class="pn-text">{{ item.productName }}</span>
                    <span class="view-go">查看商品 ›</span>
                  </button>
                  <div v-if="item.specName" class="product-spec">品种：{{ item.specName }}</div>
                  <div v-if="item.productNo" class="product-sub">编号：{{ item.productNo }}</div>
                </div>
                <div class="product-price-col">
                  <span class="price">￥{{ (Number(item.price) || 0).toFixed(2) }}</span>
                  <span class="count">×{{ item.quantity }}</span>
                </div>
              </div>
            </template>

            <button
              v-if="order.items.length > 1"
              type="button"
              class="items-toggle"
              @click="toggleItems(order.id)"
            >
              <template v-if="isExpanded(order.id)">收起商品明细</template>
              <template v-else>更多 {{ order.items.length - 1 }} 件商品 ›</template>
            </button>

            <div class="status-hint">{{ order.statusHint }}</div>
          </div>
          <div v-else class="product-row">
            <button
              type="button"
              class="product-img product-link"
              title="查看商品"
              @click="goProduct(order)"
            >
              <img
                v-if="order.image"
                :src="order.image"
                :alt="order.productName"
                loading="lazy"
                decode="async"
              />
              <span v-else class="img-placeholder">{{ order.productName?.[0] || '商' }}</span>
            </button>
            <div class="product-info">
              <button type="button" class="product-name product-link" @click="goProduct(order)">
                <span class="pn-text">{{ order.productName }}</span>
                <span class="view-go">查看商品 ›</span>
              </button>
              <div v-if="order.specName" class="product-spec">品种：{{ order.specName }}</div>
              <div v-if="order.productNo" class="product-sub">编号：{{ order.productNo }}</div>
              <div class="status-hint">{{ order.statusHint }}</div>
            </div>
            <div class="product-price-col">
              <span class="price">￥{{ order.price }}</span>
              <span class="count">×{{ order.quantity }}</span>
            </div>
          </div>
        </div>

        <!-- 底部 -->
        <div class="order-footer">
          <span class="total">
            共 {{ order.quantity }} 件，合计：
            <span class="total-price">￥{{ order.totalAmount.toFixed(2) }}</span>
          </span>
          <div class="actions">
            <button
              v-for="(btn, i) in getActions(order)"
              :key="i"
              class="btn"
              :class="btn.type"
              :disabled="btn.act === 'buy' && buyingId === order.id"
              @click="handleAction(btn, order)"
            >
              {{ btn.act === 'buy' && buyingId === order.id ? '处理中...' : btn.label }}
            </button>
          </div>
        </div>
      </article>

      <!-- 空状态 -->
      <div v-if="!pagedList.length" class="empty">
        <div class="empty-icon">📦</div>
        <!-- 空态不复述用户输入的筛选词：搜索内容只允许出现在搜索框里（2026-09-24 要求） -->
        <p v-if="keyword">没有匹配的订单</p>
        <p v-else-if="activeTab === 'all'">还没有订单，去挑点喜欢的吧</p>
        <p v-else>该状态下暂无订单</p>
        <div class="empty-actions">
          <button v-if="keyword" class="btn default" @click="keyword = ''">清空筛选</button>
          <button class="btn primary" @click="router.push('/Main/home')">去逛逛</button>
        </div>
      </div>

      <!-- 分页 -->
      <div v-if="filteredList.length > PAGE_SIZE" class="pager">
        <el-pagination
          v-model:current-page="currentPage"
          background
          :page-size="PAGE_SIZE"
          :total="filteredList.length"
          layout="total, prev, pager, next, jumper"
        />
      </div>
    </div>

    <!-- 申请售后：类型 + 原因 + 凭证图，提交后由后端整理成站内消息发给商家，同时落一条售后单 -->
    <el-dialog v-model="afterSaleVisible" title="申请售后" width="520px">
      <div v-if="afterSaleOrder" class="aftersale-box">
        <div class="aftersale-order">
          <span class="aftersale-product">{{ afterSaleOrder.productName }}</span>
          <span class="aftersale-no">订单号：{{ afterSaleOrder.orderNo }}</span>
        </div>

        <div class="aftersale-field">
          <span class="aftersale-label">售后类型（必选）</span>
          <div class="type-list">
            <button
              v-for="t in AFTER_SALE_TYPE_OPTIONS"
              :key="t.value"
              type="button"
              class="type-item"
              :class="{ active: afterSaleForm.type === t.value }"
              @click="afterSaleForm.type = t.value"
            >
              <b>{{ t.label }}</b>
              <small>{{ t.desc }}</small>
            </button>
          </div>
        </div>

        <div class="aftersale-field">
          <span class="aftersale-label">售后原因（必选）</span>
          <div class="reason-chips">
            <button
              v-for="r in AFTER_SALE_REASONS"
              :key="r"
              type="button"
              class="reason-chip"
              :class="{ active: afterSaleForm.reason === r }"
              @click="afterSaleForm.reason = afterSaleForm.reason === r ? '' : r"
            >
              {{ r }}
            </button>
            <button
              type="button"
              class="reason-chip"
              :class="{ active: isCustomAfterSale }"
              @click="afterSaleForm.reason = isCustomAfterSale ? '' : AFTER_SALE_CUSTOM"
            >
              其他问题（自行填写）
            </button>
          </div>
          <!-- 选了「其他问题」才出现输入框，平时不占地方 -->
          <el-input
            v-if="isCustomAfterSale"
            v-model="afterSaleForm.customReason"
            maxlength="50"
            show-word-limit
            placeholder="简单描述遇到的问题，例如：收到的杯子杯口有裂纹"
          />
        </div>

        <div class="aftersale-field">
          <span class="aftersale-label">补充说明（选填）</span>
          <el-input
            v-model="afterSaleForm.detail"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            placeholder="例如：外包装完好，但机身左上角有明显凹痕，已拍照留存"
          />
        </div>

        <div class="aftersale-field">
          <span class="aftersale-label">凭证图片（选填，最多 {{ MAX_AFTER_SALE_IMAGES }} 张）</span>
          <el-upload
            v-model:file-list="afterSaleUploadList"
            :http-request="handleAfterSaleUpload"
            :before-upload="beforeAfterSaleUpload"
            :on-remove="handleAfterSaleImageRemove"
            :limit="MAX_AFTER_SALE_IMAGES"
            :on-exceed="handleAfterSaleExceed"
            list-type="picture-card"
            accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
          >
            <el-icon v-if="afterSaleUploadList.length < MAX_AFTER_SALE_IMAGES"><Plus /></el-icon>
          </el-upload>
          <p class="aftersale-upload-tip">破损 / 错发这类问题请尽量附图，商家据此判断能快很多。</p>
        </div>

        <p class="aftersale-tip">
          提交后会以站内消息的形式发给该订单的商家，并生成一条售后单；处理进度可在「我的订单-待售后」里查看，商家若打回会附上理由。
        </p>
      </div>

      <template #footer>
        <el-button @click="afterSaleVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="afterSaleSubmitting"
          :disabled="!canSubmitAfterSale || afterSaleUploading"
          @click="submitAfterSale"
        >
          {{ afterSaleUploading ? '图片上传中...' : '提交申请' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 售后详情（原独立售后页并入本页后的查看入口：详情 + 凭证图 + 打回后重新申请） -->
    <el-dialog v-model="asDetailVisible" title="售后详情" width="480px">
      <div v-if="asDetail" v-loading="asDetailLoading" class="adt-box">
        <div class="adt-status" :class="asDetail.statusCls">
          <b>{{ asDetail.statusText }}</b>
          <span>{{ asDetail.statusHint }}</span>
        </div>

        <ul class="adt-list">
          <li><span>售后单号</span><b>{{ asDetail.afterSaleNo }}</b></li>
          <li><span>售后类型</span><b>{{ asDetail.typeText }}</b></li>
          <li><span>订单号</span><b>{{ asDetail.orderNo }}</b></li>
          <li>
            <span>商品</span>
            <b>{{ asDetail.productName }}<template v-if="asDetail.specName">（{{ asDetail.specName }}）</template></b>
          </li>
          <li><span>退款金额</span><b>￥{{ asDetail.amountText }}</b></li>
          <li><span>售后原因</span><b>{{ asDetail.reason }}</b></li>
          <li v-if="asDetail.detail"><span>补充说明</span><b>{{ asDetail.detail }}</b></li>
          <li><span>申请时间</span><b>{{ asDetail.createTime }}</b></li>
          <li v-if="asDetail.processedTime"><span>处理时间</span><b>{{ asDetail.processedTime }}</b></li>
        </ul>

        <div v-if="asDetail.reply" class="adt-reply">
          <b>商家处理意见</b>
          <p>{{ asDetail.reply }}</p>
        </div>

        <div v-if="asDetail.imageList.length" class="adt-images">
          <b>我的凭证图</b>
          <div class="adt-image-grid">
            <el-image
              v-for="(url, i) in asDetail.imageList"
              :key="i"
              :src="url"
              :preview-src-list="asDetail.imageList"
              :initial-index="i"
              fit="cover"
              class="adt-image"
              preview-teleported
            />
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="asDetailVisible = false">关闭</el-button>
        <el-button
          v-if="asDetail?.status === 'rejected'"
          type="primary"
          @click="openAfterSaleReapply(asDetail)"
        >
          修改后重新申请
        </el-button>
      </template>
    </el-dialog>

    <!-- 付款弹窗 -->
    <el-dialog v-model="payDialogVisible" title="订单支付" width="440px">
      <div v-if="payingOrder" class="pay-box">
        <div class="pay-amount">
          <span>应付金额</span>
          <strong>￥{{ payingOrder.totalAmount.toFixed(2) }}</strong>
        </div>
        <div class="pay-order">{{ payingOrder.orderNo }} · {{ payingOrder.productName }}</div>
        <el-radio-group v-model="payMethod" class="pay-methods">
          <el-radio v-for="m in PAY_METHODS" :key="m.value" :value="m.value">{{ m.label }}</el-radio>
        </el-radio-group>
      </div>
      <template #footer>
        <el-button @click="payDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="paying" @click="confirmPay">确认支付</el-button>
      </template>
    </el-dialog>

    <!-- 物流弹窗：承运商 / 运单号取商家发货时填的真实值，没填就明说「商家未填写」。
         头卡一眼给出当前状态（备货中/运输中/已签收），下面三块：轨迹、商品、收货信息 -->
    <el-dialog v-model="logisticsVisible" title="物流信息" width="560px">
      <div v-if="logisticsOrder" class="logistics-box">
        <!-- 运单状态头卡 -->
        <div class="lg-hero" :class="lgStatus.tone">
          <span class="lg-hero-icon"><el-icon :size="22"><Van /></el-icon></span>
          <div class="lg-hero-main">
            <div class="lg-hero-status">
              <strong>{{ lgStatus.text }}</strong>
              <span v-if="carrierName" class="logistics-carrier">{{ carrierName }}</span>
            </div>
            <!-- 商家没填运单号时不显示运单号这一栏，也不出现「商家未填写」占位文本；
                 此时时间线第二节点会显示「正在打包」说明状态 -->
            <div v-if="waybillNo" class="lg-hero-no">
              <span class="lg-track-no">运单号</span>
              <b class="lg-no tnum">{{ waybillNo }}</b>
              <button type="button" class="lg-copy" @click="copyWaybill">复制</button>
            </div>
            <div v-else class="lg-hero-hint">商家发货后生成运单号，届时可直接复制查询</div>
          </div>
        </div>

        <!-- 物流轨迹 -->
        <div class="lg-block">
          <h4>物流轨迹</h4>
          <ul class="timeline lg-timeline">
            <li
              v-for="(step, i) in logisticsSteps"
              :key="i"
              :class="[
                step.done ? 'active' : 'pending',
                i === lastDoneIndex ? 'now' : '',
                i === logisticsSteps.length - 1 ? 'last' : '',
              ]"
            >
              <span class="tl-dot" />
              <span class="lg-tl-main">
                <span class="tl-text">{{ step.text }}</span>
                <span v-if="step.done" class="lg-tl-time tnum">{{ step.time }}</span>
                <span v-else class="lg-tl-wait">待更新</span>
              </span>
            </li>
          </ul>
          <p v-if="!logisticsOrder.shippedAt" class="lg-tip">
            商家发货后这里会显示物流轨迹，请耐心等待。
          </p>
          <p v-else class="lg-tip">
            详细派送进度请用运单号到承运商官网或快递查询平台查看。
          </p>
        </div>

        <!-- 商品 / 收货信息：并排双卡，窄屏自动堆叠 -->
        <div class="lg-grid">
          <div class="lg-cell">
            <h4>商品信息</h4>
            <div class="lg-product">
              <span class="lg-prod-img">
                <img v-if="logisticsOrder.image" :src="logisticsOrder.image" :alt="logisticsOrder.productName" />
                <span v-else class="lg-prod-fallback">{{ logisticsOrder.productName?.[0] || '商' }}</span>
              </span>
              <span class="lg-prod-meta">
                <span class="lg-prod-name">{{ logisticsOrder.productName }}</span>
                <span class="lg-prod-sub">
                  <em v-if="logisticsOrder.specName">{{ logisticsOrder.specName }}</em>
                  <span class="lg-prod-qty">× {{ logisticsOrder.quantity }}</span>
                </span>
              </span>
            </div>
          </div>
          <div class="lg-cell">
            <h4>收货信息</h4>
            <p v-if="logisticsOrder.addressText" class="lg-addr">
              {{ logisticsOrder.addressText }}
              <em v-if="logisticsOrder.addressReceiver">{{ logisticsOrder.addressReceiver }}</em>
            </p>
            <p v-else class="lg-addr muted">该订单未记录收货地址</p>
          </div>
        </div>
      </div>
    </el-dialog>

    <!-- 订单详情：居中弹窗 -->
    <el-dialog
      v-model="detailVisible"
      title="订单详情"
      width="min(520px, 92vw)"
      class="order-detail-dialog"
    >
      <div v-if="detailOrder" class="detail-box">
        <div class="detail-status">
          <span class="order-status" :class="detailOrder.status">{{ detailOrder.statusText }}</span>
          <p>{{ detailOrder.statusHint }}</p>
        </div>

        <!-- 商品信息：买家打开详情最想看的就是「买了什么、花了多少」，所以放在最前面 -->
        <section class="detail-section">
          <h4>商品信息</h4>
          <div class="detail-product">
            <button
              type="button"
              class="product-img product-link"
              title="查看商品"
              @click="goProduct(detailOrder)"
            >
              <img
                v-if="detailOrder.image"
                :src="detailOrder.image"
                :alt="detailOrder.productName"
                loading="lazy"
                decode="async"
              />
              <span v-else class="img-placeholder">{{ detailOrder.productName?.[0] || '商' }}</span>
            </button>
            <div class="dp-info">
              <button
                type="button"
                class="product-name product-link"
                title="查看商品"
                @click="goProduct(detailOrder)"
              >
                <span class="pn-text">{{ detailOrder.productName }}</span>
                <span class="view-go">查看商品 ›</span>
              </button>
              <div v-if="detailOrder.specName" class="dp-spec">品种：{{ detailOrder.specName }}</div>
              <div v-if="detailOrder.productNo" class="dp-sub">编号：{{ detailOrder.productNo }}</div>
            </div>
          </div>

          <!-- 金额明细：原来只有一行「￥单价 × 数量」，看不出商品金额与实付款的关系 -->
          <dl class="detail-amount-box">
            <div><dt>商品单价</dt><dd>￥{{ detailOrder.price.toFixed(2) }}</dd></div>
            <div><dt>购买数量</dt><dd>{{ detailOrder.quantity }} 件</dd></div>
            <div><dt>商品金额</dt><dd>￥{{ goodsAmountOf(detailOrder).toFixed(2) }}</dd></div>
            <div v-if="discountOf(detailOrder) > 0">
              <dt>优惠</dt>
              <dd class="discount">-￥{{ discountOf(detailOrder).toFixed(2) }}</dd>
            </div>
            <div class="amount-total">
              <dt>{{ payLabelOf(detailOrder) }}</dt>
              <dd class="amount-paid">￥{{ detailOrder.totalAmount.toFixed(2) }}</dd>
            </div>
          </dl>
        </section>

        <section class="detail-section">
          <h4>收货信息</h4>
          <p v-if="detailOrder.addressId" class="detail-addr">
            {{ detailOrder.addressText }}
            <em v-if="detailOrder.addressReceiver">{{ detailOrder.addressReceiver }}</em>
          </p>
          <p v-else-if="detailOrder.addressText" class="detail-addr">
            {{ detailOrder.addressText }}
            <em class="muted">（地址记录已删除）</em>
          </p>
          <p v-else class="detail-addr muted">该订单未记录收货地址</p>
        </section>

        <!-- 商家信息：详情里原来完全看不出卖家是谁，也没法从这里联系 -->
        <section class="detail-section">
          <h4>商家信息</h4>
          <div class="detail-shop">
            <div class="shop-info">
              <span class="shop-badge" aria-hidden="true">店</span>
              <div class="shop-text">
                <!-- 店铺名随商品列表带出；商品已被彻底删除时回落成商家编号 -->
                <div class="shop-name">
                  {{ detailOrder.merchantName || `商家 #${detailOrder.merchantId}` }}
                </div>
                <div class="shop-sub">商品由该商家发货并提供售后</div>
              </div>
            </div>
            <button class="btn default" @click="openChatFromDetail">联系商家</button>
          </div>
        </section>

        <section class="detail-section">
          <h4>订单信息</h4>
          <dl>
            <div><dt>订单号</dt><dd>{{ detailOrder.orderNo }}</dd></div>
            <div><dt>下单时间</dt><dd>{{ detailOrder.createTime }}</dd></div>
            <!-- 更新时间只在真的变过时才显示：新建订单两个时间相同，并排显示只是噪音 -->
            <div v-if="detailOrder.updateTime && detailOrder.updateTime !== detailOrder.createTime">
              <dt>更新时间</dt><dd>{{ detailOrder.updateTime }}</dd>
            </div>
            <div v-if="detailOrder.paymentMethod">
              <dt>支付方式</dt>
              <dd>
                {{ PAY_METHODS.find((m) => m.value === detailOrder.paymentMethod)?.label
                || detailOrder.paymentMethod }}
              </dd>
            </div>
            <div v-if="detailOrder.paymentNo">
              <dt>支付单号</dt><dd class="mono">{{ detailOrder.paymentNo }}</dd>
            </div>
            <div v-if="detailOrder.note"><dt>订单备注</dt><dd>{{ detailOrder.note }}</dd></div>
          </dl>
        </section>

        <!-- 售后信息：该订单申请过售后时展示。对象里一直带着 afterSale，抽屉此前没展示，
             买家在这里才能把「申请了为什么还没动静 / 被打回」对到同一笔订单上 -->
        <section v-if="detailOrder.afterSale" class="detail-section">
          <h4>售后信息</h4>
          <div class="detail-aftersale">
            <span class="as-flag" :class="detailOrder.afterSale.status">
              售后{{ detailOrder.afterSale.statusText }}
            </span>
            <span v-if="detailOrder.afterSale.no" class="as-no mono">
              单号：{{ detailOrder.afterSale.no }}
            </span>
          </div>
          <button class="btn default" @click="detailVisible = false; viewAfterSale(detailOrder)">查看售后进度 ›</button>
        </section>

        <section class="detail-section">
          <h4>进度</h4>
          <ul class="timeline detail-timeline">
            <li
              v-for="(step, i) in detailSteps"
              :key="i"
              :class="[step.state, { active: step.state !== 'pending' }]"
            >
              <span class="tl-dot" />
              <span class="tl-text">{{ step.text }}</span>
              <span class="tl-time">{{ step.time || '未完成' }}</span>
            </li>
          </ul>
        </section>
      </div>
    </el-dialog>

    <!-- 订单对应的商家会话窗（真实收发，见 components/MerchantChat.vue）。
         组件内部 Teleport 到 body，用居中模态呈现，挂根下即可。
         chatOrder 在关闭后可能为 null，全部用可选链兜底。 -->
    <MerchantChat
      v-model:open="chatOpen"
      :merchant-id="chatOrder?.merchantId || 0"
      :merchant-name="chatOrder?.merchantName || '商家'"
      :product-name="chatOrder?.productName || ''"
    />
  </div>
</template>

<style scoped>
.order-page {
  max-width: 1000px;
  margin: 0 auto;
  padding: 24px 16px 60px;
}

/* ========== 头部 ========== */
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}

.page-title {
  font-size: 22px;
  font-weight: 700;
  color: var(--text-1);
}

.page-sub {
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-3);
}

.refresh-btn {
  flex-shrink: 0;
  padding: 8px 18px;
  border: 1.5px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  font-size: 13px;
  color: var(--text-2);
  transition: all 0.2s;
}

.refresh-btn:hover:not(:disabled) {
  border-color: var(--brand);
  color: var(--brand);
}

.refresh-btn:disabled {
  color: #c9cdd4;
  cursor: not-allowed;
}

/* ========== Tabs ========== */
.tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}

.tab-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 18px;
  border-radius: var(--radius-pill);
  font-size: 14px;
  font-weight: 500;
  color: var(--text-2);
  background: var(--bg-card-strong);
  border: 1.5px solid #e8e8e8;
  transition: all 0.25s;
}

.tab-item:hover,
.tab-item.active {
  border-color: var(--brand);
  color: var(--brand);
  background: #f0f7ff;
}

.tab-badge {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  background: #e8effb;
  color: var(--text-3);
  font-size: 11px;
  font-weight: 600;
}

.tab-item.active .tab-badge {
  background: var(--brand);
  color: #fff;
}

/* ========== 工具栏 ========== */
.toolbar {
  margin-bottom: 18px;
}

.search-input {
  max-width: 320px;
}

/* ========== 订单卡片 ========== */
.skeleton-wrap {
  display: grid;
  gap: 16px;
  padding: 20px;
  background: var(--bg-card-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.order-card {
  background: var(--bg-card-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  margin-bottom: 16px;
  overflow: hidden;
  transition: box-shadow 0.3s, transform 0.3s;
}

.order-card:hover {
  box-shadow: 0 6px 24px rgba(22, 119, 255, 0.1);
  transform: translateY(-2px);
}

/* 订单头 */
.order-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 20px;
  background: #fafbfc;
  border-bottom: 1px solid #f0f0f0;
}

.order-meta {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.order-no {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  font-variant-numeric: tabular-nums;
  border-bottom: 1px dashed transparent;
  transition: color 0.2s, border-color 0.2s;
}

.order-no:hover {
  color: var(--brand);
  border-bottom-color: var(--brand);
}

.order-time {
  font-size: 13px;
  color: var(--text-3);
}

.order-status {
  margin-left: auto;
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 600;
  padding: 3px 12px;
  border-radius: var(--radius);
}

.order-status.unpaid {
  color: #fa8c16;
  background: #fff7e6;
}

.order-status.shipped {
  color: var(--brand);
  background: #e6f4ff;
}

.order-status.received {
  color: #722ed1;
  background: #f9f0ff;
}

.order-status.completed {
  color: var(--success);
  background: #f0fbf3;
}

.order-status.canceled {
  color: var(--text-3);
  background: #f5f5f5;
}

/* 已退款：与「已完成」区分开 —— 交易是被撤回的，用中性偏冷的色，不用成功的绿 */
.order-status.refunded {
  color: #0d9488;
  background: #ecfdf5;
}

/* 待售后：售后进行中，用偏暖的紫，与「待收货」的紫区分开 */
.order-status.aftersale {
  color: #b37feb;
  background: #f9f0ff;
}

/* 售后标记：挨着订单状态显示，解释按钮为啥变成了「查看售后」 */
.as-flag {
  flex-shrink: 0;
  margin-left: 8px;
  padding: 3px 10px;
  border-radius: var(--radius);
  font-size: 12px;
  font-weight: 600;
}

.as-flag.pending {
  color: #fa8c16;
  background: #fff7e6;
}

.as-flag.processing {
  color: var(--brand);
  background: #e6f4ff;
}

.as-flag.completed {
  color: var(--success);
  background: #f0fbf3;
}

.as-flag.rejected {
  color: #ef4444;
  background: #fef2f2;
}

.as-flag.closed {
  color: var(--text-3);
  background: #f5f5f5;
}

/* 详情抽屉里的售后信息块：状态胶囊 + 售后单号 + 跳转入口 */
.detail-aftersale {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.detail-aftersale .as-flag {
  margin-left: 0;
}

.as-no {
  font-size: 13px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 商品行 */
.order-body {
  padding: 8px 20px;
}

.product-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 0;
}

/* 多商品（套餐）订单明细：每条都带缩略图 / 名称 / 品种 / 单价，与单品行同一套观感 */
.order-items {
  padding: 2px 0;
  display: flex;
  flex-direction: column;
}

.order-item-line {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 0;
  border-bottom: 1px dashed #f0f0f0;
}

.order-item-line:last-of-type {
  border-bottom: 0;
}

/* 明细行缩略图比单品行小一号，避免多图堆叠把卡片撑太高 */
.order-items .product-img {
  width: 56px;
  height: 56px;
}

.order-items .status-hint {
  margin-top: 4px;
}

/* 「更多 N 件商品 / 收起」：做成低调的文字按钮，不抢商品信息的视觉重心 */
.items-toggle {
  align-self: flex-start;
  margin-top: 2px;
  padding: 2px 0;
  border: 0;
  background: transparent;
  font-size: 13px;
  color: var(--text-3);
  cursor: pointer;
  transition: color 0.2s;
}

.items-toggle:hover {
  color: var(--brand);
}

.product-img {
  width: 72px;
  height: 72px;
  padding: 0;
  border-radius: var(--radius);
  background: #f7f8fa;
  border: 1px solid #f0f0f0;
  display: grid;
  place-items: center;
  overflow: hidden;
  flex-shrink: 0;
}

/* 订单列表里的缩略图可点击跳详情：hover 给边框 + 描边反馈 */
.product-img.product-link {
  cursor: pointer;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.product-img.product-link:hover {
  border-color: var(--brand);
  box-shadow: 0 2px 8px rgba(22, 119, 255, 0.12);
}

.product-img.product-link:focus-visible,
.product-name.product-link:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.product-img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.img-placeholder {
  font-size: 20px;
  color: #c9cdd4;
}

.product-info {
  flex: 1;
  min-width: 0;
}

/* 商品名基础款（详情抽屉里的纯 div 也用它） */
.product-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 订单列表里的商品名可点击跳详情：button 需重置默认样式，再嵌套 pn-text 承担截断 */
.product-name.product-link {
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  text-align: left;
  line-height: 1.4;
  cursor: pointer;
  transition: color 0.2s;
}

.product-name.product-link:hover {
  color: var(--brand);
}

.pn-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.view-go {
  flex: none;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 400;
  color: var(--text-3);
  transition: color 0.2s;
}

.product-name.product-link:hover .view-go {
  color: var(--brand);
}

.product-sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-3);
}

.product-spec {
  margin-top: 4px;
  font-size: 12px;
  color: var(--brand);
}

.status-hint {
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-3);
}

.product-price-col {
  text-align: right;
  min-width: 100px;
  flex-shrink: 0;
}

.product-price-col .price {
  display: block;
  font-size: 16px;
  font-weight: 700;
  color: var(--price);
}

.product-price-col .count {
  font-size: 13px;
  color: var(--text-3);
}

/* 底部 */
.order-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  padding: 14px 20px;
  background: #fafbfc;
  border-top: 1px solid #f0f0f0;
}

.total {
  font-size: 14px;
  color: var(--text-2);
}

.total-price {
  font-size: 20px;
  font-weight: 700;
  color: var(--price);
  margin-left: 4px;
}

.actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

/* 按钮 */
.btn {
  padding: 7px 18px;
  border-radius: var(--radius-pill);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  border: 1.5px solid #d9d9d9;
  background: var(--bg-card-strong);
  color: var(--text-2);
  transition: all 0.25s;
}

.btn:hover:not(:disabled) {
  border-color: var(--brand);
  color: var(--brand);
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn.primary {
  background: linear-gradient(135deg, #1677ff, #4096ff);
  border: none;
  color: #fff;
  box-shadow: 0 2px 8px rgba(22, 119, 255, 0.25);
}

.btn.primary:hover:not(:disabled) {
  opacity: 0.9;
  color: #fff;
}

.btn.danger {
  border-color: #ffccc7;
  color: var(--price);
}

.btn.danger:hover:not(:disabled) {
  background: var(--price);
  border-color: var(--price);
  color: #fff;
}

/* ========== 空状态 ========== */
.empty {
  text-align: center;
  padding: 64px 0;
  background: var(--bg-card-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  color: var(--text-3);
}

.empty-icon {
  font-size: 48px;
  margin-bottom: 12px;
}

.empty p {
  font-size: 15px;
  margin-bottom: 18px;
}

.empty-actions {
  display: flex;
  justify-content: center;
  gap: 12px;
}

/* ========== 分页 ========== */
.pager {
  display: flex;
  justify-content: center;
  padding: 4px 0 8px;
}

.pager :deep(.el-pagination) {
  flex-wrap: wrap;
  justify-content: center;
  row-gap: 8px;
}

/* ========== 申请售后弹窗 ========== */
.aftersale-order {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  margin-bottom: 16px;
  background: #f6f7f9;
  border-radius: 10px;
}

.aftersale-product {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1, #1f2329);
}

.aftersale-no {
  font-size: 12px;
  color: var(--text-3);
}

.aftersale-field {
  margin-bottom: 16px;
}

.aftersale-label {
  display: block;
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--text-2);
}

/* 原因胶囊：一排可点选的文本，选中态用品牌色；
   flex-wrap 保证窄屏会换行而不是把弹窗顶破 */
.reason-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.reason-chip {
  padding: 6px 12px;
  border: 1.5px solid #e0e3e9;
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  color: var(--text-2);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
}

.reason-chip:hover {
  border-color: var(--brand);
  color: var(--brand);
}

.reason-chip.active {
  border-color: var(--brand);
  background: rgba(22, 119, 255, 0.08);
  color: var(--brand);
  font-weight: 600;
}

/* 自定义原因输入框紧跟在胶囊下面，留一点间距 */
.aftersale-field .el-input {
  margin-top: 10px;
}

/* 售后类型：三选一，用卡片而不是胶囊 —— 每项要带一行说明，
   买家得先弄清「仅退款」和「退货退款」的区别才不至于选错 */
.type-list {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.type-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 8px;
  text-align: left;
  border: 1.5px solid #e0e3e9;
  border-radius: 10px;
  background: var(--bg-card-strong);
  cursor: pointer;
  transition: all 0.2s;
}

.type-item b {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1, #1f2329);
}

.type-item small {
  font-size: 11px;
  line-height: 1.4;
  color: var(--text-3);
}

.type-item:hover {
  border-color: var(--brand);
}

.type-item.active {
  border-color: var(--brand);
  background: rgba(22, 119, 255, 0.08);
}

.type-item.active b {
  color: var(--brand);
}

/* el-upload 的 picture-card 默认会撑出一大块，这里收一下高度 */
.aftersale-field :deep(.el-upload--picture-card),
.aftersale-field :deep(.el-upload-list--picture-card .el-upload-list__item) {
  width: 76px;
  height: 76px;
}

.aftersale-upload-tip {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}

.aftersale-tip {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}

/* ========== 付款弹窗 ========== */
.pay-box {
  text-align: center;
}

.pay-amount {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 18px 0;
  border-radius: var(--radius);
  background: #fff7f0;
}

.pay-amount span {
  font-size: 13px;
  color: var(--text-3);
}

.pay-amount strong {
  font-size: 28px;
  font-weight: 800;
  color: var(--price);
}

.pay-order {
  margin-top: 12px;
  font-size: 13px;
  color: var(--text-3);
  word-break: break-all;
}

.pay-methods {
  display: flex;
  justify-content: center;
  gap: 20px;
  margin-top: 18px;
}

/* ========== 物流 / 时间线 ========== */
/* 运单状态头卡：一眼看到「到哪一步了」，按状态换配色（运输中=蓝 / 已签收=绿 / 备货中=橙） */
.lg-hero {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 16px;
  border-radius: var(--radius-lg);
  background: linear-gradient(135deg, #eef4ff, #f6f9ff);
  border: 1px solid #dbe7ff;
}

.lg-hero.done {
  background: linear-gradient(135deg, #edfbf3, #f4fdf8);
  border-color: #c9edda;
}

.lg-hero.wait {
  background: linear-gradient(135deg, #fff7ea, #fffdf6);
  border-color: #ffe3bd;
}

/* 状态图标：白色圆底浮在渐变卡上，色彩随状态走 */
.lg-hero-icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: #fff;
  color: var(--brand);
  box-shadow: 0 2px 8px rgba(22, 119, 255, 0.16);
}

.lg-hero.done .lg-hero-icon {
  color: var(--success);
  box-shadow: 0 2px 8px rgba(16, 185, 129, 0.18);
}

.lg-hero.wait .lg-hero-icon {
  color: var(--warning);
  box-shadow: 0 2px 8px rgba(245, 158, 11, 0.18);
}

.lg-hero-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.lg-hero-status {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.lg-hero-status strong {
  font-size: 17px;
  font-weight: 800;
  color: var(--text-1);
  letter-spacing: 0.5px;
}

/* 承运商做成小标签，和「运单号：xxx」区分开，扫一眼就知道是哪家快递 */
.logistics-carrier {
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 12px;
  font-weight: 600;
}

.lg-hero.done .logistics-carrier {
  background: #e3f8ef;
  color: #0d9463;
}

.lg-hero.wait .logistics-carrier {
  background: #ffefd6;
  color: #c47d09;
}

.lg-hero-no {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.lg-track-no {
  color: var(--text-3);
  font-size: 12px;
}

.lg-no {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  word-break: break-all;
  font-variant-numeric: tabular-nums;
}

.lg-hero-hint {
  font-size: 12px;
  color: var(--text-3);
}

.lg-copy {
  flex: none;
  padding: 3px 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.8);
  color: var(--text-2);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
}

.lg-copy:hover:not(:disabled) {
  border-color: var(--brand);
  color: var(--brand);
  background: #fff;
}

.lg-copy:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* 内容分区：轨迹一块 + 商品/收货双卡并排 */
.lg-block {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid #f2f3f5;
}

.lg-block h4 {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-1);
  margin-bottom: 8px;
}

/* 时间线里的主列：文字 + 时间上下排，不再左右挤 */
.lg-timeline {
  margin-top: 0;
}

.lg-tl-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.lg-tl-main .tl-text {
  flex: none;
}

.lg-tl-time {
  font-size: 12px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}

.lg-tl-wait {
  font-size: 12px;
  color: var(--text-3);
}

/* 最新进展节点：胶囊底 + 呼吸圈，视线第一时间落在这儿 */
.lg-timeline li.now {
  margin-left: -6px;
  padding-left: 24px;
}

.lg-timeline li.now .lg-tl-main {
  padding: 6px 10px;
  border-radius: var(--radius);
  background: var(--brand-soft);
}

.lg-timeline li.now .tl-text {
  font-weight: 700;
  color: var(--brand);
}

.lg-timeline li.now .tl-dot {
  box-shadow: 0 0 0 4px rgba(22, 119, 255, 0.15);
}

.lg-tip {
  margin: 12px 0 0;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  background: #fafbfc;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}

/* 商品 / 收货信息：双卡并排，浅底圆角，紧凑但不贴边 */
.lg-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 12px;
  margin-top: 16px;
}

.lg-cell {
  padding: 12px 14px;
  border-radius: var(--radius);
  background: #f8fafc;
  border: 1px solid #f0f2f5;
  min-width: 0;
}

.lg-cell h4 {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-3);
  margin-bottom: 8px;
}

/* 商品信息行：缩略图 + 名称/品种/数量 */
.lg-product {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.lg-prod-img {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: #eef1f5;
}

.lg-prod-img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.lg-prod-fallback {
  font-size: 16px;
  color: #c3cad4;
}

.lg-prod-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.lg-prod-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.lg-prod-sub {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
  color: var(--text-3);
}

.lg-prod-sub em {
  font-style: normal;
  color: var(--brand);
}

.lg-prod-qty {
  font-size: 12px;
  color: var(--text-3);
}

.lg-addr {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-1);
  word-break: break-all;
}

.lg-addr em {
  display: block;
  font-style: normal;
  font-size: 12px;
  color: var(--text-3);
}

.lg-addr.muted {
  color: var(--text-3);
}

.timeline {
  margin-top: 16px;
}

.timeline li {
  position: relative;
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 0 0 18px 18px;
  border-left: 2px solid #eceef1;
  font-size: 13px;
  color: var(--text-3);
}

.timeline li:last-child {
  border-left-color: transparent;
  padding-bottom: 0;
}

.timeline .tl-dot {
  position: absolute;
  left: -7px;
  top: 3px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #dcdfe6;
  border: 2px solid #fff;
}

.timeline li.active {
  color: var(--text-1);
}

.timeline li.active .tl-dot {
  background: var(--brand);
}

.timeline li.current {
  color: var(--brand);
  font-weight: 600;
}

.timeline li.current .tl-dot {
  background: var(--brand);
  box-shadow: 0 0 0 3px rgba(0, 102, 255, 0.15);
}

.timeline .tl-text {
  flex: 1;
}

.timeline .tl-time {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}

/* ========== 详情抽屉 ========== */
.detail-box {
  display: grid;
  gap: 20px;

  /* 抽屉内部的小面色单独抽成变量：浅色主题是一层灰蓝底，
     深色主题必须压暗，否则 --text-1 的浅字落在近白底上根本看不见 */
  --detail-surface: #f7f9fc;
  --detail-surface-sub: #fcfdff;
  --detail-line: #f0f0f0;
}

html.dark .detail-box {
  --detail-surface: #16202f;
  --detail-surface-sub: #131b28;
  --detail-line: #1f2937;
}

.detail-status {
  padding: 16px 18px;
  border-radius: var(--radius);
  background: var(--detail-surface);
}

.detail-status .order-status {
  margin-left: 0;
  display: inline-block;
}

.detail-status p {
  margin-top: 10px;
  font-size: 13px;
  color: var(--text-2);
}

.detail-section h4 {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-1);
  margin-bottom: 10px;
}

.detail-section dl {
  margin: 0;
  display: grid;
  gap: 8px;
}

.detail-section dl > div {
  display: flex;
  gap: 12px;
  font-size: 13px;
}

.detail-section dt {
  flex-shrink: 0;
  width: 76px;
  color: var(--text-3);
}

.detail-section dd {
  margin: 0;
  color: var(--text-1);
  word-break: break-all;
}

.detail-section dd.mono {
  font-variant-numeric: tabular-nums;
}

.detail-addr {
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-1);
  word-break: break-all;
}

.detail-addr em {
  display: block;
  font-style: normal;
  font-size: 12px;
  color: var(--text-3);
}

.muted {
  color: var(--text-3);
}

.detail-product {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--detail-line);
  border-radius: var(--radius);
  background: var(--detail-surface-sub);
}

.detail-product .product-img {
  width: 56px;
  height: 56px;
}

.dp-info {
  flex: 1;
  min-width: 0;
}

/* 品种用品牌色，和列表卡片里的「品种：」口径一致 */
.dp-info .dp-spec {
  margin-top: 4px;
  font-size: 12px;
  color: var(--brand);
}

.dp-info .dp-sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-3);
}

/* ---- 金额明细 ----
   ⚠ 选择器必须写成 `.detail-section &` 两级：`.detail-section dl`(0,1,1) 里的
   `margin: 0` 会盖掉 `.detail-amount-box`(0,1,0) 的 margin-top，分隔线会贴住商品卡 */
.detail-section .detail-amount-box {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed var(--detail-line);
}

.detail-amount-box .discount {
  color: var(--success);
}

.detail-amount-box .amount-total {
  align-items: baseline;
  padding-top: 8px;
  border-top: 1px solid var(--detail-line);
}

.detail-amount-box .amount-paid {
  font-size: 17px;
  font-weight: 700;
  color: var(--price);
}

/* ---- 商家信息 ---- */
.detail-shop {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--detail-line);
  border-radius: var(--radius);
  background: var(--detail-surface-sub);
}

.shop-info {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.shop-badge {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 14px;
  font-weight: 600;
}

.shop-text {
  min-width: 0;
}

.shop-name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shop-sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-3);
}

/* 抽屉只有 460px 宽：店铺名过长时先压文字，别把按钮挤没 */
.detail-shop .btn {
  flex-shrink: 0;
}

.detail-timeline {
  margin-top: 4px;
}

.timeline li.canceled .tl-dot {
  background: var(--text-3);
}

/* ========== 售后详情弹窗 ========== */
.adt-status {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  margin-bottom: 14px;
  border-radius: 10px;
}

.adt-status b {
  font-size: 15px;
}

.adt-status span {
  font-size: 12px;
}

.adt-status.pending {
  background: #fff7e6;
  color: #b45309;
}

.adt-status.processing {
  background: #e6f4ff;
  color: #1d4ed8;
}

.adt-status.completed {
  background: #f0fbf3;
  color: #047857;
}

.adt-status.rejected {
  background: #fef2f2;
  color: #b91c1c;
}

.adt-status.closed {
  background: #f5f5f5;
  color: var(--text-3);
}

.adt-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.adt-list li {
  display: flex;
  gap: 12px;
  padding: 7px 0;
  font-size: 13px;
  border-bottom: 1px solid #f5f6f8;
}

.adt-list li span {
  flex-shrink: 0;
  width: 76px;
  color: var(--text-3);
}

.adt-list li b {
  color: var(--text-1);
  font-weight: 500;
  word-break: break-all;
}

.adt-reply {
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #f6f9ff;
}

.adt-reply b {
  font-size: 13px;
  color: var(--text-1);
}

.adt-reply p {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-2);
}

.adt-images {
  margin-top: 14px;
}

.adt-images b {
  font-size: 13px;
  color: var(--text-1);
}

.adt-image-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.adt-image {
  width: 76px;
  height: 76px;
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
}

/* ========== 响应式 ========== */
@media (max-width: 640px) {
  .order-header {
    flex-wrap: wrap;
    gap: 8px;
  }

  .order-status {
    margin-left: 0;
  }

  .order-footer {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }

  .actions {
    width: 100%;
    justify-content: flex-start;
  }

  .search-input {
    max-width: 100%;
  }

  .pager :deep(.el-pagination__jump) {
    display: none;
  }

  /* 物流弹窗：窄屏双卡改单列，头卡缩一档 */
  .lg-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .lg-hero {
    padding: 12px 14px;
  }

  .lg-hero-status strong {
    font-size: 15px;
  }
}
</style>

<!-- 详情弹窗 body（teleport 到 body，scoped 盖不到）超高时可滚动，避免小屏被裁 -->
<style>
.order-detail-dialog .el-dialog__body {
  max-height: 72vh;
  overflow-y: auto;
}

.order-detail-dialog .el-dialog__body::-webkit-scrollbar {
  width: 6px;
}

.order-detail-dialog .el-dialog__body::-webkit-scrollbar-thumb {
  background: rgba(120, 130, 150, 0.35);
  border-radius: 3px;
}
</style>
