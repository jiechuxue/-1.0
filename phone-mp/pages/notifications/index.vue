<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 渐变头（照 UI 图，但不做「全部/订单/活动/系统」那 4 个分类卡 ——
		     消息表没有分类字段，做出来只能是假筛选） -->
		<view class="hero">
			<view class="hero-top">
				<view class="hero-back" @click="goBack"><text class="hero-arrow">‹</text></view>
				<text class="hero-title">平台通知</text>
				<view class="readall" :class="{ 'is-off': !hasUnread || reading }" @click="readAll">
					<text class="readall-txt">{{ reading ? '处理中…' : '全部已读' }}</text>
				</view>
			</view>
		</view>

		<view class="body">
			<view v-if="loading" class="tip">加载中…</view>
			<empty-state v-else-if="!groups.length" icon="🔔" text="暂无平台通知" />
			<block v-else>
				<view v-for="g in groups" :key="g.label" class="day">
					<text class="day-label">{{ g.label }}</text>
					<view class="day-card">
						<view
							v-for="(m, i) in g.items"
							:key="m.id || i"
							class="item"
							:class="{ 'is-last': i === g.items.length - 1 }"
						>
							<view class="item-icon">
								<text class="item-icon-txt">📣</text>
							</view>
							<view class="item-main">
								<view class="item-line1">
									<view class="item-title-wrap">
										<!-- 没读过的在标题左侧点个红点（isRead 是后端真实字段） -->
										<view v-if="!m.isRead" class="unread-dot"></view>
										<text class="item-title">{{ m.title || '' }}</text>
									</view>
									<text class="item-time tnum">{{ timeLabel(m.createdAt) }}</text>
								</view>
								<!-- 老数据没有标题就只显示正文，不硬凑一个假标题 -->
								<text class="item-text ellipsis-2">{{ m.content }}</text>
							</view>
						</view>
					</view>
				</view>
			</block>
		</view>
	</view>
</template>

<script>
import EmptyState from '@/components/empty-state.vue'
import { getMessagesHistory, markConversationRead } from '@/api/request'

/** 平台通知的哨兵会话：merchantId=0 */
const PLATFORM_CONV_ID = 0

export default {
	components: { EmptyState },
	data() {
		return {
			loading: true,
			messages: [],
			reading: false,
		}
	},
	computed: {
		userId() {
			return Number(uni.getStorageSync('userId')) || 0
		},
		hasUnread() {
			return this.messages.some((m) => !m.isRead)
		},
		/** 按天分组（今天/昨天/日期），每组装进一张白色大卡片 */
		groups() {
			const order = []
			const map = {}
			this.messages.forEach((m) => {
				const label = this.dayLabel(m.createdAt)
				if (!map[label]) {
					map[label] = []
					order.push(label)
				}
				map[label].push(m)
			})
			return order.map((label) => ({ label, items: map[label] }))
		},
	},
	onShow() {
		if (!uni.getStorageSync('token')) {
			uni.showToast({ title: '请先登录', icon: 'none' })
			setTimeout(() => uni.navigateTo({ url: '/pages/login/index' }), 600)
			return
		}
		this.load()
	},
	methods: {
		async load() {
			if (!this.userId) return
			this.loading = true
			try {
				const list = await getMessagesHistory({ merchantId: PLATFORM_CONV_ID, userId: this.userId })
				this.messages = Array.isArray(list) ? list : []
			} catch (e) {
				this.messages = []
			} finally {
				this.loading = false
			}
		},
		/** 全部已读：调真实接口，成功后本地把 isRead 置上（省一次请求） */
		async readAll() {
			if (!this.hasUnread || this.reading) return
			this.reading = true
			try {
				await markConversationRead({ merchantId: PLATFORM_CONV_ID, userId: this.userId })
				this.messages = this.messages.map((m) => ({ ...m, isRead: true }))
				uni.showToast({ title: '已全部标记已读', icon: 'none' })
			} catch (e) {
				/* request() 已统一弹错 */
			} finally {
				this.reading = false
			}
		},
		dayLabel(t) {
			const d = new Date(t)
			if (Number.isNaN(d.getTime())) return ''
			const pad = (n) => String(n).padStart(2, '0')
			const today = new Date()
			const zero = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
			const diff = Math.round((zero(today) - zero(d)) / 86400000)
			if (diff <= 0) return '今天'
			if (diff === 1) return '昨天'
			return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
		},
		timeLabel(t) {
			const d = new Date(t)
			if (Number.isNaN(d.getTime())) return ''
			const pad = (n) => String(n).padStart(2, '0')
			return `${pad(d.getHours())}:${pad(d.getMinutes())}`
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/settings/index' })
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
}

/* ===== 渐变头 ===== */
.hero {
	padding: calc(10rpx + var(--nav-top)) 28rpx 40rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
}

.hero-top {
	position: relative;
	display: flex;
	align-items: center;
	gap: 18rpx;
}

.hero-back {
	width: 60rpx;
	height: 60rpx;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.2);
	display: flex;
	align-items: center;
	justify-content: center;
}

.hero-arrow {
	font-size: 40rpx;
	line-height: 1;
	color: #fff;
}

/* 页面居中：绝对定位到整行中线，不受左侧返回键 / 右侧「全部已读」宽度影响；
   top:50% 相对 60rpx 的返回键行 → 中线 = var(--nav-top) + 40rpx = 胶囊中线 */
.hero-title {
	position: absolute;
	left: 0;
	right: 0;
	top: 50%;
	transform: translateY(-50%);
	text-align: center;
	font-size: 36rpx;
	font-weight: 700;
	color: #fff;
}

.readall {
	flex: none;
	margin-left: auto;
	padding: 12rpx 26rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.22);
}

