<!-- src/views/orders/detail.vue
     订单详情：由订单列表「详情 / 点击行」跳转进来的独立页面。
     ---------------------------------------------------------------------------
     排版按「商家查一笔已发生的交易」这个真实动线来组织：
       ① 顶部状态卡 —— 现在什么状态、该做什么、是否压太久、共几件共多少钱
       ② 四段进度条 —— 下单 / 付款 / 发货 / 收货 走到哪一步，异常出口单独标注
       ③ 主栏 —— 商品明细（多商品逐条列清）→ 金额明细 → 买家备注 → 发票
       ④ 侧栏 —— 处理动作（发货）→ 收货/自提 → 买家 → 物流 → 关联售后 → 单据
     关联售后是本轮新增：订单置为「待售后 / 已退款」时，商家最想知道的
     「那笔售后单现在到哪了」以前得跳去售后管理再搜一次，现在直接挂在订单上。
     ---------------------------------------------------------------------------
     状态字典走 @/config/order，与订单列表共用同一份（之前两份拷贝，
     列表筛选里因此漏了「待售后」）。 -->
<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  Van,
  ArrowLeft,
  CopyDocument,
  Goods,
  Money,
  User,
  Location,
  Tickets,
  Clock,
  ArrowRight,
  Service,
  Warning,
  Check
} from '@element-plus/icons-vue'
import { getOrderDetail, updateOrderStatus } from '@/api/order'
import { getAfterSalesByOrderNo } from '@/api/afterSale'
import { CARRIER_OPTIONS, genTrackingNo } from '@/utils/shipping'
import { toDisplayUrl } from '@/utils/image'
import {
  ORDER_STAGES,
  orderStageIndex,
  isClosedOrder,
  orderStatusType,
  orderStatusHint,
  orderStatusMeta,
  orderChipStyle,
  paymentText,
  money,
  formatTime,
  addressText,
  elapsedText,
  urgencyLevel
} from '@/config/order'
import {
  statusLabel as asStatusLabel,
  statusTagType as asStatusType,
  typeLabel as asTypeLabel,
  typeTagType as asTypeTagType
} from '@/config/afterSale'

const route = useRoute()
const router = useRouter()

const orderId = computed(() => route.params.id)
const loading = ref(false)
const order = ref(null)

// 关联售后单：查不到 / 没售后都是空数组，属于正常情况
const afterSales = ref([])
const asLoading = ref(false)

/* ========== 商品明细 ========== */
/**
 * 多商品订单在 order.items 里存快照数组；老订单没有 items，
 * 回退到顶层的单件字段，保证历史订单也能完整展示。
 */
const items = computed(() => {
  const o = order.value
  if (!o) return []
  if (Array.isArray(o.items) && o.items.length) return o.items
  return [
    {
      productId: o.productId,
      productName: o.productName,
      productNo: o.productNo,
      specName: o.specName,
      price: o.price,
      quantity: o.quantity,
      image: o.image
    }
  ]
})

const goodsCount = computed(() =>
  items.value.reduce((sum, i) => sum + Number(i.quantity || 0), 0)
)

/** 商品总额：按明细逐条算，折扣单独展示，避免「实付对不上单价」的困惑 */
const goodsAmount = computed(() =>
  items.value.reduce((sum, i) => sum + Number(i.price || 0) * Number(i.quantity || 0), 0)
)
const discountAmount = computed(() => Number(order.value?.discountAmount || 0))
const payableAmount = computed(() => Number(order.value?.totalAmount || goodsAmount.value))

/** 订单单价与总额对不上（有优惠 / 改价）时给一行说明，避免商家以为算错账 */
const hasAdjustment = computed(
  () => Math.abs(goodsAmount.value - payableAmount.value) > 0.001
)

/* ========== 配送方式 ========== */
/** express 快递配送 / pickup 门店自取；老订单没有该列时按「无地址 + 备注带自取」回退 */
const isPickup = computed(() => {
  const o = order.value
  if (!o) return false
  if (o.deliveryType) return o.deliveryType === 'pickup'
  return !o.addressId && /自取|自提/.test(o.remark || '')
})

/** 老订单把门店名拼在备注里（「自取门店：xxx」），新订单直接读快照字段 */
const pickupStore = computed(() => {
  const o = order.value
  if (!o) return { name: '', address: '' }
  if (o.storeName || o.storeAddress) {
    return { name: o.storeName || '', address: o.storeAddress || '' }
  }
  const matched = String(o.remark || '').match(/自[取提]门店[：:]\s*([^；;，,]+)/)
  return { name: matched ? matched[1].trim() : '', address: '' }
})

/* ========== 买家 ========== */
const buyerName = computed(() => {
  const u = order.value?.user
  return u?.nickname || u?.username || ''
})

/* ========== 发票 ========== */
const invoiceVisible = computed(() => {
  const o = order.value
  return !!o?.invoiceType && o.invoiceType !== 'none'
})

