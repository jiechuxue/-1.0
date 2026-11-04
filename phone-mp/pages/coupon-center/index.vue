<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶栏 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">领券中心</text>
			<view class="tb-action" @click="goCoupon">我的券</view>
		</view>

		<view class="body">
			<view v-if="loading" class="tip">加载中…</view>

			<block v-else>
				<view v-if="!list.length" class="empty app-card">
					<text class="empty-icon">🎫</text>
					<text class="empty-text">暂时没有可领取的优惠券</text>
					<text class="empty-sub">平台有活动时会在这里发放</text>
				</view>

				<view v-for="c in list" :key="c.id" class="coupon">
					<view class="coupon-left" :class="{ 'is-off': c.soldOut }">
						<view class="coupon-amount">
							<text v-if="c.type !== 'percent'" class="coupon-symbol">￥</text>
							<text class="coupon-num tnum">{{ valueText(c) }}</text>
							<text v-if="c.type === 'percent'" class="coupon-symbol">折</text>
						</view>
						<text class="coupon-threshold">{{ thresholdText(c) }}</text>
					</view>

					<view class="coupon-right">
						<view class="coupon-head">
							<text class="coupon-name ellipsis">{{ c.title }}</text>
							<text class="coupon-badge">{{ c.type === 'percent' ? '折扣券' : '满减券' }}</text>
						</view>
						<text class="coupon-scope">{{ scopeText(c) }}</text>
						<view class="coupon-foot">
							<text class="coupon-valid">{{ stockText(c) }}</text>
							<view
								class="coupon-btn"
								:class="{ 'is-done': c.soldOut || c.myClaimed > 0 }"
								@click="claim(c)"
							>
								{{ c.soldOut ? '已领完' : c.myClaimed > 0 ? '已领取' : '立即领取' }}
							</view>
						</view>
					</view>
				</view>

				<text v-if="list.length" class="foot">— 领取后可在「我的优惠券」中查看 —</text>
			</block>
		</view>
	</view>
</template>

<script>
import { getAvailableCoupons, claimCoupon } from '@/api/request'

export default {
	data() {
		return {
			list: [],
			loading: true,
			claiming: false,
		}
	},
	methods: {
		valueText(c) {
			const v = Number(c.value) || 0
			return c.type === 'percent' ? String(v) : v.toFixed(0)
		},
		thresholdText(c) {
			const min = Number(c.minAmount) || 0
			return min > 0 ? `满 ￥${min.toFixed(0)} 可用` : '无门槛'
		},
		scopeText(c) {
			return c.scope === 'category' && c.category ? `仅限「${c.category}」类目` : '全场通用'
		},
		stockText(c) {
			// totalCount = 0 表示不限量，这时不写「剩余」以免误导
			if (!c.totalCount) return '不限量'
			const left = c.remaining != null ? c.remaining : Math.max(0, c.totalCount - c.claimedCount)
			return `剩余 ${left} 张`
		},
		async load() {
			this.loading = true
			try {
				const userId = uni.getStorageSync('token') ? uni.getStorageSync('userId') : null
				const res = await getAvailableCoupons(userId)
				this.list = (res && res.list) || []
			} catch (e) {
				this.list = []
			} finally {
				this.loading = false
			}
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/mine/index' })
		},
		goCoupon() {
			uni.navigateTo({ url: '/pages/coupon/index' })
		},
		async claim(c) {
			if (this.claiming) return
			if (c.soldOut) return uni.showToast({ title: '该券已被领完', icon: 'none' })
			if (!uni.getStorageSync('token')) {
				return uni.navigateTo({ url: '/pages/login/index' })
			}
			this.claiming = true
			try {
				await claimCoupon(c.id, { userId: Number(uni.getStorageSync('userId')) })
				uni.showToast({ title: '领取成功', icon: 'success' })
				await this.load()
			} catch (e) {
				/* request() 已统一弹错（每人限领 / 已领完 都会带原因） */
			} finally {
				this.claiming = false
			}
		},
	},
	onShow() {
		this.load()
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: calc(60rpx + env(safe-area-inset-bottom));
}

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

.tb-title {
	flex: 1;
	min-width: 0;
	text-align: center;
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
}

.tb-action {
	flex: none;
	min-width: 96rpx;
	text-align: right;
	font-size: 25rpx;
	color: var(--brand-1);
}

.body {
	padding: 26rpx 24rpx 0;
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.tip {
	padding: 100rpx 0;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

.coupon {
	display: flex;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	overflow: hidden;
	box-shadow: var(--shadow-card);
}

.coupon-left {
	flex: none;
	width: 200rpx;
	padding: 26rpx 16rpx;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	background: linear-gradient(135deg, #7b6cf6, #5b6ff5);
	color: #fff;
}

.coupon-left.is-off {
	background: linear-gradient(135deg, #b9c1d0, #9aa3b5);
}

.coupon-amount {
	display: flex;
	align-items: baseline;
	gap: 2rpx;
}

.coupon-symbol {
	font-size: 26rpx;
	font-weight: 700;
}

.coupon-num {
	font-size: 56rpx;
	font-weight: 800;
	line-height: 1;
}

.coupon-threshold {
	font-size: 21rpx;
	opacity: 0.92;
}

.coupon-right {
	flex: 1;
	min-width: 0;
	padding: 22rpx 22rpx 20rpx;
	display: flex;
	flex-direction: column;
	gap: 10rpx;
}

.coupon-head {
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.coupon-name {
	flex: 1;
	min-width: 0;
	font-size: 28rpx;
	font-weight: 700;
	color: var(--text-1);
}

.coupon-badge {
	flex: none;
	padding: 3rpx 12rpx;
	border-radius: 6rpx;
	background: linear-gradient(135deg, #ffc247, #ff8a1f);
	color: #fff;
	font-size: 19rpx;
	font-weight: 600;
}

.coupon-scope {
	font-size: 22rpx;
	color: var(--text-3);
}

.coupon-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	margin-top: auto;
}

.coupon-valid {
	font-size: 21rpx;
	color: var(--text-3);
}

.coupon-btn {
	flex: none;
	padding: 12rpx 26rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 23rpx;
	font-weight: 700;
}

.coupon-btn.is-done {
	background: #e6eaf2;
	color: var(--text-3);
}

.foot {
	margin-top: 32rpx;
	text-align: center;
	font-size: 22rpx;
	color: var(--text-3);
}

.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
	padding: 110rpx 40rpx;
}

.empty-icon {
	font-size: 80rpx;
	opacity: 0.9;
}

.empty-text {
	font-size: 29rpx;
	font-weight: 700;
	color: var(--text-1);
}

.empty-sub {
	font-size: 23rpx;
	color: var(--text-3);
}

/**
 * 让开微信右上角胶囊按钮。
 *
 * 胶囊是微信画在右上角的**固定尺寸**原生控件：实测宽 87px、右边缘距屏幕 7px，
 * 合计占住右侧 94px。自绘导航栏不把它推开，「我的券」按钮就会被盖住。
 *
 * ⚠ 这里必须用 px，不能用 rpx：
 *   胶囊不随屏幕宽度缩放，而 rpx 会等比缩放 —— 140rpx 在 375px 屏上只有 70px、
 *   在 430px 屏上 80px，两边都对不上 94px。取 100px = 94px 需求 + 6px 余量。
 *
 * H5 / App 没有胶囊，靠 #ifdef 排除。
 */
.tb-action {
	margin-right: 100px;
}
</style>
