<!-- src/views/payment/index.vue
     支付页：确认订单页点「支付订单」下单成功后落在这一页收银。
     展示待支付订单的商品、合计金额与支付方式，确认后把每笔订单从「待付款」推进到「待发货」。 -->
<script lang="ts" setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { getOrderInfo, updateOrderInfo, updateOrderStatus } from '@/api/order'
import { getUserId } from '@/utils/auth'
import { formatDateTime } from '@/utils/format'

const route = useRoute()
const router = useRouter()

const userId = getUserId()

const PAY_METHODS = [
  { value: 'wechat', label: '微信支付' },
  { value: 'alipay', label: '支付宝' },
  { value: 'card', label: '银行卡' },
]

const loading = ref(false)
const orders = ref<any[]>([])
const payMethod = ref('wechat')
const paying = ref(false)

const orderIds = computed(() => {
  const raw = String(route.query.ids || '')
  if (!raw) return []
  return raw
    .split(',')
    .map((s) => Number(s))
    .filter((n) => Number.isInteger(n) && n > 0)
})

/** 只展示仍需付款的订单（状态「待付款」），已在走廊中付款 / 支付过的自动滤掉 */
const pendingOrders = computed(() => orders.value.filter((o) => o.status === '待付款'))
const totalAmount = computed(() =>
  pendingOrders.value.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0)
)

const loadOrders = async () => {
  if (!orderIds.value.length) return
  loading.value = true
  try {
    const rows = await Promise.all(
      orderIds.value.map((id) => getOrderInfo(id).then((r) => r?.data).catch(() => null))
    )
    orders.value = rows.filter(Boolean)
  } finally {
    loading.value = false
  }
}

/**
 * 确认支付：逐笔把「待付款 → 待发货」，并回写支付方式。
 * 串行处理：任一笔失败要能单独提示，失败的订单留在待付款里下次再付。
 */
const confirmPay = async () => {
  if (paying.value) return
  if (!pendingOrders.value.length) {
    ElMessage.warning('没有待支付的订单')
    return
  }

  paying.value = true
  let ok = 0
  const failed: string[] = []
  for (const o of pendingOrders.value) {
    try {
      await updateOrderInfo(o.id, { paymentMethod: payMethod.value })
      await updateOrderStatus(o.id, '待发货')
      ok += 1
    } catch (err: any) {
      failed.push(o.orderNo || `#${o.id}`)
    }
  }
  paying.value = false

  if (ok > 0) {
    ElMessage.success(`支付成功 ${ok} 笔订单`)
    router.replace({ path: '/order', query: { status: 'shipped' } })
    return
  }
  ElMessage.error(
    failed.length ? `支付失败：${failed.join('、')}` : '支付失败，请稍后重试'
  )
}

const goBackToList = () => router.replace({ path: '/order', query: { status: 'unpaid' } })

onMounted(async () => {
  if (!userId) {
    ElMessage.warning('请先登录')
    router.replace({ path: '/login', query: { redirect: route.fullPath } })
    return
  }
  if (!orderIds.value.length) {
    ElMessage.warning('缺少待支付订单')
    return
  }
  await loadOrders()
})
</script>

<template>
  <div class="pay-page">
    <div class="pay-card">
      <header class="pay-head">
        <h1>收银台</h1>
        <p>确认支付信息后完成付款</p>
      </header>

      <el-skeleton v-if="loading" :rows="4" animated />

      <template v-else>
        <!-- 待支付订单清单 -->
        <section v-if="pendingOrders.length" class="pay-orders">
          <div v-for="o in pendingOrders" :key="o.id" class="pay-order">
            <div class="po-main">
              <span class="po-name">{{ o.productName || '商品' }}</span>
              <span v-if="o.specName" class="po-spec">{{ o.specName }}</span>
              <span class="po-no">订单号：{{ o.orderNo }}</span>
            </div>
            <div class="po-amount">
              <span>×{{ o.quantity }}</span>
              <strong>￥{{ (Number(o.totalAmount) || 0).toFixed(2) }}</strong>
            </div>
          </div>
        </section>

        <section v-else-if="orderIds.length" class="pay-empty">
          <p>{{ orders.length ? '订单已支付，无需重复付款' : '没有找到待支付订单' }}</p>
          <button class="btn ghost" @click="goBackToList">返回我的订单</button>
        </section>

        <!-- 支付方式 -->
        <section v-if="pendingOrders.length" class="pay-methods">
          <h2>支付方式</h2>
          <div class="method-list">
            <button
              v-for="m in PAY_METHODS"
              :key="m.value"
              type="button"
              class="method-item"
              :class="{ active: payMethod === m.value }"
              @click="payMethod = m.value"
            >
              <span class="check">{{ payMethod === m.value ? '✓' : '' }}</span>
              <span class="label">{{ m.label }}</span>
            </button>
          </div>
        </section>

        <!-- 合计 + 确认 -->
        <footer v-if="pendingOrders.length" class="pay-foot">
          <div class="pay-total">
            应付金额
            <strong>￥{{ totalAmount.toFixed(2) }}</strong>
          </div>
          <button class="btn primary pay-now" :disabled="paying" @click="confirmPay">
            {{ paying ? '支付中...' : '确认支付' }}
          </button>
          <button class="btn ghost" :disabled="paying" @click="goBackToList">稍后支付</button>
        </footer>
      </template>
    </div>
  </div>
