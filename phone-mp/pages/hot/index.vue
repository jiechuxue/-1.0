<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 头图 -->
		<view class="hero">
			<view class="hero-bar">
				<view class="hero-back" @click="goBack">‹</view>
				<text class="hero-title">人气好物</text>
				<view class="hero-back is-ghost"></view>
			</view>
			<text class="hero-sub">HOT LIST · 大家都在买</text>
		</view>

		<view class="body">
			<!-- 热销 TOP10 -->
			<view class="card">
				<view class="sec-head">
					<view class="sec-bar"></view>
					<text class="sec-title">热销 TOP10</text>
					<text class="sec-hint">按平台热销榜排序</text>
				</view>

				<view v-if="rankList.length" class="rank-list">
					<view v-for="(p, i) in rankList" :key="p.id" class="rank-row" @click="goDetail(p)">
						<view class="medal" :class="i < 3 ? 'm' + (i + 1) : 'm-n'">{{ i + 1 }}</view>
						<view class="rank-thumb">
							<image class="rank-pic" :src="imgOf(p)" mode="aspectFill" lazy-load />
						</view>
						<view class="rank-main">
							<text class="rank-name ellipsis-2">{{ p.name }}</text>
							<text class="rank-price tnum">￥{{ yuan(p.price) }}</text>
						</view>
						<view class="rank-btn" @click.stop="goDetail(p)">去看看</view>
					</view>
				</view>

				<view v-else-if="loading" class="tip">加载中…</view>
				<view v-else class="tip">{{ emptyText }}</view>
			</view>

			<!-- 更多好物 -->
			<view v-if="more.length" class="card">
				<view class="sec-head">
					<view class="sec-bar"></view>
					<text class="sec-title">更多好物</text>
					<text class="sec-more" @click="goPicks">更多 ›</text>
				</view>
				<view class="grid">
					<view v-for="p in more" :key="p.id" class="goods" @click="goDetail(p)">
						<view class="goods-thumb">
							<image class="goods-pic" :src="imgOf(p)" mode="aspectFill" lazy-load />
						</view>
						<text class="goods-name ellipsis-2">{{ p.name }}</text>
						<text class="goods-price tnum">￥{{ yuan(p.price) }}</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<script>
import { getHotProducts, getProductList, fullImage } from '@/api/request'
import { visibleProducts } from '@/common/product'

const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
	)

