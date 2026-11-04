<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 顶部渐变头 ===== -->
		<view class="hero">
			<view class="hero-blob"></view>
			<view class="hero-top">
				<view class="hero-btn" @click="goBack"><text class="hero-arrow">‹</text></view>
				<text class="hero-title">更多好物</text>
				<view class="hero-btn" @click="goSearch"><text class="hero-search">🔍</text></view>
			</view>
			<text class="hero-sub">YOUPIN PICKS · 每日精选</text>
			<view class="hero-tags">
				<text v-for="t in SELLING_POINTS" :key="t" class="hero-tag">{{ t }}</text>
			</view>
		</view>

		<!-- ===== 白色面板 ===== -->
		<view class="panel">
			<!-- 分类（横向滚动） -->
			<scroll-view scroll-x class="cat-scroll" :show-scrollbar="false">
				<view class="cat-row">
					<view
						v-for="c in cats"
						:key="c.key"
						class="cat"
						:class="{ 'is-on': c.key === activeCat }"
						@click="activeCat = c.key"
					>
						<text class="cat-txt">{{ c.label }}</text>
					</view>
				</view>
			</scroll-view>

			<!-- 排序 + 筛选 -->
			<view class="sortbar">
				<view class="sorts">
					<view
						v-for="s in SORTS"
						:key="s.key"
						class="sort"
						:class="{ 'is-on': s.key === activeSort }"
						@click="tapSort(s.key)"
					>
						<text class="sort-txt">{{ s.label }}</text>
						<text v-if="s.key === activeSort && s.key !== 'default'" class="sort-dir">{{ sortAsc ? '↑' : '↓' }}</text>
					</view>
				</view>
				<view class="filter" @click="goSearch">
					<text class="filter-icon">⇅</text>
					<text class="filter-txt">筛选</text>
				</view>
			</view>

			<!-- 精选说明（两侧虚线） -->
			<view class="note">
				<view class="note-line"></view>
				<text class="note-txt">已精选 {{ shown.length }} 件好物 · 每日更新</text>
				<view class="note-line"></view>
			</view>

			<!-- 商品网格（2 列） -->
			<view v-if="shown.length" class="grid">
				<view v-for="p in shown" :key="p.id" class="card" @click="goProduct(p)">
					<view class="card-img">
						<image class="card-photo" :src="img(p)" mode="aspectFit" lazy-load />
					</view>
					<text class="card-name ellipsis-2">{{ p.name }}</text>
					<view class="card-foot">
						<text class="card-price tnum">￥{{ yuan(p.price) }}</text>
						<text class="card-stock">{{ stockText(p) }}</text>
					</view>
				</view>
			</view>

			<view v-else class="empty">
				<text class="empty-icon">🛍</text>
				<text class="empty-txt">{{ loading ? '正在挑选好物…' : '这个分类暂时没有在售商品' }}</text>
			</view>
		</view>
	</view>
</template>

<script>
import { getProductList, getSoldMap, fullImage } from '@/api/request'
import { visibleProducts, listByCategory } from '@/common/product'

/** 兜底图：纯色 data URI（不依赖任何图片资源，加载失败也不会出现碎图） */
const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="100%" height="100%" fill="#f4f6fb"/></svg>'
	)

/** 卖点标签：这三条都是平台承诺，不是商品数据 */
const SELLING_POINTS = ['人工筛选', '假一赔十', '次日达']

/** 排序项。综合＝后端默认顺序（已按热度给过权重），其余在前端排 */
const SORTS = [
	{ key: 'default', label: '综合' },
	{ key: 'sales', label: '销量' },
	{ key: 'price', label: '价格' },
]

/** 库存低于这个数就提示「仅剩 N 件」，否则只报总数 */
const LOW_STOCK = 50