.readall.is-off {
	opacity: 0.5;
}

.readall-txt {
	font-size: 23rpx;
	color: #fff;
}

/* ===== 列表 ===== */
.body {
	padding: 8rpx 24rpx 60rpx;
}

.tip {
	padding: 120rpx 0;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

.day {
	margin-top: 24rpx;
}

.day-label {
	display: block;
	padding: 0 8rpx 14rpx;
	font-size: 23rpx;
	color: var(--text-3);
}

.day-card {
	border-radius: 24rpx;
	background: var(--bg-card);
	box-shadow: var(--shadow-card);
	overflow: hidden;
}

.item {
	display: flex;
	align-items: flex-start;
	gap: 20rpx;
	padding: 26rpx 24rpx;
}

/* 组内分隔线：最后一条不画 */
.item:not(.is-last) {
	border-bottom: 1rpx solid var(--border-soft);
}

.item-icon {
	flex: none;
	width: 76rpx;
	height: 76rpx;
	border-radius: 22rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	display: flex;
	align-items: center;
	justify-content: center;
}

.item-icon-txt {
	font-size: 34rpx;
	line-height: 1;
}

.item-main {
	flex: 1;
	min-width: 0;
}

.item-line1 {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 16rpx;
}

.item-title-wrap {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 10rpx;
}

/* 未读红点：贴在标题左边 */
.unread-dot {
	flex: none;
	width: 14rpx;
	height: 14rpx;
	border-radius: 50%;
	background: #ef4444;
}

.item-title {
	font-size: 29rpx;
	font-weight: 700;
	color: var(--text-1);
}

.item-time {
	flex: none;
	font-size: 21rpx;
	color: var(--text-3);
}

.item-text {
	display: block;
	margin-top: 10rpx;
	font-size: 25rpx;
	line-height: 1.55;
	color: var(--text-2);
}

/**
 * 让开微信右上角胶囊按钮。
 *
 * 胶囊是微信画在右上角的**固定尺寸**原生控件：实测宽 87px、右边缘距屏幕 7px，
 * 合计占住右侧 94px。自绘导航栏不把它推开，右侧的动作按钮就会被盖住。
 *
 * ⚠ 这里必须用 px，不能用 rpx：
 *   胶囊不随屏幕宽度缩放，而 rpx 会等比缩放 —— 140rpx 在 375px 屏上只有 70px、
 *   在 430px 屏上 80px，两边都对不上 94px。取 100px = 94px 需求 + 6px 余量。
 *
 * H5 / App 没有胶囊，靠 #ifdef 排除。
 */
.readall {
	margin-right: 100px;
}
</style>
