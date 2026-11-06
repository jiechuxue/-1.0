<!-- src/views/aftersales/detail.vue
     售后详情：由「售后管理」列表点击行 / 「详情」按钮跳转进来的独立页面。
     原来这里是 580px 的居中弹窗，正文挤在一列里、订单与物流信息根本放不下；
     改成页面后按「主栏 + 侧栏」铺开：
       主栏 —— 状态概览、处理进度、售后商品、买家申请内容（原因/说明/凭证图）
       侧栏 —— 处理动作（含下一步指引）、关联订单与物流、买家、单据信息
     这样商家在同一屏里就能「看清诉求 → 核对订单 → 直接处理」，不用来回切换。 -->
<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  ArrowLeft,
  ArrowRight,
  CopyDocument,
  Goods,
  Service,
  Clock,
  Picture,
  Tickets,
  User,
  Van,
  Warning,
  Check,
  Close,
  Document
} from '@element-plus/icons-vue'
import { getAfterSaleDetail, processAfterSale } from '@/api/afterSale'
import { getOrderDetail } from '@/api/order'
import { getProductImage } from '@/api/product'
import { toDisplayUrl } from '@/utils/image'
import {
  typeLabel,
  typeDesc,
  typeTagType,
  isExchange,
  statusLabel,
  statusTagType,
  statusMeta,
  chipStyle,
  availableActions,
  AS_ACTION_META,
  AS_ACTION_SUCCESS,
  ACTION_TEXT,
  actionTip,
  formatTime,
  formatMoney,
  amountText,
  parseImages,
  elapsedText,
  urgencyLevel,
  nextStepHint
} from '@/config/afterSale'

const route = useRoute()
const router = useRouter()

const afterSaleId = computed(() => route.params.id)

/* ========== 数据 ========== */
const record = ref(null)
const order = ref(null)
const loading = ref(false)
const orderLoading = ref(false)
const notFound = ref(false)

/**
 * 商品图兜底：售后单只快照了商品名/品种，没有图；订单详情的 image 也可能是空的
 * （多商品订单把图放在 items 快照里，老订单则这一列为 NULL）。
 * 所以最后再回商品表取一次首图 —— 售后判断「是哪件货」很依赖这张图。
 */
const productPic = ref('')
const loadProductPic = async (productId) => {
  if (!productId) return
  try {
    const detail = await getProductImage(productId)
    productPic.value = detail?.image || detail?.images?.[0] || ''
  } catch (e) {
    // 商品可能已下架/删除，取不到就不显示图，不影响页面
  }
}

// 订单是「补充信息」：售后单本身能独立撑起页面，订单拉不到也不该整页报错
const loadOrder = async (orderId) => {
  if (!orderId) return
  orderLoading.value = true
  try {
    const detail = await getOrderDetail(orderId)
    order.value = detail?.order ?? detail ?? null
    // 订单详情没带图（老订单 / 多商品订单只存 items 快照）时，回商品表补一张
    if (!order.value?.image) loadProductPic(order.value?.productId)
  } catch (e) {
    // 拦截器已提示；页面落到「订单信息不可用」
    order.value = null
  } finally {
    orderLoading.value = false
  }
}

let requestId = 0
const load = async () => {
  const id = afterSaleId.value
  if (!id) return
  const current = ++requestId
  loading.value = true
  notFound.value = false
  productPic.value = ''
  order.value = null
  try {
    const detail = await getAfterSaleDetail(id)
    if (current !== requestId) return
    const data = detail?.afterSale ?? detail ?? null
    record.value = data && typeof data === 'object' ? data : null
    if (!record.value) {
      notFound.value = true
      return
    }
    // 订单与售后单并行加载，先出售后主体，订单晚到再补
    loadOrder(record.value.orderId)
  } catch (e) {
    if (current === requestId) {
      record.value = null
      notFound.value = true
    }
  } finally {
    if (current === requestId) loading.value = false
  }
}

// 同一组件内切换售后单（如从消息里再点一条）时重新拉取
watch(afterSaleId, (id) => {
  if (id) load()
})

onMounted(load)

/* ========== 派生数据 ========== */
const status = computed(() => record.value?.status || 'pending')
const meta = computed(() => statusMeta(status.value))
const actions = computed(() => availableActions(status.value))