/* ========== 状态派生 ========== */
const status = computed(() => order.value?.status || '')
const statusMeta = computed(() => orderStatusMeta(status.value))
const stageIndex = computed(() => orderStageIndex(order.value))

/**
 * 金额口径：不同状态下的同一个数字含义不同，标签必须跟着变。
 * 已取消的单子钱没付出去（或已退回），还写「实付」会让人以为收到了这笔钱。
 */
const amountLabel = computed(() => {
  const s = status.value
  if (s === '待付款') return '应付金额'
  if (s === '已取消') return '订单金额'
  if (s === '已退款') return '原实付金额'
  return '实付金额'
})

/** 待发货 / 待付款的单压了多久：列表页也在用同一套阈值（24h 提醒 / 48h 加重） */
const waitText = computed(() => {
  const s = status.value
  if (s !== '待发货' && s !== '待付款' && s !== '待售后') return ''
  return elapsedText(order.value?.createdAt)
})
const urgency = computed(() =>
  status.value === '待发货' || status.value === '待付款'
    ? urgencyLevel(order.value?.createdAt)
    : 'normal'
)

/**
 * 进度条说明：异常出口（已取消 / 已退款）不能装作正常走完，
 * 要给一句「在哪一步结束的」，否则四个圆点全亮着会让人误以为货已收到。
 */
const stageNote = computed(() => {
  const s = status.value
  if (s === '已取消') return '订单在付款前已取消，流程终止'
  if (s === '已退款') return '退款已完成，交易关闭（款项已退回买家）'
  if (s === '待售后') return '买家已申请售后，订单暂挂在售后流程中'
  return ''
})

/* ========== 时间线数据（进度条用） ========== */
const stageTimes = computed(() => {
  const o = order.value
  if (!o) return {}
  return {
    created: o.createdAt,
    // 后端没有单独的「付款时间」列，用下单时间近似并标注为「下单」口径
    paid: o.createdAt,
    shipped: o.shippedAt,
    received: o.receivedAt
  }
})

const stageState = (idx) => {
  if (isClosedOrder(status.value)) {
    // 已取消 / 已退款：到中断点为止算走完。
    // 只把「中断点的下一段」标成 stopped（打个警告点），再往后一律 todo ——
    // 否则一单取消会亮三个警告图标，看起来像出了三处问题。
    if (idx <= stageIndex.value) return 'done'
    if (idx === stageIndex.value + 1) return 'stopped'
    return 'todo'
  }
  if (idx < stageIndex.value) return 'done'
  if (idx === stageIndex.value) return 'current'
  return 'todo'
}

/**
 * 进度节点是否显示时间。
 * 只有「走完」和「当前」两段有真实时间；todo 和中断点是没发生的事，
 * 显示个时间会等于告诉商家「这一步已经完成了」——已取消的单最容易被误读。
 */
const showStageTime = (idx) => {
  const state = stageState(idx)
  return state === 'done' || state === 'current'
}

/* ========== 加载 ========== */
const loadAfterSales = async (orderNo) => {
  if (!orderNo) return
  asLoading.value = true
  try {
    afterSales.value = await getAfterSalesByOrderNo(orderNo)
  } catch (e) {
    // 售后信息是补充：查不到不影响订单本身，静默降级
    afterSales.value = []
  } finally {
    asLoading.value = false
  }
}

let requestId = 0
const load = async () => {
  const id = orderId.value
  if (!id) return
  const current = ++requestId
  loading.value = true
  afterSales.value = []
  try {
    const detail = await getOrderDetail(id)
    if (current !== requestId) return
    order.value = detail?.order ?? detail ?? null
    if (order.value?.orderNo) loadAfterSales(order.value.orderNo)
  } catch (e) {
    // 拦截器已提示
    if (current === requestId) order.value = null
  } finally {
    if (current === requestId) loading.value = false
  }
}

// 同一组件内切换订单（如从售后详情再点进另一单）时重新拉取
watch(orderId, (id) => {
  if (id) load()
})

onMounted(load)

/* ========== 交互 ========== */
const copyText = async (text, label) => {
  if (!text) return
  try {
    await navigator.clipboard.writeText(String(text))
    ElMessage.success(`${label || '内容'}已复制`)
  } catch (e) {
    ElMessage.warning('复制失败，请手动选择文本复制')
  }
}

const copyOrderNo = () => copyText(order.value?.orderNo, '订单号')

const goList = () => router.push('/merchant/orders')
const goAfterSale = (row) => {
  if (row?.id) router.push(`/merchant/aftersales/${row.id}`)
}

/* ========== 发货：与订单列表共用同一套承运商与运单号规则 ========== */
const shipVisible = ref(false)
const shipping = ref(false)
const shipForm = reactive({ carrier: '', trackingNo: '' })

