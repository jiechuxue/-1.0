<template>
	<view class="tabbar">
		<view class="tabbar-inner">
			<view
				v-for="tab in tabs"
				:key="tab.key"
				class="tab-item"
				:class="{ 'is-active': tab.key === current }"
				@click="go(tab)"
			>
				<view class="tab-ic">
					<text class="tab-icon">{{ tab.icon }}</text>
					<!-- 聊天未读红点：收到商家/平台新消息时显示，数字上限 99+ -->
					<text v-if="tab.key === 'chat' && unread > 0" class="badge tnum">{{ unread > 99 ? '99+' : unread }}</text>
				</view>
				<text class="tab-label">{{ tab.label }}</text>
			</view>
		</view>
		<!-- 底部安全区占位：全面屏机型下不让主内容顶到手势条 -->
		<view class="tabbar-safe"></view>
	</view>
</template>

<script>
import { getMyConversations } from '@/api/request'
import { isBlocked } from '@/common/chat-prefs'

export default {
	name: 'TabBar',
	props: {
		current: { type: String, default: 'home' },
	},
	data() {
		return {
			/** 未读轮询间隔：与聊天页 6s 轮询同频，新消息红点不至于等太久 */
			UNREAD_POLL_MS: 6000,
			/** 聊天 tab 的未读总数（消息中心可见的商家会话 + 平台通知；已拉黑的商家不计），0 = 不显示红点 */
			unread: 0,
			/**
			 * 底部导航：首页 / 购物车 / 聊天 / 我的。
			 * 分类页入口在首页宫格，订单入口在「我的 → 我的订单」，不占导航栏。
			 * 聊天 = 消息中心（商家会话列表）。
			 */
			tabs: [
				{ key: 'home', label: '首页', icon: '🏠', url: '/pages/index/index' },
				{ key: 'cart', label: '购物车', icon: '🛒', url: '/pages/cart/index' },
				{ key: 'chat', label: '聊天', icon: '💬', url: '/pages/chat/index' },
				{ key: 'mine', label: '我的', icon: '👤', url: '/pages/mine/index' },
			],
		}
	},
	created() {
		// tabbar 是自绘的，切 tab 用 reLaunch 重建页面 → 新实例一挂载就拉一次，正好覆盖"切页"；
		// 停留期间靠轮询兜底。任何时刻只有当前页这一个 tabbar 实例在跑，不会重复轮询。
		this.pollUnread()
		this._unreadTimer = setInterval(() => this.pollUnread(), this.UNREAD_POLL_MS)
	},
	beforeDestroy() {
		if (this._unreadTimer) clearInterval(this._unreadTimer)
	},
	methods: {
		go(tab) {
			if (tab.key === this.current) return
			// 自绘 tabbar 不走原生 switchTab，reLaunch 直接换页避免导航栈越堆越深
			uni.reLaunch({
				url: tab.url,
				fail: () => uni.showToast({ title: `打开「${tab.label}」失败`, icon: 'none' }),
			})
		},
		/**
		 * 拉未读总数刷新红点；未登录 / 失败都静默处理（红点保持上一次的值即可）。
		 *
		 * ⚠ 口径必须是「消息中心里真正看得到的会话」，所以用 my-conversations 自己求和，
		 * 而不是 /messages/unread-count（它是全量计数，没有商家维度，前端想剔都剔不掉）：
		 * 拉黑的商家不再出现在消息中心（pages/chat 已按 chat-prefs 过滤），
		 * 但对方发来的消息仍会落库并记成未读 —— 用全量计数会点亮一个「有数字、进去却
		 * 找不到这条会话」的红点，而且因为看不到就没法标已读，数字永远点不掉。
		 * 用会话列表求和，拉黑即刻不计入、解除拉黑立刻恢复，和会话行的显隐天然一致。
		 */
		pollUnread() {
			if (!uni.getStorageSync('token')) {
				this.unread = 0
				return
			}
			getMyConversations()
				.then((list) => {
					const rows = Array.isArray(list) ? list : []
					// 平台通知用 merchantId=0 哨兵，isBlocked(0) 恒为 false，照常计入
					this.unread = rows.reduce(
						(sum, it) => sum + (isBlocked(it && it.merchantId) ? 0 : Number((it && it.unread) || 0)),
						0
					)
				})
				.catch(() => {})
		},
	},
}
</script>

<style lang="scss" scoped>
.tabbar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 30;
	/* H5 宽屏下跟着内容一起限宽居中：
	   fixed 元素不受 uni-app 的 max-width 约束，left/right:0 + margin auto + max-width
	   就能把它也收回中间（不用 transform，避免和别处的动画打架）。
	   手机端 --app-max 生效范围看 theme.scss，窄屏时这条毫无影响。 */
	max-width: var(--app-max);
	margin: 0 auto;
}

.tabbar-inner {
	display: flex;
	background: rgba(255, 255, 255, 0.96);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-top: 1rpx solid var(--border-soft);
	box-shadow: 0 -6rpx 24rpx rgba(15, 23, 42, 0.06);
	padding: 12rpx 12rpx 8rpx;
}

.tab-item {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 6rpx;
	padding: 6rpx 0;
}

/* emoji 没法直接染色：未选中靠灰度 + 透明度压暗，选中态还原彩色并让文字进品牌色。
   ⚠ 灰化只作用于图标和文字本身，别放到 .tab-item 上 —— 不然未读红点也会跟着被压暗、看不清。 */
.tab-icon,
.tab-label {
	filter: grayscale(1);
	opacity: 0.45;
	transition: opacity 0.2s ease;
}

.tab-item.is-active .tab-icon,
.tab-item.is-active .tab-label {
	filter: none;
	opacity: 1;
}

.tab-ic {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
}

.tab-icon {
	font-size: 44rpx;
	line-height: 1;
}

.tab-label {
	font-size: 20rpx;
	color: var(--text-3);
	font-weight: 600;
	transition: color 0.2s ease;
}

.tab-item.is-active .tab-label {
	color: var(--brand);
}

/* 聊天未读红点：压在图标右上角，白描边跟任何底都分得开 */
.badge {
	position: absolute;
	top: -8rpx;
	right: -16rpx;
	min-width: 30rpx;
	height: 30rpx;
	padding: 0 8rpx;
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: #e8453c;
	color: #fff;
	font-size: 18rpx;
	font-weight: 700;
	line-height: 1;
	border: 3rpx solid #fff;
}

.tabbar-safe {
	height: env(safe-area-inset-bottom);
	background: rgba(255, 255, 255, 0.96);
}
</style>
