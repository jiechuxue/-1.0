<!-- src/views/shop/index.vue
     商家店铺页：独立整页，顶部店铺资料 + 该商家在售商品网格。
     游客可看（路由公开，不要求登录）。入口：商品详情页「进入店铺」、聊天窗头部。 -->
<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, ChatDotRound, Star, Clock } from '@element-plus/icons-vue'
import { getMerchantInfo, getProductList, PRODUCT_PAGE_SIZE } from '@/api/good'
import ProductCard from '@/components/ProductCard.vue'
import { isLoggedIn, loginTarget } from '@/utils/auth'
import { getFollowStatus, followShop, unfollowShop } from '@/api/shopFollow'
import { toDisplayUrl } from '@/utils/image'

const route = useRoute()
const router = useRouter()

const merchantId = Number(route.query.id) || 0

const shop = ref(null)
const products = ref([])
const loading = ref(true)
const notFound = ref(false)

// 店铺资料 + 商品并行拉取；店铺接口 404 即视为「无此店铺」
const load = async () => {
  if (!merchantId) {
    notFound.value = true
    loading.value = false
    return
  }
  try {
    const [infoRes, listRes] = await Promise.all([
      getMerchantInfo(merchantId),
      // 全量拉取：写死 100 时，商品超过 100 件的店铺会被静默截断
      getProductList({ merchantId, status: 'on', pageSize: PRODUCT_PAGE_SIZE })
    ])
    const info = infoRes?.data
    if (!info) {
      notFound.value = true
    } else {
      shop.value = info
      products.value = Array.isArray(listRes?.data?.list) ? listRes.data.list : []
    }
  } catch (e) {
    notFound.value = true
  } finally {
    loading.value = false
  }
}
onMounted(async () => {
  await load()
  loadFollowStatus()
})

const goBack = () => router.back()

const goDetail = (item) => {
  router.push({ name: 'detail', query: { id: item.id } })
}

// 联系商家：与商品详情一致，统一跳消息中心，带上商家 id 与店名
const goChat = () => {
  if (!shop.value) return
  const name = shop.value.name || '商家'
  const chatPath = `/messages?merchant=${merchantId}&name=${encodeURIComponent(name)}`
  router.push(isLoggedIn() ? chatPath : loginTarget(chatPath))
}

const storeCount = computed(() => products.value.length)

/* ===== 关注店铺 =====
   后端 shop-follows 整类挂 JwtAuthGuard：未登录访问会 401，
   所以只在登录态才去拉状态（游客看到的是纯展示的店铺页）。 */
const followed = ref(false)
const followers = ref(0)
const followBusy = ref(false)

const loadFollowStatus = async () => {
  if (!isLoggedIn() || !merchantId) return
  try {
    const res = await getFollowStatus(merchantId)
    followed.value = !!res?.data?.followed
    followers.value = Number(res?.data?.followers) || 0
  } catch {
    // 拉不到就当作没关注，页面其余部分照常
  }
}

const toggleFollow = async () => {
  if (!isLoggedIn()) {
    ElMessage.warning('请先登录后再关注店铺')
    router.push(loginTarget(route.fullPath))
    return
  }
  if (followBusy.value) return
  followBusy.value = true
  try {
    const res = followed.value
      ? await unfollowShop(merchantId)
      : await followShop(merchantId)
    followed.value = !!res?.data?.followed
    followers.value = Number(res?.data?.followers) || followers.value
    ElMessage.success(res?.message || (followed.value ? '关注成功' : '已取消关注'))
  } catch {
    // 错误由拦截器提示
  } finally {
    followBusy.value = false
  }
}

// 左栏分类导航：按商品主分类分组（category 为 categories 首项，顺序按首次出现）
const activeCategory = ref('')
const categories = computed(() => {
  const seen = []
  const order = []
  for (const p of products.value) {
    const c = (p.category || '').trim()
    if (!c || seen.includes(c)) continue
    seen.push(c)
    order.push(c)
  }
  return order.map((c) => ({
    name: c,
    count: products.value.filter((p) => (p.category || '').trim() === c).length
  }))
})