const openShip = () => {
  if (!order.value || shipping.value) return
  shipForm.carrier = order.value.carrier || ''
  shipForm.trackingNo = order.value.trackingNo || ''
  // 有承运商但没单号 → 立即按该承运商生成一个；两者都空则先留空，选了承运商由下方 watch 自动补
  if (shipForm.carrier && !shipForm.trackingNo) {
    shipForm.trackingNo = genTrackingNo(shipForm.carrier)
  }
  shipVisible.value = true
}

// 换快递公司时，只要运单号还是空的就按新承运商自动生成；
// 商家已填过单号（或已生成）就不再覆盖，尊重手填值
watch(
  () => shipForm.carrier,
  (newCarrier, oldCarrier) => {
    if (newCarrier && newCarrier !== oldCarrier && !shipForm.trackingNo) {
      shipForm.trackingNo = genTrackingNo(newCarrier)
    }
  }
)

const submitShip = async () => {
  if (shipping.value || !order.value) return
  shipping.value = true
  try {
    await updateOrderStatus(order.value.id, '待收货', {
      carrier: shipForm.carrier.trim() || undefined,
      trackingNo: shipForm.trackingNo.trim() || undefined
    })
    ElMessage.success('发货成功')
    shipVisible.value = false
    // 发货后留在本页，直接刷新成最新状态，不用退回列表再点进来
    await load()
  } catch (e) {
    // 拦截器已提示
  } finally {
    shipping.value = false
  }
}
</script>

