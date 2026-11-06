<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, Stopwatch, Sunrise, Trophy } from '@element-plus/icons-vue'
import carousel1 from '@/assets/images/carousel1.webp'
import carousel2 from '@/assets/images/carousel2.webp'
import carousel3 from '@/assets/images/carousel3.webp'
// 活动栏卡片的兜底图：商品没图时用它，别让卡片塌成一块空白
import iconImg from '@/assets/images/icon.jpg'
import { CATEGORIES } from '@/config/categories'
import ProductGrid from '@/components/ProductGrid.vue'
import { getHomeSettings } from '@/api/homeSettings'
import { getHotProducts } from '@/api/good'
import { isInStock, isOnShelf, useSearchStore } from '@/stores/search'

const router = useRouter()
const searchStore = useSearchStore()

// 管理端未配置轮播图时的兜底素材（首页运营可配置后，改用配置里启用的图）
const fallbackCarousel = [
  { image: carousel1, alt: '新品首发 限时特惠' },
  { image: carousel2, alt: '全场包邮 好物精选' },
  { image: carousel3, alt: '会员专享 首单立减' },
]

/* 轮播数据源来自管理端共享的 home-settings 配置：过滤启用的、按 sort 升序。
   配置为空（或没配图）时回退到上面 3 张本地素材，保证首页不空。 */
const carouselList = computed(() => {
  const rows = Array.isArray(homeSettings.value.carousel) ? homeSettings.value.carousel : []
  const active = rows
    .filter((c) => c && c.enabled !== false && c.image)
    .sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0))
    .map((c, i) => ({
      id: c.id ?? `cfg-${i}`,
      image: c.image,
      alt: c.alt || '',
      link: c.link || ''
    }))
  return active.length
    ? active
    : fallbackCarousel.map((c, i) => ({ id: i, image: c.image, alt: c.alt, link: '' }))
})

const goCarousel = (item) => {
  if (!item?.link) return
  if (/^https?:\/\//i.test(item.link)) window.open(item.link, '_blank', 'noopener')
  else router.push(item.link)
}

/* ===== 右侧活动栏 =====
   三张卡片的三行内容都有出处，算不出来时给「暂无」而不是编一个数字：
     热销榜   —— 后端按真实成交量（订单数量之和，排除已取消）算，显示榜首的已售件数与商品名
     新品首发 —— 从已加载的商品里按上架时间现算
     限时秒杀 —— 每秒刷新的真实倒计时，不是写死的文案 */
const hotList = ref([])
const createDefaultSettings = () => ({
  // hiddenProductIds：管理端逐行「隐藏」的商品，仍留在 productIds 里但不展示
  hot: { enabled: true, productIds: [], hiddenProductIds: [] },
  new: { enabled: true, productIds: [], hiddenProductIds: [], days: 7 },
  sale: { enabled: true, productIds: [], startTime: '10:00', endTime: '12:00' },
  carousel: [],
})
const homeSettings = ref(createDefaultSettings())

const selectedProducts = (productIds) =>
  (Array.isArray(productIds) ? productIds : [])
    .map((id) => searchStore.productList.find((product) => Number(product.id) === Number(id)))
    .filter((product) => product && isOnShelf(product) && isInStock(product))

/** 去掉管理端逐行隐藏的商品；productIds 本身仍保留，便于随时重新显示 */
const visibleProductIds = (config) => {
  const ids = Array.isArray(config.productIds) ? config.productIds : []
  const hidden = new Set(
    (Array.isArray(config.hiddenProductIds) ? config.hiddenProductIds : []).map(Number)
  )
  return ids.filter((id) => !hidden.has(Number(id)))
}

const hotProducts = computed(() => {
  const config = homeSettings.value.hot || {}
  if (!config.enabled) return []
  // 没配置商品 → 按真实销量自动展示；配置过但全被隐藏 → 就是空，不回落到自动榜单
  if (!(config.productIds || []).length) return hotList.value

  return selectedProducts(visibleProductIds(config)).map((product) => {
    const sales = hotList.value.find((item) => Number(item.id) === Number(product.id))
    return sales ? { ...product, sold: sales.sold } : product
  })
})
const hottest = computed(() => hotProducts.value[0] || null)

const newStats = computed(() => {
  const config = homeSettings.value.new || {}
  if (!config.enabled) return { count: 0, latest: null }
  if ((config.productIds || []).length) {
    const selected = selectedProducts(visibleProductIds(config))
    return { count: selected.length, latest: selected[0] || null }
  }

  const rows = (searchStore.productList || [])
    // 只算在架的：下架商品不算「上新」，否则最新上架会指到一个买不到的商品
    .filter(isOnShelf)
    .map((item) => ({ item, at: new Date(item?.shelfAt || item?.createdAt || 0).getTime() }))
    .filter((row) => Number.isFinite(row.at) && row.at > 0)
    .sort((a, b) => b.at - a.at)
  const days = Math.max(1, Number(config.days) || 7)
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000
  return {
    count: rows.filter((row) => row.at >= cutoff).length,
    latest: rows[0]?.item || null,
  }
})

/* 秒杀卡那张图取谁：商品表里没有折扣字段，凑不出「秒杀价」，
   所以不编价格，只挑一件**真在架、真有货、全场最便宜**的商品当门面（低价最贴秒杀气质）。
   挑不到就回落 null，卡片用兜底图。 */
const salePick = computed(() => {
  const config = homeSettings.value.sale || {}
  if (!config.enabled) return null
  const ids = config.productIds || []
  if (ids.length) return selectedProducts(ids)[0] || null

  const rows = (searchStore.productList || [])
    .filter((item) => isOnShelf(item) && isInStock(item))
    .map((item) => ({ item, price: Number(item?.price) }))
    .filter((row) => Number.isFinite(row.price))
    .sort((a, b) => a.price - b.price)
  return rows[0]?.item || null
})

const now = ref(Date.now())
let ticker = null

const fmtCountdown = (totalSeconds) => {
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':')
}

