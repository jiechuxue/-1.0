<template>
	<!-- 小程序：把运行时精确的状态栏高度写进 --nav-top（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<app-header @search="onSearch" />

		<!-- 置顶：只在滚动拉开距离后出现，避开底部 tabbar -->
		<view v-if="showBackTop" class="back-top" @click="goTop">
			<text class="back-top-icon">▲</text>
		</view>

		<tab-bar current="home" />

		<view class="body">
			<!-- ===== 轮播 Banner =====
			     管理端配了图就渲染图片；没配图时用**双色卡面 + 运营文案**顶上。
			     文案属于运营内容（不是商品数据），所以写死不违反「不编数据」；
			     双色块既不需要任何图片资源，无网时照样画得出来。

			     版式照 UI 图：左侧色块放主视觉（🚀），右侧色块放标签 / 标题 / 副标题，
			     两块之间是**硬边**（不是渐变过渡），所以用两个绝对定位的 panel 拼，
			     而不是一条 linear-gradient —— 渐变的接缝永远会糊掉。 -->
			<view class="hero-wrap">
				<swiper
					class="hero"
					:autoplay="true"
					:interval="4000"
					:circular="true"
					duration="400"
					@change="onHeroChange"
				>
					<swiper-item v-for="item in carouselList" :key="item.id">
						<view class="hero-slide" @click="goCarousel(item)">
							<image v-if="item.image" class="hero-img" :src="item.image" mode="aspectFill" />
							<template v-else>
								<view class="hs-panel" :style="{ background: item.bgLeft }"></view>
								<view class="hs-panel hs-panel-right" :style="{ background: item.bgRight }"></view>
								<view class="hs-art">
									<text class="hs-emoji">{{ item.emoji }}</text>
								</view>
								<view class="hs-copy">
									<view class="hs-tag">{{ item.tag }}</view>
									<text class="hs-title">{{ item.title }}</text>
									<text class="hs-sub">{{ item.sub }}</text>
								</view>
							</template>
						</view>
					</swiper-item>
				</swiper>

				<!-- 自绘指示点：设计图里当前页是长条胶囊，原生 indicator-dots 只能画圆点 -->
				<view class="dots">
					<view
						v-for="(item, i) in carouselList"
						:key="item.id"
						class="dot"
						:class="{ 'is-on': heroIndex === i }"
					></view>
				</view>
			</view>

			<!-- ===== 常用功能 =====
			     五个圆形图标入口。这里放的都是**真有页面**的功能：
			     领券中心 / 我的订单 / 浏览足迹 / 收货地址 / 全部分类。
			     设计图上的「限时秒杀」「充值中心」本项目没有对应页面与业务，
			     不摆上去当摆设（点了没反应比没有更糟）。 -->
			<view class="fn-card">
				<view class="sec-head">
					<view class="sec-bar"></view>
					<text class="sec-title">常用功能</text>
				</view>
				<view class="fn-grid">
					<view v-for="f in FUNCTIONS" :key="f.label" class="fn-item" @click="goFunction(f)">
						<view class="fn-icon" :style="{ background: f.bg }">
							<text class="fn-glyph">{{ f.icon }}</text>
						</view>
						<text class="fn-name">{{ f.label }}</text>
					</view>
				</view>
			</view>

			<!-- ===== 人气好物 =====
			     数据取自真实热销榜（成交量排出来的），不是按价格或随机挑的。 -->
			<view v-if="hotList.length" class="hot-card">
				<view class="sec-head">
					<view class="sec-bar"></view>
					<text class="sec-title">人气好物</text>
					<text class="sec-more" @click="goHotPage">更多 ›</text>
				</view>
				<scroll-view scroll-x class="hot-scroll" :show-scrollbar="false">
					<view class="hot-row">
						<view
							v-for="p in hotShow"
							:key="p.id"
							class="hot-item"
							@click="goDetail(p)"
						>
							<view class="hot-thumb">
								<image class="hot-pic" :src="imgOf(p)" mode="aspectFill" lazy-load />
							</view>
							<text class="hot-name ellipsis-2">{{ p.name }}</text>
							<text class="hot-price tnum">￥{{ yuan(p.price) }}</text>
						</view>
					</view>
				</scroll-view>
			</view>

			<!-- ===== 商品列表 ===== -->

			<!-- 加载骨架：比一行「加载中」更少跳动 -->
			<view v-if="loading && !products.length" class="grid">
				<view v-for="n in 4" :key="n" class="skeleton">
					<view class="skeleton-thumb"></view>
					<view class="skeleton-line" style="width: 82%"></view>
					<view class="skeleton-line" style="width: 40%"></view>
				</view>
			</view>

			<!-- 失败态：给重试入口，而不是只留一行红字 -->
			<view v-else-if="error" class="empty">
				<text class="empty-icon">😵</text>
				<text class="empty-text">{{ error }}</text>
				<view class="empty-btn" @click="loadProducts(true)">重新加载</view>
			</view>

			<!-- 空结果：暂无商品 / 全缺货 -->
			<view v-else-if="isEmpty" class="empty">
				<text class="empty-icon">📦</text>
				<text class="empty-text">{{ emptyText }}</text>
			</view>

			<view v-else class="grid">
				<!-- 每个卡片外面必须包一层页面自己的 .cell：
				     小程序里 <product-card> 的宿主节点只带作用域属性（data-v-xxx），
				     不带组件内部的 .product-card 类名，页面样式直接选它选不中。 -->
				<view v-for="item in products" :key="item.id" class="cell">
					<product-card
						:item="item"
						:hot="hotIds.indexOf(Number(item.id)) > -1"
						@select="goDetail"
					/>
				</view>
			</view>
		</view>
	</view>
