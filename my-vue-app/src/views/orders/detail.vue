<!-- src/views/orders/detail.vue
     订单详情：由订单列表「详情 / 点击行」跳转进来的独立页面。
     原来这里是列表右侧的 440px 抽屉，改成页面后按「主栏 + 侧栏」铺开：
     主栏放商品与金额，侧栏放配送 / 买家 / 订单与物流信息，字段不再挤成一长条。 -->
<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Van, Location, ArrowLeft, CopyDocument } from '@element-plus/icons-vue'
import { getOrderDetail, updateOrderStatus } from '@/api/order'
import { CARRIER_OPTIONS, genTrackingNo } from '@/utils/shipping'

const route = useRoute()
const router = useRouter()

const orderId = computed(() => route.params.id)
const loading = ref(false)
const order = ref(null)

/* ========== 状态字典 ========== */
const STATUS_TYPE = {
  待付款: 'warning',
  待发货: 'danger',
  待收货: 'primary',
  已完成: 'success',
  已取消: 'info',
  已退款: 'info',
  待售后: 'warning'
}

const STATUS_HINT = {
  待付款: '买家尚未付款，请勿安排发货',
  待发货: '买家已付款，请尽快安排发货',
  待收货: '货物运输中，等待买家确认收货',
  已完成: '交易已完成，款项已结算',
  已取消: '订单已取消，无需处理',
  已退款: '订单已退款，请核对退款金额',
  待售后: '买家已申请售后，请及时处理'
}

const statusTagType = (status) => STATUS_TYPE[status] || 'info'