const saleState = computed(() => {
  const current = new Date(now.value)
  const start = new Date(current)
  const end = new Date(current)
  // 秒杀配置缺失（接口未回 / 加载中）时给默认时段，避免对 undefined 调 split 把整页渲染打崩
  const sale = homeSettings.value.sale || {}
  const [startHour = 10, startMinute = 0] = String(sale.startTime || '10:00').split(':').map(Number)
  const [endHour = 22, endMinute = 0] = String(sale.endTime || '22:00').split(':').map(Number)
  start.setHours(startHour, startMinute, 0, 0)
  end.setHours(endHour, endMinute, 0, 0)

  const running = current >= start && current < end
  // 时段外倒计时到今天的开抢时刻；已经过了今天的场次就顺延到明天同一时刻
  const target = running
    ? end
    : current < start
      ? start
      : new Date(start.getTime() + 86400000)
  const left = Math.max(0, Math.floor((target.getTime() - current.getTime()) / 1000))

  return { running, countdown: fmtCountdown(left) }
})

/* 三张卡片以**商品图**为主（图占满整张卡，文字只留一枚标题胶囊 + 一个关键数字），
   数字都算得出来，算不出来就给「暂无」而不是编一个：
     热销榜   —— 后端按真实成交量（订单数量之和，排除已取消）算，显示榜首的已售件数
     新品首发 —— 从已加载的商品里按上架时间现算
     限时秒杀 —— 每秒刷新的真实倒计时 */
