<template>
	<view class="empty">
		<text v-if="icon" class="empty-icon">{{ icon }}</text>
		<text v-if="text" class="empty-text">{{ text }}</text>
		<text v-if="sub" class="empty-sub">{{ sub }}</text>
		<!-- 自定义补充内容（可省）：放链接/图文之类的额外块 -->
		<slot></slot>
		<view v-if="btnText" class="empty-btn" @click="$emit('btn')">{{ btnText }}</view>
	</view>
</template>

<script>
/**
 * 空态块：图标 + 主文案 + 副文案 + 主按钮。替换各页面手抄的 .empty/.empty-* 样式。
 */
export default {
	name: 'EmptyState',
	props: {
		icon: { type: String, default: '' },
		text: { type: String, default: '' },
		sub: { type: String, default: '' },
		btnText: { type: String, default: '' },
	},
	emits: ['btn'],
}
</script>

<style lang="scss" scoped>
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

.empty-sub {
	font-size: 22rpx;
	color: var(--text-3);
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
</style>