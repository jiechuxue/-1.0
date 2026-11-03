<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Document, ShoppingCart, Search, Close, TrendCharts, Clock, TopRight, Star, Ticket } from '@element-plus/icons-vue'
import iconImg from '@/assets/images/icon.jpg'
import { matchesKeyword, useSearchStore } from '@/stores/search'
import { useUserStore } from '@/stores/user'
import { isLoggedIn, loginTarget } from '@/utils/auth'

const router = useRouter()
const route = useRoute()
const searchStore = useSearchStore()
const userStore = useUserStore()

// 登录态原本用 computed 直接读 localStorage，localStorage 不是响应式数据，
// 登录/退出后头部不会刷新，这里改成随路由变化同步的 ref
const isLogin = ref(false)
const syncLoginState = () => {
  const login = isLoggedIn()
  isLogin.value = login
  // 头像 / 昵称跟着登录态走。fetchProfile 带内存缓存，路由跳转不会重复请求；
  // 退出时必须清缓存，否则换个账号登录会短暂看到上一个人的昵称和头像。
  if (login) userStore.fetchProfile()
  else userStore.clear()
}
onMounted(() => {
  syncLoginState()
  searchStore.fetchProducts()
  onWindowScroll()
  window.addEventListener('scroll', onWindowScroll, { passive: true })
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
})
watch(() => route.fullPath, syncLoginState)

/* ===== 导航栏状态 =====
   吸顶：头部滚到顶就固定住，翻到列表深处也能随时搜索 / 看购物车。
   滚动后加一层更明显的投影（.is-stuck），让「已经固定住了」看得出来。

  ⚠ 这里**没有**「当前页高亮」：这套头部用于 /Main/*（首页 + 各分类页）和商品详情页，
   而头部右侧的三个入口指向的 /order、/car、/set 全是**顶层路由**，
   各自渲染自己的页面（不走 MainLayout）。也就是说在这个头部里，
   那三项永远不可能处于"当前页"—— 加了也是永不点亮的死代码（2026-09-22 实测发现）。
   要做高亮，得先让那些页面也用上这套布局。 */
const isStuck = ref(false)
const onWindowScroll = () => {
  isStuck.value = window.scrollY > 8
}

const goHome = () => {
  router.push('/Main/home')
}

// 需要登录的入口：未登录时带上回跳地址
const goWithAuth = (path) => {
  if (isLoggedIn()) {
    router.push(path)
  } else {
    router.push(loginTarget(path))
  }
}

/* ===== 搜索面板 =====
   面板有三块内容，保证「聚焦就有东西看」（改之前只有历史，新访客聚焦后是一片空白）：
     热门搜索 —— 按「在架有货件数」统计出来的真实分类词，点任意一个都一定有结果
     最近搜索 —— 本地历史（原有，保留逐条删除与清空）
     搜索建议 —— 打字时给出的商品联想（缩略图 + 高亮匹配片段 + 价格）
   空输入看前两块，有输入看第三块。 */

const searchInputRef = ref(null)
const panelOpen = ref(false)

// 关键词为空时按钮置灰：避免点了没反应的错觉（原实现空词也会跳回首页）
const canSearch = computed(() => searchStore.keyword.trim().length > 0)

/* ---------- 热门搜索 ----------
   候选词取真实数据里的 category 值（就是「电脑办公」这类短名），**不写死一份假热词**。

   ⚠ 计数必须用**和搜索完全相同的命中规则**（matchesKeyword）：徽标上的数字就是
   「点下去会出几件」。只按 category 相等去数会少算 —— 搜索还匹配名称 / 描述 / categories，
   于是徽标写 8、点下去出 12，数字和行为对不上（本轮实测踩过）。 */
const HOT_LIMIT = 8

const hotWords = computed(() => {
  const candidates = new Set()
  for (const item of searchStore.visibleList) {
    const word = String(item?.category || '').trim()
    if (word) candidates.add(word)
  }

  return [...candidates]
    .map((word) => ({
      word,
      count: searchStore.visibleList.filter((item) => matchesKeyword(item, word)).length,
    }))
    // 件数相同的按词排，保证顺序稳定（否则每次刷新热词位置都在跳）
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'zh-Hans-CN'))
    .slice(0, HOT_LIMIT)
})