<template>
  <div class="order-detail">
    <!-- 页面头部 -->
    <div class="page-head">
      <div class="page-head__main">
        <div class="page-head__title">
          订单详情
          <el-tag v-if="order" :type="orderStatusType(status)" effect="light" size="small">
            {{ status }}
          </el-tag>
        </div>
        <div class="page-head__desc">
          <span class="no-line">
            订单号：{{ order?.orderNo || (order?.id ? `#${order.id}` : '—') }}
            <el-icon
              v-if="order"
              class="copy-ico"
              title="复制订单号"
              @click="copyOrderNo"
            >
              <CopyDocument />
            </el-icon>
          </span>
          <span v-if="order?.createdAt" class="no-line">
            · 下单于 {{ formatTime(order.createdAt) }}
          </span>
        </div>
      </div>
      <div class="page-head__actions">
        <el-button :icon="ArrowLeft" @click="goList">返回列表</el-button>
        <el-button
          v-if="order?.status === '待发货'"
          type="primary"
          :icon="Van"
          @click="openShip"
        >
          确认发货
        </el-button>
      </div>
    </div>

    <div v-loading="loading" class="detail-body">
      <template v-if="order">
        <!-- ============ 主栏 ============ -->
        <div class="detail-main">
          <!-- ① 状态总览 -->
          <section class="panel hero" :style="orderChipStyle(status)">
            <div class="hero__main">
              <span class="hero__badge">
                <el-icon><component :is="statusMeta.icon" /></el-icon>
              </span>
              <div class="hero__text">
                <div class="hero__status">{{ status }}</div>
                <div class="hero__hint">
                  {{ orderStatusHint(status) }}
                  <span v-if="waitText" class="hero__wait" :class="`is-${urgency}`">
                    已等待 {{ waitText }}
                  </span>
                </div>
                <div class="hero__facts">
                  <span class="hero__fact">
                    {{ items.length }} 种商品 · 共 {{ goodsCount }} 件
                  </span>
                  <span class="hero__fact">{{ isPickup ? '门店自取' : '快递配送' }}</span>
                  <span class="hero__fact">{{ paymentText(order.paymentMethod) }}</span>
                </div>
              </div>
            </div>
            <div class="hero__amount">
              <div class="hero__amount-label">{{ amountLabel }}</div>
              <div class="hero__amount-value">¥{{ money(payableAmount) }}</div>
              <div v-if="discountAmount > 0" class="hero__amount-sub">
                已优惠 ¥{{ money(discountAmount) }}
              </div>
            </div>
          </section>

          <!-- ② 四段进度条 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Clock /></el-icon>
                订单进度
              </h3>
              <span v-if="stageNote" class="panel-extra is-warn">{{ stageNote }}</span>
            </div>

            <ol class="stages">
              <li
                v-for="(stage, idx) in ORDER_STAGES"
                :key="stage.key"
                class="stage"
                :class="`is-${stageState(idx)}`"
              >
                <span class="stage__dot">
                  <el-icon v-if="stageState(idx) === 'done'"><Check /></el-icon>
                  <el-icon v-else-if="stageState(idx) === 'stopped'"><Warning /></el-icon>
                  <span v-else class="stage__num">{{ idx + 1 }}</span>
                </span>
                <span class="stage__label">{{ stage.label }}</span>
                <span class="stage__time">
                  {{ showStageTime(idx) ? formatTime(stageTimes[stage.key]) : '—' }}
                </span>
              </li>
            </ol>
          </section>

          <!-- ③ 商品明细 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Goods /></el-icon>
                商品明细
              </h3>
              <span class="panel-extra">{{ items.length }} 种 / 共 {{ goodsCount }} 件</span>
            </div>

            <div class="goods-list">
              <div v-for="(item, idx) in items" :key="idx" class="goods-item">
                <el-image
                  v-if="item.image"
                  :src="toDisplayUrl(item.image)"
                  :preview-src-list="[toDisplayUrl(item.image)]"
                  fit="cover"
                  class="goods-img"
                  preview-teleported
                />
                <div v-else class="goods-img goods-img--empty">无图</div>

                <div class="goods-main">
                  <div class="goods-name">{{ item.productName || '商品信息暂不可用' }}</div>
                  <div class="goods-meta">
                    <span class="goods-no">编号 {{ item.productNo || item.productId || '-' }}</span>
                    <span v-if="item.specName" class="goods-spec">{{ item.specName }}</span>
                    <span v-else class="goods-spec is-empty">单一品种</span>
                  </div>
                </div>

                <div class="goods-price">
                  <span class="goods-unit">¥{{ money(item.price) }} × {{ item.quantity ?? 1 }}</span>
                  <span class="goods-subtotal">
                    ¥{{ money(Number(item.price || 0) * Number(item.quantity || 0)) }}
                  </span>
                </div>
              </div>
            </div>

            <!-- 金额明细：与商品明细分开，避免每行商品后面又跟一串加减 -->
            <div class="amount-box">
              <div class="amount-row">
                <span>商品总额</span>
                <span>¥{{ money(goodsAmount) }}</span>
              </div>
              <div class="amount-row">
                <span>运费</span>
                <span class="is-free">免运费</span>
              </div>
              <div v-if="discountAmount > 0" class="amount-row amount-row--discount">
                <span>
                  优惠抵扣
                  <el-tooltip
                    v-if="order.couponId"
                    content="该订单使用了优惠券"
                    placement="top"
                  >
                    <span class="amount-tag">用券</span>
                  </el-tooltip>
                </span>
                <span>-¥{{ money(discountAmount) }}</span>
              </div>
              <div class="amount-row amount-row--total">
                <span>{{ amountLabel }}</span>
                <span>¥{{ money(payableAmount) }}</span>
              </div>
              <div v-if="hasAdjustment && !discountAmount" class="amount-note">
                实付与商品总额不一致，可能由改价或其它优惠产生，以实付为准。
              </div>
            </div>
          </section>

          <!-- ④ 买家备注（无备注就不占版面，避免整块空卡） -->
          <section v-if="order.remark" class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Tickets /></el-icon>
                买家备注
              </h3>
            </div>
            <div class="quote-block">{{ order.remark }}</div>
          </section>

          <!-- ⑤ 发票 -->
          <section v-if="invoiceVisible" class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Money /></el-icon>
                发票信息
              </h3>
              <span class="panel-extra">
                {{ order.invoiceType === 'company' ? '单位发票' : '个人发票' }}
              </span>
            </div>
            <div class="kv-grid">
              <div class="kv">
                <span class="kv__label">发票抬头</span>
                <span class="kv__value">{{ order.invoiceTitle || '-' }}</span>
              </div>
              <div v-if="order.invoiceTaxNo" class="kv">
                <span class="kv__label">纳税人识别号</span>
                <span class="kv__value is-mono">{{ order.invoiceTaxNo }}</span>
              </div>
              <div v-if="order.invoiceEmail" class="kv">
                <span class="kv__label">接收邮箱</span>
                <span class="kv__value">{{ order.invoiceEmail }}</span>
              </div>
            </div>
          </section>
        </div>

        <!-- ============ 侧栏 ============ -->
        <aside class="detail-side">
          <!-- 处理动作：只在待发货给，其余状态给结论 -->
          <section class="panel action-card" :style="orderChipStyle(status)">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Check /></el-icon>
                订单处理
              </h3>
              <el-tag :type="orderStatusType(status)" effect="plain" size="small">
                {{ status }}
              </el-tag>
            </div>

            <div class="next-step">
              <span class="next-step__label">下一步</span>
              <span class="next-step__text">{{ orderStatusHint(status) }}</span>
            </div>

            <div v-if="status === '待发货'" class="action-btns">
              <el-button type="primary" :icon="Van" class="action-btn" @click="openShip">
                确认发货
              </el-button>
            </div>
            <div v-else-if="status === '待售后'" class="action-btns">
              <el-button
                type="warning"
                :icon="Service"
                class="action-btn"
                :disabled="!afterSales.length"
                @click="goAfterSale(afterSales[0])"
              >
                {{ afterSales.length ? '去处理售后' : '暂无售后单' }}
              </el-button>
            </div>
            <div v-else class="action-idle">
              当前状态下无需商家操作；如需跟进请与买家在「消息中心」沟通。
            </div>
          </section>

          <!-- 收货 / 自提 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Location /></el-icon>
                {{ isPickup ? '自提门店' : '收货信息' }}
              </h3>
              <el-tag size="small" :type="isPickup ? 'warning' : 'info'" effect="plain">
                {{ isPickup ? '门店自取' : '快递配送' }}
              </el-tag>
            </div>

            <template v-if="isPickup">
              <div v-if="pickupStore.name" class="addr-name">{{ pickupStore.name }}</div>
              <div v-if="pickupStore.address" class="addr-text">{{ pickupStore.address }}</div>
              <div v-else-if="!pickupStore.name" class="side-empty">该订单未记录自提门店</div>
            </template>
            <template v-else>
              <template v-if="order.address">
                <div class="addr-name">
                  {{ order.address.name }}
                  <span class="addr-phone">{{ order.address.phone }}</span>
                </div>
                <div class="addr-text">{{ addressText(order.address) }}</div>
              </template>
              <div v-else class="side-empty">该订单未填写收货地址</div>
            </template>
          </section>

          <!-- 买家 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><User /></el-icon>
                买家
              </h3>
              <span class="panel-extra">ID {{ order.userId ?? '-' }}</span>
            </div>
            <div class="buyer">
              <el-avatar :size="38" :src="toDisplayUrl(order.user?.avatar)" class="buyer__avatar">
                {{ (buyerName || '买')[0] }}
              </el-avatar>
              <div class="buyer__main">
                <div class="buyer__name">{{ buyerName || `买家 #${order.userId}` }}</div>
                <div class="buyer__meta">
                  <span v-if="order.user?.username">@{{ order.user.username }}</span>
                  <span v-if="order.user?.phone">{{ order.user.phone }}</span>
                  <span v-if="!order.user?.username && !order.user?.phone">
                    买家资料不完整
                  </span>
                </div>
              </div>
            </div>
          </section>

          <!-- 物流 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Van /></el-icon>
                物流信息
              </h3>
              <el-button
                v-if="order.trackingNo"
                link
                type="primary"
                :icon="CopyDocument"
                @click="copyText(order.trackingNo, '运单号')"
              >
                复制
              </el-button>
            </div>

            <template v-if="order.carrier || order.trackingNo || order.shippedAt">
              <div class="kv">
                <span class="kv__label">快递公司</span>
                <span class="kv__value">{{ order.carrier || '未填' }}</span>
              </div>
              <div class="kv">
                <span class="kv__label">运单号</span>
                <span class="kv__value is-mono">{{ order.trackingNo || '未填' }}</span>
              </div>
              <div v-if="order.shippedAt" class="kv">
                <span class="kv__label">发货时间</span>
                <span class="kv__value">{{ formatTime(order.shippedAt) }}</span>
              </div>
              <div v-if="order.receivedAt" class="kv">
                <span class="kv__label">确认收货</span>
                <span class="kv__value">{{ formatTime(order.receivedAt) }}</span>
              </div>
            </template>
            <div v-else class="side-empty">
              {{ status === '待发货' ? '尚未发货，确认发货后可填物流单号' : '该订单暂无物流信息' }}
            </div>
          </section>

          <!-- 关联售后：订单挂在售后流程里时，这里能直接看到那笔售后单 -->
          <section v-if="asLoading || afterSales.length" class="panel as-panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Service /></el-icon>
                关联售后
              </h3>
              <!-- 加载中不显示「0 笔」：那一刻确实还没拿到数据，写 0 会让人以为这单没售后 -->
              <span class="panel-extra">{{ asLoading ? '查询中…' : `${afterSales.length} 笔` }}</span>
            </div>

            <div v-if="asLoading" class="side-empty">正在查询该订单的售后单…</div>
            <div
              v-for="as in afterSales"
              :key="as.id"
              class="as-item"
              @click="goAfterSale(as)"
            >
              <div class="as-item__head">
                <span class="as-item__no">{{ as.afterSaleNo }}</span>
                <el-tag size="small" :type="asTypeTagType(as.type)" effect="plain">
                  {{ asTypeLabel(as.type) }}
                </el-tag>
                <el-tag size="small" :type="asStatusType(as.status)" effect="light">
                  {{ asStatusLabel(as.status) }}
                </el-tag>
              </div>
              <div class="as-item__body">
                <span>{{ as.reason || '未填写原因' }}</span>
                <span v-if="as.amount > 0" class="as-item__amount">¥{{ money(as.amount) }}</span>
              </div>
              <div class="as-item__foot">
                {{ formatTime(as.createdAt) }}
                <span class="as-item__go">
                  查看售后
                  <el-icon><ArrowRight /></el-icon>
                </span>
              </div>
            </div>
          </section>

          <!-- 单据信息 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">订单信息</h3>
              <el-button link type="primary" :icon="CopyDocument" @click="copyOrderNo">
                复制单号
              </el-button>
            </div>
            <div class="kv">
              <span class="kv__label">订单号</span>
              <span class="kv__value is-mono">{{ order.orderNo || `#${order.id}` }}</span>
            </div>
            <div v-if="order.paymentNo" class="kv">
              <span class="kv__label">支付单号</span>
              <span class="kv__value is-mono">{{ order.paymentNo }}</span>
            </div>
            <div class="kv">
              <span class="kv__label">支付方式</span>
              <span class="kv__value">{{ paymentText(order.paymentMethod) }}</span>
            </div>
            <div class="kv">
              <span class="kv__label">下单时间</span>
              <span class="kv__value">{{ formatTime(order.createdAt) }}</span>
            </div>
            <div class="kv">
              <span class="kv__label">最近更新</span>
              <span class="kv__value">{{ formatTime(order.updatedAt) }}</span>
            </div>
          </section>
        </aside>
      </template>

      <el-empty
        v-else-if="!loading"
        class="empty-wrap"
        description="订单不存在，或你没有查看权限"
      >
        <el-button type="primary" @click="goList">返回订单列表</el-button>
      </el-empty>
    </div>

    <!-- 发货弹窗：快递公司 + 运单号 -->
    <el-dialog v-model="shipVisible" width="440px" align-center destroy-on-close>
      <template #header>
        <div class="ship-head">订单发货</div>
      </template>
      <div class="ship-order">
        <span>订单号：{{ order?.orderNo || '-' }}</span>
        <span>{{ items.length }} 种 / 共 {{ goodsCount }} 件</span>
      </div>
      <el-form label-width="84px">
        <el-form-item label="快递公司">
          <el-select
            v-model="shipForm.carrier"
            placeholder="请选择（可留空）"
            clearable
            filterable
            allow-create
            default-first-option
            style="width: 100%"
          >
            <el-option v-for="c in CARRIER_OPTIONS" :key="c" :label="c" :value="c" />
          </el-select>
        </el-form-item>
        <el-form-item label="运单号">
          <el-input
            v-model="shipForm.trackingNo"
            placeholder="已自动生成，可修改或清空"
            maxlength="60"
            clearable
          />
        </el-form-item>
      </el-form>
      <div class="ship-tip">
        运单号已按所选快递公司自动生成，确认发货前可手动修改或清空；填了单号买家才能在「我的 → 待收货 → 订单详情」查到物流。
      </div>
      <template #footer>
        <el-button @click="shipVisible = false">取消</el-button>
        <el-button type="primary" :loading="shipping" @click="submitShip">确认发货</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.order-detail {
  width: 100%;
}

