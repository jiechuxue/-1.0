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
			<text class="symbol">￥</text>{{ priceText }}<text v-if="showOrigPrice" class="price-orig"><text class="del">￥{{ showOrigPrice }}</text></text>
		</view>
	</view>
</template>

<script>
import { fullImage } from '@/api/request'

// 商品无图时的占位：纯灰底，别让卡片塌成一块空白。
// ⚠ 不用在线占位图服务 —— 无网 / 微信校验域名时它本身就加载不出来，
//   那就等于「为了兜底引入了一个新的失败点」。纯色块永远是安全的。
const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="225"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
	)

export default {
	name: 'ProductCard',
	props: {
		item: { type: Object, required: true },
		// 是否命中热销榜（由页面传入，卡片自己不判断，保持它是个纯展示组件）
		hot: { type: Boolean, default: false },
	},
	emits: ['select'],
	computed: {
		image() {
			// 商品没图时兜底：别让卡片塌成一块空白（网页端同样留了 icon.jpg 兜底）
			return fullImage(this.item.image) || FALLBACK_IMG
		},
		priceText() {
			const value = Number(this.item.price)
			return Number.isFinite(value) ? value.toFixed(2) : '--'
		},
		/* 划线价（原价）：仅当原价 > 售价时展示删除线（平台规则，后端已校验原价≥售价） */
		origPrice() {
			const orig = Number(this.item.originalPrice)
			const cur = Number(this.item.price)
			return orig > 0 && cur > 0 && orig > cur ? orig : 0
		},
		showOrigPrice() {
			return this.origPrice ? this.origPrice.toFixed(2) : ''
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
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
	overflow: hidden;
	border: 1rpx solid transparent;
}

.thumb {
	position: relative;
	width: 100%;
	height: 0;
	/* 与网页端一致的 4:3 图片比例：高度靠 padding-top 撑，小程序端 aspect-ratio 兼容性不稳 */
	padding-top: 75%;
	background: linear-gradient(135deg, #f7f9fc, #eef2f7);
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

/* 左上角「热卖」胶囊：红色底 + 白字，扫视时先看到它 */
.hot-tag {
	position: absolute;
	top: 16rpx;
	left: 16rpx;
	padding: 4rpx 16rpx;
	border-radius: var(--radius-pill);
	background: rgba(229, 57, 53, 0.92);
	color: #fff;
	font-size: 19rpx;
	font-weight: 600;
	letter-spacing: 1rpx;
	line-height: 1.5;
	box-shadow: 0 4rpx 12rpx rgba(229, 57, 53, 0.3);
}

.name {
	padding: 20rpx 20rpx 6rpx;
	font-size: 26rpx;
	font-weight: 500;
	color: var(--text-1);
	line-height: 1.4;
	min-height: 66rpx;
}

.price {
	padding: 4rpx 20rpx 22rpx;
	margin-top: auto;
	font-size: 34rpx;
	font-weight: 700;
	color: var(--price);
}

.symbol {
	font-size: 24rpx;
	font-weight: 600;
	margin-right: 2rpx;
}

.price-orig {
	margin-left: 12rpx;
	font-size: 22rpx;
	font-weight: 400;
	color: var(--text-3);
}

.price-orig .del {
	text-decoration: line-through;
}
</style>