/* ---------- 搜索建议 ----------
   池子用 visibleList（全站在架有货），不是 filteredList —— 联想不该被当前分类限住。
   命中规则直接复用搜索用的 matchesKeyword，保证「联想里出现的词一定搜得到」。 */
const SUGGEST_LIMIT = 8

const suggestWord = computed(() => searchStore.keyword.trim())

const suggestions = computed(() => {
  const word = suggestWord.value
  if (!word) return []
  return searchStore.visibleList.filter((item) => matchesKeyword(item, word)).slice(0, SUGGEST_LIMIT)
})

// 匹配总数（不受 8 条上限影响）：底部「查看全部 N 件」要的是真实数字
const suggestTotal = computed(() => {
  const word = suggestWord.value
  if (!word) return 0
  return searchStore.visibleList.filter((item) => matchesKeyword(item, word)).length
})

/**
 * 高亮名称里的命中片段。
 * 搜索是全字段匹配（名称 / 编号 / 描述 / 分类），但这里**只高亮名称**里的命中：
 * 为了让某件商品「看起来命中了」而去高亮描述里的片段，会让人以为这件商品就叫那串字。
 */
const highlightName = (name) => {
  const text = String(name || '')
  const word = suggestWord.value.toLowerCase()
  const at = word ? text.toLowerCase().indexOf(word) : -1
  if (at < 0) return [{ text, hit: false }]
  return [
    ...(at > 0 ? [{ text: text.slice(0, at), hit: false }] : []),
    { text: text.slice(at, at + word.length), hit: true },
    ...(text.length > at + word.length ? [{ text: text.slice(at + word.length), hit: false }] : []),
  ]
}

const showHot = computed(() => panelOpen.value && !suggestWord.value && hotWords.value.length > 0)
const showHistory = computed(() => panelOpen.value && !suggestWord.value && searchStore.history.length > 0)
const showSuggest = computed(() => panelOpen.value && !!suggestWord.value && suggestions.value.length > 0)
const panelVisible = computed(() => showHot.value || showHistory.value || showSuggest.value)

// 键盘选中项：只有出现联想时才有意义，-1 表示未选中
const activeIndex = ref(-1)
watch(suggestions, () => {
  activeIndex.value = -1
})

/** 联想行的价格。缺字段时给 `--` —— 不能显示 null / NaN */
const priceText = (item) => {
  const value = Number(item?.price)
  return Number.isFinite(value) ? value.toFixed(2) : '--'
}

const isInputFocused = () => {
  const el = searchInputRef.value?.input || searchInputRef.value?.$el?.querySelector('input')
  return !!el && document.activeElement === el
}

const openPanel = () => {
  panelOpen.value = true
}

/**
 * 输入框失焦时是否收起面板。
 * 必须延迟到焦点真正落定再判断：写成 @blur="panelOpen = false" 时，
 * 「Tab 到面板里的词」会先触发 blur 把面板收掉 —— 键盘用户永远进不去面板。
 * 延迟一拍后 activeElement 已在面板内，就不收。
 */
const onInputBlur = () => {
  setTimeout(() => {
    const box = document.querySelector('.search-box')
    if (!box?.contains(document.activeElement)) panelOpen.value = false
  }, 0)
}

// 点面板外部关闭。不单靠 @blur：输入框未聚焦时（例如点了搜索按钮）blur 不会触发，
// 面板就会一直挂着
const onDocumentClick = (e) => {
  if (!e.target?.closest?.('.search-box')) panelOpen.value = false
}

// Esc 关闭面板并把焦点交回输入框
const onDocumentKeydown = (e) => {
  if (e.key === 'Escape' && panelOpen.value) {
    panelOpen.value = false
    searchInputRef.value?.focus()
  }
}

/**
 * 点击搜索框区域时展开面板。
 * 必须排除按钮类目标：搜索按钮 / 清除(X) 图标的 click 都会继续冒泡到 .search-box，
 * 无脑 openPanel 会把刚提交搜索时收起的面板又弹出来，盖住搜索结果。
 */
const onBoxClick = (e) => {
  const target = e.target
  if (target?.closest?.('button') || target?.closest?.('.el-input__clear')) return
  openPanel()
}

/** 点击最近搜索 / 热门搜索里的词：填入输入框并立即提交 */
const useWord = (word) => {
  searchStore.keyword = word
  handleSearch()
}