/* ===== 两栏：主栏看商品与金额，侧栏处理并核对收发货 ===== */
.detail-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 332px;
  align-items: start;
  gap: 16px;
}

.detail-main,
.detail-side {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  padding: 18px 20px;
  box-shadow: var(--sh-sm);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: calc(14.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.panel-title .el-icon {
  color: var(--c-brand);
  font-size: calc(15px * var(--fs-scale));
}

.panel-extra {
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--t-3);
  font-variant-numeric: tabular-nums;
}

.panel-extra.is-warn {
  color: var(--c-warning);
  font-weight: 500;
}

/* ---------- 页头单号 ---------- */
.no-line {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-right: 6px;
  font-variant-numeric: tabular-nums;
}

.copy-ico {
  cursor: pointer;
  color: var(--t-4);
  font-size: calc(13px * var(--fs-scale));
  transition: color 0.18s var(--ease);
}

.copy-ico:hover {
  color: var(--c-brand);
}

/* ---------- 状态总览 ---------- */
.hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  background: var(--c-soft);
  border-color: var(--c-ring);
  position: relative;
  overflow: hidden;
}

/* 右上角装饰圆：与售后详情同一套视觉，纯装饰不参与布局 */
.hero::after {
  content: '';
  position: absolute;
  right: -34px;
  top: -42px;
  width: 124px;
  height: 124px;
  border-radius: 50%;
  background: var(--c);
  opacity: 0.08;
  pointer-events: none;
}

