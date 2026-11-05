<template>
	<view class="product-card" :class="{ 'is-out': outOfStock }" @click="$emit('select', item)">
		<view class="thumb">
			<image class="thumb-img" :src="image" mode="aspectFill" lazy-load />
			<!-- 热卖角标：只有真进了后端热销榜的商品才带（不是随手标的装饰） -->
			<view v-if="hot && !outOfStock" class="hot-tag">热卖</view>
			<!-- 缺货角标：图上压一层最直白，扫视时一眼看出「不可买」 -->
			<view v-if="outOfStock" class="sold-out">缺货</view>
		</view>
		<view class="name ellipsis-2">{{ item.name || '未命名商品' }}</view>
		<view class="price tnum">
			<view class="price-l">
				<text class="symbol">￥</text>{{ priceText }}
			</view>
			<!-- 已售：可不传（默认 null 就隐藏）；传了就右对齐显示，≥1万折成「x.x万」 -->
			<text v-if="sold != null" class="sold tnum">已售 {{ soldText }}</text>
		</view>
	</view>
</template>

<script>
import { fullImage } from '@/api/request'
import { FALLBACK_IMG } from '@/common/fallback-image'

export default {
	name: 'ProductCard',
	props: {
		item: { type: Object, required: true },
		// 是否命中热销榜（由页面传入，卡片自己不判断，保持它是个纯展示组件）
		hot: { type: Boolean, default: false },
		// 已售数：没成交记录时传 null/空串 → 位侧不出现「已售」，不编 0
		sold: { type: [Number, String], default: null },
	},
	emits: ['select'],
	computed: {
		image() {
			// 商品没图时兜底：别让卡片塌成一块空白（网页端同样留了 icon.jpg 兜底）
			// search-list 那类列表商品图藏在 images[0]，这里一并兜住
			const imgs = Array.isArray(this.item.images) ? this.item.images : []
			return fullImage(imgs[0] || this.item.image) || FALLBACK_IMG
		},
		priceText() {
			const value = Number(this.item.price)
			return Number.isFinite(value) ? value.toFixed(2) : '--'
		},
		/* 已售文案：≥1万折成 x.x万，和搜索列表原来的展示一致 */
		soldText() {
			const n = Number(this.sold)
			if (!Number.isFinite(n)) return ''
			return n >= 10000 ? (n / 10000).toFixed(1) + '万' : String(n)
		},
		/* 列表已过滤掉缺货商品，这里只作为兜底：
		   卡片以后若被复用到别处（相关推荐 / 收藏），直接就是对的。
		   ⚠ stock 取不到时必须视为「有货」，绝不能当成 0。 */
		outOfStock() {
			const value = Number(this.item?.stock)
			return Number.isFinite(value) && value <= 0
		},
	},
}
</script>

<style lang="scss" scoped>
.product-card {
	display: flex;
	flex-direction: column;
	background: var(--bg-card);
	border-radius: 24rpx;
	box-shadow: 0 6rpx 22rpx rgba(15, 35, 70, 0.05);
	overflow: hidden;
}

.thumb {
	position: relative;
	width: 100%;
	height: 0;
	/* 图区比例 0.78（设计图量的：卡宽 333rpx、图高 260rpx）。
	   高度靠 padding-top 撑，小程序端 aspect-ratio 兼容性不稳。 */
	padding-top: 78%;
	background: #f0f3f7;
	overflow: hidden;
}

.thumb-img {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
}

.is-out .thumb-img {
	opacity: 0.55;
}

.sold-out {
	position: absolute;
	left: 50%;
	top: 50%;
	transform: translate(-50%, -50%);
	padding: 6rpx 24rpx;
	border-radius: var(--radius-pill);
	background: rgba(17, 24, 39, 0.72);
	color: #fff;
	font-size: 24rpx;
	font-weight: 600;
}

/* 左上角「热卖」胶囊：红色底 + 白字，扫视时先看到它（取色 #e74945） */
.hot-tag {
	position: absolute;
	top: 16rpx;
	left: 16rpx;
	padding: 4rpx 18rpx;
	border-radius: var(--radius-pill);
	background: #e74945;
	color: #fff;
	font-size: 20rpx;
	font-weight: 600;
	letter-spacing: 1rpx;
	line-height: 1.5;
	box-shadow: 0 4rpx 12rpx rgba(231, 73, 69, 0.3);
}

.name {
	padding: 20rpx 22rpx 6rpx;
	font-size: 26rpx;
	font-weight: 500;
	color: #1a2233;
	line-height: 1.45;
	min-height: 78rpx;
}

.price {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 12rpx;
	padding: 4rpx 22rpx 22rpx;
	margin-top: auto;
	font-size: 34rpx;
	font-weight: 800;
	color: #e43630;
}

.price-l {
	flex: none;
	min-width: 0;
}

.symbol {
	font-size: 24rpx;
	font-weight: 600;
	margin-right: 2rpx;
}

.sold {
	flex: none;
	font-size: 20rpx;
	font-weight: 400;
	color: var(--text-3);
}
</style>