/** ↑↓ 在联想里移动；Enter 打开选中的那件，没有选中就还是普通搜索 */
const onInputKeydown = (e) => {
  const total = suggestions.value.length
  if (!panelVisible.value || !total) return

  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % total
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIndex.value = activeIndex.value <= 0 ? total - 1 : activeIndex.value - 1
  }
}

const onEnter = () => {
  if (showSuggest.value && activeIndex.value >= 0) {
    openSuggestion(suggestions.value[activeIndex.value])
    return
  }
  handleSearch()
}

/** 点 / 回车一件联想商品：直接进它的详情页（而不是再搜一遍这个词） */
const openSuggestion = (item) => {
  panelOpen.value = false
  router.push({ name: 'detail', query: { id: item.id } })
}

/** 把结果列表顶部滚到视口，否则在首页点搜索会「看起来没反应」 */
const scrollToResults = () => {
  const el = document.querySelector('.product-section')
  if (!el) return
  const top = el.getBoundingClientRect().top + window.scrollY - 16
  window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' })
}

/**
 * 提交搜索（按钮点击 / 回车 / 点历史标签共用）
 * - 空关键词：不跳转，把焦点交回输入框并递上热词 / 历史，让点击「有反应」
 * - 有关键词：跳到独立的搜索结果页（**不带任何参数**）
 *
 * 搜索页是 MainLayout 的子路由，跳页时顶部导航栏不会重挂 —— 不闪、滚动位置也不丢。
 *
 * ⚠ 跳转**不带 ?q=**：关键词只活在 store 里。
 * 用户 2026-09-24 要求「搜索内容不要显示在除搜索框以外的任何地方」，
 * 地址栏也算「搜索框以外」。代价是刷新 / 分享链接无法还原那次搜索 —— 这是明确接受的取舍，
 * 所以搜索页在「没有关键词」时会退回首页，而不是把全站列表伪装成搜索结果（见 views/search）。
 */
const handleSearch = () => {
  const word = searchStore.keyword.trim()

  if (!word) {
    // 空关键词不跳转，把焦点交回输入框并递上热词/历史，让点击「有反应」
    searchInputRef.value?.focus()
    openPanel()
    return
  }

  searchStore.recordSearch(word)
  // 记下「刚提交过哪个词」：关键词的 watch 靠它区分「用户在打字」和「刚搜索完」
  lastSubmitted.value = word
  panelOpen.value = false

  /* 已经在搜索结果页：本页列表本来就跟着 store 的关键词实时过滤，
     所以这里只要把结果区滚进视野，给出「点到了」的反馈，不再压一条历史
     （连点几次搜索，后退就得按很多下才回得到原来的页面）。 */
  if (route.name === 'Search') {
    scrollToResults()
    return
  }

  router.push({ name: 'Search' })
}

/* 最近一次真正提交过的词。关键词的 watch 要区分两种「关键词变了」：
   用户在打字（该递上联想） vs 刚从面板点了一个词提交（该收面板去看结果）。
   后者的特征是「输入框里的词正好等于刚提交的词」—— 用这个值判断，
   比用时间戳或布尔锁都稳（不会因为 watch 没触发而把下一次正常输入吞掉）。 */
const lastSubmitted = ref('')

/* 关键词的**唯一事实来源是 store，地址栏不带任何关键词参数**。
   站内跳转（首页 ↔ 分类页 ↔ 搜索页）期间 store 一直保留，所以搜索框不会被换页清空；
   但刷新浏览器会丢（store 重建）—— 这是「地址栏不显示搜索内容」的必然代价。
   不要再把词写回 ?q=：那会把搜索内容摊在地址栏上（用户 2026-09-24 明确要求过）。 */
watch(
  () => searchStore.keyword,
  (value) => {
    const word = String(value || '').trim()

    // 正在打字 → 递上联想；删空 → 递上热词 / 历史。
    // 只有「等于刚提交过的词」这一种情况要收起面板，否则刚搜完它会立刻弹回来盖住结果。
    if (word !== lastSubmitted.value) {
      panelOpen.value = word ? true : isInputFocused()
    }
  }
)

// 历史被清空时不需要再手动收面板：panelVisible 会跟着 showHistory 变 false。
// 反过来「一律收起」是错的 —— 面板里还有热门搜索，那是刚补上的内容，不该被连坐隐藏。