// 凭证图 / 商品图都要过 toDisplayUrl：库里可能存了 127.0.0.1:3000 的绝对地址
const evidenceImages = computed(() =>
  parseImages(record.value?.images).map((src) => toDisplayUrl(src))
)

// 商品图依次回退：订单快照 → 售后单附带的 productImage → 商品表首图
const productImage = computed(() =>
  toDisplayUrl(order.value?.image || record.value?.productImage || productPic.value || '')
)

const urgency = computed(() =>
  status.value === 'pending' ? urgencyLevel(record.value?.createdAt) : 'normal'
)

const waitedText = computed(() =>
  status.value === 'pending' ? elapsedText(record.value?.createdAt) : ''
)

/**
 * 处理进度：按「提交申请 → 商家处理 → 结单」三段拼成一条纵向时间线。
 * 待处理时补一个虚位节点并标出已等待时长，让商家一眼看到「卡在自己这一步、卡了多久」。
 */
const timeline = computed(() => {
  const r = record.value
  if (!r) return []
  const nodes = [
    {
      key: 'apply',
      title: '买家提交申请',
      time: formatTime(r.createdAt),
      desc: r.reason ? `售后原因：${r.reason}` : '',
      color: '#409eff',
      state: 'done'
    }
  ]

  if (r.status === 'pending') {
    nodes.push({
      key: 'handle',
      title: '等待商家处理',
      time: '',
      desc: waitedText.value ? `已等待 ${waitedText.value}，请尽快处理` : '请尽快处理该售后申请',
      color: meta.value.color,
      state: 'current'
    })
  } else if (r.status === 'processing') {
    nodes.push({
      key: 'approved',
      title: '商家已同意，等待买家寄回',
      time: formatTime(r.processedAt),
      desc: r.reply || '',
      color: '#409eff',
      state: 'done'
    })
    nodes.push({
      key: 'finish',
      title: isExchange(r.type) ? '等待商家寄出换货商品' : '等待商家确认收到退货',
      time: '',
      desc: '收到商品并核对无误后，点「确认完成」结单',
      color: '#67c23a',
      state: 'current'
    })
  } else {
    nodes.push({
      key: 'result',
      title: statusLabel(r.status),
      time: formatTime(r.processedAt),
      desc: r.reply || '',
      color: meta.value.color,
      state: 'done'
    })
  }
  return nodes
})

/** 处理结果摘要：只在已处理（非待处理）时展示在侧栏处理卡里 */
const handledSummary = computed(() => {
  const r = record.value
  if (!r || r.status === 'pending') return []
  return [
    { label: '处理结果', value: statusLabel(r.status) },
    { label: '处理时间', value: formatTime(r.processedAt) },
    { label: '处理意见', value: r.reply || '未填写' }
  ]
})

const orderStatusTagType = (s) =>
  ({
    待付款: 'warning',
    待发货: 'danger',
    待收货: 'primary',
    已完成: 'success',
    已取消: 'info',
    已退款: 'info',
    待售后: 'warning'
  })[s] || 'info'

const PAYMENT_TEXT = {
  wechat: '微信支付',
  alipay: '支付宝',
  card: '银行卡',
  cash: '现金 / 到付',
  member: '会员余额'
}

const addressText = (addr) => {
  if (!addr) return '-'
  return [addr.province, addr.city, addr.district, addr.detail]
    .filter(Boolean)
    .join(' ')
}

const buyerName = computed(() => record.value?.buyerName || '')

/* ========== 交互 ========== */
const copyText = async (text, label) => {
  if (!text) return
  try {
    await navigator.clipboard.writeText(String(text))
    ElMessage.success(`${label || '内容'}已复制`)
  } catch (e) {
    ElMessage.warning('复制失败，请手动选择复制')
  }
}

const goList = () => router.push('/merchant/aftersales')

const goOrder = () => {
  const id = record.value?.orderId
  if (id) router.push(`/merchant/orders/${id}`)
}

/* ---------- 处理动作 ---------- */
const processVisible = ref(false)
const processAction = ref('')
const processReply = ref('')
const submitting = ref(false)

const processMeta = computed(() => AS_ACTION_META[processAction.value] || {})
const processTip = computed(() => actionTip(processAction.value, record.value))

const openProcess = (action) => {
  if (submitting.value) return
  processAction.value = action
  processReply.value = ''
  processVisible.value = true
}

