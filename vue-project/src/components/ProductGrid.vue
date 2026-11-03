<script setup>
import { computed, ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSearchStore } from '@/stores/search'
import { findCategory, SUB_CATEGORIES, productCategories } from '@/config/categories'
import { useAutoRefresh, restoreScrollAfterRefresh } from '@/composables/useAutoRefresh'
import ProductCard from '@/components/ProductCard.vue'
import { isLoggedIn } from '@/utils/auth'

const router = useRouter()
const route = useRoute()
const searchStore = useSearchStore()

/**
 * 本组件身兼两个角色：
 *   'category'（默认）—— 首页 / 各分类页的列表主体
 *   'search'          —— 搜索结果页（views/search/index.vue）的主体
 * 只有标题、件数说明、空态按钮这三处语境不同，过滤逻辑完全共用
 * （搜索页的路由 name 不在分类关键字表里，所以 filteredList 天然不按分类过滤）。
 */
const props = defineProps({
  scope: { type: String, default: 'category' },
})

const isSearchScope = computed(() => props.scope === 'search')

const category = computed(() => findCategory(route.name))

/* 分类页内的子类目筛选（2026-10-06）：在顶层分类匹配之上再叠一层，由用户点子类目胶囊触发。
   默认「全部」（activeSub=''）时行为与不加筛选完全一致；search / 首页没有 subs，天然不显示筛选条。
   activeSub 是组件本地状态 —— 各分类页是不同的包装 view，切分类时本组件重挂会自动复位。 */
const isCategoryScope = computed(() => props.scope !== 'search')
const subs = computed(() => SUB_CATEGORIES[category.value?.name] || [])
const activeSub = ref('')
const setSub = (name) => {
  activeSub.value = name
}
const subFilteredList = computed(() => {
  const base = searchStore.filteredList
  const sub = subs.value.find((s) => s.name === activeSub.value)
  if (!sub?.keywords?.length) return base
  // 名称相等兜底：商家端两级选择存进商品的「小分类名」必然等于某个子类 name，
  // 无需改动每个子类的 keywords 也能归到对应子类筛选（keywords 仍负责自由输入细词）。
  return base.filter((p) => {
    const pc = productCategories(p)
    return pc.includes(sub.name) || sub.keywords.some((k) => pc.some((v) => v.includes(k)))
  })
})

/* 标题只反映「分类」，**不回显搜索词** —— 关键词只允许出现在搜索框里（2026-09-24 用户要求）。
   但「有筛选」这件事还得让人看得出来：搜完只剩 1 件时标题仍写「全部商品」，
   会被当成列表坏了。所以有关键词时给一个**不含关键词**的中性标题。
   分类页保留分类名 —— 那儿的关键词只是分类内的二次筛选，标题写分类更有信息量。 */
const heading = computed(() => {
  if (category.value) return category.value.label
  return searchStore.keyword.trim() ? '搜索结果' : '全部商品'
})

const total = computed(() => subFilteredList.value.length)

/* ===== 排序（2026-10-16）=====
   排序是**纯前端**的：`/products` 一次把全量拉回来（stores/search.js），排序只改这一层的展示顺序，
   不重新请求、也不写 URL —— 用户没要求可分享/可刷新的排序，多写一份 URL 同步就多一处要维护的状态。

   默认 'latest'（上架时间倒序）：这是用户要的「优化排序」。此前未传任何排序参数时，
   后端按主键升序返回，**越早上架的商品越靠前**，最新上架的反倒沉底 —— 对商城是错的默认。
   ⚠ 时间字段用 `shelfAt`：下架再上架时后端会刷新它（见项目记忆「商品上架/下架」），
     所以它能正确表达「最近上架」。`createdAt` 是供货商建品时间，重上架不会变，只作兜底。
   价格排序默认升序（从便宜到贵），再点一下切降序。 */
const sortKey = ref('latest')
const priceAsc = ref(true)

const shelfTime = (item) => {
  const time = new Date(item?.shelfAt || item?.createdAt || 0).getTime()
  // 时间是脏数据（NULL / 非法串）时给 0，排到最后；不能给 Infinity，那会顶到最前
  return Number.isFinite(time) ? time : 0
}