onUnmounted(() => {
  window.removeEventListener('scroll', onWindowScroll)
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <div class="shop-shell">
    <!-- 顶部公告 -->
    <div v-if="route.name !== 'detail'" class="promo-bar">
      <span>新用户首单立减 10 元 · 全场包邮 · 7 天无理由退换</span>
    </div>

    <!-- 吸顶：滚动后头部固定在最上方（.is-stuck 时投影加深，让「已固定」看得出来） -->
    <header class="site-header" :class="{ 'is-stuck': isStuck }">
      <div class="page-container header-inner" :class="{ 'is-detail': route.name === 'detail' }">
        <button type="button" class="brand" @click="goHome">
          <span class="brand-mark">优</span>
          <span class="brand-text">优品商城</span>
        </button>

        <div v-if="route.name !== 'detail'" class="search-wrap">
          <!-- 点击监听挂在外层容器：el-input 的 fallthrough 事件会绑到内部 <input> 上，
               点输入框的 padding / 空白区不会触发，挂这里才能覆盖整块区域。
               注意 onBoxClick 会过滤掉按钮类目标，否则搜索按钮的 click 冒泡回来会把面板重开 -->
          <div class="search-box" @click="onBoxClick">
            <el-input
              ref="searchInputRef"
              v-model="searchStore.keyword"
              class="search-input"
              size="large"
              placeholder="搜索商品名称、编号、分类…"
              clearable
              @keydown="onInputKeydown"
              @keyup.enter="onEnter"
              @focus="openPanel"
              @blur="onInputBlur"
            >
              <template #append>
                <!-- 纯图标按钮（不带文字），且**任何状态下都是同一种蓝色** ——
                     不再用灰底表达「当前没有可搜的词」。
                     也不用原生 disabled：disabled 的按钮不派发 click，会导致空关键词时
                     点它「毫无反应」。无障碍语义用 aria-disabled 表达，
                     点击交给 handleSearch 把焦点交回输入框并递上历史 -->
                <el-button
                  class="search-btn"
                  :icon="Search"
                  :aria-disabled="!canSearch"
                  aria-label="搜索"
                  @click="handleSearch"
                />
              </template>
            </el-input>

            <!-- 搜索面板：聚焦就有内容。空输入给「热门搜索 + 最近搜索」，打字给「商品联想」。
                 mousedown.prevent 防止点面板时输入框失焦；
                 click.stop 防止面板内的 click 冒泡回 .search-box 把面板又打开 -->
            <div
              v-if="panelVisible"
              class="search-panel"
              @mousedown.prevent
              @click.stop
            >
              <!-- 热门搜索：词是按真实在架件数统计出来的，点哪个都一定有结果 -->
              <template v-if="showHot">
                <div class="panel-head">
                  <span class="panel-title">
                    <el-icon :size="13"><TrendCharts /></el-icon>
                    热门搜索
                  </span>
                </div>
                <ul class="hot-tags">
                  <li v-for="item in hotWords" :key="item.word">
                    <button type="button" class="hot-word" @click="useWord(item.word)">
                      {{ item.word }}
                      <span class="hot-count">{{ item.count }}</span>
                    </button>
                  </li>
                </ul>
              </template>

              <!-- 最近搜索：原有历史，保留逐条删除与清空 -->
              <template v-if="showHistory">
                <div class="panel-head" :class="{ 'is-second': showHot }">
                  <span class="panel-title">
                    <el-icon :size="13"><Clock /></el-icon>
                    最近搜索
                  </span>
                  <button
                    type="button"
                    class="panel-action"
                    @click="searchStore.clearHistory()"
                  >
                    清空
                  </button>
                </div>

                <ul class="history-tags">
                  <li v-for="word in searchStore.history" :key="word" class="history-tag">
                    <button type="button" class="history-word" @click="useWord(word)">
                      {{ word }}
                    </button>
                    <button
                      type="button"
                      class="history-remove"
                      :aria-label="`删除搜索记录 ${word}`"
                      @click="searchStore.removeSearch(word)"
                    >
                      <el-icon :size="12"><Close /></el-icon>
                    </button>
                  </li>
                </ul>
              </template>

              <!-- 搜索建议：打字时的商品联想，↑↓ 选择、Enter 或点击进详情 -->
              <template v-if="showSuggest">
                <div class="panel-head">
                  <span class="panel-title">
                    <el-icon :size="13"><Search /></el-icon>
                    搜索建议
                  </span>
                </div>

                <ul class="suggest-list">
                  <li
                    v-for="(item, i) in suggestions"
                    :key="item.id"
                    class="suggest-item"
                    :class="{ 'is-active': i === activeIndex }"
                    @mouseenter="activeIndex = i"
                  >
                    <button type="button" class="suggest-btn" @click="openSuggestion(item)">
                      <img
                        class="suggest-thumb"
                        :src="item.image || iconImg"
                        :alt="item.name || '商品图片'"
                        loading="lazy"
                        decoding="async"
                      />
                      <span class="suggest-name" :title="item.name">
                        <template v-for="(part, j) in highlightName(item.name)" :key="j">
                          <mark v-if="part.hit" class="suggest-hit">{{ part.text }}</mark>
                          <span v-else>{{ part.text }}</span>
                        </template>
                      </span>
                      <span class="suggest-price"><i>￥</i>{{ priceText(item) }}</span>
                    </button>
                  </li>
                </ul>

                <button type="button" class="suggest-all" @click="handleSearch()">
                  查看全部 {{ suggestTotal }} 件匹配商品
                  <el-icon :size="12"><TopRight /></el-icon>
                </button>
              </template>
            </div>
          </div>
        </div>

        <!-- 入口指向的都是顶层路由（/order、/favorites、/car、/coupons、/set），
             它们各自渲染页面、不走这套布局，所以这里不做"当前页高亮"。
             客服不在这里了：「进消息中心」这件事交给右下角那颗常驻的悬浮客服
             （components/CustomerService.vue，就在「一键至顶」上方），
             同一件事留两个入口，用户只会犹豫点哪一个。
             ⚠ 关注店铺 / 举报这几个页面**不在这里**：导航条塞 8 个图标会挤成一团，
               用户反而找不到。收藏已升到顶部导航，取代原「我的售后」——
               售后已并入「我的订单」页（待售后 tab + 内联详情），不再有独立入口。 -->
        <nav class="header-actions">
          <!-- 优惠券：原个人中心收敛成的单项，升到顶部导航「我的订单」左侧 -->
          <button type="button" class="action-item" @click="goWithAuth('/coupons')">
            <el-icon :size="20"><Ticket /></el-icon>
            <span class="action-label">优惠券</span>
          </button>

          <button type="button" class="action-item" @click="goWithAuth('/order')">
            <el-icon :size="20"><Document /></el-icon>
            <span class="action-label">我的订单</span>
          </button>

          <button type="button" class="action-item" @click="goWithAuth('/favorites')">
            <el-icon :size="20"><Star /></el-icon>
            <span class="action-label">收藏</span>
          </button>

          <button type="button" class="action-item" @click="goWithAuth('/car')">
            <el-icon :size="20"><ShoppingCart /></el-icon>
            <span class="action-label">购物车</span>
          </button>

          <!-- 我的：设置壳（默认落基本资料），账号设置都从这进 -->
          <button type="button" class="action-item" @click="goWithAuth('/set')">
            <!-- 头像改为读登录用户的真实 avatar：原来这里写死了 Element 官方 CDN 的示例图，
                 在个人信息页改完头像后头部完全不跟着变 -->
            <el-avatar :size="36" :src="userStore.avatar || undefined" class="head-avatar">
              {{ userStore.initial }}
            </el-avatar>
            <span class="action-label">{{ isLogin ? (userStore.profile?.nickname || '我的') : '登录' }}</span>
          </button>
        </nav>
      </div>
    </header>

    <main class="site-main">
      <div class="page-container">
        <router-view />
      </div>
    </main>
  </div>
</template>

<style scoped>
.shop-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg-page);
}