const submitProcess = async () => {
  const r = record.value
  if (!r || submitting.value) return
  const m = AS_ACTION_META[processAction.value]
  const reply = processReply.value.trim()
  if (m?.required && !reply) {
    ElMessage.warning(`请填写${m.label}`)
    return
  }
  submitting.value = true
  try {
    const res = await processAfterSale(r.id, {
      action: processAction.value,
      reply
    })
    // 后端在退款类售后走到「已完成」时会顺手把订单置为「已退款」，
    // 这个联动对商家是隐形的，必须显式说一声，否则他不知道订单列表里那单变了
    const suffix = res?.orderRefunded ? '，订单已标记为「已退款」' : ''
    ElMessage.success((AS_ACTION_SUCCESS[processAction.value] || '处理成功') + suffix)
    processVisible.value = false
    // 留在本页刷新成最新状态：商家通常要接着核对订单，跳回列表反而多一步
    await load()
  } catch (e) {
    // 拦截器已提示
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="as-detail">
    <!-- 页面头部 -->
    <div class="page-head">
      <div class="page-head__main">
        <div class="page-head__title">
          售后详情
          <el-tag v-if="record" :type="statusTagType(status)" effect="light" size="small">
            {{ statusLabel(status) }}
          </el-tag>
        </div>
        <div class="page-head__desc">
          <span class="no-line">
            售后单号：{{ record?.afterSaleNo || '—' }}
            <el-icon
              v-if="record?.afterSaleNo"
              class="copy-ico"
              title="复制售后单号"
              @click="copyText(record.afterSaleNo, '售后单号')"
            >
              <CopyDocument />
            </el-icon>
          </span>
          <span v-if="record?.orderNo" class="no-line">
            关联订单：{{ record.orderNo }}
            <el-icon
              class="copy-ico"
              title="复制订单号"
              @click="copyText(record.orderNo, '订单号')"
            >
              <CopyDocument />
            </el-icon>
          </span>
        </div>
      </div>
      <div class="page-head__actions">
        <el-button :icon="ArrowLeft" @click="goList">返回列表</el-button>
        <el-button
          v-if="record?.orderId"
          type="primary"
          plain
          :icon="Tickets"
          @click="goOrder"
        >
          查看订单
        </el-button>
      </div>
    </div>

    <div v-loading="loading" class="detail-body">
      <template v-if="record">
        <!-- ================= 主栏 ================= -->
        <div class="detail-main">
          <!-- 状态概览 -->
          <section class="panel hero" :style="chipStyle(status)">
            <div class="hero__main">
              <span class="hero__badge">
                <el-icon><component :is="meta.icon" /></el-icon>
              </span>
              <div class="hero__text">
                <div class="hero__status">{{ statusLabel(status) }}</div>
                <div class="hero__hint">
                  {{ meta.hint }}
                  <span
                    v-if="waitedText"
                    class="hero__wait"
                    :class="`is-${urgency}`"
                  >
                    已等待 {{ waitedText }}
                  </span>
                </div>
                <div class="hero__tags">
                  <span class="hero__type">{{ typeLabel(record.type) }}</span>
                  <span v-if="typeDesc(record.type)" class="hero__type-desc">
                    {{ typeDesc(record.type) }}
                  </span>
                </div>
              </div>
            </div>
            <div class="hero__amount">
              <div class="hero__amount-label">
                {{ isExchange(record.type) ? '换货处理' : '申请退款' }}
              </div>
              <div
                class="hero__amount-value"
                :class="{ 'is-muted': isExchange(record.type) }"
              >
                {{ amountText(record) }}
              </div>
              <div class="hero__amount-sub">
                申请于 {{ formatTime(record.createdAt) }}
              </div>
            </div>
          </section>

          <!-- 售后商品 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Goods /></el-icon>
                售后商品
              </h3>
              <el-button
                v-if="record.orderId"
                link
                type="primary"
                :icon="Document"
                @click="goOrder"
              >
                订单详情
              </el-button>
            </div>

            <div class="goods">
              <el-image
                v-if="productImage"
                :src="productImage"
                :preview-src-list="[productImage]"
                fit="cover"
                class="goods__img"
                preview-teleported
              />
              <div v-else class="goods__img goods__img--empty">无图</div>

              <div class="goods__main">
                <div class="goods__name">{{ record.productName || '商品信息暂不可用' }}</div>
                <div class="goods__meta">
                  <span v-if="record.specName" class="goods__spec">
                    品种：{{ record.specName }}
                  </span>
                  <span v-else class="goods__spec is-empty">单一品种</span>
                  <span v-if="order?.quantity" class="goods__qty">
                    下单数量 × {{ order.quantity }}
                  </span>
                  <span v-if="order?.price != null" class="goods__qty">
                    单价 ¥{{ formatMoney(order.price) }}
                  </span>
                </div>
              </div>

              <div class="goods__side">
                <span class="goods__side-label">订单实付</span>
                <span class="goods__side-value">
                  ¥{{ formatMoney(order?.totalAmount ?? record.amount) }}
                </span>
              </div>
            </div>

            <div class="kv-grid">
              <div class="kv">
                <span class="kv__label">关联订单</span>
                <span class="kv__value">
                  {{ record.orderNo || '-' }}
                  <el-icon
                    v-if="record.orderNo"
                    class="copy-ico"
                    title="复制订单号"
                    @click="copyText(record.orderNo, '订单号')"
                  >
                    <CopyDocument />
                  </el-icon>
                </span>
              </div>
              <div class="kv">
                <span class="kv__label">售后类型</span>
                <span class="kv__value">
                  <el-tag :type="typeTagType(record.type)" effect="plain" size="small">
                    {{ typeLabel(record.type) }}
                  </el-tag>
                </span>
              </div>
            </div>
          </section>

          <!-- 买家申请内容 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Service /></el-icon>
                申请内容
              </h3>
              <span class="panel-extra">{{ formatTime(record.createdAt) }}</span>
            </div>

            <div class="kv-grid">
              <div class="kv">
                <span class="kv__label">买家</span>
                <span class="kv__value">
                  {{ buyerName || `买家 #${record.buyerId}` }}
                </span>
              </div>
              <div class="kv">
                <span class="kv__label">售后原因</span>
                <span class="kv__value">
                  <span class="reason-pill">{{ record.reason || '未填写' }}</span>
                </span>
              </div>
            </div>

            <div v-if="record.detail" class="quote-block">
              <div class="quote-block__label">补充说明</div>
              <div class="quote-block__text">{{ record.detail }}</div>
            </div>

            <div v-if="evidenceImages.length" class="evidence">
              <div class="evidence__label">
                <el-icon><Picture /></el-icon>
                <span>凭证图片（{{ evidenceImages.length }}）</span>
              </div>
              <div class="evidence__list">
                <el-image
                  v-for="(img, i) in evidenceImages"
                  :key="i"
                  :src="img"
                  :preview-src-list="evidenceImages"
                  :initial-index="i"
                  fit="cover"
                  class="evidence__img"
                  preview-teleported
                />
              </div>
            </div>
            <div v-else class="evidence-empty">买家未上传凭证图片</div>
          </section>

          <!-- 处理进度 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Clock /></el-icon>
                处理进度
              </h3>
            </div>
            <ol class="tl">
              <li
                v-for="(node, i) in timeline"
                :key="node.key"
                class="tl__item"
                :class="[`is-${node.state}`, { 'is-last': i === timeline.length - 1 }]"
              >
                <span
                  class="tl__dot"
                  :style="{
                    background: node.state === 'current' ? '#fff' : node.color,
                    borderColor: node.color,
                    boxShadow: `0 0 0 3px ${node.color}22`
                  }"
                ></span>
                <div class="tl__head">
                  <span class="tl__title" :style="node.state === 'current' ? { color: node.color } : null">
                    {{ node.title }}
                  </span>
                  <span v-if="node.time" class="tl__time">{{ node.time }}</span>
                </div>
                <div v-if="node.desc" class="tl__desc" :class="{ 'is-empty': node.state === 'current' }">
                  {{ node.desc }}
                </div>
              </li>
            </ol>
          </section>
        </div>

        <!-- ================= 侧栏 ================= -->
        <aside class="detail-side">
          <!-- 处理卡：可处理时给动作，已处理时给结果 -->
          <section class="panel action-card" :style="chipStyle(status)">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Check /></el-icon>
                售后处理
              </h3>
              <el-tag :type="statusTagType(status)" effect="plain" size="small">
                {{ statusLabel(status) }}
              </el-tag>
            </div>

            <div class="next-step">
              <span class="next-step__label">下一步</span>
              <span class="next-step__text">{{ nextStepHint(record) }}</span>
            </div>

            <div v-if="actions.length" class="action-btns">
              <el-button
                v-for="action in actions"
                :key="action"
                class="action-btn"
                :type="
                  action === 'approve'
                    ? 'primary'
                    : action === 'finish'
                      ? 'success'
                      : action === 'reject'
                        ? 'danger'
                        : 'default'
                "
                :plain="action === 'reject' || action === 'close'"
                :icon="action === 'reject' || action === 'close' ? Close : Check"
                @click="openProcess(action)"
              >
                {{ ACTION_TEXT[action] }}
              </el-button>
            </div>

            <div v-else class="handled">
              <div
                v-for="item in handledSummary"
                :key="item.label"
                class="handled__row"
              >
                <span class="handled__label">{{ item.label }}</span>
                <span class="handled__value">{{ item.value }}</span>
              </div>
              <div class="handled__tip">
                本单已进入终态，如需跟进请与买家在「消息中心」沟通。
              </div>
            </div>
          </section>

          <!-- 关联订单 -->
          <section class="panel" v-loading="orderLoading">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><Tickets /></el-icon>
                关联订单
              </h3>
              <el-button
                v-if="record.orderId"
                link
                type="primary"
                @click="goOrder"
              >
                去订单
                <el-icon class="link-arrow"><ArrowRight /></el-icon>
              </el-button>
            </div>

            <template v-if="order">
              <div class="kv">
                <span class="kv__label">订单状态</span>
                <span class="kv__value">
                  <el-tag :type="orderStatusTagType(order.status)" size="small" effect="plain">
                    {{ order.status || '-' }}
                  </el-tag>
                </span>
              </div>
              <div class="kv">
                <span class="kv__label">下单时间</span>
                <span class="kv__value">{{ formatTime(order.createdAt) }}</span>
              </div>
              <div class="kv">
                <span class="kv__label">实付金额</span>
                <span class="kv__value is-strong">¥{{ formatMoney(order.totalAmount) }}</span>
              </div>
              <div class="kv">
                <span class="kv__label">支付方式</span>
                <span class="kv__value">
                  {{ PAYMENT_TEXT[order.paymentMethod] || order.paymentMethod || '未支付' }}
                </span>
              </div>

              <!-- 物流：售后判断责任方时要看货走到哪了 -->
              <div v-if="order.carrier || order.trackingNo" class="sub-block">
                <div class="sub-block__title">
                  <el-icon><Van /></el-icon>
                  <span>物流信息</span>
                </div>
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
              </div>

              <div v-if="order.address" class="sub-block">
                <div class="sub-block__title">
                  <el-icon><User /></el-icon>
                  <span>收货信息</span>
                </div>
                <div class="addr-name">
                  {{ order.address.name }}
                  <span class="addr-phone">{{ order.address.phone }}</span>
                </div>
                <div class="addr-text">{{ addressText(order.address) }}</div>
              </div>
              <div v-else-if="order.deliveryType === 'pickup'" class="sub-block">
                <div class="sub-block__title">自提门店</div>
                <div class="addr-name">{{ order.storeName || '未记录门店' }}</div>
                <div v-if="order.storeAddress" class="addr-text">{{ order.storeAddress }}</div>
              </div>
            </template>

            <div v-else-if="!orderLoading" class="side-empty">
              订单信息不可用，可能已被删除
            </div>
          </section>

          <!-- 买家 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">
                <el-icon><User /></el-icon>
                买家
              </h3>
            </div>
            <div class="buyer">
              <el-avatar :size="38" :src="toDisplayUrl(order?.user?.avatar)" class="buyer__avatar">
                {{ (buyerName || '买')[0] }}
              </el-avatar>
              <div class="buyer__main">
                <div class="buyer__name">{{ buyerName || `买家 #${record.buyerId}` }}</div>
                <div class="buyer__meta">
                  <span v-if="order?.user?.username">@{{ order.user.username }}</span>
                  <span v-if="order?.user?.phone">{{ order.user.phone }}</span>
                  <span v-if="!order?.user?.username && !order?.user?.phone">
                    点击「去订单」查看完整买家资料
                  </span>
                </div>
              </div>
            </div>
          </section>

          <!-- 售后单信息 -->
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">售后单信息</h3>
            </div>
            <div class="kv">
              <span class="kv__label">售后单号</span>
              <span class="kv__value is-mono">{{ record.afterSaleNo || '-' }}</span>
            </div>
            <div class="kv">
              <span class="kv__label">申请时间</span>
              <span class="kv__value">{{ formatTime(record.createdAt) }}</span>
            </div>
            <div class="kv">
              <span class="kv__label">最近更新</span>
              <span class="kv__value">{{ formatTime(record.updatedAt) }}</span>
            </div>
          </section>
        </aside>
      </template>

      <!-- 空态：售后单不存在 / 无权限 -->
      <el-empty
        v-else-if="!loading"
        class="empty-wrap"
        :description="notFound ? '售后单不存在，或你没有查看权限' : '暂无数据'"
      >
        <el-button type="primary" @click="goList">返回售后列表</el-button>
      </el-empty>
    </div>

    <!-- 处理弹窗：动作 + 说明（打回必填理由） -->
    <el-dialog
      v-model="processVisible"
      :title="processMeta.title"
      width="460px"
      align-center
      class="process-dialog"
    >
      <div class="process-record">
        <span>售后单号：{{ record?.afterSaleNo || '-' }}</span>
        <span>{{ typeLabel(record?.type) }} · {{ amountText(record) }}</span>
      </div>

      <div v-if="processTip" class="process-tip">
        <el-icon class="process-tip__icon"><Warning /></el-icon>
        <span>{{ processTip }}</span>
      </div>

      <el-form label-position="top">
        <el-form-item :label="processMeta.label">
          <el-input
            v-model="processReply"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            :placeholder="processMeta.placeholder"
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="processVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitProcess">
          确定
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.as-detail {
  width: 100%;
}

/* ===== 两栏：主栏看诉求与进度，侧栏处理并核对订单 ===== */
.detail-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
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

/* ---------- 状态概览 ---------- */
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

/* 右上角装饰圆：与列表页弹窗同一套视觉，纯装饰不参与布局 */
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

/* 待处理时长：默认不抢眼，拖久了才用橙/红提醒 */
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
  color: #c45656;
  border-color: rgba(245, 108, 108, 0.55);
}