/* ========== 格式化 ========== */
const money = (n) =>
  Number(n || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

const formatTime = (t) => {
  if (!t) return '-'
  const date = new Date(t)
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('zh-CN')
}

const PAYMENT_TEXT = {
  wechat: '微信支付',
  alipay: '支付宝',
  card: '银行卡',
  cash: '现金 / 到付',
  member: '会员余额'
}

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

// 把省市区和详细地址拼成一行完整收货地址
const addressText = (addr) => {
  if (!addr) return '-'
  return [addr.province, addr.city, addr.district, addr.detail]
    .filter(Boolean)
    .join(' ')
}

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

/* ========== 时间线 ========== */
const timeline = computed(() => {
  const o = order.value
  if (!o) return []
  const list = [
    { label: '提交订单', time: o.createdAt, key: 'create' },
    { label: '商家发货', time: o.shippedAt, key: 'ship' },
    { label: '买家确认收货', time: o.receivedAt, key: 'receive' }
  ].filter((item) => item.time)
  return list
})

/* ========== 加载 ========== */
const load = async () => {
  loading.value = true
  try {
    const detail = await getOrderDetail(orderId.value)
    order.value = detail?.order ?? detail ?? null
  } catch (e) {
    // 拦截器已提示
    order.value = null
  } finally {
    loading.value = false
  }
}

/* ========== 复制订单号 ========== */
const copyOrderNo = async () => {
  const text = order.value?.orderNo || (order.value?.id ? `#${order.value.id}` : '')
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('订单号已复制')
  } catch {
    ElMessage.warning('复制失败，请手动选择文本复制')
  }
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

onMounted(load)
</script>

<template>
  <div class="order-detail">
    <div class="page-head">
      <div class="page-head__main">
        <div class="page-head__title">订单详情</div>
        <div class="page-head__desc">
          订单号：{{ order?.orderNo || (order?.id ? `#${order.id}` : '-') }}
        </div>
      </div>
      <div class="page-head__actions">
        <el-button :icon="ArrowLeft" @click="router.push('/merchant/orders')">
          返回列表
        </el-button>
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
        <!-- ============ 主栏：状态 / 商品 / 金额 ============ -->
        <div class="detail-main">
          <section class="panel status-panel">
            <div class="status-head">
              <div>
                <div class="status-line">
                  <el-tag :type="statusTagType(order.status)" size="large" effect="dark">
                    {{ order.status }}
                  </el-tag>
                  <span class="status-hint">{{ STATUS_HINT[order.status] || '订单状态待更新' }}</span>
                </div>
                <div class="status-sub">
                  下单于 {{ formatTime(order.createdAt) }}
                  <span v-if="order.updatedAt"> · 最近更新 {{ formatTime(order.updatedAt) }}</span>
                </div>
              </div>
              <div class="status-amount">
                <span class="amount-label">实付金额</span>
                <span class="amount-value">¥{{ money(payableAmount) }}</span>
              </div>
            </div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">商品信息</h3>
              <span class="panel-extra">{{ items.length }} 种 / 共 {{ goodsCount }} 件</span>
            </div>

            <div class="goods-list">
              <div v-for="(item, idx) in items" :key="idx" class="goods-item">
                <el-image
                  v-if="item.image"
                  :src="item.image"
                  :preview-src-list="[item.image]"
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
                  </div>
                </div>

                <div class="goods-price">
                  <span class="goods-unit">¥{{ money(item.price) }} × {{ item.quantity ?? 1 }}</span>
                  <span class="goods-subtotal">¥{{ money(Number(item.price || 0) * Number(item.quantity || 0)) }}</span>
                </div>
              </div>
            </div>

            <div v-if="order.remark" class="remark-box">
              <span class="remark-label">买家备注</span>
              <span class="remark-text">{{ order.remark }}</span>
            </div>

            <div class="amount-box">
              <div class="amount-row">
                <span>商品总额</span>
                <span>¥{{ money(goodsAmount) }}</span>
              </div>
              <div class="amount-row">
                <span>运费</span>
                <span>免运费</span>
              </div>
              <div v-if="discountAmount > 0" class="amount-row amount-row--discount">
                <span>优惠抵扣</span>
                <span>-¥{{ money(discountAmount) }}</span>
              </div>
              <div class="amount-row amount-row--total">
                <span>实付金额</span>
                <span>¥{{ money(payableAmount) }}</span>
              </div>
            </div>
          </section>

          <section v-if="invoiceVisible" class="panel">
            <div class="panel-head">
              <h3 class="panel-title">发票信息</h3>
              <span class="panel-extra">{{ order.invoiceType === 'company' ? '单位发票' : '个人发票' }}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">发票抬头</span>
              <span class="detail-value">{{ order.invoiceTitle || '-' }}</span>
            </div>
            <div v-if="order.invoiceTaxNo" class="detail-row">
              <span class="detail-label">纳税人识别号</span>
              <span class="detail-value mono">{{ order.invoiceTaxNo }}</span>
            </div>
            <div v-if="order.invoiceEmail" class="detail-row">
              <span class="detail-label">接收邮箱</span>
              <span class="detail-value">{{ order.invoiceEmail }}</span>
            </div>
          </section>
        </div>

        <!-- ============ 侧栏：配送 / 买家 / 订单 / 时间线 ============ -->
        <aside class="detail-side">
          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">{{ isPickup ? '自提门店' : '收货信息' }}</h3>
              <el-tag size="small" :type="isPickup ? 'warning' : 'info'" effect="plain">
                {{ isPickup ? '门店自取' : '快递配送' }}
              </el-tag>
            </div>

            <template v-if="isPickup">
              <div v-if="pickupStore.name" class="side-strong">{{ pickupStore.name }}</div>
              <div v-if="pickupStore.address" class="side-text">{{ pickupStore.address }}</div>
              <div v-else-if="!pickupStore.name" class="side-empty">该订单未记录自提门店</div>
            </template>
            <template v-else>
              <template v-if="order.address">
                <div class="side-person">
                  <span class="side-strong">{{ order.address.name }}</span>
                  <span class="side-phone">{{ order.address.phone }}</span>
                </div>
                <div class="side-text">{{ addressText(order.address) }}</div>
              </template>
              <div v-else class="side-empty">该订单未填写收货地址</div>
            </template>
          </section>

          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">买家信息</h3>
            </div>
            <div class="buyer-row">
              <el-avatar :size="38" :src="order.user?.avatar || undefined" class="buyer-avatar">
                {{ (buyerName || '买')[0] }}
              </el-avatar>
              <div class="buyer-main">
                <div class="side-strong">{{ buyerName || `买家 #${order.userId}` }}</div>
                <div class="side-text">
                  <span v-if="order.user?.username">@{{ order.user.username }}</span>
                  <span v-if="order.user?.phone" class="buyer-phone">{{ order.user.phone }}</span>
                </div>
              </div>
            </div>
            <div v-if="!buyerName && !order.user?.phone" class="side-empty">
              买家账号信息不可用
            </div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <h3 class="panel-title">订单信息</h3>
              <el-button link type="primary" :icon="CopyDocument" @click="copyOrderNo">
                复制单号
              </el-button>
            </div>
            <div class="detail-row">
              <span class="detail-label">订单号</span>
              <span class="detail-value mono">{{ order.orderNo || `#${order.id}` }}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">买家 ID</span>
              <span class="detail-value">{{ order.userId ?? '-' }}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">支付方式</span>
              <span class="detail-value">{{ PAYMENT_TEXT[order.paymentMethod] || order.paymentMethod || '未支付' }}</span>
            </div>
            <div v-if="order.paymentNo" class="detail-row">
              <span class="detail-label">支付单号</span>
              <span class="detail-value mono">{{ order.paymentNo }}</span>
            </div>
          </section>

          <section v-if="order.carrier || order.trackingNo || order.shippedAt" class="panel">
            <div class="panel-head">
              <h3 class="panel-title">物流信息</h3>
            </div>
            <div class="detail-row">
              <span class="detail-label">快递公司</span>
              <span class="detail-value">{{ order.carrier || '未填' }}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">运单号</span>
              <span class="detail-value mono">{{ order.trackingNo || '未填' }}</span>
            </div>
            <div v-if="order.shippedAt" class="detail-row">
              <span class="detail-label">发货时间</span>
              <span class="detail-value">{{ formatTime(order.shippedAt) }}</span>
            </div>
            <div v-if="order.receivedAt" class="detail-row">
              <span class="detail-label">确认收货</span>
              <span class="detail-value">{{ formatTime(order.receivedAt) }}</span>
            </div>
          </section>

          <section v-if="timeline.length" class="panel">
            <div class="panel-head">
              <h3 class="panel-title">订单进度</h3>
            </div>
            <ol class="tl-list">
              <li v-for="(node, idx) in timeline" :key="node.key" class="tl-item">
                <span class="tl-dot" :class="{ 'is-last': idx === timeline.length - 1 }"></span>
                <div class="tl-main">
                  <span class="tl-label">{{ node.label }}</span>
                  <span class="tl-time">{{ formatTime(node.time) }}</span>
                </div>
              </li>
            </ol>
          </section>

          <div v-if="order.status === '待发货'" class="side-action">
            <el-button type="primary" :icon="Van" class="ship-btn" @click="openShip">
              确认发货
            </el-button>
          </div>
        </aside>
      </template>

      <el-empty v-else-if="!loading" class="empty-wrap" description="订单不存在或已被删除" />
    </div>

    <!-- 发货弹窗：快递公司 + 运单号 -->
    <el-dialog v-model="shipVisible" width="440px" align-center destroy-on-close>
      <template #header>
        <div class="ship-head">订单发货</div>
      </template>
      <div class="ship-order">订单号：{{ order?.orderNo || '-' }}</div>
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

/* ===== 两栏：主栏放商品金额，侧栏放配送/买家/进度 ===== */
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
  padding: 20px;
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
  margin: 0;
  font-size: calc(14.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.panel-extra {
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--t-3);
}

/* ---------- 状态卡 ---------- */
.status-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}

