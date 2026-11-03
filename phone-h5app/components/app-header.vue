<template>
	<view class="head">
		<view class="bar">
			<!-- 商城介绍与搜索框同一行（照 UI 图）：logo + 店名 + 搜索框 -->
			<view class="brand">
				<view class="brand-mark">优</view>
				<text class="brand-name">优品商城</text>
			</view>

			<!-- 搜索入口：真实输入在独立搜索页里做，首页的框只是入口 —— 点一下直接跳过去。
			     小程序端右侧还要给微信胶囊让位（见样式里的 padding-right:100px） -->
			<view class="search" @click="goSearch">
				<text class="search-icon">🔍</text>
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
/* ===== 商城介绍（与搜索框同一行） ===== */
.brand {
	flex: none;
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.brand-mark {
	width: 64rpx;
	height: 64rpx;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 22rpx;
	background: linear-gradient(135deg, #5555f0, #6b50f7);
	color: #fff;
	font-size: 34rpx;
	font-weight: 800;
	box-shadow: 0 8rpx 18rpx rgba(85, 85, 240, 0.26);
}

.brand-name {
	font-size: 30rpx;
	font-weight: 800;
	letter-spacing: 1rpx;
	color: var(--text-1);
	white-space: nowrap;
}

.head {
	position: sticky;
	top: 0;
	z-index: 20;
	/* UI 图顶栏是纯白：下面内容区才是浅灰底，靠这点反差把「顶栏」托出来 */
	background: #fff;
	padding-top: calc(8rpx + var(--nav-top));
}

.bar {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 20rpx 32rpx 16rpx;
}


.search {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 12rpx;
	height: 76rpx;
	padding: 0 26rpx;
	/* 截图取色：浅灰填充、无描边无阴影，比白底顶栏稍微「陷进去」一点 */
	background: #f2f4f8;
	border-radius: var(--radius-pill);
}

.search-icon {
	flex: none;
	font-size: 24rpx;
	opacity: 0.55;
}

.search-ph {
	flex: 1;
	min-width: 0;
	color: #c2c9d6;
	font-size: 25rpx;
	/* 占位文案比搜索框宽时必须单行省略，否则会折成两行把搜索框撑乱 */
	display: block;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
</style>