const activityCards = computed(() => {
  const sale = saleState.value
  return [
    {
      key: 'hot',
      icon: Trophy,
      accent: 'promo',
      title: '热销榜',
      image: hottest.value?.image || iconImg,
      metric: hottest.value
        ? hottest.value.sold != null && Number.isFinite(Number(hottest.value.sold))
          ? `已售 ${hottest.value.sold} 件`
          : '精选商品'
        : '暂无成交',
      state: '',
      hint: hottest.value ? `查看榜首商品：${hottest.value.name}` : '暂无成交商品',
      to: hottest.value ? { name: 'detail', query: { id: hottest.value.id } } : null,
    },
    {
      key: 'new',
      icon: Sunrise,
      accent: 'brand',
      title: '新品首发',
      image: newStats.value.latest?.image || iconImg,
      metric: `近${Number(homeSettings.value.new?.days) || 7}天 ${newStats.value.count} 件`,
      state: '',
      hint: newStats.value.latest
        ? `查看最新上架：${newStats.value.latest.name}`
        : '暂无上架商品',
      to: newStats.value.latest
        ? { name: 'detail', query: { id: newStats.value.latest.id } }
        : null,
    },
    {
      key: 'sale',
      icon: Stopwatch,
      accent: 'warning',
      title: '限时秒杀',
      image: salePick.value?.image || iconImg,
      metric: sale.countdown,
      state: sale.running ? '进行中' : '待开抢',
      hint: sale.running ? '正在抢购，去秒杀会场看看' : '去秒杀会场看开抢时间',
      // 秒杀落地到独立会场页（views/seckill/index.vue）
      to: { name: 'Seckill' },
    },
  ].filter((card) => homeSettings.value[card.key]?.enabled)
})

const scrollToProducts = () => {
  const el = document.querySelector('.product-section')
  if (!el) return
  const top = el.getBoundingClientRect().top + window.scrollY - 16
  window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' })
}

const goCard = (card) => {
  if (card.to) router.push(card.to)
  else scrollToProducts()
}

const loadHot = async () => {
  try {
    const res = await getHotProducts(3)
    hotList.value = Array.isArray(res.data) ? res.data : []
  } catch {
    // 拉不到就老实显示「暂无成交」，既不编数据也不让首页报错
    hotList.value = []
  }
}

const loadHomeSettings = async () => {
  try {
    const response = await getHomeSettings()
    const saved = response.data?.settings
    if (saved) {
      homeSettings.value = { ...createDefaultSettings(), ...saved }
    }
  } catch {
    // 配置不可用时继续使用首页默认活动内容。
  }
}

const goCategory = (name) => {
  router.push({ name })
}

// 视口宽度：轮播高度需要跟随它重新计算
const viewportWidth = ref(window.innerWidth)
const syncViewport = () => {
  viewportWidth.value = window.innerWidth
}
onMounted(() => {
  window.addEventListener('resize', syncViewport, { passive: true })
  // 秒杀倒计时每秒走一格
  ticker = setInterval(() => {
    now.value = Date.now()
  }, 1000)
  loadHot()
  loadHomeSettings()
})
onUnmounted(() => {
  window.removeEventListener('resize', syncViewport)
  clearInterval(ticker)
})

// 轮播高度必须跟着「轮播列的实际宽度」走：
// 素材是 1560x760（≈2.05:1），容器比这个比例更“扁”时 object-fit: cover 会上下裁切，
// 更“瘦”时左右裁切 —— 两个方向裁多了都会切掉横幅上的文案和按钮。
// 所以这里按宽度反推高度，并留出最多 20% 的纵向裁切余量（与 1440 视口下的观感一致）。
const CARD_RATIO = 1560 / 760

// 从 CSS 变量读取，避免 --page-max / --page-pad 改动后这里的计算过期
const cssPx = (name, fallback) => {
  const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name))
  return Number.isFinite(value) ? value : fallback
}

// 与 CSS 中 .home-top 的三栏列宽保持一致
const SIDE_WIDTH = 220
const PROMO_WIDTH = 200
const GAP = 12

const carouselHeight = computed(() => {
  const vw = viewportWidth.value
  const container = Math.min(vw, cssPx('--page-max', 1440)) - cssPx('--page-pad', 24) * 2

  // 单列布局：轮播独占一行，完全按图片比例撑开，不裁左右
  if (vw <= 860) return Math.round(Math.max(container, 240) / CARD_RATIO)

  // 三栏布局；≤1180 时活动栏被隐藏，只剩分类栏 + 轮播两栏
  const sideWidth =
    vw <= 1180 ? SIDE_WIDTH + GAP : SIDE_WIDTH + PROMO_WIDTH + GAP * 2
  const columnWidth = container - sideWidth

  // 地板 380px 是原有的设计高度，正常情况下不要变
  return Math.round(Math.max(380, (columnWidth / CARD_RATIO) * 0.8))
})
</script>