.status-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.status-hint {
  font-size: calc(13px * var(--fs-scale));
  color: var(--t-2);
}

.status-sub {
  margin-top: 8px;
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--t-3);
  font-variant-numeric: tabular-nums;
}

.status-amount {
  text-align: right;
  flex-shrink: 0;
}

.amount-label {
  display: block;
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
}

.amount-value {
  font-size: calc(28px * var(--fs-scale));
  font-weight: 700;
  color: var(--c-danger);
  letter-spacing: -0.5px;
  font-variant-numeric: tabular-nums;
}

/* ---------- 商品清单 ---------- */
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
  border-radius: 10px;
  background: var(--bg-soft);
}

.goods-img {
  width: calc(58px * var(--fs-scale));
  height: calc(58px * var(--fs-scale));
  border-radius: 8px;
  border: 1px solid var(--line);
  flex-shrink: 0;
  cursor: zoom-in;
}

.goods-img--empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
  background: var(--surface);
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
  margin-top: 5px;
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

/* ---------- 买家备注 ---------- */
.remark-box {
  display: flex;
  gap: 10px;
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #fff8e8;
  border: 1px solid #f5e2b6;
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.6;
}

.remark-label {
  flex-shrink: 0;
  color: #9a6b16;
  font-weight: 600;
}

