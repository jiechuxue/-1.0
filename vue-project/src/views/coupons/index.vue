<!-- src/views/coupons/index.vue
     优惠券中心：我的券包（可用 / 已用 / 已过期 三个页签）+ 领券中心 + 兑换码。
     顶层页面、自带头部，不走 MainLayout。

     补的是后端早就做好、前端完全没接的一块：
     · GET  /coupons            可领取的券（游客也能看到有哪些券）
     · POST /coupons/:id/claim  领券
     · POST /coupons/redeem     兑换码兑换
     · GET  /coupons/mine       我的券包（counts 自带 usable/used/expired 三个计数）
     以前前端只在结算页取「可用券」，其余三个接口一个都没用。

     ⚠ **领券中心只列「还能领的券」**：登录后服务端按 perUserLimit 过滤掉已领满的券
       （见 coupons.service.ts 的 listAvailable），所以领完一张，它就从这里消失、
       出现在上方「我的券包」。这是刻意的，别改成「显示已领取但还能再点」。 -->
<script lang="ts" setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getMyCoupons,
  getAvailableCoupons,
  claimCoupon,
  redeemCoupon,
} from '@/api/coupon'
import { getUserId } from '@/utils/auth'
import { formatDate } from '@/utils/format'

const TABS = [
  { key: 'usable', label: '可用' },
  { key: 'used', label: '已用' },
  { key: 'expired', label: '已过期' },
]

const activeTab = ref('usable')
const myList = ref<any[]>([])
const counts = ref<{ usable: number; used: number; expired: number }>({
  usable: 0,
  used: 0,
  expired: 0,
})
const availableList = ref<any[]>([])
const loading = ref(false)
const availableLoading = ref(false)

/* ========== 兑换码 ========== */
const redeemCode = ref('')
const redeeming = ref(false)

/* ========== 领券 ========== */
const claimingId = ref<number | null>(null)

/** 券面额文案：满减是「减 X 元」，折扣是「X 折」 */
const valueText = (c: any) => {
  const v = Number(c?.value)
  if (!Number.isFinite(v)) return ''
  return c.type === 'percent' ? `${v} 折` : `减 ￥${v.toFixed(2)}`
}

/** 门槛文案：0 表示无门槛 */
const thresholdText = (c: any) => {
  const min = Number(c?.minAmount)
  if (!Number.isFinite(min) || min <= 0) return '无门槛'
  return `满 ￥${min.toFixed(2)} 可用`
}

const scopeText = (c: any) =>
  c.scope === 'category' ? `限 ${c.category || '指定类目'}` : '全场通用'

/** 我的券：后端返回的字段已足够展示 */
const myCoupons = computed(() => {
  return myList.value.filter((c) => c.status === activeTab.value)
})

const loadMine = async () => {
  loading.value = true
  try {
    const res: any = await getMyCoupons()
    myList.value = Array.isArray(res.data?.list) ? res.data.list : []
    const c = res.data?.counts
    counts.value = {
      usable: Number(c?.usable) || 0,
      used: Number(c?.used) || 0,
      expired: Number(c?.expired) || 0,
    }
  } catch {
    myList.value = []
  } finally {
    loading.value = false
  }
}

const loadAvailable = async () => {
  availableLoading.value = true
  try {
    const res: any = await getAvailableCoupons()
    availableList.value = Array.isArray(res.data?.list) ? res.data.list : []
  } catch {
    availableList.value = []
  } finally {
    availableLoading.value = false
  }
}

const onClaim = async (coupon: any) => {
  if (!getUserId()) {
    ElMessage.warning('请先登录后再领券')
    return
  }
  if (coupon.soldOut) {
    ElMessage.info('该券已被领完')
    return
  }
  claimingId.value = coupon.id
  try {
    const res: any = await claimCoupon(coupon.id)
    // 领完就从领券中心消失（服务端已过滤），补一句说明，免得用户以为券没了
    ElMessage.success(`${res?.message || '领取成功'}，已放进上方券包`)
    await Promise.all([loadMine(), loadAvailable()])
  } catch {
    // 业务错误由请求拦截器统一提示（例如「每人最多领取 1 张」）
  } finally {
    claimingId.value = null
  }
}

const onRedeem = async () => {
  const code = redeemCode.value.trim()
  if (!code) {
    ElMessage.warning('请输入兑换码')
    return
  }
  redeeming.value = true
  try {
    const res: any = await redeemCoupon(code)
    ElMessage.success(res?.message || '兑换成功')
    redeemCode.value = ''
    await Promise.all([loadMine(), loadAvailable()])
  } catch {
    // 错误由拦截器提示
  } finally {
    redeeming.value = false
  }
}

