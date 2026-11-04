<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 顶部：搜索框 + 搜索按钮 ===== -->
		<view class="top">
			<view class="back" @click="goBack">‹</view>
			<view class="search">
				<text class="search-icon">🔍</text>
				<input
					class="search-input ellipsis"
					type="text"
					confirm-type="search"
					:value="keyword"
					:focus="true"
					@input="onInput"
					@confirm="doSearch"
				/>
				<text v-if="keyword" class="search-clear" @click="onClear">✕</text>
			</view>
			<view class="go" @click="goInput">搜索</view>
		</view>

		<!-- ===== 排序栏 ===== -->
		<view class="sortbar">
			<view
				v-for="s in SORTS"
				:key="s.key"
				class="sort-item"
				:class="{ 'is-on': sort === s.key }"
				@click="setSort(s.key)"
			>
				<text class="sort-text">{{ s.label }}</text>
				<text v-if="s.key === 'price'" class="sort-arrow">{{ priceAsc ? '↑' : '↓' }}</text>
			</view>
		</view>

		<!-- ===== 类目筛选（横向滚动，取真实类目） ===== -->
		<scroll-view class="filters" scroll-x :show-scrollbar="false">
			<view class="filters-inner">
				<view class="filter" :class="{ 'is-on': cat === '' }" @click="setCat('')">
					<text class="filter-text">全部</text>
				</view>
				<view
					v-for="c in catOptions"
					:key="c"
					class="filter"
					:class="{ 'is-on': cat === c }"
					@click="setCat(c)"
				>
					<text class="filter-text">{{ c }}</text>
				</view>
			</view>
		</scroll-view>

		<!-- ===== 结果计数 ===== -->
		<view v-if="!loading && !error" class="count">
			<text>为您找到 </text>
			<text class="count-num tnum">{{ total }}</text>
			<text> 件「{{ keyword }}」相关商品</text>
		</view>

		<!-- ===== 商品网格 ===== -->
		<view class="body">
			<view v-if="loading" class="grid">
				<view v-for="n in 4" :key="n" class="skeleton">
					<view class="sk-thumb"></view>
					<view class="sk-line" style="width: 84%"></view>
					<view class="sk-line" style="width: 46%"></view>
				</view>
			</view>

			<view v-else-if="error" class="empty">
				<text class="empty-icon">😵</text>
				<text class="empty-text">{{ error }}</text>
				<view class="empty-btn" @click="load(true)">重新加载</view>
			</view>

			<view v-else-if="!rows.length" class="empty">
				<text class="empty-icon">📦</text>
				<text class="empty-text">{{ emptyText }}</text>
				<view class="empty-btn" @click="goInput">换个关键词</view>
			</view>

			<view v-else class="grid">
				<view v-for="p in rows" :key="p.id" class="card" @click="goDetail(p)">
					<image v-if="imgOf(p)" class="thumb" :src="imgOf(p)" mode="aspectFill" lazy-load />
					<view v-else class="thumb thumb-ph"></view>
					<text class="name ellipsis-2">{{ p.name }}</text>
					<view class="line">
						<text class="price tnum">￥{{ yuan(p.price) }}</text>
						<text v-if="soldOf(p) !== null" class="sold tnum">已售 {{ soldText(soldOf(p)) }}</text>
					</view>
				</view>
			</view>

			<text v-if="rows.length" class="foot">— 已显示全部 {{ total }} 件 —</text>
		</view>
	</view>
</template>

<script>
import { getProductList, getSoldMap, getRatingMap, fullImage } from '@/api/request'
import { visibleProducts, searchableText } from '@/common/product'
import { addHistory } from '@/common/search-history'

/**
 * 商品自带的类目列表：`category` 是单值、`categories` 是数组（两张列都存在的情况很常见）。
 * 注意这不是 common/categories.js 里那套前端类目字典 —— 这里要的是商品**自己**标的类目。
 */