const filteredProducts = computed(() => {
  if (!activeCategory.value) return products.value
  return products.value.filter((p) => (p.category || '').trim() === activeCategory.value)
})

/* ===== 排序（纯前端，与全站列表一致）=====
   默认 latest（上架时间倒序）：shelfAt 为最近一次上架时间，下架重上架会刷新；
   取不到时回退 createdAt。价格排序默认升序，再点切换降序。 */
const sortKey = ref('latest')
const priceAsc = ref(true)

const shelfTime = (item) => {
  const time = new Date(item?.shelfAt || item?.createdAt || 0).getTime()
  // 时间脏数据（NULL / 非法串）给 0 排到最后，不给 Infinity 顶到最前
  return Number.isFinite(time) ? time : 0
}

const sortedProducts = computed(() => {
  const rows = [...filteredProducts.value]
  if (sortKey.value === 'price') {
    const priceOf = (item) => {
      const value = Number(item?.price)
      return Number.isFinite(value) ? value : Infinity
    }
    const dir = priceAsc.value ? 1 : -1
    return rows.sort((a, b) => (priceOf(a) - priceOf(b)) * dir)
  }
  return rows.sort((a, b) => shelfTime(b) - shelfTime(a))
})

const setSortKey = (key) => {
  sortKey.value = key
}

/* 价格：未选中点击 → 选中并升序；已选中点击 → 原地切换升降序 */
const togglePriceOrder = () => {
  if (sortKey.value !== 'price') {
    sortKey.value = 'price'
    priceAsc.value = true
    return
  }
  priceAsc.value = !priceAsc.value
}

const selectCategory = (name) => {
  activeCategory.value = activeCategory.value === name ? '' : name
}
</script>