export default {
	data() {
		return {
			hotList: [],
			allProducts: [],
			loading: true,
		}
	},
	computed: {
		/** 在架 + 有货的商品 id 集合（热销榜里可能混着已下架的） */
		onShelfIds() {
			return new Set(this.buyerProducts.map((p) => Number(p.id)))
		},
		buyerProducts() {
			return visibleProducts(this.allProducts)
		},
		/** 热销榜前 10：只取在架有货的，避免把已下架商品摆在榜首 */
		rankList() {
			return (this.hotList || [])
				.filter((p) => this.onShelfIds.has(Number(p.id)))
				.slice(0, 10)
		},
		/** 更多好物：在架有货、且不在热销榜里的（避免同一件重复出现两次），一次展示 10 条 */
		more() {
			const topIds = new Set(this.rankList.map((p) => Number(p.id)))
			return this.buyerProducts.filter((p) => !topIds.has(Number(p.id))).slice(0, 10)
		},
		emptyText() {
			// 榜单是成交量为 0 时排出来的，没销量就没人上榜 —— 如实说，不拿别的商品凑
			return '还没有成交记录，暂时排不出榜单'
		},
	},
	methods: {
		yuan(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},
		imgOf(p) {
			return fullImage(p && p.image) || FALLBACK_IMG
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/index/index' })
		},
		goDetail(p) {
			if (!p || p.id == null) return
			uni.navigateTo({
				url: `/pages/product/index?id=${encodeURIComponent(p.id)}`,
				fail: () => uni.showToast({ title: '打开商品失败', icon: 'none' }),
			})
		},
		/** 「更多好物」的更多 → 精选列表页（不再是分类页，分类页在首页有独立入口） */
		goPicks() {
			uni.navigateTo({
				url: '/pages/picks/index',
				fail: () => uni.showToast({ title: '打开更多好物失败', icon: 'none' }),
			})
		},
		async load() {
			this.loading = true
			const [hot, list] = await Promise.allSettled([getHotProducts(100), getProductList()])
			this.hotList = hot.status === 'fulfilled' && Array.isArray(hot.value) ? hot.value : []
			this.allProducts =
				list.status === 'fulfilled' && Array.isArray(list.value && list.value.list)
					? list.value.list
					: []
			this.loading = false
		},
	},
	onLoad() {
		this.load()
	},
	onPullDownRefresh() {
		this.load().finally(() => uni.stopPullDownRefresh())
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: calc(60rpx + env(safe-area-inset-bottom));
}

/* ===== 头图 ===== */
.hero {
	padding: calc(16rpx + var(--nav-top)) 24rpx 72rpx;
	background: linear-gradient(135deg, #7b6cf6 0%, #6a5ae8 55%, #5b6ff5 100%);
	border-radius: 0 0 40rpx 40rpx;
}

.hero-bar {
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.hero-back {
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	font-size: 44rpx;
	line-height: 1;
	color: #fff;
}

.hero-back.is-ghost {
	visibility: hidden;
}

.hero-title {
	flex: 1;
	min-width: 0;
	text-align: center;
	font-size: 36rpx;
	font-weight: 800;
	color: #fff;
	letter-spacing: 2rpx;
}

.hero-sub {
	display: block;
	margin-top: 8rpx;
	text-align: center;
	font-size: 22rpx;
	color: rgba(255, 255, 255, 0.8);
	letter-spacing: 1rpx;
}

/* ===== 内容 ===== */
.body {
	margin-top: -48rpx;
	padding: 0 24rpx;
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}

.card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	padding: 24rpx 24rpx 8rpx;
	box-shadow: var(--shadow-card);
}

.sec-head {
	display: flex;
	align-items: center;
	gap: 14rpx;
	padding-bottom: 20rpx;
}

.sec-bar {
	flex: none;
	width: 8rpx;
	height: 30rpx;
	border-radius: 4rpx;
	background: linear-gradient(180deg, var(--brand-1), var(--brand-2));
}

.sec-title {
	flex: none;
	font-size: 30rpx;
	font-weight: 800;
	color: var(--text-1);
}

.sec-hint,
.sec-more {
	flex: 1;
	text-align: right;
	font-size: 22rpx;
	color: var(--text-3);
}

.tip {
	padding: 60rpx 0;
	text-align: center;
	font-size: 25rpx;
	color: var(--text-3);
}

/* ===== TOP3 ===== */
.rank-row {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 22rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.rank-row:last-child {
	border-bottom: none;
}

/* 1 金 2 银 3 铜 */
.medal {
	flex: none;
	width: 56rpx;
	height: 56rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	color: #fff;
	font-size: 26rpx;
	font-weight: 800;
}

.medal.m1 {
	background: linear-gradient(150deg, #ffcc4d, #ff9f1a);
	box-shadow: 0 6rpx 16rpx rgba(255, 159, 26, 0.35);
}

.medal.m2 {
	background: linear-gradient(150deg, #cfd8e6, #a8b4c8);
}

.medal.m3 {
	background: linear-gradient(150deg, #f0b48a, #d98a55);
}

/* 第 4 名开外：中性灰底，不和金/银/铜抢视觉 */
.medal.m-n {
	background: #eef2f7;
	color: var(--text-2);
}

.rank-thumb {
	flex: none;
	width: 128rpx;
	height: 128rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: linear-gradient(160deg, #f7f9fc, #eef2f7);
}

.rank-pic {
	width: 100%;
	height: 100%;
}

.rank-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 12rpx;
}

.rank-name {
	font-size: 27rpx;
	font-weight: 600;
	line-height: 1.35;
	color: var(--text-1);
}

.rank-price {
	font-size: 32rpx;
	font-weight: 800;
	color: var(--price);
}

.rank-btn {
	flex: none;
	padding: 14rpx 26rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 23rpx;
	font-weight: 700;
	box-shadow: 0 6rpx 16rpx rgba(106, 90, 238, 0.28);
}

/* ===== 更多好物 ===== */
.grid {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	padding-bottom: 16rpx;
}

.goods {
	width: calc((100% - 18rpx) / 2);
	margin-bottom: 20rpx;
	display: flex;
	flex-direction: column;
	gap: 10rpx;
}

.goods-thumb {
	width: 100%;
	height: 0;
	padding-top: 100%;
	position: relative;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: linear-gradient(160deg, #f7f9fc, #eef2f7);
}

.goods-pic {
	position: absolute;
	/* inset 是 CSS 简写，小程序端部分 WebView 不识别；
	   一旦被忽略，fixed 遮罩 / 绝对定位层没有尺寸，会塌成 0 或退化成内容尺寸，
	   所以显式写四个方向。 */
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	width: 100%;
	height: 100%;
}

.goods-name {
	font-size: 25rpx;
	line-height: 1.35;
	color: var(--text-1);
}

.goods-price {
	font-size: 30rpx;
	font-weight: 800;
	color: var(--price);
}
</style>