.hero__main {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.hero__badge {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.78);
  border: 1px solid var(--c-ring);
  color: var(--c);
  font-size: calc(21px * var(--fs-scale));
}

.hero__text {
  min-width: 0;
}

.hero__status {
  color: var(--c-deep);
  font-size: calc(20px * var(--fs-scale));
  font-weight: 700;
  line-height: 1.25;
}

.hero__hint {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
  color: var(--c-deep);
  font-size: calc(12.5px * var(--fs-scale));
  opacity: 0.92;
}

/* 待发货压了多久：默认不抢眼，超过一天才用橘/红提醒 */
.hero__wait {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid var(--c-ring);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.hero__wait.is-warn {
  color: #b88230;
  border-color: rgba(230, 162, 60, 0.55);
}

.hero__wait.is-late {
  color: #c03c3c;
  border-color: rgba(240, 75, 75, 0.55);
}

.hero__facts {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.hero__fact {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid var(--c-ring);
  color: var(--c-deep);
  font-size: calc(12px * var(--fs-scale));
  font-weight: 600;
}

.hero__amount {
  position: relative;
  flex-shrink: 0;
  text-align: right;
}

.hero__amount-label {
  color: var(--c-deep);
  font-size: calc(12px * var(--fs-scale));
  opacity: 0.8;
}

.hero__amount-value {
  margin-top: 2px;
  color: var(--c-danger);
  font-size: calc(26px * var(--fs-scale));
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.5px;
  font-variant-numeric: tabular-nums;
}

.hero__amount-sub {
  margin-top: 4px;
  color: #2fa84f;
  font-size: calc(12px * var(--fs-scale));
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* ---------- 四段进度条 ---------- */
.stages {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin: 0;
  padding: 4px 0 0;
  list-style: none;
}

.stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  text-align: center;
}

/* 连接线：从每个点向左侧延伸，第一个点不画 */
.stage::before {
  content: '';
  position: absolute;
  top: 12px;
  right: 50%;
  width: 100%;
  height: 2px;
  background: var(--line);
  z-index: 0;
}

.stage:first-child::before {
  display: none;
}

.stage.is-done::before,
.stage.is-current::before {
  background: var(--c-brand);
}

.stage.is-stopped::before {
  background: var(--c-warning);
}

.stage__dot {
  position: relative;
  z-index: 1;
  width: calc(24px * var(--fs-scale));
  height: calc(24px * var(--fs-scale));
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--surface);
  border: 2px solid var(--line);
  color: var(--t-4);
  font-size: calc(13px * var(--fs-scale));
  transition: all 0.2s var(--ease);
}

.stage__num {
  font-size: calc(11px * var(--fs-scale));
  font-weight: 600;
}

.stage.is-done .stage__dot {
  background: var(--c-brand);
  border-color: var(--c-brand);
  color: #fff;
}

.stage.is-current .stage__dot {
  background: var(--surface);
  border-color: var(--c-brand);
  color: var(--c-brand);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.16);
}