.hero__tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.hero__type {
  display: inline-flex;
  align-items: center;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid var(--c-ring);
  color: var(--c-deep);
  font-size: calc(12px * var(--fs-scale));
  font-weight: 600;
}

.hero__type-desc {
  color: var(--c-deep);
  font-size: calc(12px * var(--fs-scale));
  opacity: 0.72;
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

.hero__amount-value.is-muted {
  color: var(--t-2);
  font-size: calc(16px * var(--fs-scale));
  letter-spacing: 0;
}

.hero__amount-sub {
  margin-top: 4px;
  color: var(--c-deep);
  font-size: calc(11.5px * var(--fs-scale));
  opacity: 0.7;
  font-variant-numeric: tabular-nums;
}

/* ---------- 售后商品 ---------- */
.goods {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg-soft);
}

.goods__img {
  width: calc(58px * var(--fs-scale));
  height: calc(58px * var(--fs-scale));
  border-radius: 8px;
  border: 1px solid var(--line);
  flex-shrink: 0;
  cursor: zoom-in;
  background: var(--surface);
}

.goods__img--empty {
  display: grid;
  place-items: center;
  color: var(--t-4);
  font-size: calc(12px * var(--fs-scale));
  cursor: default;
}

.goods__main {
  flex: 1;
  min-width: 0;
}

