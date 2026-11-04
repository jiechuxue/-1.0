<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶栏：返回 + 标题 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">我的收藏</text>
			<view class="tb-btn is-ghost"></view>
		</view>

		<!-- 未登录：引导去登录 -->
		<view v-if="needLogin" class="empty app-card">
			<text class="empty-icon">🔐</text>
			<text class="empty-text">登录后查看我的收藏</text>
			<view class="empty-btn" @click="goLogin">去登录</view>
		</view>

		<block v-else>
			<view v-if="loading && !list.length" class="tip">加载中…</view>

			<!-- 空态 -->
			<view v-else-if="!list.length" class="empty app-card">
				<text class="empty-icon">💛</text>
				<text class="empty-text">还没有收藏的商品</text>
				<text class="empty-sub">去逛逛，把心仪的好物收藏起来吧</text>
			</view>

			<!-- 收藏列表：双列卡片网格 -->
			<view v-else class="grid">
				<view v-for="fav in list" :key="fav.id" class="cell">
					<product-card :item="cardOf(fav)" @select="openDetail(fav)" />
					<view class="fav-remove" @click="removeFav(fav)">✕</view>
				</view>
			</view>
		</block>
	</view>
</template>

<script>
import ProductCard from '@/components/product-card.vue'
import { getFavorites, removeFavorite } from '@/api/request'

export default {
	components: { ProductCard },
	data() {
		return {
			list: [],
			loading: false,
			needLogin: false,
		}
	},
	onShow() {
		// onShow 每次进入都刷新：从详情页取消收藏后返回，列表与角标同步减少
		this.init()
	},
	onPullDownRefresh() {
		this.load().finally(() => uni.stopPullDownRefresh())
	},
	methods: {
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
				const userId = Number(uni.getStorageSync('userId'))
				const data = await getFavorites(userId)
				this.list = Array.isArray(data && data.list) ? data.list : []
			} catch (e) {
				this.list = []
			} finally {
				this.loading = false
			}
		},
		/* 后端收藏记录字段是 productName / productPrice，转成商品卡认知的 { name, price, image } */
		cardOf(fav) {
			return { id: fav.productId, name: fav.productName, price: fav.price, image: fav.image }
		},
		openDetail(fav) {
			uni.navigateTo({ url: `/pages/product/index?id=${fav.productId}` })
		},
		removeFav(fav) {
			uni.showModal({
				title: '取消收藏',
				content: `确定不再收藏「${fav.productName}」吗？`,
				confirmText: '取消收藏',
				confirmColor: '#ef4444',
				success: async (res) => {
					if (!res.confirm) return
					const userId = Number(uni.getStorageSync('userId'))
					try {
						await removeFavorite({ userId, productId: fav.productId })
						this.list = this.list.filter((f) => f.id !== fav.id)
						uni.showToast({ title: '已取消收藏', icon: 'none' })
					} catch (e) {
						/* 错误提示由 request() 统一弹 */
					}
				},
			})
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index?redirect=favorite' })
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) uni.navigateBack()
			else uni.reLaunch({ url: '/pages/index/index' })
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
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

/* ===== 双列收藏网格 ===== */
.grid {
	display: flex;
	flex-wrap: wrap;
	gap: 20rpx;
	padding: 24rpx;
}

.cell {
	position: relative;
	flex: 1 1 44%;
	max-width: calc(50% - 10rpx);
	min-width: 0;
	box-sizing: border-box;
}

/* 右上角取消收藏：小圆钮压在图上方 */
.fav-remove {
	position: absolute;
	top: 12rpx;
	right: 12rpx;
	z-index: 2;
	width: 48rpx;
	height: 48rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(17, 24, 39, 0.55);
	color: #fff;
	font-size: 24rpx;
	box-shadow: 0 4rpx 12rpx rgba(15, 23, 42, 0.2);
	transition: background 0.2s, transform 0.15s;
}

.fav-remove:active {
	background: rgba(239, 68, 68, 0.95);
	transform: scale(0.9);
}
</style>