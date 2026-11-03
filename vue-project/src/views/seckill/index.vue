<!-- src/views/seckill/index.vue
     限时秒杀页：首页活动栏「限时秒杀」卡片的落地页。
     顶部一个随秒杀时段每秒刷新的倒计时英雄区，下面放本次秒杀的商品（沿用首页的
     「秒杀价」口径：不编价格，挑真在架、真有货、全场最便宜的商品当秒杀门面）。 -->
<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, Stopwatch } from '@element-plus/icons-vue'
import ProductCard from '@/components/ProductCard.vue'
import { getHomeSettings } from '@/api/homeSettings'
import { isInStock, isOnShelf, useSearchStore } from '@/stores/search'

const router = useRouter()

const searchStore = useSearchStore()
const createDefaultSettings = () => ({
  sale: { enabled: true, productIds: [], startTime: '10:00', endTime: '12:00' },
})

/**
 * 把后端配置并进默认值。
 *
 * 原来这里是 `homeSettings.value = res.data.settings`（整对象替换），
 * 只要返回体里没有 `sale`（例如运营只配了轮播 / 热销），下面 saleState 的
 * `sale.startTime.split(':')` 立刻抛 TypeError，整页白屏。
 * 配置是运营可改的自由结构，不能假设字段齐全 —— 与首页 home.vue 的合并口径保持一致。
 */
const normalizeSettings = (saved) => {
  const defaults = createDefaultSettings()
  const sale = { ...defaults.sale, ...(saved?.sale || {}) }
  return {
    ...defaults,
    ...(saved || {}),
    sale: {
      ...sale,
      startTime: String(sale.startTime || defaults.sale.startTime),
      endTime: String(sale.endTime || defaults.sale.endTime),
      productIds: Array.isArray(sale.productIds) ? sale.productIds : [],
    },
  }
}

/** 解析 'HH:mm'；脏数据（'abc' / '25:99'）回落到默认时段，别让倒计时变成 NaN:NaN:NaN */
const parseClock = (text, fallback) => {
  const [h, m] = String(text || '').split(':').map(Number)
  const hour = Number.isFinite(h) && h >= 0 && h <= 23 ? h : fallback[0]
  const minute = Number.isFinite(m) && m >= 0 && m <= 59 ? m : fallback[1]
  return [hour, minute]
}

const homeSettings = ref(createDefaultSettings())
const now = ref(Date.now())
let ticker = null

const fmtCountdown = (totalSeconds) => {
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':')
}

/* 秒杀时段状态：进行中 / 待开抢（倒计时到开抢时刻，今天过了就顺延到明天）/ 已结束。
   结束到下一次开抢之间，只差一个 target 的计算，状态文案随 running 与目标关系给出。 */
const saleState = computed(() => {
  const current = new Date(now.value)
  const sale = homeSettings.value.sale || {}
  const [startHour, startMinute] = parseClock(sale.startTime, [10, 0])
  const [endHour, endMinute] = parseClock(sale.endTime, [12, 0])
  const start = new Date(current)
  start.setHours(startHour, startMinute, 0, 0)
  const end = new Date(current)
  end.setHours(endHour, endMinute, 0, 0)

  const running = current >= start && current < end
  const target = running
    ? end
    : current < start
      ? start
      : new Date(start.getTime() + 86400000)
  const left = Math.max(0, Math.floor((target.getTime() - current.getTime()) / 1000))

  let state = '已结束'
  if (running) state = '正在抢购'
  else if (current < start) state = '即将开抢'
  return { state, countdown: fmtCountdown(left) }
})

const selectedProducts = (productIds) =>
  (Array.isArray(productIds) ? productIds : [])
    .map((id) =>
      searchStore.productList.find((p) => Number(p.id) === Number(id))
    )
    .filter((p) => p && isOnShelf(p) && isInStock(p))

const saleProducts = computed(() => {
  const config = homeSettings.value.sale || {}
  if (!config.enabled) return []
  const ids = Array.isArray(config.productIds) ? config.productIds : []
  if (ids.length) return selectedProducts(ids)
  // 未配置秒杀选品时：取真在架、真有货、全场最便宜的一批做门面（不编秒杀价）
  return (searchStore.productList || [])
    .filter((p) => isOnShelf(p) && isInStock(p))
    .map((p) => ({ p, price: Number(p?.price) }))
    .filter((r) => Number.isFinite(r.price))
    .sort((a, b) => a.price - b.price)
    .slice(0, 12)
    .map((r) => r.p)
})

const goDetail = (item) => router.push({ name: 'detail', query: { id: item.id } })
const goBack = () => (window.history.length > 1 ? router.back() : router.push('/Main/home'))

onMounted(async () => {
  searchStore.fetchProducts()
  try {
    const res = await getHomeSettings()
    // 必须走 normalizeSettings：直接赋值的话，配置里缺 sale 就会让整页崩在渲染阶段
    if (res?.data?.settings) homeSettings.value = normalizeSettings(res.data.settings)
  } catch {
    // 配置拉不到就用默认时段，不影响页面展示
  }
  ticker = setInterval(() => (now.value = Date.now()), 1000)
})