.goods__name {
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.goods__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
}

.goods__spec {
  padding: 1px 7px;
  border-radius: 4px;
  background: var(--surface);
  border: 1px solid var(--line);
  color: var(--t-2);
}

.goods__spec.is-empty {
  color: var(--t-4);
}

.goods__qty {
  font-variant-numeric: tabular-nums;
}

.goods__side {
  text-align: right;
  flex-shrink: 0;
}

.goods__side-label {
  display: block;
  font-size: calc(11.5px * var(--fs-scale));
  color: var(--t-3);
}

.goods__side-value {
  display: block;
  margin-top: 3px;
  font-size: calc(15px * var(--fs-scale));
  font-weight: 700;
  color: var(--t-1);
  font-variant-numeric: tabular-nums;
}

/* ---------- 通用字段 ---------- */
.kv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px 18px;
  margin-top: 12px;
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

.kv__value.is-strong {
  color: var(--c-danger);
  font-weight: 700;
}

.kv__value.is-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: calc(12.5px * var(--fs-scale));
}

/* 售后原因做成胶囊，从一堆灰字段里跳出来 */
.reason-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--c-brand-50);
  color: var(--c-brand);
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 600;
}

.quote-block {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: var(--r-sm);
  background: var(--bg-soft);
  border: 1px solid var(--line-soft);
}