const catListOf = (p) => {
	const one = typeof (p && p.category) === 'string' ? p.category.trim() : ''
	const many = Array.isArray(p && p.categories) ? p.categories : []
	return [one, ...many].filter((v) => typeof v === 'string' && v)
}

/** 排序项：综合 / 销量 / 价格（价格再点一次反向）；好评率排在最后 */
const SORTS = [
	{ key: 'default', label: '综合' },
	{ key: 'sold', label: '销量' },
	{ key: 'price', label: '价格' },
	{ key: 'rate', label: '好评率' },
]

const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
	)

export default {
	data() {
		return {
			keyword: '',
			sort: 'default',
			priceAsc: false,
			cat: '',
			allProducts: [],
			soldMap: {},
			rateMap: {},
			loading: false,
			error: '',
			SORTS,
			FALLBACK_IMG,
		}
	},
	computed: {
		/** 命中关键词 + 在架有货（买家可见性仍在前端收口） */
		matched() {
			const kw = String(this.keyword || '').trim().toLowerCase()
			if (!kw) return []
			return visibleProducts(this.allProducts).filter((p) => searchableText(p).includes(kw))
		},
		/** 结果里的真实类目（去重，横排可滚） */
		catOptions() {
			const out = []
			this.matched.forEach((p) => {
				catListOf(p).forEach((c) => {
					if (out.indexOf(c) < 0) out.push(c)
				})
			})
			return out.slice(0, 8)
		},
		/** 类目筛选后的结果 */
		filtered() {
			if (!this.cat) return this.matched
			return this.matched.filter((p) => catListOf(p).indexOf(this.cat) > -1)
		},
		rows() {
			const list = this.filtered.slice()
			if (this.sort === 'sold') {
				list.sort((a, b) => (this.soldOf(b) ?? -1) - (this.soldOf(a) ?? -1))
			} else if (this.sort === 'price') {
				list.sort((a, b) => (this.priceAsc ? 1 : -1) * (Number(a.price) - Number(b.price)))
			} else if (this.sort === 'rate') {
				list.sort((a, b) => this.rateOf(b) - this.rateOf(a))
			}
			return list
		},
		total() {
			return this.filtered.length
		},
		emptyText() {
			return this.cat ? `该类目下没有匹配「${this.keyword}」的商品` : `没有找到「${this.keyword}」相关商品`
		},
	},
	methods: {
		yuan(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},
		imgOf(p) {
			const imgs = Array.isArray(p && p.images) ? p.images : []
			return fullImage(imgs[0] || (p && p.image)) || FALLBACK_IMG
		},
		/** 没成交记录的商品返回 null —— 页面上就不显示「已售」，不编 0 */
		soldOf(p) {
			// 与 picks / shop 一致：sold-map 可能用 productId 也可能用数字 id 做键，两个都试
			const map = this.soldMap || {}
			const v = map[p.productId] != null ? map[p.productId] : map[String(Number(p && p.id))]
			return Number.isFinite(Number(v)) ? Number(v) : null
		},
		soldText(n) {
			return n >= 10000 ? (n / 10000).toFixed(1) + '万' : String(n)
		},
		/** 好评率 = 好评数 / 评价总数；没有评价按 0 参与排序（拿不到就不显示） */
		rateOf(p) {
			const r = this.rateMap[String(Number(p && p.id))]
			if (!r || !r.total) return 0
			return r.good / r.total
		},
		setSort(key) {
			if (key === 'price' && this.sort === 'price') {
				this.priceAsc = !this.priceAsc
				return
			}
			this.sort = key
		},
		setCat(c) {
			this.cat = c
		},
		onInput(e) {
			this.keyword = e && e.detail ? e.detail.value : ''
		},
		onClear() {
			this.keyword = ''
		},
		doSearch() {
			const kw = String(this.keyword || '').trim()
			if (!kw) return
			addHistory(kw)
			uni.redirectTo({
				url: '/pages/search-list/index?kw=' + encodeURIComponent(kw),
			})
		},
		/** 点「搜索」回到输入页改词 */
		goInput() {
			uni.redirectTo({ url: '/pages/search/index' })
		},
		async load(force = false) {
			if (this.loading) return
			this.loading = true
			this.error = ''
			try {
				const tasks = [getProductList(), getSoldMap(), getRatingMap()]
				const [list, sold, rate] = await Promise.all(
					tasks.map((p) => p.catch(() => null))
				)
				if (force || !this.allProducts.length) {
					// ⚠ /products 返回的是 { list, total, page, pageSize }，不是数组
					this.allProducts = Array.isArray(list)
						? list
						: list && Array.isArray(list.list)
						? list.list
						: []
				}
				// 销量 / 好评率拿不到就留空字典：排序会按 0 处理，但不会显示假数字
				this.soldMap = sold && typeof sold === 'object' ? sold : {}
				this.rateMap = rate && typeof rate === 'object' ? rate : {}
			} catch (err) {
				this.error = (err && err.message) || '搜索失败'
			} finally {
				this.loading = false
			}
		},
		goDetail(p) {
			if (!p || p.id == null) return
			uni.navigateTo({
				url: `/pages/product/index?id=${encodeURIComponent(p.id)}`,
				fail: () => uni.showToast({ title: '打开商品失败', icon: 'none' }),
			})
		},
		/** 搜索结果是「终点页」：不管从哪进来，退出的落点都是首页 */
		goBack() {
			uni.reLaunch({ url: '/pages/index/index' })
		},
	},
	/** 物理返回键同样直接回首页（H5 浏览器的返回键不受控，仍有 ‹ 箭头兜底） */
	onBackPress() {
		this.goBack()
		return true
	},
	onLoad(query) {
		/**
		 * ⚠ kw 是上页用 encodeURIComponent 传过来的，各端解码行为不一致：
		 *   H5 的 hash 路由下拿到的是 `%E8%8B%B1%E5%AF%AF` 这种原样字符串，
		 *   直接存历史就会出现「历史搜索」里一排百分号乱码。
		 *   这里显式解一次；已经是中文时 decodeURIComponent 是幂等的，解不开就保持原样。
		 */
		let kw = String((query && query.kw) || '')
		try {
			kw = decodeURIComponent(kw)
		} catch (e) {
			/* 不是合法转义串（比如含裸 %）就原样用 */
		}
		this.keyword = kw.trim()
		addHistory(this.keyword)
		this.load()
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: calc(40rpx + env(safe-area-inset-bottom));
}

/* ===== 顶部 ===== */
.top {
	display: flex;
	align-items: center;
	gap: 18rpx;
	padding: calc(14rpx + var(--nav-top)) 28rpx 16rpx;
	background: var(--bg-card);
}

.back {
	flex: none;
	width: 44rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 48rpx;
	font-weight: 300;
	color: var(--text-1);
	line-height: 1;
}

.search {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 10rpx;
	height: 68rpx;
	padding: 0 22rpx;
	border-radius: var(--radius-pill);
	background: #f4f6fa;
	border: 2rpx solid var(--brand-1);
}

.search-icon {
	flex: none;
	font-size: 24rpx;
	opacity: 0.55;
}

.search-input {
	flex: 1;
	min-width: 0;
	font-size: 26rpx;
	color: var(--text-1);
}

.search-clear {
	flex: none;
	width: 34rpx;
	height: 34rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #dbe1ea;
	color: #fff;
	font-size: 20rpx;
}

.go {
	flex: none;
	padding: 12rpx 28rpx;
	border-radius: 999rpx;
	background: var(--brand-grad);
	color: #fff;
	font-size: 25rpx;
	font-weight: 700;
}

/* ===== 排序栏 ===== */
.sortbar {
	display: flex;
	align-items: center;
	justify-content: space-around;
	padding: 22rpx 0 18rpx;
	background: var(--bg-card);
	border-bottom: 1rpx solid var(--border-soft);
}

.sort-item {
	display: flex;
	align-items: center;
	gap: 4rpx;
	padding: 0 8rpx;
}

.sort-text {
	font-size: 26rpx;
	color: var(--text-2);
}

.sort-item.is-on .sort-text {
	color: var(--brand-1);
	font-weight: 800;
}

.sort-arrow {
	font-size: 22rpx;
	color: var(--brand-1);
}

/* ===== 类目筛选 ===== */
.filters {
	white-space: nowrap;
	background: var(--bg-card);
	padding: 20rpx 0;
}

.filters-inner {
	display: inline-flex;
	align-items: center;
	gap: 16rpx;
	padding: 0 24rpx;
}

.filter {
	flex: none;
	padding: 12rpx 26rpx;
	border-radius: 999rpx;
	background: #f2f4f9;
}

.filter.is-on {
	background: #eef2ff;
}

.filter-text {
	font-size: 24rpx;
	color: var(--text-2);
}

.filter.is-on .filter-text {
	color: var(--brand-1);
	font-weight: 700;
}

/* ===== 计数 ===== */
.count {
	padding: 22rpx 32rpx 4rpx;
	font-size: 24rpx;
	color: var(--text-3);
}

.count-num {
	color: var(--price);
	font-weight: 800;
}

/* ===== 网格 ===== */
.body {
	padding: 20rpx 24rpx 0;
}

.grid {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
}

.card {
	width: calc((100% - 18rpx) / 2);
	margin-bottom: 20rpx;
	padding-bottom: 20rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
	overflow: hidden;
}

.thumb {
	width: 100%;
	height: 300rpx;
	background: #eef2f7;
}

.thumb-ph {
	background: linear-gradient(135deg, #f7f9fc, #eef2f7);
}

.name {
	display: block;
	margin: 18rpx 18rpx 0;
	font-size: 26rpx;
	font-weight: 600;
	line-height: 1.45;
	color: var(--text-1);
}

.line {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 10rpx;
	margin: 14rpx 18rpx 0;
}

.price {
	font-size: 31rpx;
	font-weight: 800;
	color: var(--price);
}

.sold {
	font-size: 20rpx;
	color: var(--text-3);
}

/* ===== 骨架 / 空态 ===== */
.skeleton {
	width: calc((100% - 18rpx) / 2);
	margin-bottom: 20rpx;
	padding-bottom: 24rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	overflow: hidden;
}

.sk-thumb {
	width: 100%;
	height: 300rpx;
	background: #eef2f7;
}

.sk-line {
	height: 24rpx;
	margin: 20rpx 18rpx 0;
	border-radius: 8rpx;
	background: #eef2f7;
}

.sk-line + .sk-line {
	margin-top: 14rpx;
}

.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 18rpx;
	padding: 100rpx 40rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
}

.empty-icon {
	font-size: 72rpx;
}

.empty-text {
	font-size: 26rpx;
	color: var(--text-3);
	text-align: center;
}

.empty-btn {
	margin-top: 10rpx;
	padding: 14rpx 40rpx;
	border-radius: var(--radius-pill);
	background: var(--brand-grad);
	color: #fff;
	font-size: 25rpx;
	font-weight: 600;
}

/* ===== 底部 ===== */
.foot {
	display: block;
	padding: 20rpx 0 10rpx;
	text-align: center;
	font-size: 22rpx;
	color: var(--text-3);
}

/**
 * 让开微信右上角胶囊按钮。
 *
 * 胶囊是微信画在右上角的**固定尺寸**原生控件：实测宽 87px、右边缘距屏幕 7px，
 * 合计占住右侧 94px。自绘导航栏不把它推开，右侧的动作按钮就会被盖住。
 *
 * ⚠ 这里必须用 px，不能用 rpx：
 *   胶囊不随屏幕宽度缩放，而 rpx 会等比缩放 —— 140rpx 在 375px 屏上只有 70px、
 *   在 430px 屏上 80px，两边都对不上 94px。取 100px = 94px 需求 + 6px 余量。
 *
 * H5 / App 没有胶囊，靠 #ifdef 排除。
 */
.top {
	padding-right: 100px;
}
</style>