<template>
  <div class="home-top" :style="{ '--hero-height': carouselHeight + 'px' }">
    <!-- 分类 -->
    <aside class="category-side">
      <h2 class="side-title">全部分类</h2>
      <button
        v-for="item in CATEGORIES"
        :key="item.name"
        type="button"
        class="side-item"
        @click="goCategory(item.name)"
      >
        <el-icon :size="15"><component :is="item.icon" /></el-icon>
        <span class="side-label">{{ item.label }}</span>
        <el-icon class="side-arrow" :size="12"><ArrowRight /></el-icon>
      </button>
    </aside>

    <!-- 轮播图 -->
    <div class="hero-carousel">
      <el-carousel :height="`${carouselHeight}px`" :interval="4000" arrow="hover">
        <el-carousel-item v-for="item in carouselList" :key="item.id">
          <div
            class="carousel-slide"
            :class="{ 'is-link': !!item.link }"
            @click="goCarousel(item)"
          >
            <img :src="item.image" :alt="item.alt" class="carousel-img" />
          </div>
        </el-carousel-item>
      </el-carousel>
    </div>

    <!-- 活动入口：每张卡是一张真实商品图铺满的门面，只压一枚标题胶囊 + 一个真实数字
         （热销榜读后端统计、新品按上架时间算、秒杀是真实倒计时） -->
    <aside v-if="activityCards.length" class="promo-side">
      <button
        v-for="card in activityCards"
        :key="card.key"
        type="button"
        class="promo-item"
        :class="`is-${card.accent}`"
        :title="card.hint"
        @click="goCard(card)"
      >
        <img
          class="promo-img"
          :src="card.image"
          :alt="card.title"
          loading="lazy"
          decoding="async"
        />
        <!-- 压暗层：下缘最重，保证白色数字在任何图片上都读得清 -->
        <span class="promo-scrim" aria-hidden="true"></span>
        <span class="promo-top">
          <span class="promo-tag">
            <el-icon :size="12"><component :is="card.icon" /></el-icon>
            <span class="promo-title">{{ card.title }}</span>
          </span>
          <el-icon class="promo-arrow" :size="12"><ArrowRight /></el-icon>
        </span>
        <span class="promo-foot">
          <strong class="promo-metric">{{ card.metric }}</strong>
          <small v-if="card.state" class="promo-state">{{ card.state }}</small>
        </span>
      </button>
    </aside>
  </div>

  <ProductGrid />
</template>

<style scoped>
.home-top {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr) 200px;
  gap: 12px;
  /* 高度由 JS 按轮播列宽度算出（见 script 里的 carouselHeight），
     三栏共用这一行高，分类栏与活动栏会跟着拉伸 */
  height: var(--hero-height, 380px);
  margin-bottom: 2px;
}

/* ===== 左侧分类 ===== */
.category-side {
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, rgba(255,255,255,0.96) 0%, rgba(241,245,249,0.92) 100%);
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 8px 0 10px;
  backdrop-filter: blur(10px);
}

html.dark .category-side {
  background: linear-gradient(180deg, rgb(17, 24, 39, 0.97) 0%, rgb(15, 23, 42, 0.93) 100%);
}

.side-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-1);
  padding: 10px 16px 12px;
  margin: 0 0 4px;
  border-bottom: 1px solid var(--border);
}

.side-item {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  padding: 0 16px;
  font-size: 13px;
  color: var(--text-2);
  text-align: left;
  border-left: 3px solid transparent;
  transition: background-color 0.2s ease, color 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
}

.side-item:hover {
  background: linear-gradient(90deg, rgba(37,99,235,0.08), rgba(37,99,235,0.02));
  color: var(--brand);
  border-left-color: var(--brand);
  transform: translateX(2px);
}