/* ===== 顶部公告 ===== */
.promo-bar {
  height: 32px;
  background: linear-gradient(90deg, var(--promo), #ff6b6b);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 16px;
}

.promo-bar span {
  color: #fff;
  font-size: 12px;
  letter-spacing: 0.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ===== 头部（吸顶）===== */
.site-header {
  /* 吸顶：公告条照常滚走，头部固定在顶端 —— 翻到列表深处也能随时搜索、看购物车。
     z-index 只需要压过页面内容（EP 的对话框 / 下拉 / 消息都挂在 body 上、层级更高，不会被挡住）；
     搜索历史面板是本元素的后代，跟着一起待在上层，不受影响。 */
  position: sticky;
  top: 0;
  z-index: 30;
  background: var(--bg-card);
  box-shadow: var(--shadow-header);
  transition: box-shadow 0.25s ease;
}

/* 贴住顶部之后投影加深一点：不加这层，「已经吸住了」这件事在视觉上看不出来 */
.site-header.is-stuck {
  box-shadow: 0 10px 26px rgba(15, 23, 42, 0.12);
}

.header-inner {
  height: 76px;
  display: flex;
  align-items: center;
  gap: 24px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.brand-mark {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: linear-gradient(135deg, var(--brand), #4d94ff);
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.brand-text {
  font-size: 21px;
  font-weight: 700;
  color: var(--brand);
  letter-spacing: 0.5px;
  white-space: nowrap;
}

.search-wrap {
  flex: 1;
  display: flex;
  justify-content: center;
  min-width: 0;
}

/* 输入框与「最近搜索」面板的共同定位上下文，宽度随页面一起加宽（560 → 720） */
.search-box {
  position: relative;
  width: 100%;
  max-width: 720px;
}

.search-input {
  width: 100%;
}

:deep(.search-input .el-input__wrapper) {
  border-radius: var(--radius-pill) 0 0 var(--radius-pill);
  box-shadow: 0 0 0 1px var(--border-strong) inset;
  padding-left: 18px;
}

:deep(.search-input .el-input__wrapper.is-focus) {
  box-shadow: 0 0 0 1px var(--brand) inset;
}

/* ---------- 搜索按钮 ----------
   结构要注意：真正可见的那块 40px 高的色块是 append 撑出来的，里面的 el-button 只有 32px 高。
   所以底色 / 圆角 / 阴影 / 过渡全部交给 append，按钮保持透明 ——
   否则 el-button 自带的 4px 圆角会在胶囊里露出直角（hover 时最明显，会直接「破形」）。
   去文字之后把色块收成 **40×40 的近方形**：右半边本身就是胶囊的圆弧，
   所以看起来是一块「左平右圆的蓝方块」—— 比原来 55×40 的长条均衡得多。 */
:deep(.search-input .el-input-group__append) {
  position: relative;
  border: none;
  padding: 0;
  border-radius: 0 var(--radius-pill) var(--radius-pill) 0;
  background: linear-gradient(135deg, #5aa6ff 0%, var(--brand) 50%, #0050d6 100%);
  /* 双层阴影：贴身的那层给「实」的边，品牌色光晕给「浮」的感 */
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.28),
    0 4px 12px -6px rgba(0, 102, 255, 0.62);
  transition: box-shadow 0.28s ease, filter 0.2s ease;
  /* 兜住内部按钮与顶部高光，任何情况下都不会撑破胶囊圆角 */
  overflow: hidden;
}

/* 顶部高光：白色从顶边渐隐到 58% 处，给纯色块一点玻璃感。
   pointer-events 必须关掉 —— 它铺满整块，会挡住按钮的点击 */
:deep(.search-input .el-input-group__append::before) {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.26), rgba(255, 255, 255, 0) 58%);
  pointer-events: none;
}

/* hover：整块提亮 + 光晕扩散。
   按钮在任何状态下都是同一种蓝，所以不需要像以前那样用 :not(.is-empty) 排除空态 */
:deep(.search-input .el-input-group__append:hover) {
  filter: brightness(1.07) saturate(1.06);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.34),
    0 8px 18px -6px rgba(0, 102, 255, 0.7);
}

/* 按下：压暗 + 内阴影做出「按进去」的手感。
   不做 translateY —— 色块一移动就会和输入框之间露出缝 */
:deep(.search-input .el-input-group__append:active) {
  filter: brightness(0.94);
  box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.26);
}

/* 纯图标按钮：文字已去掉，于是把按钮收成 40×40 的近方形、图标给到 20px。
   左右 padding 刻意不对称（8 : 12）—— 可见形状是「左平右半圆」，重心比几何中心
   偏左约 2px，图标跟着左移才真的显得居中。8+20+12 = 40，正好等于色块宽度。
   ⚠ 必须显式写 `flex: none; margin: 0`：Element Plus 给 append 里的按钮设了
   `flex: 1; margin: 0 -20px`（用负 margin 去抵 append 的 20px 内边距）。
   `flex: 1` 的 flex-basis 是 0，于是 append 的宽度会被算成「内边距 + 0 + 负 margin」= 0，
   再被自己的 `overflow: hidden` 裁掉 —— 表现为**整块按钮凭空消失**（踩过一次）。
   与其依赖两个值互相抵消，不如直接接管这两个属性，让宽度只由 padding 决定。 */
:deep(.search-input .el-input-group__append .el-button),
:deep(.search-input .el-input-group__append .el-button:hover),
:deep(.search-input .el-input-group__append .el-button:active) {
  flex: none;
  margin: 0;
  border: none;
  background: transparent;
  color: #fff;
  font-size: 20px;
  padding: 0 12px 0 8px;
  /* 继承 append 的胶囊圆角，避免自带方角溢出 */
  border-radius: inherit;
}

/* 键盘焦点环：用 box-shadow 画一圈半透明的品牌色光晕，不用 outline。
   色块的右边就是输入框胶囊的圆弧 —— 用 outline + offset 会往输入框外面
   鼓出一圈硬边、像脱离了输入框；box-shadow 是沿 border-radius 精确收边的，
   连那道圆弧都跟着走，看起来是「贴着一圈光」而不是「套了个盒子」。
   画在按钮自己身上也不行：按钮只有 32px 高，环会在 40px 的色块里留出一圈蓝边。 */
:deep(.search-input .el-input-group__append .el-button:focus-visible) {
  outline: none;
}

:deep(.search-input .el-input-group__append:has(.el-button:focus-visible)) {
  box-shadow:
    0 0 0 3px rgba(0, 102, 255, 0.34),
    inset 0 1px 0 rgba(255, 255, 255, 0.28),
    0 4px 12px -6px rgba(0, 102, 255, 0.62);
}

/* 图标：自带一点投影，「立」在蓝底上更清楚；
   hover 时前移一点，给「要出发去搜索」的暗示（只剩图标，位移要稍大才看得出来） */
:deep(.search-input .el-input-group__append .el-button .el-icon) {
  filter: drop-shadow(0 1px 1px rgba(0, 32, 96, 0.32));
  transition: transform 0.2s ease;
}

:deep(.search-input .el-input-group__append .el-button:hover .el-icon) {
  transform: translateX(2px);
}

/* ===== 搜索面板（热门搜索 / 最近搜索 / 商品联想）=====
   三块共用一层容器：同一时刻只会有一种形态（空输入看前两块，打字看第三块）。 */
.search-panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  z-index: 40;
  padding: 12px 14px 14px;
  /* 必须用**实底**：--bg-card 是 0.9 透明，面板悬在商品图上时后面的图片和文字会透上来，
     一眼看去像是面板里混进了别人的文案（实测截图里能看到商品名透过来） */
  background: var(--bg-card-strong);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow-hover);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