onUnmounted(() => ticker && clearInterval(ticker))
</script>

<template>
  <div class="seckill-page">
    <!-- 顶部条：返回 + 页名 -->
    <header class="sk-head">
      <button type="button" class="back" aria-label="返回" @click="goBack">
        <el-icon :size="20"><ArrowLeft /></el-icon>
      </button>
      <h1>限时秒杀</h1>
      <span class="head-tag">今日特卖</span>
    </header>

    <!-- 倒计时英雄区 -->
    <section class="sk-hero" :class="{ running: saleState.state === '正在抢购' }">
      <div class="hero-copy">
        <div class="hero-title">
          <el-icon :size="22"><Stopwatch /></el-icon>
          <span>{{ saleState.state }}</span>
        </div>
        <p class="hero-sub">
          {{ saleState.state === '正在抢购' ? '手慢无，价商品先到先得' : '整点开抢，抢完即止' }}
        </p>
      </div>
      <div class="hero-countdown">
        <span class="cd-title">距{{ saleState.state === '正在抢购' ? '结束' : '开抢' }}</span>
        <div class="cd-boxes">
          <span class="cd-num">{{ saleState.countdown.slice(0, 2) }}</span>
          <i>:</i>
          <span class="cd-num">{{ saleState.countdown.slice(3, 5) }}</span>
          <i>:</i>
          <span class="cd-num">{{ saleState.countdown.slice(6, 8) }}</span>
        </div>
      </div>
    </section>

    <!-- 秒杀商品 -->
    <section class="sk-list">
      <header class="sk-list-head">
        <h2>秒杀商品</h2>
        <span v-if="saleProducts.length" class="sk-count">共 {{ saleProducts.length }} 件</span>
      </header>

      <div v-if="searchStore.loading && !searchStore.filteredList.length" class="grid">
        <div v-for="n in 8" :key="n" class="skeleton-card">
          <el-skeleton animated :rows="4" />
        </div>
      </div>

      <div v-else-if="saleProducts.length" class="grid">
        <ProductCard
          v-for="(item, index) in saleProducts"
          :key="item.id"
          :item="item"
          :eager="index < 8"
          @select="goDetail"
        />
      </div>

      <el-empty v-else description="暂无秒杀商品">
        <el-button type="primary" @click="router.push('/Main/home')">去逛逛</el-button>
      </el-empty>
    </section>
  </div>
</template>

<style scoped>
.seckill-page {
  min-height: 100vh;
  padding-bottom: 60px;
  background: var(--bg-page);
}

/* ===== 顶部条 ===== */
.sk-head {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 18px;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: saturate(180%) blur(10px);
  border-bottom: 1px solid var(--border-soft);
}

html.dark .sk-head {
  background: rgba(31, 41, 55, 0.92);
}

.back {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--bg-card-strong);
  color: var(--text-2);
  cursor: pointer;
  transition: color 0.2s, background 0.2s;
}

.back:hover {
  color: var(--brand);
  background: var(--brand-soft);
}

.sk-head h1 {
  font-size: 18px;
  font-weight: 700;
  color: var(--text-1);
}

.head-tag {
  margin-left: auto;
  padding: 3px 12px;
  border-radius: var(--radius-pill);
  background: linear-gradient(135deg, #ff4d4f, #ff7875);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}

/* ===== 倒计时英雄区 ===== */
.sk-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin: 18px 18px 0;
  padding: 22px 24px;
  border-radius: var(--radius-lg);
  background: linear-gradient(135deg, #ff512f, #dd2476);
  color: #fff;
  box-shadow: 0 8px 24px rgba(221, 36, 118, 0.28);
}

.sk-hero.running {
  background: linear-gradient(135deg, #ff416c, #ff4b2b);
}

.hero-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 20px;
  font-weight: 800;
}

.hero-sub {
  margin: 6px 0 0;
  font-size: 13px;
  opacity: 0.92;
}

.hero-countdown {
  flex: none;
}

.cd-title {
  display: block;
  text-align: center;
  font-size: 12px;
  opacity: 0.92;
  margin-bottom: 6px;
}

.cd-boxes {
  display: flex;
  align-items: center;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}

.cd-num {
  min-width: 46px;
  padding: 8px 6px;
  text-align: center;
  border-radius: var(--radius-sm);
  background: rgba(0, 0, 0, 0.32);
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 1px;
}

.cd-boxes i {
  font-style: normal;
  font-weight: 800;
}

/* ===== 秒杀商品 ===== */
.sk-list {
  max-width: 1240px;
  margin: 0 auto;
  padding: 26px 18px 0;
}

.sk-list-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 18px;
}

.sk-list-head h2 {
  font-size: 18px;
  font-weight: 700;
  color: var(--text-1);
}

.sk-count {
  font-size: 13px;
  color: var(--text-3);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 18px;
}

.skeleton-card {
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 12px;
}

@media (max-width: 560px) {
  .grid {
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 12px;
  }

  .sk-hero {
    padding: 18px;
  }

  .hero-title {
    font-size: 17px;
  }
}
</style>