</template>

<script>
import AppHeader from '@/components/app-header.vue'
import TabBar from '@/components/tab-bar.vue'
import ProductCard from '@/components/product-card.vue'
import { visibleProducts } from '@/common/product'
import { getProductList, getHotProducts, getHomeSettings, fullImage } from '@/api/request'

// 兜底 Banner：管理端没配轮播图时顶上。
// 用双色卡面 + 运营文案，而不是「纯色占位图」—— 色块在任何网络下都画得出来，
// 文字也永远清晰；真图素材到位后，管理端一配就自动切成图片。
//
// 首屏严格照 UI 图：左紫（🚀）| 右蓝，标签「好物精选」+ 标题 + 副标题。
// bgLeft / bgRight 分别对应左右两块，接缝在 39% 处（设计图量出来的）。
const FALLBACK_CAROUSEL = [
	{
		tag: '好物精选',
		title: '严选品质 好物云集',
		sub: '正品保障 · 极速发货',
		emoji: '🚀',
		bgLeft: 'linear-gradient(180deg, #a555f6 0%, #8b54f0 100%)',
		bgRight: 'linear-gradient(90deg, #1e9ce9 0%, #4daaf1 45%, #6760e9 100%)',
	},
	{
		tag: '新品首发',
		title: '智享生活 新升级',
		sub: '全场包邮 · 7 天无理由退换',
		emoji: '🛍️',
		bgLeft: 'linear-gradient(180deg, #7d5cf7 0%, #6a4bef 100%)',
		bgRight: 'linear-gradient(90deg, #5b7bf6 0%, #6f6cf6 50%, #8f5cf3 100%)',
	},
	{
		tag: '无忧退换',
		title: '品质服务 全程安心',
		sub: '7 天无理由 · 售后无忧',
		emoji: '🛡️',
		bgLeft: 'linear-gradient(180deg, #a05cf0 0%, #8b4fe8 100%)',
		bgRight: 'linear-gradient(90deg, #3f8fe8 0%, #6f7ef2 50%, #a05ce8 100%)',
	},
]

/**
 * 常用功能入口。
 * ⚠ 只列**真有页面**的：点击一定能到达目的地。
 *   设计图上的「限时秒杀」「充值中心」在项目里没有页面/业务，
 *   摆上去只会变成「点了没反应」，所以不列。
 */
const FUNCTIONS = [
	{ label: '限时秒杀', icon: '⚡', bg: '#ffe9e1', type: 'flash' },
	{ label: '领券中心', icon: '🎫', bg: '#ffe4f0', type: 'coupon' },
	{ label: '人气好物', icon: '🔥', bg: '#ffeed8', type: 'hot' },
	{ label: '浏览足迹', icon: '👣', bg: '#e4efff', type: 'footprint' },
	{ label: '全部分类', icon: '🗂️', bg: '#ede5ff', type: 'category' },
]

// 商品无图时的兜底：纯灰底 SVG（data URI），不依赖任何在线占位图服务 ——
// 无网或微信校验域名时在线图本身就加载不出来，等于给兜底引入新的失败点。
const FALLBACK_PRODUCT_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
	)