/* 第二块（最近搜索）要跟上面那块拉开距离，否则两堆标签会黏成一片 */
.panel-head.is-second {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px dashed var(--border);
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-3);
}

.panel-action {
  font-size: 12px;
  color: var(--text-3);
  transition: color 0.2s ease;
}

.panel-action:hover {
  color: var(--brand);
}

/* ---------- 热门搜索 ---------- */
.hot-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.hot-word {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px 5px 12px;
  border-radius: var(--radius-pill);
  background: var(--bg-page);
  font-size: 13px;
  color: var(--text-2);
  transition: background-color 0.2s ease, color 0.2s ease;
}

.hot-word:hover {
  background: var(--brand-soft);
  color: var(--brand);
}

/* 件数是真实统计值：给一枚小徽标，「这个词为什么算热」就看得出来 */
.hot-count {
  min-width: 22px;
  padding: 1px 5px;
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  color: var(--text-3);
  font-size: 11px;
  text-align: center;
  transition: background-color 0.2s ease, color 0.2s ease;
}

.hot-word:hover .hot-count {
  background: var(--brand);
  color: #fff;
}

/* ---------- 最近搜索 ---------- */
.history-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.history-tag {
  display: flex;
  align-items: center;
  background: var(--bg-page);
  border-radius: var(--radius-pill);
  transition: background-color 0.2s ease;
}

