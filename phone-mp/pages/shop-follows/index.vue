<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶栏：返回 + 标题 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">关注的店铺</text>
			<view class="tb-btn is-ghost"></view>
		</view>

		<!-- 未登录：引导去登录 -->
		<view v-if="needLogin" class="empty app-card">
			<text class="empty-icon">🔐</text>
			<text class="empty-text">登录后查看关注的店铺</text>
			<view class="empty-btn" @click="goLogin">去登录</view>
		</view>

		<block v-else>
			<view v-if="loading && !list.length" class="tip">加载中…</view>

			<!-- 空态 -->
			<view v-else-if="!list.length" class="empty app-card">
				<text class="empty-icon">🏬</text>
				<text class="empty-text">还没有关注的店铺</text>
				<text class="empty-sub">进店铺主页点「+ 关注」，上新就会出现在这里</text>
			</view>

			<!-- 关注列表 -->
			<view v-else class="list">
				<view class="count-line">共 {{ list.length }} 家店铺</view>

				<view v-for="s in list" :key="s.merchantId" class="shop-card" @click="openShop(s)">
					<image
						v-if="s.avatar"
						class="shop-avatar"
						:src="fullImage(s.avatar)"
						mode="aspectFill"
					/>
					<text v-else class="shop-avatar shop-avatar-txt">{{ (s.name || '店').charAt(0) }}</text>

					<view class="shop-main">
						<view class="shop-name-row">
							<text class="shop-name">{{ s.name || '店铺' }}</text>
							<text class="shop-badge">已关注</text>
						</view>
						<text class="shop-bio">{{ s.bio || '这家店还没有简介' }}</text>
						<text class="shop-time">关注于 {{ dateLabel(s.followedAt) }}</text>
					</view>

					<!-- 取消关注：自己吃掉点击，别顺带跳进店铺页 -->
					<view class="shop-unfollow" @click.stop="unfollow(s)">取消</view>
				</view>
			</view>
		</block>
	</view>
</template>

<script>
import { getFollowedShops, unfollowShop, fullImage } from '@/api/request'

export default {
	data() {
		return {
			list: [],
			loading: false,
			needLogin: false,
		}
	},
	onShow() {
		// onShow 每次进入都刷新：从店铺页取关后返回，这里要跟着少一行
		this.init()
	},
	onPullDownRefresh() {
		this.load().finally(() => uni.stopPullDownRefresh())
	},
	methods: {
		fullImage,
		init() {
			if (!uni.getStorageSync('token')) {
				this.needLogin = true
				this.list = []
				return
			}
			this.needLogin = false
			this.load()
		},
		async load() {
			this.loading = true
			try {
				// 接口返回的是数组本身（不是 { list } 分页壳），这里两种都兜一下
				const data = await getFollowedShops()
				this.list = Array.isArray(data) ? data : (data && data.list) || []
			} catch (e) {
				this.list = []
			} finally {
				this.loading = false
			}
		},
		dateLabel(t) {
			if (!t) return '—'
			const d = new Date(t)
			if (Number.isNaN(d.getTime())) return '—'
			const p = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
		},
		openShop(s) {
			uni.navigateTo({
				url: `/pages/shop/index?id=${s.merchantId}`,
				fail: () => uni.showToast({ title: '打开店铺失败', icon: 'none' }),
			})
		},
		unfollow(s) {
			uni.showModal({
				title: '取消关注',
				content: `确定不再关注「${s.name || '该店铺'}」吗？`,
				confirmText: '取消关注',
				confirmColor: '#ef4444',
				success: async (res) => {
					if (!res.confirm) return
					try {
						await unfollowShop(s.merchantId)
						// 只从本地列表摘掉这一条，不整表重拉（省一次请求也不会闪）
						this.list = this.list.filter((x) => x.merchantId !== s.merchantId)
						uni.showToast({ title: '已取消关注', icon: 'none' })
					} catch (e) {
						/* 错误提示由 request() 统一弹 */
					}
				},
			})
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index' })
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) uni.navigateBack()
			else uni.reLaunch({ url: '/pages/mine/index' })
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: calc(40rpx + env(safe-area-inset-bottom));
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

/* ===== 空态 / 加载 ===== */
.tip {
	padding: 120rpx 40rpx;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
	margin: 32rpx 24rpx 0;
	padding: 100rpx 40rpx;
}

.empty-icon {
	font-size: 72rpx;
}

.empty-text {
	font-size: 28rpx;
	font-weight: 600;
	color: var(--text-1);
}

.empty-sub {
	font-size: 23rpx;
	color: var(--text-3);
}

.empty-btn {
	margin-top: 16rpx;
	padding: 14rpx 44rpx;
	border-radius: 999rpx;
	background: var(--brand);
	color: #fff;
	font-size: 26rpx;
	font-weight: 600;
}

/* ===== 列表 ===== */
.list {
	padding: 20rpx 24rpx 0;
}

.count-line {
	padding: 6rpx 8rpx 16rpx;
	font-size: 23rpx;
	color: var(--text-3);
}

.shop-card {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 24rpx 26rpx;
	margin-bottom: 16rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.shop-card:active {
	background: var(--bg-page);
}

.shop-avatar {
	flex: none;
	width: 92rpx;
	height: 92rpx;
	border-radius: 24rpx;
	background: var(--bg-page);
}

.shop-avatar-txt {
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 36rpx;
	font-weight: 700;
	color: var(--brand-1);
	background: rgba(74, 111, 245, 0.1);
}

.shop-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.shop-name-row {
	display: flex;
	align-items: center;
	gap: 10rpx;
	min-width: 0;
}

.shop-name {
	max-width: 320rpx;
	font-size: 29rpx;
	font-weight: 700;
	color: var(--text-1);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.shop-badge {
	flex: none;
	padding: 2rpx 12rpx;
	border-radius: 8rpx;
	font-size: 20rpx;
	font-weight: 600;
	color: var(--brand-1);
	background: rgba(74, 111, 245, 0.1);
}

.shop-bio {
	font-size: 23rpx;
	color: var(--text-3);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.shop-time {
	font-size: 21rpx;
	color: var(--text-3);
}

.shop-unfollow {
	flex: none;
	padding: 12rpx 24rpx;
	border-radius: 999rpx;
	border: 1rpx solid var(--border-soft);
	font-size: 24rpx;
	color: var(--text-2);
	background: var(--bg-page);
}

.shop-unfollow:active {
	border-color: rgba(239, 68, 68, 0.4);
	color: var(--price);
	background: rgba(239, 68, 68, 0.06);
}
</style>