.remark-text {
  color: #7a5a17;
  word-break: break-all;
}

/* ---------- 金额明细 ---------- */
.amount-box {
  margin-top: 16px;
  padding-top: 4px;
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

.amount-row--discount {
  color: #2fa86a;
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
  font-size: calc(18px * var(--fs-scale));
  font-weight: 700;
}

/* ---------- 通用信息行 ---------- */
.detail-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 14px;
  padding: 9px 0;
  border-bottom: 1px solid var(--line-soft);
}

.detail-row:last-child {
  border-bottom: none;
}

.detail-label {
  color: var(--t-3);
  font-size: calc(13px * var(--fs-scale));
  flex-shrink: 0;
}

.detail-value {
  color: var(--t-1);
  font-size: calc(13px * var(--fs-scale));
  font-weight: 500;
  text-align: right;
  word-break: break-all;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: calc(12.5px * var(--fs-scale));
  letter-spacing: 0.2px;
}

/* ---------- 侧栏：配送 / 买家 ---------- */
.side-person {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 5px;
}

.side-strong {
  font-size: calc(14px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.side-phone {
  font-size: calc(13px * var(--fs-scale));
  color: var(--t-2);
  font-variant-numeric: tabular-nums;
}

.side-text {
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.65;
  color: var(--t-2);
  word-break: break-all;
}

.side-empty {
  font-size: calc(13px * var(--fs-scale));
  color: var(--t-3);
}

.buyer-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.buyer-avatar {
  flex-shrink: 0;
  background: var(--c-brand);
  color: #fff;
  font-size: calc(15px * var(--fs-scale));
}

.buyer-main {
  min-width: 0;
}

.buyer-phone {
  margin-left: 10px;
}

/* ---------- 订单进度 ---------- */
.tl-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.tl-item {
  position: relative;
  padding: 0 0 18px 22px;
}

.tl-item:last-child {
  padding-bottom: 0;
}

/* 竖线：连接各节点，最后一个节点不再往下画 */
.tl-item::before {
  content: '';
  position: absolute;
  left: 4px;
  top: 12px;
  bottom: 0;
  width: 1px;
  background: var(--line);
}

.tl-item:last-child::before {
  display: none;
}

.tl-dot {
  position: absolute;
  left: 0;
  top: 4px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--line);
}

.tl-dot.is-last {
  background: var(--c-brand);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
}

.tl-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.tl-label {
  font-size: calc(13px * var(--fs-scale));
  color: var(--t-1);
  font-weight: 500;
}

.tl-time {
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
  font-variant-numeric: tabular-nums;
}

.side-action {
  position: sticky;
  bottom: 16px;
}

.ship-btn {
  width: 100%;
}

.empty-wrap {
  grid-column: 1 / -1;
  padding: 60px 0;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

/* ===== 发货弹窗 ===== */
.ship-head {
  font-size: var(--app-fs-lg);
  font-weight: 600;
  color: #1f2937;
}

.ship-order {
  margin-bottom: 14px;
  padding: 8px 12px;
  border-radius: 8px;
  background: #f7f9fc;
  color: #6b7280;
  font-size: var(--app-fs-xs);
  font-variant-numeric: tabular-nums;
}

.ship-tip {
  padding: 9px 12px;
  border-radius: 8px;
  background: #f6f9ff;
  border: 1px solid #dbe8ff;
  color: #3b6ea5;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

@media (max-width: 1100px) {
  .detail-body {
    grid-template-columns: minmax(0, 1fr);
  }

  .side-action {
    position: static;
  }
}

@media (max-width: 768px) {
  .panel {
    padding: 16px;
  }

  .status-head {
    flex-direction: column;
    gap: 12px;
  }

  .status-amount {
    text-align: left;
  }
}
</style>