.history-tag:hover {
  background: var(--brand-soft);
}

.history-word {
  padding: 5px 4px 5px 12px;
  font-size: 13px;
  color: var(--text-2);
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-tag:hover .history-word {
  color: var(--brand);
}

.history-remove {
  display: flex;
  align-items: center;
  padding: 5px 8px 5px 2px;
  color: var(--text-3);
}

.history-remove:hover {
  color: var(--promo);
}

/* ---------- 搜索建议 ---------- */
.suggest-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  /* 8 条 × 48px 会让面板很高，矮视口下压住整屏 —— 限高后内部滚动 */
  max-height: 336px;
  overflow-y: auto;
}

.suggest-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  text-align: left;
  transition: background-color 0.15s ease;
}

/* 键盘 ↑↓ 与鼠标悬停共用同一个「选中」态：
   两种操作方式看到的是同一种反馈，不用维护两套样式 */
.suggest-item.is-active .suggest-btn {
  background: var(--brand-soft);
}

.suggest-thumb {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  background: var(--bg-page);
}

.suggest-name {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.suggest-item.is-active .suggest-name {
  color: var(--brand);
}

/* 命中片段用品牌色加粗，不用浏览器默认的「黄底黑字」——
   黄底在浅色卡片上很脏，而且这里本来就靠颜色表达「这段是命中的」 */
.suggest-hit {
  background: transparent;
  color: var(--brand);
  font-weight: 700;
}

.suggest-price {
  flex: none;
  font-size: 13px;
  font-weight: 700;
  color: var(--price);
  font-variant-numeric: tabular-nums;
}

.suggest-price i {
  font-size: 11px;
  font-style: normal;
  font-weight: 600;
  margin-right: 1px;
}

.suggest-all {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  margin-top: 8px;
  padding: 8px;
  border-radius: var(--radius-sm);
  background: var(--bg-page);
  font-size: 12.5px;
  color: var(--text-2);
  transition: background-color 0.2s ease, color 0.2s ease;
}

.suggest-all:hover {
  background: var(--brand-soft);
  color: var(--brand);
}

/* ===== 右侧操作区 ===== */
.header-actions {
  display: flex;
  align-items: center;
  gap: 24px;
  flex-shrink: 0;
}

.header-inner.is-detail .header-actions {
  margin-left: auto;
}

.action-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  color: var(--text-2);
  transition: color 0.2s ease, transform 0.15s ease;
}