onMounted(async () => {
  if (!getUserId()) {
    ElMessage.warning('请先登录')
    return
  }
  await Promise.all([loadMine(), loadAvailable()])
})
</script>

<template>
  <div class="cp-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">优惠券</h1>
        <p class="page-sub">
          可用 {{ counts.usable }} 张 · 已用 {{ counts.used }} 张 · 已过期 {{ counts.expired }} 张
        </p>
      </div>
      <div class="head-actions">
        <button class="refresh-btn" :disabled="loading" @click="loadMine">
          {{ loading ? '加载中...' : '刷新' }}
        </button>
        <button class="refresh-btn" @click="$router.push('/Main/home')">返回首页</button>
      </div>
    </header>

    <!-- 兑换码 -->
    <section class="redeem-box">
      <div class="redeem-text">
        <b>兑换码</b>
        <span>输入兑换码即可领取对应优惠券</span>
      </div>
      <div class="redeem-input">
        <el-input
          v-model="redeemCode"
          placeholder="请输入兑换码"
          maxlength="30"
          clearable
          @keyup.enter="onRedeem"
        />
        <el-button type="primary" :loading="redeeming" @click="onRedeem">立即兑换</el-button>
      </div>
    </section>

    <!-- 我的券包 -->
    <div class="tabs">
      <button
        v-for="tab in TABS"
        :key="tab.key"
        type="button"
        class="tab-item"
        :class="{ active: activeTab === tab.key }"
        @click="activeTab = tab.key"
      >
        {{ tab.label }}
        <span class="tab-count">{{ counts[tab.key as 'usable' | 'used' | 'expired'] }}</span>
      </button>
    </div>

    <div v-if="loading" class="skeleton-wrap">
      <el-skeleton v-for="i in 2" :key="i" :rows="2" animated />
    </div>

    <div v-else-if="!myCoupons.length" class="empty">
      <p class="empty-title">
        {{ activeTab === 'usable' ? '暂无可用优惠券' : `暂无${activeTab === 'used' ? '已使用' : '已过期'}的券` }}
      </p>
      <p class="empty-sub">可以到下方「领券中心」看看有哪些券可以领</p>
    </div>

    <div v-else class="cp-list">
      <article v-for="c in myCoupons" :key="c.id" class="cp-card" :class="`is-${c.status}`">
        <div class="cp-left">
          <span class="cp-value">{{ valueText(c) }}</span>
          <span class="cp-threshold">{{ thresholdText(c) }}</span>
        </div>
        <div class="cp-main">
          <p class="cp-title">{{ c.title }}</p>
          <p class="cp-meta">{{ scopeText(c) }}</p>
          <p v-if="c.endAt" class="cp-meta">有效期至 {{ formatDate(c.endAt) }}</p>
        </div>
        <div class="cp-right">
          <span class="cp-tag">{{ c.status === 'usable' ? '可使用' : c.status === 'used' ? '已使用' : '已过期' }}</span>
        </div>
      </article>
    </div>

    <!-- 领券中心 -->
    <section class="claim-sec">
      <h2 class="sec-title">领券中心</h2>
      <p class="sec-sub">平台与商家在发放的优惠券，先到先得</p>

      <div v-if="availableLoading" class="skeleton-wrap">
        <el-skeleton v-for="i in 2" :key="i" :rows="2" animated />
      </div>

      <div v-else-if="!availableList.length" class="empty small">
        <p class="empty-title">暂无可领取的优惠券</p>
        <p class="empty-sub">已领的券在「我的券包」里，领完的券会从这里移走</p>
      </div>

      <div v-else class="cp-list">
        <article v-for="c in availableList" :key="c.id" class="cp-card is-claim">
          <div class="cp-left">
            <span class="cp-value">{{ valueText(c) }}</span>
            <span class="cp-threshold">{{ thresholdText(c) }}</span>
          </div>
          <div class="cp-main">
            <p class="cp-title">{{ c.title }}</p>
            <p class="cp-meta">{{ scopeText(c) }}</p>
            <p v-if="c.endAt" class="cp-meta">有效期至 {{ formatDate(c.endAt) }}</p>
            <p v-if="c.remark" class="cp-meta">{{ c.remark }}</p>
          </div>
          <div class="cp-right">
            <button
              class="btn claim-btn"
              :disabled="c.soldOut || claimingId === c.id"
              @click="onClaim(c)"
            >
              {{ c.soldOut ? '已领完' : claimingId === c.id ? '领取中' : '立即领取' }}
            </button>
            <span v-if="c.totalCount > 0" class="cp-remain">
              剩 {{ c.remaining ?? 0 }} / {{ c.totalCount }}
            </span>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.cp-page {
  min-height: 100vh;
  padding: 28px 24px 60px;
  background: var(--bg-page);
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  max-width: 960px;
  margin: 0 auto 18px;
}