.quote-block__label {
  margin-bottom: 6px;
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
}

.quote-block__text {
  color: var(--t-2);
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
}

/* ---------- 凭证图 ---------- */
.evidence {
  margin-top: 14px;
}

.evidence__label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
}

.evidence__list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.evidence__img {
  width: calc(84px * var(--fs-scale));
  height: calc(84px * var(--fs-scale));
  border-radius: var(--r-md);
  border: 1px solid var(--line);
  cursor: zoom-in;
  transition: transform 0.2s var(--ease), box-shadow 0.2s var(--ease);
}

.evidence__img:hover {
  transform: translateY(-2px);
  box-shadow: var(--sh-sm);
}

.evidence-empty {
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: var(--r-sm);
  background: var(--bg-soft);
  color: var(--t-4);
  font-size: calc(12.5px * var(--fs-scale));
}

/* ---------- 时间线 ---------- */
.tl {
  margin: 4px 0 0;
  padding: 0 0 0 20px;
  list-style: none;
  position: relative;
}

.tl::before {
  content: '';
  position: absolute;
  left: 5px;
  top: 8px;
  bottom: 14px;
  width: 2px;
  border-radius: 2px;
  background: var(--line);
}

.tl__item {
  position: relative;
  padding-bottom: 16px;
}

.tl__item:last-child {
  padding-bottom: 0;
}