const sortedList = computed(() => {
  // 先浅拷贝：`[...]` 之后再 sort，绝不能原地 sort 上游 computed 的数组
  const rows = [...subFilteredList.value]
  if (sortKey.value === 'price') {
    // 价格取不到（null / 'abc'）时视为 +∞：排序时垫底，但不会因为减去 NaN 让整个比较器失效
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

/* 价格按钮：未选中时点它 → 选中并升序；已选中时点它 → 原地切换升降序 */
const togglePriceOrder = () => {
  if (sortKey.value !== 'price') {
    sortKey.value = 'price'
    priceAsc.value = true
    return
  }
  priceAsc.value = !priceAsc.value
}

/* 收藏角标只在登录后出现：收藏要写库，游客点了必然失败。
   未登录时干脆不显示这个角标（而不是显示一个点下去才说「请先登录」的按钮）。 */
const isLogin = computed(() => isLoggedIn())

const isEmpty = computed(() => !searchStore.loading && !total.value)

const goDetail = (item) => {
  router.push({ name: 'detail', query: { id: item.id } })
}

// 分类页无货时给一条退路，否则用户只能靠浏览器的后退键
const goHome = () => {
  router.push({ name: 'Home' })
}

// 被过滤掉的缺货商品数量（列表不展示缺货商品，见 stores/search.js）
const soldOut = computed(() => searchStore.soldOutCount)

/* 空列表有两种完全不同的原因，文案不能混：
   ① 真的没有匹配的商品 ② 匹配到了、但全都缺货被藏起来了。
   混成一句「暂时没有商品」，用户会以为商品凭空消失（明明知道有这款）。
   ⚠ 文案里**不复述搜索词** —— 关键词只允许出现在搜索框内（用户 2026-09-24 要求） */
const emptyText = computed(() => {
  const searching = !!searchStore.keyword.trim()
  if (soldOut.value) {
    if (category.value) return `「${category.value.label}」下的商品暂时都缺货了`
    return searching ? '匹配到的商品暂时都缺货了' : '商品暂时都缺货了'
  }
  if (searching) return '没有找到相关商品，换个关键词试试'
  if (activeSub.value) return `「${activeSub.value}」下暂无商品`
  if (category.value) return `「${category.value.label}」下暂时没有商品`
  return '暂时没有商品'
})

// store 内部已做缓存，重复挂载不会重复请求
onMounted(() => {
  searchStore.fetchProducts()
  // 上一次自动刷新留下的滚动位置：商品是异步渲染的，所以要在这里（数据回来之前）就把还原流程挂上
  restoreScrollAfterRefresh()
})

/* ===== 每 1 分钟自动刷新（只在商品页）=====
   挂在这里而不是全局布局：ProductGrid 只出现在首页与分类页，
   组件在不在，等价于「现在是不是商品页」—— 比维护一份路由白名单可靠，
   也不会因为以后新增页面忘了登记而漏掉。
   购物车 / 确认订单 / 订单 / 设置页不挂载它，所以填到一半的内容不会被重载清掉。 */
useAutoRefresh()
</script>

<template>
  <section class="product-section">
    <header class="section-head section-head--products">
      <div class="section-title-wrap">
        <h2>{{ heading }}</h2>
        <!-- 搜索页：结果件数默认没有别的地方显示，补一句。
             件数不是关键词 —— 不违反「搜索词只出现在搜索框里」那条要求。 -->
        <span v-if="isSearchScope && total" class="result-count">共 {{ total }} 件商品</span>
        <!-- 缺货商品被隐藏了，得留一句话交代，否则「商品变少了」看起来像 bug -->
        <span v-if="soldOut" class="sold-out-note">已隐藏 {{ soldOut }} 件缺货商品</span>
      </div>
    </header>

    <!-- 列表工具条：左侧子类目筛选（仅分类页），右侧排序。
         两者分开成两条轴 —— 子类目决定「显示哪些」，排序决定「怎么排」，
         放在同一行既省竖直空间，又不会被误读成同一种筛选。 -->
    <div v-if="total" class="list-toolbar">
      <div v-if="isCategoryScope && subs.length" class="sub-filter">
        <button
          type="button"
          class="sub-chip"
          :class="{ 'is-on': activeSub === '' }"
          @click="setSub('')"
        >
          全部
        </button>
        <button
          v-for="s in subs"
          :key="s.name"
          type="button"
          class="sub-chip"
          :class="{ 'is-on': activeSub === s.name }"
          @click="setSub(s.name)"
        >
          {{ s.name }}
        </button>
      </div>

      <!-- 排序：最新（默认）/ 价格（点一下切升降序） -->
      <div class="sort-bar" role="group" aria-label="商品排序方式">
        <span class="sort-label">排序</span>
        <button
          type="button"
          class="sub-chip sort-chip"
          :class="{ 'is-on': sortKey === 'latest' }"
          :aria-pressed="sortKey === 'latest'"
          @click="setSortKey('latest')"
        >
          最新
        </button>
        <!-- 价格按钮在选中态就地切升降序，所以带一个方向箭头。
             ⚠ 方向只在选中时才有意义，未选中时不显示箭头 —— 显示一个「灰色箭头」会让人以为已经按价格排了。 -->
        <button
          type="button"
          class="sub-chip sort-chip"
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

    <!-- 加载骨架屏：比一行「加载中」文字更少跳动 -->
    <div v-if="searchStore.loading && !searchStore.filteredList.length" class="grid">
      <el-skeleton v-for="n in 8" :key="n" animated>
        <template #template>
          <div class="skeleton-card">
            <el-skeleton-item variant="image" class="skeleton-thumb" />
            <div class="skeleton-body">
              <el-skeleton-item variant="text" style="width: 82%" />
              <el-skeleton-item variant="text" style="width: 38%" />
            </div>
          </div>
        </template>
      </el-skeleton>
    </div>

    <!-- 失败态：给出重试入口，而不是只留一行红字 -->
    <div v-else-if="searchStore.error" class="state-block">
      <el-empty :image-size="110" :description="searchStore.error">
        <el-button type="primary" @click="searchStore.fetchProducts(true)">重新加载</el-button>
      </el-empty>
    </div>

    <!-- 空结果：区分「搜不到」和「分类下没货」 -->
    <div v-else-if="isEmpty" class="state-block">
      <el-empty :image-size="110" :description="emptyText">
        <!-- 搜索页给的是「回首页」而不是「清空关键词」：只清词的话本页会变成
             「没有关键词的结果页」= 全站列表，看着像搜索结果，其实全部商品都在里面，
             比空着更容易误导 -->
        <el-button v-if="isSearchScope" type="primary" @click="goHome">查看全部商品</el-button>
        <el-button v-else-if="searchStore.keyword.trim()" @click="searchStore.clearKeyword()">
          清空搜索条件
        </el-button>
        <el-button v-else-if="category" type="primary" @click="goHome">查看全部商品</el-button>
      </el-empty>
    </div>

    <!-- 商品全部一次展示，不再分页（2026-10-04 用户要求取消每页 50 件的限制） -->
    <div v-else class="grid">
      <ProductCard
        v-for="(item, index) in sortedList"
        :key="item.id"
        :item="item"
        :eager="index < 8"
        :show-favorite="isLogin"
        @select="goDetail"
      />
    </div>
  </section>
</template>

<style scoped>
.product-section {
  margin-top: 30px;
}

.section-head--products {
  align-items: flex-end;
  margin-top: 0;
  margin-bottom: 18px;
}

.section-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

/* 标题下的两行低调说明：结果件数（仅搜索页）/ 已隐藏的缺货件数。
   都不抢标题，但存在感足以让人知道「一共有多少」和「东西去哪了」。 */
.result-count,
.sold-out-note {
  font-size: 13px;
  line-height: 1.5;
  color: var(--text-3);
}

.section-head--products h2 {
  font-size: 22px;
  letter-spacing: -0.2px;
}

/* 列表工具条：子类目筛选（左）+ 排序（右）。窄屏折成两行。 */
.list-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
  margin-bottom: 18px;
}

/* 分类页内的子类目筛选条。
   ⚠ 外边距已上移到 .list-toolbar —— 这里再留一份，两条轴之间就会出现双倍空隙。 */
.sub-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

/* 排序轴：与子类目筛选同款胶囊，靠 .sort-label 在视觉上分开两轴 */
.sort-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  /* 右侧贴着（justify-content 的 space-between 已把它推到行尾），窄屏换行后也不塌到左边 */
  margin-left: auto;
}

.sort-label {
  font-size: 13px;
  color: var(--text-3);
  /* 和胶囊垂直居中对齐，不参与换行 */
  line-height: 1.4;
}

.sort-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.sort-dir {
  font-size: 12px;
  line-height: 1;
}

.sub-chip {
  padding: 5px 14px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg-card);
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  transition: color 0.18s, background-color 0.18s, border-color 0.18s;
}

