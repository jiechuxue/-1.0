<template>
	<view class="head">
		<view class="bar">
			<!-- 搜索入口：真实输入在独立搜索页里做，首页的框只是入口 —— 点一下直接跳过去。
			     小程序端右侧要给微信胶囊让位（见样式里的 padding-right:100px） -->
			<view class="search" @click="goSearch">
				<view class="search-icon"></view>
				<text class="search-ph">搜索商品名称、编号、分类</text>
			</view>
		</view>
	</view>
</template>

<script>
export default {
	name: 'AppHeader',
	emits: ['search'],
	methods: {
		goSearch() {
			this.$emit('search')
		},
	},
}
</script>

<style lang="scss" scoped>
.head {
	position: sticky;
	top: 0;
	z-index: 20;
	/* 设计图顶栏与页面同底色（浅蓝灰），不做白底 —— 白底会把搜索框衬得「陷进去」 */
	background: var(--bg-page);
	/**
	 * 小程序端第一行必须压在胶囊按钮的中线上。
	 *
	 * 微信胶囊：顶 = 状态栏 + 4px，高 32px → 中线 = 状态栏 + 20px。
	 * 我们这行：padding-top(2rpx) + 搜索框半高(36rpx) ≈ 状态栏 + 19px，与胶囊基本同高。
	 * padding-top 归零：上边距全部收在这里，.bar 里再加就会破坏与胶囊的对齐。
	 */
	padding-top: calc(2rpx + var(--nav-top));
}

.bar {
	display: flex;
	align-items: center;
	padding: 24rpx 32rpx 6rpx;
	/**
	 * 让开微信右上角胶囊按钮。
	 *
	 * 胶囊是微信画在右上角的**固定尺寸**原生控件：实测宽 87px、右边缘距屏幕 7px，
	 * 合计占住右侧 94px。不把它推开，搜索框（flex:1）会一直顶到胶囊底下。
	 *
	 * ⚠ 这里必须用 px，不能用 rpx：
	 *   胶囊不随屏幕宽度缩放，而 rpx 会等比缩放 —— 190rpx 在 375px 屏上是 95px，
	 *   在 320px 小屏上只有 81px，就对不上 94px 了。取 100px = 94px + 6px 余量。
	 *
	 * H5 没有胶囊，这 100px 会白留 —— 用条件编译只在微信端生效。
	 */
	/* #ifdef MP-WEIXIN */
	padding-right: 100px;
	/* #endif */
	/* #ifndef MP-WEIXIN */
	padding-right: 32rpx;
	/* #endif */
}

/* 白底 pill + 极轻的投影：设计图里搜索框是浮在浅蓝底上的一块白 */
.search {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 16rpx;
	height: 72rpx;
	padding: 0 28rpx;
	background: #fff;
	border-radius: var(--radius-pill);
	box-shadow: 0 4rpx 14rpx rgba(15, 35, 70, 0.06);
}

/**
 * 放大镜：用 CSS 画（圆 + 斜柄）。
 * 不用 emoji 🔍 —— 它会渲染成彩色图片，和设计图里的细线灰图标完全不是一个东西。
 */
.search-icon {
	position: relative;
	flex: none;
	width: 24rpx;
	height: 24rpx;
	border: 3rpx solid #9aa6b8;
	border-radius: 50%;
	box-sizing: border-box;
}

.search-icon::after {
	content: '';
	position: absolute;
	right: -9rpx;
	bottom: -6rpx;
	width: 14rpx;
	height: 3rpx;
	border-radius: 2rpx;
	background: #9aa6b8;
	transform: rotate(45deg);
	transform-origin: left center;
}

.search-ph {
	flex: 1;
	min-width: 0;
	color: #b3bccb;
	font-size: 26rpx;
	/* 占位文案比搜索框宽时必须单行省略，否则会折成两行把搜索框撑乱 */
	display: block;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
</style>