.stage.is-stopped .stage__dot {
  background: var(--surface);
  border-color: var(--c-warning);
  color: var(--c-warning);
}

.stage__label {
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-2);
}

.stage.is-todo .stage__label {
  color: var(--t-4);
  font-weight: 500;
}

.stage.is-current .stage__label {
  color: var(--c-brand);
}

.stage.is-stopped .stage__label {
  color: var(--c-warning);
}

.stage__time {
  font-size: calc(11.5px * var(--fs-scale));
  color: var(--t-3);
  font-variant-numeric: tabular-nums;
  line-height: 1.4;
}

.stage.is-todo .stage__time {
  color: var(--t-4);
}

/* ---------- 商品明细 ---------- */
.goods-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.goods-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg-soft);
}

.goods-img {
  width: calc(56px * var(--fs-scale));
  height: calc(56px * var(--fs-scale));
  border-radius: 8px;
  border: 1px solid var(--line);
  flex-shrink: 0;
  cursor: zoom-in;
  background: var(--surface);
}

.goods-img--empty {
  display: grid;
  place-items: center;
  color: var(--t-4);
  font-size: calc(12px * var(--fs-scale));
  cursor: default;
}

.goods-main {
  flex: 1;
  min-width: 0;
}

.goods-name {
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.goods-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
}

.goods-spec {
  padding: 1px 7px;
  border-radius: 4px;
  background: var(--surface);
  border: 1px solid var(--line);
  color: var(--t-2);
}

.goods-spec.is-empty {
  color: var(--t-4);
}

.goods-price {
  text-align: right;
  flex-shrink: 0;
}

.goods-unit {
  display: block;
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
  font-variant-numeric: tabular-nums;
}

.goods-subtotal {
  display: block;
  margin-top: 4px;
  font-size: calc(14px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
  font-variant-numeric: tabular-nums;
}

/* ---------- 金额明细 ---------- */
.amount-box {
  margin-top: 14px;
  padding-top: 6px;
  border-top: 1px dashed var(--line);
}

.amount-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 0;
  font-size: calc(13px * var(--fs-scale));
  color: var(--t-2);
  font-variant-numeric: tabular-nums;
}

.amount-row .is-free {
  color: #2fa84f;
}

.amount-tag {
  display: inline-flex;
  align-items: center;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--c-brand-50);
  color: var(--c-brand);
  font-size: calc(11px * var(--fs-scale));
  font-weight: 600;
}

.amount-row--discount {
  color: #2fa84f;
}

.amount-row--total {
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  color: var(--t-1);
  font-size: calc(15px * var(--fs-scale));
  font-weight: 600;
}

.amount-row--total span:last-child {
  color: var(--c-danger);
  font-size: calc(19px * var(--fs-scale));
  font-weight: 700;
}

.amount-note {
  padding: 8px 0 0;
  color: var(--t-4);
  font-size: calc(12px * var(--fs-scale));
  line-height: 1.6;
}