.side-label {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.side-arrow {
  opacity: 0;
  transition: opacity 0.2s ease;
}

.side-item:hover .side-arrow {
  opacity: 1;
}

/* ===== 轮播 ===== */
.hero-carousel {
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--bg-card);
  box-shadow: var(--shadow-card);
  border: 1px solid rgba(148, 163, 184, 0.18);
}

.carousel-slide {
  width: 100%;
  height: 100%;
}

.carousel-slide.is-link {
  cursor: pointer;
}

.carousel-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: saturate(1.08) contrast(1.02);
}

/* ===== 右侧活动入口 =====
   商品图铺满整张卡，文字只留两处：左上角标题胶囊、左下角关键数字。
   标题胶囊吃 --accent，三张卡各一个色相，扫一眼就能分开。 */
.promo-side {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.promo-item {
  position: relative;
  flex: 1;
  display: block;
  padding: 0;
  overflow: hidden;
  text-align: left;
  cursor: pointer;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  border: 1px solid rgba(148, 163, 184, 0.18);
  /* 图片加载前 / 加载失败时的底：不能是白板，否则卡片像塌了 */
  background: linear-gradient(135deg, #eef2f7, #dfe6ee);
  transition: transform 0.25s ease, box-shadow 0.25s ease, border-color 0.2s ease;
}

html.dark .promo-item {
  background: linear-gradient(135deg, #1f2937, #111827);
}

.promo-item.is-promo {
  --accent: var(--promo);
  --accent-line: rgba(229, 57, 53, 0.45);
}

.promo-item.is-brand {
  --accent: var(--brand);
  --accent-line: rgba(37, 99, 235, 0.45);
}

.promo-item.is-warning {
  --accent: var(--warning);
  --accent-line: rgba(245, 158, 11, 0.5);
}

.promo-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.5s ease;
}

/* 下缘最重：白色数字压在任意图片上都读得清 */
.promo-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(4, 10, 25, 0.6) 0%,
    rgba(4, 10, 25, 0.12) 44%,
    rgba(4, 10, 25, 0.78) 100%
  );
}

.promo-top,
.promo-foot {
  position: absolute;
  left: 9px;
  right: 9px;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.promo-top {
  top: 8px;
}

.promo-foot {
  bottom: 8px;
  justify-content: space-between;
}

.promo-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 3px 8px;
  border-radius: var(--radius-pill);
  background: var(--accent);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.3px;
  box-shadow: 0 2px 8px rgba(4, 10, 25, 0.28);
}

.promo-title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.promo-arrow {
  flex: none;
  margin-left: auto;
  color: #fff;
  opacity: 0;
  transform: translateX(-3px);
  transition: opacity 0.2s ease, transform 0.2s ease;
}

/* 等宽数字：倒计时每秒跳动也不会让宽度抖起来 */
.promo-metric {
  font-size: 15px;
  font-weight: 800;
  line-height: 1.1;
  color: #fff;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.3px;
  text-shadow: 0 1px 6px rgba(4, 10, 25, 0.55);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.promo-state {
  flex: none;
  padding: 2px 7px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.92);
  color: #1f2937;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.2px;
}

html.dark .promo-state {
  background: rgba(31, 41, 55, 0.92);
  color: var(--text-1);
}

.promo-item:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-hover);
  border-color: var(--accent-line);
}

.promo-item:hover .promo-img {
  transform: scale(1.06);
}

.promo-item:hover .promo-arrow {
  opacity: 1;
  transform: translateX(0);
}

.promo-item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* ===== 响应式 ===== */
@media (max-width: 1180px) {
  .home-top {
    grid-template-columns: 200px minmax(0, 1fr);
  }

  .promo-side {
    display: none;
  }
}

@media (max-width: 860px) {
  .home-top {
    grid-template-columns: minmax(0, 1fr);
    height: auto;
  }

  /* 窄屏下使用固定行高，让全部分类完整展开 */
  .side-item {
    flex: 0 0 34px;
  }
}
</style>