<template>
  <div class="shop-page">
    <div class="page-container">
      <!-- 加载中 -->
      <div v-if="loading" class="state-block">
        <p>店铺加载中…</p>
      </div>

      <!-- 无此店铺 / 非法 id -->
      <div v-else-if="notFound || !shop" class="state-block">
        <p class="state-title">店铺不存在</p>
        <button class="state-btn" @click="goBack">返回</button>
      </div>

      <template v-else>
        <!-- 返回 -->
        <button type="button" class="back" @click="goBack">
          <el-icon :size="16"><ArrowLeft /></el-icon>
          <span>返回</span>
        </button>

        <!-- 店铺头部 -->
        <header class="shop-head">
          <div class="avatar">
            <el-image v-if="shop.avatar" :src="toDisplayUrl(shop.avatar)" fit="cover" class="avatar-img" />
            <span v-else class="avatar-fallback">{{ (shop.name || '店')[0] }}</span>
          </div>
          <div class="meta">
            <h1 class="name">{{ shop.name }}</h1>
            <p v-if="shop.bio" class="bio">{{ shop.bio }}</p>
            <p v-if="shop.openTime && shop.closeTime" class="hours">
              <el-icon class="hours-ico" :size="13"><Clock /></el-icon>
              {{ shop.openTime }} - {{ shop.closeTime }}
            </p>
            <span class="count">共 {{ storeCount }} 件在售商品</span>
          </div>
          <div class="head-actions">
            <!-- 关注店铺：登录后才有意义，游客不显示这个按钮 -->
            <button
              v-if="isLoggedIn()"
              type="button"
              class="follow-btn"
              :class="{ 'is-on': followed }"
              :disabled="followBusy"
              @click="toggleFollow"
            >
              <el-icon :size="16"><Star /></el-icon>
              <span>{{ followed ? '已关注' : '关注' }}</span>
              <em v-if="followers">{{ followers }}</em>
            </button>
            <button type="button" class="chat" @click="goChat">
              <el-icon :size="18"><ChatDotRound /></el-icon>
              <span>联系商家</span>
            </button>
          </div>
        </header>

        <!-- 该商家在售商品：左侧分类导航 + 商品网格 -->
        <section class="goods" v-if="products.length">
          <aside class="cat-side">
            <div
              class="cat-item"
              :class="{ active: activeCategory === '' }"
              @click="selectCategory('')"
            >
              <span>全部</span>
              <em class="count">{{ products.length }}</em>
            </div>
            <div
              v-for="c in categories"
              :key="c.name"
              class="cat-item"
              :class="{ active: activeCategory === c.name }"
              @click="selectCategory(c.name)"
            >
              <span>{{ c.name }}</span>
              <em class="count">{{ c.count }}</em>
            </div>
          </aside>

          <div class="goods-main">
            <!-- 工具条：左侧当前结果件数，右侧排序（最新 / 价格升降序） -->
            <div v-if="filteredProducts.length" class="list-toolbar">
              <span class="result-count">共 {{ filteredProducts.length }} 件商品</span>
              <div class="sort-bar" role="group" aria-label="商品排序方式">
                <span class="sort-label">排序</span>
                <button
                  type="button"
                  class="chip sort-chip"
                  :class="{ 'is-on': sortKey === 'latest' }"
                  :aria-pressed="sortKey === 'latest'"
                  @click="setSortKey('latest')"
                >
                  最新
                </button>
                <button
                  type="button"
                  class="chip sort-chip"
                  :class="{ 'is-on': sortKey === 'price' }"
                  :aria-pressed="sortKey === 'price'"
                  :aria-label="
                    sortKey === 'price'
                      ? `价格${priceAsc ? '从低到高' : '从高到低'}，点击切换`
                      : '按价格排序，点击从低到高'
                  "
                  @click="togglePriceOrder"
                >
                  价格
                  <span v-if="sortKey === 'price'" class="sort-dir" aria-hidden="true">
                    {{ priceAsc ? '↑' : '↓' }}
                  </span>
                </button>
              </div>
            </div>

            <div v-if="filteredProducts.length" class="grid">
              <ProductCard v-for="p in sortedProducts" :key="p.id" :item="p" @select="goDetail" />
            </div>
            <div v-else class="state-block">
              <p class="state-title">该分类暂无商品</p>
            </div>
          </div>
        </section>
        <section class="goods" v-else>
          <div class="state-block">
            <p class="state-title">该商家暂未上架商品</p>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
/* 店铺头部右侧的操作区：关注 + 联系商家 */
.head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

.follow-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 8px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--text-2);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
}

.follow-btn:hover:not(:disabled) {
  border-color: #f59e0b;
  color: #f59e0b;
}

.follow-btn.is-on {
  border-color: #f59e0b;
  color: #f59e0b;
  background: rgba(245, 158, 11, 0.1);
}

.follow-btn em {
  font-style: normal;
  font-size: 12px;
  opacity: 0.8;
}

.follow-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.shop-page {
  min-height: 100vh;
  padding: 24px 0 48px;
  background: var(--bg-page);
  color: var(--text-1);
}

.back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  margin-bottom: 16px;
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  color: var(--text-2);
  font-size: 14px;
  cursor: pointer;
  transition: color 0.2s;
}

.back:hover {
  color: var(--brand);
}

