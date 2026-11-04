<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶栏（与设置页同一套顶部样式） -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">黑名单</text>
			<view class="tb-btn is-ghost"></view>
		</view>

		<view class="body">
			<!-- 说明：黑名单只管本机，别说得像已经把对方封号了 -->
			<view class="hint">
				<text class="hint-txt">被拉黑的店铺不会出现在消息中心，你也不能再给对方发消息。解除后立即恢复。</text>
			</view>

			<!-- 空态 -->
			<view v-if="!list.length" class="empty">
				<text class="empty-icon">🚫</text>
				<text class="empty-title">还没有拉黑任何店铺</text>
				<text class="empty-sub">在会话页右上角「⋯ → 拉黑此商家」可以把店铺加入这里</text>
				<view class="empty-btn" @click="goHome">去逛逛</view>
			</view>

			<!-- 列表 -->
			<view v-else class="app-card">
				<view v-for="(it, i) in list" :key="it.id" class="brow" :class="{ 'is-last': i === list.length - 1 }">
					<image v-if="it.avatar" class="b-avatar" :src="it.avatar" mode="aspectFill" />
					<view v-else class="b-avatar b-avatar-txt" :style="{ background: colorOf(it.name) }">
						<text class="b-avatar-char">{{ (it.name || '店').charAt(0) }}</text>
					</view>

					<view class="b-main">
						<text class="b-name ellipsis">{{ it.name || ('商家 ' + it.id) }}</text>
						<text class="b-time tnum">{{ timeText(it.at) }}拉黑</text>
					</view>

					<view class="b-btn" @click="unblock(it)">解除拉黑</view>
				</view>
			</view>

			<!-- 底部：整页清空是破坏性操作，放到最下面并二次确认 -->
			<view v-if="list.length > 1" class="clear-all" @click="clearAll">清空黑名单</view>

			<text v-if="list.length" class="foot">共 {{ list.length }} 个被拉黑的店铺</text>
		</view>
	</view>
</template>

<script>
import { getBlockList, unblockMerchant } from '@/common/chat-prefs'

/** 头像占位配色，和消息中心保持一致口径 */
const COLORS = [
	'linear-gradient(135deg, #4a6ff5, #7d5bee)',
	'linear-gradient(135deg, #00b8a9, #34d3ae)',
	'linear-gradient(135deg, #ff7a45, #ffb35c)',
	'linear-gradient(135deg, #5b8cff, #86b1ff)',
]

function hash(s) {
	let h = 0
	const str = String(s || '')
	for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0
	return h
}

export default {
	data() {
		return { list: [] }
	},
	onShow() {
		// 每次都重读：从会话页拉黑后返回，这里要立刻反映出来
		this.list = getBlockList()
	},
	methods: {
		goBack() {
			const pages = getCurrentPages()
			if (pages.length > 1) uni.navigateBack()
			else uni.reLaunch({ url: '/pages/settings/index' })
		},
		goHome() {
			uni.switchTab({
				url: '/pages/index/index',
				fail: () => uni.reLaunch({ url: '/pages/index/index' }),
			})
		},
		colorOf(name) {
			return COLORS[Math.abs(hash(name)) % COLORS.length]
		},
		/** 「10月21日 09:30 拉黑」——比 2026-10-21T01:30:00Z 好读得多 */
		timeText(ts) {
			const t = Number(ts)
			if (!t) return ''
			const d = new Date(t)
			if (Number.isNaN(d.getTime())) return ''
			const pad = (n) => String(n).padStart(2, '0')
			return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())} `
		},
		unblock(it) {
			uni.showModal({
				title: '解除拉黑',
				content: `解除后可以继续和「${it.name || '商家 ' + it.id}」沟通。`,
				confirmText: '解除',
				success: (r) => {
					if (!r.confirm) return
					unblockMerchant(it.id)
					this.list = getBlockList()
					uni.showToast({ title: '已解除', icon: 'none' })
				},
			})
		},
		clearAll() {
			uni.showModal({
				title: '清空黑名单',
				content: '会把所有被拉黑的店铺一次性解除，该操作不可撤销。',
				confirmText: '全部解除',
				confirmColor: '#e8453c',
				success: (r) => {
					if (!r.confirm) return
					this.list.forEach((it) => unblockMerchant(it.id))
					this.list = []
					uni.showToast({ title: '已全部解除', icon: 'none' })
				},
			})
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: calc(60rpx + env(safe-area-inset-bottom));
}

/* ===== 顶栏 ===== */
.topbar {
	position: sticky;
	top: 0;
	z-index: 20;
	display: flex;
	align-items: center;
	gap: 12rpx;
	padding: calc(16rpx + var(--nav-top)) 24rpx 16rpx;
	background: rgba(255, 255, 255, 0.97);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-bottom: 1rpx solid var(--border-soft);
}

.tb-btn {
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	font-size: 44rpx;
	line-height: 1;
	color: var(--text-1);
}

.tb-btn.is-ghost {
	visibility: hidden;
}

.tb-title {
	flex: 1;
	min-width: 0;
	text-align: center;
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
}

/* ===== 内容 ===== */
.body {
	padding: 20rpx 24rpx 0;
	display: flex;
	flex-direction: column;
}

.hint {
	padding: 4rpx 12rpx 18rpx;
}

.hint-txt {
	font-size: 22rpx;
	line-height: 1.6;
	color: var(--text-3);
}

.app-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	padding: 0 26rpx;
	box-shadow: var(--shadow-card);
}

/* 单行：头像 + 店名/时间 + 解除按钮 */
.brow {
	display: flex;
	align-items: center;
	gap: 18rpx;
	padding: 24rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.brow.is-last {
	border-bottom: none;
}

.b-avatar {
	flex: none;
	width: 76rpx;
	height: 76rpx;
	border-radius: 22rpx;
	background: #f1f5f9;
}

.b-avatar-txt {
	display: flex;
	align-items: center;
	justify-content: center;
}

.b-avatar-char {
	font-size: 30rpx;
	font-weight: 700;
	color: #fff;
}

.b-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.b-name {
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.b-time {
	font-size: 21rpx;
	color: var(--text-3);
}

.b-btn {
	flex: none;
	padding: 10rpx 22rpx;
	border-radius: 999rpx;
	border: 1rpx solid var(--border);
	font-size: 23rpx;
	font-weight: 600;
	color: var(--text-2);
	line-height: 1.4;
	white-space: nowrap;
}

/* ===== 空态 ===== */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	padding: 120rpx 40rpx 0;
}

.empty-icon {
	font-size: 72rpx;
	line-height: 1;
}

.empty-title {
	margin-top: 24rpx;
	font-size: 28rpx;
	font-weight: 600;
	color: var(--text-1);
}

.empty-sub {
	margin-top: 12rpx;
	font-size: 23rpx;
	line-height: 1.6;
	text-align: center;
	color: var(--text-3);
}

.empty-btn {
	margin-top: 36rpx;
	padding: 16rpx 48rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 26rpx;
	font-weight: 600;
}

.clear-all {
	margin-top: 28rpx;
	padding: 24rpx;
	text-align: center;
	font-size: 26rpx;
	color: #e8453c;
	border-radius: var(--radius-lg);
	background: var(--bg-card);
	box-shadow: var(--shadow-card);
}

.foot {
	display: block;
	margin-top: 28rpx;
	text-align: center;
	font-size: 21rpx;
	color: var(--text-3);
}

.ellipsis {
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}
</style>