export default {
	data() {
		return {
			loading: true,
			/** 在架且有货的商品 */
			products: [],
			/** { 商品编号: 已售数 }，来自 /products/sold-map */
			soldMap: {},
			activeCat: 'all',
			activeSort: 'default',
			sortAsc: false,
			SELLING_POINTS,
			SORTS,
		}
	},
	computed: {
		/** 分类 chips：从真实商品里聚合出来，没有商品就不显示空的假分类 */
		cats() {
			const seen = []
			this.products.forEach((p) => {
				const list = Array.isArray(p.categories) && p.categories.length
					? p.categories
					: [p.category]
				list.forEach((c) => {
					const name = String(c || '').trim()
					if (name && seen.indexOf(name) < 0) seen.push(name)
				})
			})
			return [{ key: 'all', label: '全部' }].concat(seen.map((n) => ({ key: n, label: n })))
		},
		/** 分类过滤 + 排序后的列表 */
		shown() {
			// listByCategory 在 common/product.js 里，已经内置「在架有货」过滤 + 多值匹配
			const base = this.activeCat === 'all'
				? this.products
				: listByCategory(this.products, this.activeCat)
			if (this.activeSort === 'default') return base
			const dir = this.sortAsc ? 1 : -1
			return base.slice().sort((a, b) => {
				if (this.activeSort === 'price') {
					return (Number(a.price) - Number(b.price)) * dir
				}
				return (this.soldOf(a) - this.soldOf(b)) * dir
			})
		},
	},
	onShow() {
		this.load()
	},
	methods: {
		/** 价格格式化：两位小数，取不到就给 -- （别显示 ￥NaN） */
		yuan(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},
		async load() {
			const [res, sold] = await Promise.allSettled([getProductList(), getSoldMap()])
			const raw = res.status === 'fulfilled' ? res.value : null
			// /products 回的是 { list, total } 不是数组
			const arr = raw && Array.isArray(raw.list) ? raw.list : []
			this.products = visibleProducts(arr)
			this.soldMap = sold.status === 'fulfilled' && sold.value ? sold.value : {}
			this.loading = false
		},
		/** 点已选中的排序项就切换升降序 */
		tapSort(key) {
			if (this.activeSort === key) {
				if (key !== 'default') this.sortAsc = !this.sortAsc
				return
			}
			this.activeSort = key
			this.sortAsc = false
		},
		soldOf(p) {
			const map = this.soldMap || {}
			const v = map[p.productId] != null ? map[p.productId] : map[p.id]
			return Number(v) || 0
		},
		isLow(p) {
			return Number(p.stock) > 0 && Number(p.stock) <= LOW_STOCK
		},
		stockText(p) {
			const n = Number(p.stock) || 0
			return n <= LOW_STOCK ? `仅剩 ${n} 件` : `库存 ${n} 件`
		},
		img(p) {
			return fullImage(p && p.image) || FALLBACK_IMG
		},
		goBack() {
			uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
		},
		goSearch() {
			uni.navigateTo({ url: '/pages/search/index' })
		},
		goProduct(p) {
			uni.navigateTo({ url: `/pages/product/index?id=${p.id}` })
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
}

/* ===== 渐变头 ===== */
.hero {
	position: relative;
	padding: calc(20rpx + var(--nav-top)) 28rpx 60rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	overflow: hidden;
}

/* 右上角的浅色圆，照着设计图那种氛围光 */
.hero-blob {
	position: absolute;
	right: -80rpx;
	top: -110rpx;
	width: 320rpx;
	height: 320rpx;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.12);
}

.hero-top {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.hero-btn {
	width: 64rpx;
	height: 64rpx;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.2);
	display: flex;
	align-items: center;
	justify-content: center;
}

.hero-arrow {
	font-size: 38rpx;
	line-height: 1;
	color: #fff;
}

.hero-search {
	font-size: 28rpx;
	line-height: 1;
}

.hero-title {
	font-size: 38rpx;
	font-weight: 700;
	color: #fff;
	letter-spacing: 2rpx;
}

.hero-sub {
	position: relative;
	display: block;
	margin-top: 16rpx;
	text-align: center;
	font-size: 21rpx;
	letter-spacing: 6rpx;
	color: rgba(255, 255, 255, 0.82);
}

.hero-tags {
	position: relative;
	display: flex;
	justify-content: center;
	gap: 16rpx;
	margin-top: 22rpx;
}

.hero-tag {
	padding: 8rpx 22rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.18);
	font-size: 21rpx;
	color: #fff;
}

/* ===== 白色面板 ===== */
.panel {
	position: relative;
	margin-top: -24rpx;
	padding: 8rpx 24rpx 40rpx;
	border-radius: 32rpx 32rpx 0 0;
	background: var(--bg-page);
}

/* 分类 */
.cat-scroll {
	white-space: nowrap;
}

.cat-row {
	display: inline-flex;
	gap: 16rpx;
	padding: 24rpx 0 20rpx;
}

.cat {
	flex: none;
	padding: 14rpx 30rpx;
	border-radius: 999rpx;
	background: #fff;
	border: 1rpx solid var(--border);
}

.cat.is-on {
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	border-color: transparent;
}

.cat-txt {
	font-size: 26rpx;
	color: var(--text-2);
}

.cat.is-on .cat-txt {
	color: #fff;
	font-weight: 600;
}

/* 排序行 */
.sortbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 8rpx 4rpx 20rpx;
}

.sorts {
	display: flex;
	align-items: center;
	gap: 36rpx;
}

.sort {
	display: flex;
	align-items: center;
	gap: 4rpx;
}

.sort-txt {
	font-size: 27rpx;
	color: var(--text-2);
}

.sort.is-on .sort-txt {
	color: var(--brand-1);
	font-weight: 700;
}

.sort-dir {
	font-size: 24rpx;
	color: var(--brand-1);
}

.filter {
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.filter-icon {
	font-size: 26rpx;
	color: var(--text-2);
}

.filter-txt {
	font-size: 26rpx;
	color: var(--text-2);
}

/* 精选说明 */
.note {
	display: flex;
	align-items: center;
	gap: 16rpx;
	margin: 8rpx 0 24rpx;
}

.note-line {
	flex: 1;
	height: 0;
	border-top: 1rpx dashed var(--border);
}

.note-txt {
	flex: none;
	font-size: 21rpx;
	color: var(--text-3);
}

/* 商品网格 */
.grid {
	display: flex;
	flex-wrap: wrap;
	gap: 20rpx;
}

.card {
	width: calc((100% - 20rpx) / 2);
	box-sizing: border-box;
	padding: 16rpx 16rpx 20rpx;
	border-radius: 24rpx;
	background: #fff;
	box-shadow: var(--shadow-card);
}

.card-img {
	width: 100%;
	height: 260rpx;
	border-radius: 16rpx;
	background: #f4f6fb;
	display: flex;
	align-items: center;
	justify-content: center;
	overflow: hidden;
}

.card-photo {
	width: 84%;
	height: 84%;
}

.card-name {
	display: block;
	margin-top: 16rpx;
	font-size: 26rpx;
	line-height: 1.4;
	color: var(--text-1);
}

.card-foot {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 8rpx;
	margin-top: 14rpx;
}

.card-price {
	font-size: 32rpx;
	font-weight: 800;
	color: var(--price);
}

.card-stock {
	flex: none;
	font-size: 20rpx;
	color: var(--text-3);
}

.card-stock.is-low {
	color: #f0932b;
}

/* 空态 */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 16rpx;
	padding: 120rpx 0;
}

.empty-icon {
	font-size: 64rpx;
}

.empty-txt {
	font-size: 26rpx;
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
.hero-btn:last-child {
	margin-right: 100px;
}
</style>