/* ---------- 买家备注 ---------- */
.quote-block {
  padding: 10px 12px;
  border-radius: var(--r-sm);
  background: #fff8e8;
  border: 1px solid #f5e2b6;
  color: #7a5a17;
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
}

/* ---------- 通用字段 ---------- */
.kv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px 18px;
}

.kv {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--line-soft);
  min-width: 0;
}

.kv:last-child {
  border-bottom: none;
}

.kv__label {
  flex-shrink: 0;
  color: var(--t-3);
  font-size: calc(12.5px * var(--fs-scale));
}

.kv__value {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  color: var(--t-1);
  font-size: calc(13px * var(--fs-scale));
  font-weight: 500;
  text-align: right;
  word-break: break-all;
  font-variant-numeric: tabular-nums;
}

.kv__value.is-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: calc(12.5px * var(--fs-scale));
}

/* ---------- 侧栏：处理卡 ---------- */
.action-card {
  border-color: var(--c-ring);
}

.next-step {
  padding: 10px 12px;
  border-radius: var(--r-sm);
  background: var(--c-soft);
  border: 1px solid var(--c-ring);
}

.next-step__label {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  margin-bottom: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
  color: var(--c-deep);
  font-size: calc(11.5px * var(--fs-scale));
  font-weight: 600;
}

.next-step__text {
  display: block;
  color: var(--c-deep);
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.65;
}

.action-btns {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
}

.action-btn {
  width: 100%;
  margin-left: 0 !important;
}

.action-idle {
  margin-top: 10px;
  color: var(--t-4);
  font-size: calc(12px * var(--fs-scale));
  line-height: 1.6;
}

/* ---------- 侧栏：收货 / 买家 ---------- */
.addr-name {
  color: var(--t-1);
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 600;
}

.addr-phone {
  margin-left: 8px;
  color: var(--t-2);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.addr-text {
  margin-top: 4px;
  color: var(--t-2);
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.65;
  word-break: break-all;
}

.buyer {
  display: flex;
  align-items: center;
  gap: 12px;
}

.buyer__avatar {
  flex-shrink: 0;
  background: var(--c-brand);
  color: #fff;
  font-size: calc(15px * var(--fs-scale));
}

.buyer__main {
  min-width: 0;
}

.buyer__name {
  font-size: calc(14px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.buyer__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 4px;
  color: var(--t-3);
  font-size: calc(12.5px * var(--fs-scale));
}

.side-empty {
  padding: 6px 0;
  color: var(--t-4);
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.65;
}

/* ---------- 关联售后 ---------- */
.as-panel .panel-title .el-icon {
  color: var(--c-warning);
}

.as-item {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg-soft);
  cursor: pointer;
  transition: border-color 0.18s var(--ease), box-shadow 0.18s var(--ease),
    transform 0.18s var(--ease);
}

.as-item + .as-item {
  margin-top: 8px;
}

.as-item:hover {
  border-color: var(--c-brand-200);
  box-shadow: var(--sh-sm);
  transform: translateY(-1px);
}

.as-item__head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.as-item__no {
  font-size: calc(12px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
  font-variant-numeric: tabular-nums;
}

.as-item__body {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-top: 6px;
  color: var(--t-2);
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.6;
  word-break: break-all;
}

.as-item__amount {
  flex-shrink: 0;
  color: var(--c-danger);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.as-item__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 6px;
  color: var(--t-4);
  font-size: calc(11.5px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
}

.as-item__go {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--c-brand);
  font-weight: 600;
}

.empty-wrap {
  grid-column: 1 / -1;
  padding: 60px 0;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

/* ---------- 发货弹窗 ---------- */
.ship-head {
  font-size: calc(16px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.ship-order {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  padding: 8px 12px;
  border-radius: var(--r-sm);
  background: var(--bg-soft);
  color: var(--t-3);
  font-size: calc(12.5px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
}

.ship-tip {
  padding: 9px 12px;
  border-radius: var(--r-sm);
  background: #f6f9ff;
  border: 1px solid #dbe8ff;
  color: #3b6ea5;
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.6;
}

/* ===== 响应式 ===== */
@media (max-width: 1100px) {
  .detail-body {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 768px) {
  .panel {
    padding: 15px 16px;
  }

  /* 窄屏：概览条改为上下堆叠，金额靠左，避免长金额把状态挤扁 */
  .hero {
    flex-direction: column;
    gap: 12px;
  }

  .hero__amount {
    text-align: left;
  }

  /* 进度条在窄屏改成两列，时间还能看清 */
  .stages {
    grid-template-columns: repeat(2, 1fr);
    row-gap: 14px;
  }

  .stage:nth-child(3)::before {
    display: none;
  }

  .kv-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .goods-item {
    flex-wrap: wrap;
  }

  .goods-price {
    width: 100%;
    text-align: left;
    padding-top: 8px;
    border-top: 1px dashed var(--line);
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  .goods-subtotal {
    margin-top: 0;
  }
}
</style>