.shop-head {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 20px;
  background: var(--bg-card-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.avatar {
  flex: none;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  overflow: hidden;
  display: grid;
  place-items: center;
  background: var(--brand-soft);
  border: 1px solid var(--border);
}

.avatar-img {
  width: 100%;
  height: 100%;
}

.avatar-fallback {
  font-size: 30px;
  font-weight: 700;
  color: var(--brand);
}

.meta {
  flex: 1;
  min-width: 0;
}

.name {
  font-size: 22px;
  font-weight: 700;
  margin: 0 0 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bio {
  margin: 0 0 6px;
  font-size: 14px;
  color: var(--text-2);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.count {
  font-size: 13px;
  color: var(--text-3);
}

.hours {
  margin: 0 0 6px;
  font-size: 13px;
  color: var(--text-2);
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.hours-ico {
  color: var(--brand);
}

.chat {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 18px;
  border: 1px solid var(--brand);
  border-radius: var(--radius-pill);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}

.chat:hover {
  background: var(--brand);
  color: #fff;
}

.goods {
  margin-top: 24px;
}

.cat-side {
  flex: none;
  width: 200px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--bg-card);
  padding: 8px;
  position: sticky;
  top: 16px;
  align-self: flex-start;
  max-height: calc(100vh - 32px);
  overflow-y: auto;
}

.cat-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--radius);
  font-size: 14px;
  color: var(--text-2);
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}

.cat-item span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cat-item .count {
  flex: none;
  font-style: normal;
  font-size: 12px;
  color: var(--text-3);
  background: var(--bg-page);
  border-radius: var(--radius-pill);
  padding: 1px 8px;
}

.cat-item:hover {
  color: var(--brand);
  background: var(--brand-soft);
}

.cat-item.active {
  color: var(--brand);
  background: var(--brand-soft);
  font-weight: 600;
}

.cat-item.active .count {
  background: var(--brand);
  color: #fff;
}

.goods-main {
  flex: 1;
  min-width: 0;
}

/* 列表工具条：左侧件数，右侧排序；做成一条浅色卡片条压在网格上方 */
.list-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
  padding: 12px 16px;
  margin-bottom: 18px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.result-count {
  font-size: 13px;
  color: var(--text-3);
}

.sort-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}

.sort-label {
  font-size: 13px;
  color: var(--text-3);
  line-height: 1.4;
}

/* 排序胶囊：与全站筛选同款，选中态品牌色填充 */
.chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 5px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  transition: color 0.18s, background-color 0.18s, border-color 0.18s;
}

.chip:hover {
  color: var(--brand);
  border-color: var(--brand);
}

.chip.is-on {
  color: #fff;
  background: var(--brand);
  border-color: var(--brand);
  font-weight: 600;
}

.sort-dir {
  font-size: 12px;
  line-height: 1;
}

@media (min-width: 561px) {
  .goods {
    display: flex;
    align-items: flex-start;
    gap: 18px;
  }
}

.grid {
  display: grid;
  /* 自适应多列：按主区宽度尽量排，卡片最小 220px，宽屏自然变小、一屏更多件 */
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 18px;
}

.state-block {
  padding: 60px 0;
  text-align: center;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
}

.state-title {
  margin: 0 0 14px;
  font-size: 16px;
  color: var(--text-2);
}

.state-btn {
  padding: 8px 22px;
  border: 1px solid var(--brand);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--brand);
  font-size: 14px;
  cursor: pointer;
}

.state-btn:hover {
  background: var(--brand);
  color: #fff;
}

@media (max-width: 560px) {
  .shop-head {
    flex-wrap: wrap;
  }
  .chat {
    width: 100%;
    justify-content: center;
  }
  .grid {
    /* 窄屏下限降到 150px，390 宽仍能稳排 2 列 */
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 12px;
  }

  /* 窄屏：件数占一行，排序另起一行贴左（贴右会在换行后孤零零吊在右下角） */
  .list-toolbar {
    padding: 10px 14px;
  }
  .sort-bar {
    margin-left: 0;
    width: 100%;
  }

  /* 左栏退化为顶部横向滚动条 */
  .cat-side {
    width: auto;
    display: flex;
    gap: 6px;
    overflow-x: auto;
    overflow-y: hidden;
    position: static;
    max-height: none;
    margin-bottom: 16px;
    padding: 6px;
  }
  .cat-item {
    flex: none;
    white-space: nowrap;
  }
}
</style>