.page-title {
  margin: 0;
  font-size: 24px;
  color: var(--text-1);
}

.page-sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--text-3);
}

.head-actions {
  display: flex;
  gap: 8px;
}

.refresh-btn {
  padding: 7px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  color: var(--text-2);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
}

.refresh-btn:hover:not(:disabled) {
  border-color: var(--brand);
  color: var(--brand);
}

.refresh-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* ===== 兑换码 ===== */
.redeem-box {
  max-width: 960px;
  margin: 0 auto 20px;
  padding: 16px 18px;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
}

.redeem-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.redeem-text b {
  font-size: 15px;
  color: var(--text-1);
}

.redeem-text span {
  font-size: 12px;
  color: var(--text-3);
}

.redeem-input {
  display: flex;
  gap: 10px;
  flex: 1;
  min-width: 260px;
}

/* ===== 页签 ===== */
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-width: 960px;
  margin: 0 auto 16px;
}

.tab-item {
  padding: 6px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  color: var(--text-2);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
}

.tab-item.active {
  color: #fff;
  background: var(--brand);
  border-color: var(--brand);
  font-weight: 600;
}

.tab-count {
  margin-left: 4px;
  font-size: 12px;
  opacity: 0.85;
}

.skeleton-wrap {
  max-width: 960px;
  margin: 0 auto 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.empty {
  max-width: 960px;
  margin: 0 auto;
  padding: 46px 20px;
  text-align: center;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
}

.empty.small {
  padding: 30px 20px;
}

.empty-title {
  margin: 0 0 6px;
  font-size: 15px;
  color: var(--text-1);
}

.empty-sub {
  margin: 0;
  font-size: 13px;
  color: var(--text-3);
}

/* ===== 券卡片 ===== */
.cp-list {
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cp-card {
  display: flex;
  align-items: center;
  gap: 18px;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 16px 18px;
  border-left: 4px solid var(--brand);
}

.cp-card.is-used,
.cp-card.is-expired {
  border-left-color: var(--border);
  opacity: 0.72;
}

.cp-left {
  flex: none;
  width: 118px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  border-right: 1px dashed var(--border);
  padding-right: 16px;
}

.cp-value {
  font-size: 22px;
  font-weight: 700;
  color: var(--price, #e5534b);
}

.cp-threshold {
  font-size: 12px;
  color: var(--text-3);
}

.cp-main {
  flex: 1;
  min-width: 0;
}

.cp-title {
  margin: 0 0 4px;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
}

.cp-meta {
  margin: 0 0 2px;
  font-size: 12px;
  color: var(--text-3);
}

.cp-right {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.cp-tag {
  padding: 3px 12px;
  border-radius: var(--radius-pill);
  background: rgba(37, 99, 235, 0.1);
  color: var(--brand);
  font-size: 12px;
  font-weight: 600;
}

.is-used .cp-tag,
.is-expired .cp-tag {
  background: rgba(148, 163, 184, 0.18);
  color: var(--text-2);
}

.claim-btn {
  padding: 6px 18px;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--brand);
  color: #fff;
  font-size: 13px;
  cursor: pointer;
  transition: opacity 0.2s;
}

.claim-btn:hover:not(:disabled) {
  opacity: 0.88;
}

.claim-btn:disabled {
  background: var(--border);
  color: var(--text-3);
  cursor: not-allowed;
}

.cp-remain {
  font-size: 11px;
  color: var(--text-3);
}

/* ===== 领券中心 ===== */
.claim-sec {
  max-width: 960px;
  margin: 34px auto 0;
}

.sec-title {
  margin: 0 0 4px;
  font-size: 18px;
  color: var(--text-1);
}

.sec-sub {
  margin: 0 0 14px;
  font-size: 13px;
  color: var(--text-3);
}

@media (max-width: 640px) {
  .cp-page {
    padding: 20px 14px 48px;
  }

  .cp-card {
    flex-wrap: wrap;
    gap: 12px;
  }

  .cp-left {
    width: auto;
    border-right: none;
    padding-right: 0;
    align-items: flex-start;
  }
}
</style>