const DEFAULT_SETTINGS = () => ({
	hot: { enabled: true, productIds: [] },
	new: { enabled: true, productIds: [], days: 7 },
	sale: { enabled: true, productIds: [], startTime: '10:00', endTime: '12:00' },
	carousel: [],
})

export default {
	components: { AppHeader, TabBar, ProductCard },
	data() {
		return {
			allProducts: [],
			loading: false,
			error: '',
			loaded: false,
			hotList: [],
			homeSettings: DEFAULT_SETTINGS(),
			showBackTop: false,
			heroIndex: 0,
			// ⚠ 模块级常量要挂进 data，template 才拿得到（否则 v-for 静默渲染成空）
			FUNCTIONS,
		}
	},
	computed: {
		/* ===== 轮播图：过滤启用项、按 sort 升序，空则回退本地渐变卡 ===== */
		carouselList() {
			const rows = Array.isArray(this.homeSettings.carousel) ? this.homeSettings.carousel : []
			const active = rows
				.filter((c) => c && c.enabled !== false && c.image)
				.sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0))
				.map((c, i) => ({
					id: c.id != null ? c.id : `cfg-${i}`,
					image: fullImage(c.image),
					alt: c.alt || '',
					link: c.link || '',
					bgLeft: '',
					bgRight: '',
					tag: '',
					title: '',
					sub: '',
					emoji: '',
				}))
			if (active.length) return active
			return FALLBACK_CAROUSEL.map((c, i) => ({ id: i, image: '', link: '', ...c }))
		},

		/** 买家可见的商品：在架 + 有货（首页不做分类过滤） */
		buyerProducts() {
			return visibleProducts(this.allProducts)
		},

		/** 人气好物横滑区：取热销榜前 10 个「在架 + 有货」的（榜单里可能有已下架的） */
		hotShow() {
			const onShelf = new Set(this.buyerProducts.map((p) => Number(p.id)))
			return (this.hotList || [])
				.filter((p) => onShelf.has(Number(p.id)))
				.slice(0, 10)
		},

		/**
		 * 热销榜**前三名**的 id —— 商品卡上的「热卖」角标取自它。
		 * 只用前三：榜单拉的是全量（为了给指定商品查销量），
		 * 但角标要是把全榜都标上，几乎每张卡都带红标，等于没标。
		 */
		hotIds() {
			return (this.hotList || [])
				.slice(0, 3)
				.map((item) => Number(item.id))
				.filter((n) => Number.isFinite(n))
		},

		/** 首页商品流恒为全量在架有货（搜索已移到独立搜索页） */
		products() {
			return this.buyerProducts
		},

		isEmpty() {
			return !this.loading && !this.products.length
		},

		soldOut() {
			const onShelf = (this.allProducts || []).filter(
				(p) => typeof p?.status !== 'string' || p.status === 'on'
			)
			return Math.max(0, onShelf.length - this.buyerProducts.length)
		},

		/* 首页搜索已移到独立搜索页，这里只剩「全站暂无商品 / 全缺货」这两种空态 */
		emptyText() {
			if (this.soldOut) return '商品暂时都缺货了'
			return '暂时没有商品'
		},

		},
	onLoad() {
		this.loadProducts()
		this.loadHot()
		this.loadHomeSettings()
	},
	onPageScroll(e) {
		// 滚过约一屏半才亮出置顶按钮，避免一直挂在角上碍事
		this.showBackTop = (e && e.scrollTop) > 300
	},
	onPullDownRefresh() {
		Promise.all([this.loadProducts(true), this.loadHot(), this.loadHomeSettings()]).finally(() => {
			uni.stopPullDownRefresh()
		})
	},
	methods: {
		async loadProducts(force = false) {
			if (this.loading) return
			if (this.loaded && !force) return
			this.loading = true
			this.error = ''
			try {
				const data = await getProductList()
				this.allProducts = Array.isArray(data && data.list) ? data.list : []
				this.loaded = true
			} catch (err) {
				this.error = (err && err.message) || '获取商品列表失败'
				this.allProducts = []
			} finally {
				this.loading = false
			}
		},

		async loadHot() {
			try {
				/* 拉**完整榜单**而不是只拉前三：管理端在 home-settings 里指定的「热销榜商品」
				   未必在成交量前三（本机就把魅族22 指定成了榜一，它实际排第 6），
				   只拉前三就查不到它的真实销量，卡片只能退回「精选商品」。
				   拉全榜后，被指定的商品只要真有成交就能显示真实件数 —— 依然不编数字。 */
				const data = await getHotProducts(100)
				this.hotList = Array.isArray(data) ? data : []
			} catch (e) {
				// 拉不到就老实显示「暂无成交」，既不编数据也不让首页报错
				this.hotList = []
			}
		},

		async loadHomeSettings() {
			try {
				const data = await getHomeSettings()
				const saved = data && data.settings
				if (saved) this.homeSettings = { ...DEFAULT_SETTINGS(), ...saved }
			} catch (e) {
				// 配置不可用时继续用首页默认内容
			}
		},

		/**
		 * 两页式搜索：点搜索框先进「输入页」（历史 / 热搜榜 / 类目），
		 * 在那里确认或提交关键词后才跳「结果页」。首页不携带关键词。
		 */
		onSearch() {
			uni.navigateTo({
				url: '/pages/search/index',
				fail: () => uni.showToast({ title: '打开搜索页失败', icon: 'none' }),
			})
		},

		goDetail(item) {
			if (!item || item.id == null) return
			uni.navigateTo({
				url: `/pages/product/index?id=${encodeURIComponent(item.id)}`,
				fail: () => uni.showToast({ title: '打开商品详情失败', icon: 'none' }),
			})
		},

		goTop() {
			uni.pageScrollTo({ scrollTop: 0, duration: 300 })
		},

		goCategoryPage() {
			uni.navigateTo({
				url: '/pages/category/index',
				fail: () => uni.showToast({ title: '打开全部分类失败', icon: 'none' }),
			})
		},

		/** 常用功能入口分发（每个目标都是真实存在的页面） */
		goFunction(f) {
			if (!f) return
			const to = (url) => uni.navigateTo({ url, fail: () => uni.showToast({ title: '打开失败', icon: 'none' }) })
			if (f.type === 'flash') return to('/pages/flash/index')
			if (f.type === 'coupon') return to('/pages/coupon-center/index')
			if (f.type === 'hot') return to('/pages/hot/index')
			if (f.type === 'footprint') return to('/pages/footprint/index')
			if (f.type === 'address') {
				if (!uni.getStorageSync('token')) return to('/pages/login/index')
				return to('/pages/address/index')
			}
			if (f.type === 'order') {
				// 订单页是 tabBar 页，必须用 switchTab（对 tab 页用 navigateTo 会失败）
				if (!uni.getStorageSync('token')) return to('/pages/login/index')
				return uni.switchTab({
					url: '/pages/order/index',
					fail: () => to('/pages/login/index'),
				})
			}
			if (f.type === 'category') return this.goCategoryPage()
		},

		goHotPage() {
			uni.navigateTo({
				url: '/pages/hot/index',
				fail: () => uni.showToast({ title: '打开人气好物失败', icon: 'none' }),
			})
		},

		/** 商品图：走统一的 fullImage（后端存的是相对路径） */
		imgOf(p) {
			return fullImage(p && p.image) || FALLBACK_PRODUCT_IMG
		},
		yuan(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},

		onHeroChange(e) {
			this.heroIndex = (e && e.detail && e.detail.current) || 0
		},

		goCarousel(item) {
			if (!item || !item.link) return
			uni.showToast({ title: `跳转：${item.link}`, icon: 'none' })
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	/* 设计图是整屏一致的浅蓝灰底，不做渐变 —— 渐变会让顶栏与内容之间出现一道色差 */
	background: var(--bg-page);
}

.body {
	padding: 20rpx 32rpx 180rpx;
}

/* ===== 轮播 ===== */
.hero-wrap {
	position: relative;
}

.hero {
	height: 256rpx;
	border-radius: 28rpx;
	overflow: hidden;
	box-shadow: 0 16rpx 36rpx rgba(87, 96, 233, 0.22);
}

.hero-slide {
	position: relative;
	width: 100%;
	height: 100%;
	overflow: hidden;
	color: #fff;
}

.hero-img {
	width: 100%;
	height: 100%;
}

/* 左右两块色板：接缝在 39%，是硬边。
   用两条 absolute 面板拼，而不是一条 linear-gradient —— 渐变接缝一定糊。 */
.hs-panel {
	position: absolute;
	top: 0;
	bottom: 0;
	left: 0;
	width: 39%;
}

.hs-panel-right {
	left: 39%;
	width: 61%;
}

/* 左侧主视觉区（设计图里是 3D 火箭插画，这里用 🚀 顶） */
.hs-art {
	position: absolute;
	top: 0;
	bottom: 0;
	left: 0;
	width: 39%;
	display: flex;
	align-items: center;
	justify-content: center;
}

.hs-emoji {
	font-size: 112rpx;
	line-height: 1;
	transform: rotate(-18deg);
	filter: drop-shadow(0 12rpx 18rpx rgba(56, 16, 110, 0.3));
}

/* 右侧文案区：标签 / 标题 / 副标题 左对齐竖排 */
.hs-copy {
	position: absolute;
	top: 0;
	bottom: 0;
	left: 39%;
	right: 0;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	justify-content: center;
	padding: 0 36rpx 20rpx 30rpx;
	box-sizing: border-box;
}

.hs-tag {
	padding: 5rpx 22rpx;
	border-radius: var(--radius-pill);
	background: rgba(255, 255, 255, 0.24);
	font-size: 22rpx;
	line-height: 1.45;
	color: #fff;
	letter-spacing: 1rpx;
	margin-bottom: 16rpx;
}

.hs-title {
	font-size: 40rpx;
	font-weight: 800;
	color: #fff;
	line-height: 1.2;
	white-space: nowrap;
}

.hs-sub {
	margin-top: 14rpx;
	font-size: 26rpx;
	color: rgba(255, 255, 255, 0.92);
	white-space: nowrap;
}

/* 指示点：居中在右侧蓝色面板上（设计图就是压在文案块下方，不是整卡居中），
   当前页是一条白色胶囊 */
.dots {
	position: absolute;
	left: 39%;
	right: 0;
	bottom: 22rpx;
	display: flex;
	justify-content: center;
	gap: 10rpx;
	z-index: 2;
}

.dot {
	width: 10rpx;
	height: 10rpx;
	border-radius: var(--radius-pill);
	background: rgba(255, 255, 255, 0.45);
	transition: width 0.2s ease, background-color 0.2s ease;
}

.dot.is-on {
	width: 30rpx;
	background: #fff;
}

/* ===== 区块标题（常用功能 / 人气好物 共用） ===== */
.sec-head {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 0 16rpx 24rpx;
}

/* 标题左侧的短竖条：设计图取色 #7260f0，实心紫，不是渐变 */
.sec-bar {
	flex: none;
	width: 8rpx;
	height: 34rpx;
	border-radius: 4rpx;
	background: linear-gradient(180deg, #7a5ff4 0%, #6b46f0 100%);
}

.sec-title {
	flex: none;
	font-size: 34rpx;
	font-weight: 800;
	color: #1a2233;
	letter-spacing: 1rpx;
}

.sec-more {
	flex: 1;
	text-align: right;
	font-size: 24rpx;
	color: #9aa6b8;
}

/* ===== 常用功能 ===== */
.fn-card {
	margin-top: 32rpx;
	margin-bottom: 24rpx;
	padding: 26rpx 12rpx 16rpx;
	background: var(--bg-card);
	border-radius: 24rpx;
	box-shadow: 0 6rpx 22rpx rgba(15, 35, 70, 0.05);
}

.fn-grid {
	display: flex;
}

.fn-item {
	width: 20%;
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
	padding: 8rpx 0 10rpx;
}

/* 圆形浅色底 + 图形：底色按设计图逐个取色（详见 FUNCTIONS 里的 bg） */
.fn-icon {
	width: 104rpx;
	height: 104rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
}

.fn-glyph {
	font-size: 46rpx;
	line-height: 1;
}

.fn-name {
	max-width: 100%;
	font-size: 24rpx;
	color: #2b3445;
	white-space: nowrap;
}

/* ===== 人气好物（横向滚动） ===== */
.hot-card {
	margin-bottom: 24rpx;
	padding: 26rpx 0 24rpx;
	background: var(--bg-card);
	border-radius: 24rpx;
	box-shadow: 0 6rpx 22rpx rgba(15, 35, 70, 0.05);
	/* 横滑区最后一张卡会探出卡片右缘：overflow 兜住，让它被圆角裁掉而不是糊在页面上
	   （小程序端 scroll-view 原生就裁，这条主要是 H5 端保险） */
	overflow: hidden;
}

.hot-scroll {
	width: 100%;
}

.hot-row {
	display: flex;
	gap: 16rpx;
	padding: 0 20rpx;
}

/* 176rpx ≈ 设计图里一屏露出「3 个整卡 + 第 4 个露边」 */
.hot-item {
	flex: none;
	width: 176rpx;
	display: flex;
	flex-direction: column;
}

.hot-thumb {
	width: 176rpx;
	height: 176rpx;
	border-radius: 16rpx;
	overflow: hidden;
	background: #f0f3f7;
}

.hot-pic {
	width: 100%;
	height: 100%;
}

.hot-name {
	margin-top: 14rpx;
	padding: 0 2rpx;
	font-size: 24rpx;
	line-height: 1.4;
	color: #2b3445;
	min-height: 68rpx;
}

.hot-price {
	margin-top: 6rpx;
	padding: 0 2rpx;
	font-size: 30rpx;
	font-weight: 800;
	color: #e43630;
}

/* ===== 商品区 ===== */
.grid {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
}

/* 两列各占 48.8%（屏宽 750rpx 时列间距约 18rpx），按真实屏宽自适应；
   奇数件时末件靠左，右侧留白 —— 比固定宽度更贴合任意屏宽。

   ⚠ 宽度必须挂在页面自己的 .cell / .skeleton 上。
   之前写成 `.grid > .product-card`，编译到小程序后是
   `.grid > .product-card[data-v-xxx]`，而 <product-card> 宿主节点只有
   `data-v-xxx`、没有 `product-card` 这个类，规则**一条都匹配不上**，
   卡片退化成按内容撑宽 —— 小程序里看到的就是商品列表错位。
   不要用 calc(100% - 16rpx)：部分基础库对 calc 里的 rpx 处理不一致。 */
.cell {
	width: 48.6%;
	margin-bottom: 20rpx;
	min-width: 0;
	box-sizing: border-box;
}

/* ===== 骨架屏 ===== */
.skeleton {
	width: 48.6%;
	margin-bottom: 20rpx;
	background: var(--bg-card);
	border-radius: 24rpx;
	overflow: hidden;
	box-shadow: 0 6rpx 22rpx rgba(15, 35, 70, 0.05);
}

.skeleton-thumb {
	width: 100%;
	height: 260rpx;
	background: #f0f3f7;
}

.skeleton-line {
	height: 24rpx;
	margin: 20rpx;
	border-radius: 8rpx;
	background: #eef2f7;
}

.skeleton-line + .skeleton-line {
	margin-top: -4rpx;
	margin-bottom: 24rpx;
}

/* ===== 空 / 错误态 ===== */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 18rpx;
	padding: 90rpx 40rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.empty-icon {
	font-size: 72rpx;
}

.empty-text {
	font-size: 27rpx;
	color: var(--text-3);
	text-align: center;
}

.empty-btn {
	margin-top: 10rpx;
	padding: 14rpx 40rpx;
	border-radius: var(--radius-pill);
	background: linear-gradient(90deg, #4a6ff5 0%, #7d5bee 100%);
	color: #fff;
	font-size: 26rpx;
	font-weight: 600;
}

/* ===== 置顶按钮 ===== */
.back-top {
	position: fixed;
	right: 28rpx;
	bottom: 200rpx;
	z-index: 25;	width: 84rpx;
	height: 84rpx;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.95);
	border: 1rpx solid var(--border-soft);
	box-shadow: 0 6rpx 20rpx rgba(15, 23, 42, 0.14);
	display: flex;
	align-items: center;
	justify-content: center;
	transition: transform 0.15s ease, box-shadow 0.15s ease;
}

/**
 * H5 桌面浏览器：页面内容限宽居中后，回顶按钮要贴**内容区**右边缘，而不是屏幕右边缘。
 * ⚠ 只能写在这里，不能放 App.vue 的全局样式 —— scoped 会给选择器加上 [data-v-x]，
 *   优先级比全局的 .back-top 高，全局那条 right 会被上面这条直接盖掉（实测没生效才发现）。
 */

.back-top-icon {
	font-size: 26rpx;
	color: var(--text-2);
}

.back-top:active {
	transform: scale(0.9);
	box-shadow: 0 2rpx 10rpx rgba(15, 23, 42, 0.18);
}
</style>
