<template>
	<view class="nav-bar">
		<!-- 内层单行：高度 = 返回键高度（64rpx），标题的 50% 相对这一行算，不再吃 padding 的一半 -->
		<view class="nb-inner">
			<view v-if="back" class="nb-back" @click="goBack">
				<text class="nb-back-ico">‹</text>
			</view>
			<text class="nb-title">{{ title }}</text>
			<!-- 右侧动作（可省）：放收藏/更多/管理/保存等按钮，和返回键同高、同中线 -->
			<view class="nb-right">
				<slot name="right"></slot>
			</view>
		</view>
	</view>
</template>

<script>
/**
 * 自绘顶栏（白底单行：返回键 + 居中标题）。
 * 纵向中心压到微信胶囊中线 —— 由父页 page-meta 写入 --nav-top，组件据此定高。
 * 胶囊在右上、返回键在左，无横向冲突，不设 padding-right。
 * 替换前版本：各页面手抄的 .topbar/.tb-btn/.tb-title，样式同源。
 */
export default {
	name: 'NavBar',
	props: {
		title: { type: String, default: '' },
		back: { type: Boolean, default: true },
		/* 无可返回时兜底跳转页；默认回首页 */
		fallback: { type: String, default: '/pages/index/index' },
	},
	methods: {
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: this.fallback })
		},
	},
}
</script>

<style lang="scss" scoped>
/* 外层只管安全区 + 底色。flex/居中挪进 .nb-inner：
   否则标题的 top:50% 会相对「padding box」算，把 var(--nav-top) 也减半 */
.nav-bar {
	position: sticky;
	top: 0;
	z-index: 20;
	/* 上边距 8rpx：64rpx 返回键半高 32rpx≈16px，8rpx≈4px → 中心 = 4 + 16 = 20px，压到胶囊中线 */
	padding: calc(8rpx + var(--nav-top)) 24rpx 16rpx;
	background: var(--bg-card);
	border-bottom: 1rpx solid var(--border-soft);
}

/* 标题的定位基准：64rpx 一行（min-height：slot 更高时整行随内容变高，
   align-items:center 仍保证标题中线 = 返回键中线 = 胶囊中线） */
.nb-inner {
	position: relative;
	display: flex;
	align-items: center;
	min-height: 64rpx;
}

.nb-back {
	flex: none;
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
}

.nb-back-ico {
	font-size: 46rpx;
	line-height: 1;
	color: var(--text-1);
	margin-top: -4rpx;
}

/* 右侧动作靠右：flex 行里不加 margin-left:auto 会紧跟返回键排在左边。
   各页面自己的 margin-right:100px 继续负责让开微信胶囊。 */
.nb-right {
	flex: none;
	display: flex;
	align-items: center;
	margin-left: auto;
}

/* top:50% 相对 .nb-inner（64rpx）= 32rpx，+ padding-top 8rpx
   → 标题中线 = var(--nav-top) + 40rpx = 胶囊中线（375px 宽下 40rpx=20px） */
.nb-title {
	position: absolute;
	left: 50%;
	top: 50%;
	transform: translate(-50%, -50%);
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
	white-space: nowrap;
}
</style>