.sub-chip:hover {
  color: var(--brand);
  border-color: var(--brand);
}

.sub-chip.is-on {
  color: #fff;
  background: var(--brand);
  border-color: var(--brand);
  font-weight: 600;
}

.grid {
  display: grid;
  /* 自适应多列：按容器宽度尽量排，卡片最小 220px。
     1680 页宽 → 7 列，1440 → 6 列，1200 → 5 列。
     ⚠ 曾一度写死 `repeat(2, 1fr)`（恒定两列）；2026-10-16 用户要求恢复到之前的样子，
     即本条自适应写法 —— 别再改回固定列数。 */
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 18px;
}

.state-block {
  padding: 42px 0 24px;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
}

/* 骨架屏占位，尺寸与真实卡片对齐，避免加载完成时布局跳动 */
.skeleton-card {
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

.skeleton-thumb {
  width: 100%;
  aspect-ratio: 4 / 3;
  height: auto;
}

.skeleton-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

@media (max-width: 560px) {
  .product-section {
    margin-top: 24px;
  }

  .section-head--products {
    align-items: flex-start;
    gap: 10px;
  }

  .section-head--products h2 {
    font-size: 20px;
  }

  /* 窄屏：子类目筛选占满整行，排序另起一行贴左（贴右会在换行后孤零零吊在右下角） */
  .sort-bar {
    margin-left: 0;
    width: 100%;
  }

  .grid {
    /* 窄屏也保持自适应：minmax 下限降到 150px，390 宽仍能排 2 列（220px 时只能 1 列） */
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 12px;
  }
}
</style>