</template>

<style scoped>
.pay-page {
  min-height: calc(100vh - 72px);
  padding: 32px 16px 64px;
  background: var(--bg-page);
}

.pay-card {
  width: 100%;
  max-width: 620px;
  margin: 0 auto;
  padding: 24px 26px 28px;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.pay-head {
  padding-bottom: 16px;
  margin-bottom: 18px;
  border-bottom: 1px solid #f2f3f5;
}

.pay-head h1 {
  font-size: 22px;
  font-weight: 700;
  color: var(--text-1);
}

.pay-head p {
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-3);
}

.pay-orders {
  display: grid;
  gap: 10px;
  margin-bottom: 20px;
}

.pay-order {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 14px;
  border-radius: var(--radius);
  background: var(--bg-card-strong);
}

.po-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.po-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.po-spec {
  font-size: 12px;
  color: var(--brand);
}

.po-no {
  font-size: 12px;
  color: var(--text-3);
}

.po-amount {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
  flex-shrink: 0;
}

.po-amount span {
  font-size: 12px;
  color: var(--text-3);
}

.po-amount strong {
  font-size: 16px;
  font-weight: 700;
  color: var(--price);
}

.pay-empty {
  text-align: center;
  padding: 48px 0;
  color: var(--text-3);
}

.pay-empty p {
  margin-bottom: 16px;
  font-size: 15px;
}

.pay-methods {
  margin-bottom: 20px;
}

.pay-methods h2 {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-1);
  margin-bottom: 12px;
}

.method-list {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.method-item {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 12px 8px;
  border: 1.5px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card-strong);
  font-size: 14px;
  color: var(--text-2);
  cursor: pointer;
  transition: border-color 0.2s, color 0.2s, background 0.2s;
}

.method-item:hover {
  border-color: #b9d4ff;
}

.method-item.active {
  border-color: var(--brand);
  background: var(--brand-soft);
  color: var(--brand);
  font-weight: 600;
}

.method-item .check {
  position: absolute;
  top: -1px;
  right: -1px;
  width: 20px;
  height: 20px;
  border-radius: 0 var(--radius) 0 var(--radius);
  background: var(--brand);
  color: #fff;
  font-size: 12px;
  display: grid;
  place-items: center;
}

.pay-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-top: 16px;
  border-top: 1px dashed var(--border);
}

.pay-total {
  flex: 1;
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 14px;
  color: var(--text-2);
}

.pay-total strong {
  font-size: 24px;
  font-weight: 800;
  color: var(--price);
}

.pay-now {
  padding: 12px 34px;
  font-size: 15px;
}

.btn {
  padding: 10px 24px;
  border-radius: var(--radius-pill);
  font-size: 14px;
  font-weight: 500;
  border: 1.5px solid var(--border-strong);
  background: var(--bg-card-strong);
  color: var(--text-2);
  transition: all 0.2s;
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
  border: none;
  background: linear-gradient(135deg, #4090ff, #1677ff);
  color: #fff;
  box-shadow: 0 2px 8px rgba(22, 119, 255, 0.25);
}

.btn.primary:hover:not(:disabled) {
  opacity: 0.9;
  color: #fff;
}
</style>