.tl__dot {
  position: absolute;
  left: -19px;
  top: 4px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid transparent;
  box-sizing: border-box;
}

.tl__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.tl__title {
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.tl__time {
  flex-shrink: 0;
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
  font-variant-numeric: tabular-nums;
}

.tl__desc {
  margin-top: 6px;
  padding: 8px 11px;
  border-radius: var(--r-sm);
  background: var(--bg-soft);
  border: 1px solid var(--line-soft);
  color: var(--t-2);
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.65;
  word-break: break-all;
}

.tl__desc.is-empty {
  background: transparent;
  border-style: dashed;
  color: var(--t-3);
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

.handled {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--line);
}

.handled__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
}

.handled__label {
  flex-shrink: 0;
  color: var(--t-3);
  font-size: calc(12.5px * var(--fs-scale));
}

.handled__value {
  color: var(--t-1);
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 500;
  text-align: right;
  word-break: break-all;
}

.handled__tip {
  margin-top: 8px;
  color: var(--t-4);
  font-size: calc(12px * var(--fs-scale));
  line-height: 1.6;
}

/* ---------- 侧栏：订单 / 买家 ---------- */
.sub-block {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--line);
}

.sub-block__title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  color: var(--t-2);
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 600;
}

.sub-block__title .el-icon {
  color: var(--t-3);
  font-size: calc(14px * var(--fs-scale));
}

.addr-name {
  color: var(--t-1);
  font-size: calc(13px * var(--fs-scale));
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

.link-arrow {
  margin-left: 2px;
  font-size: calc(12px * var(--fs-scale));
}

.side-empty {
  padding: 10px 0;
  color: var(--t-4);
  font-size: calc(12.5px * var(--fs-scale));
}

.empty-wrap {
  grid-column: 1 / -1;
  padding: 60px 0;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

/* ---------- 处理弹窗 ---------- */
.process-record {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  padding: 8px 12px;
  border-radius: var(--r-sm);
  background: var(--bg-soft);
  color: var(--t-3);
  font-size: calc(12.5px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
}

.process-tip {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 16px;
  padding: 10px 12px;
  border-radius: var(--r-sm);
  background: var(--c-brand-50);
  color: var(--t-2);
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.6;
}

.process-tip__icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--c-brand);
  font-size: calc(15px * var(--fs-scale));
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

  /* 窄屏：概览条改为上下堆叠，金额靠左，避免长金额把状态挤掉 */
  .hero {
    flex-direction: column;
    gap: 12px;
  }

  .hero__amount {
    text-align: left;
  }

  .goods {
    flex-wrap: wrap;
  }

  .goods__side {
    width: 100%;
    text-align: left;
    padding-top: 8px;
    border-top: 1px dashed var(--line);
  }

  .kv-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .kv {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }

  .kv__value {
    text-align: left;
  }
}
</style>