/* 注意：el-avatar 的根元素也是 <span>，所以这里必须用 .action-label 精确命中文字，
   否则窄屏隐藏文字时会连头像一起隐藏 */
.action-label {
  font-size: 12px;
  white-space: nowrap;
}

/* 没有头像时用首字母占位，否则会是一个空的灰圆 */
.head-avatar {
  font-size: 15px;
  font-weight: 600;
  background: var(--brand);
  color: #fff;
}

/* 昵称最长 20 字符，头部这一列不能被它撑宽，否则会把搜索框挤变形 */
.head-avatar + .action-label {
  max-width: 64px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.action-item:hover {
  color: var(--brand);
  transform: translateY(-1px);
}

/* 键盘焦点环：默认 outline 会被全局 reset 清掉，三个入口和 logo 都要能看见焦点在哪。
   这里用 outline（不是搜索按钮那套 box-shadow）—— 入口是矩形块，不存在
   「硬边脱离胶囊形状」的问题，outline 反而最清楚 */
.action-item:focus-visible,
.brand:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 4px;
  border-radius: 10px;
}

/* ===== 内容区 ===== */
.site-main {
  flex: 1;
  padding: 20px 0 48px;
}

/* ===== 响应式 ===== */
@media (max-width: 900px) {
  .header-inner {
    height: auto;
    flex-wrap: wrap;
    padding-top: 12px;
    padding-bottom: 12px;
    gap: 12px;
  }

  .search-wrap {
    order: 3;
    width: 100%;
    flex-basis: 100%;
  }

  .search-box {
    max-width: none;
  }

  .header-actions {
    margin-left: auto;
    gap: 18px;
  }
}

@media (max-width: 560px) {
  .brand-text {
    font-size: 18px;
  }

  .action-label {
    display: none;
  }

  .history-word {
    max-width: 120px;
  }
}
</style>
