<template>
	<view class="skeleton-grid">
		<view v-for="n in count" :key="n" class="skeleton">
			<view class="sk-thumb"></view>
			<view class="sk-line" style="width: 84%"></view>
			<view class="sk-line" style="width: 46%"></view>
		</view>
	</view>
</template>

<script>
/**
 * 商品网格骨架屏：替换各页加载态里手抄的 .skeleton/.sk-*，视觉与现有一致。
 */
export default {
	name: 'ListSkeleton',
	props: {
		count: { type: Number, default: 4 },
	},
}
</script>

<style lang="scss" scoped>
.skeleton-grid {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
}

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
</style>