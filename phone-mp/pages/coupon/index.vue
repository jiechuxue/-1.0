<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶栏 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">我的优惠券</text>
			<view class="tb-action" @click="goCenter">领券中心</view>
		</view>

		<!-- 页签 -->
		<view class="tabs">
			<view
				v-for="t in TABS"
				:key="t.key"
				class="tab"
				:class="{ 'is-on': tab === t.key }"
				@click="tab = t.key"
			>
				<text class="tab-txt">{{ t.label }}({{ counts[t.key] }})</text>
				<view v-if="tab === t.key" class="tab-line"></view>
			</view>
		</view>

		<view class="body">
			<view v-if="loading" class="tip">加载中…</view>

			<block v-else>
				<!-- 兑换码：放在券卡上方，兑换入口一眼可见 -->
				<view class="redeem">
					<text class="redeem-icon">🎫</text>
					<input
						class="redeem-input"
						:value="code"
						placeholder="输入优惠兑换码…"
						placeholder-class="ph"
						maxlength="30"
						@input="code = $event.detail.value"
					/>
					<view class="redeem-btn" :class="{ 'is-off': !code.trim() || redeeming }" @click="redeem">
						{{ redeeming ? '兑换中' : '兑换' }}
					</view>
				</view>

				<!-- 券卡 -->
				<view
					v-for="c in current"
					:key="c.id"
					class="coupon"
					:class="{ 'is-dead': c.status !== 'usable' }"
				>
					<view class="coupon-left">
						<view class="coupon-amount">
							<text v-if="c.display.type !== 'percent'" class="coupon-symbol">￥</text>
							<text class="coupon-num tnum">{{ c.display.value }}</text>
							<text v-if="c.display.type === 'percent'" class="coupon-symbol">折</text>
						</view>
						<text class="coupon-threshold">{{ c.display.threshold }}</text>
					</view>
					<view class="coupon-right">
						<view class="coupon-head">
							<text class="coupon-name ellipsis">{{ c.title }}</text>
							<text class="coupon-badge">{{ c.display.badge }}</text>
						</view>
						<text class="coupon-scope">{{ c.display.scope }}</text>
						<view class="coupon-foot">
							<text class="coupon-valid tnum">{{ c.display.valid }}</text>
							<view v-if="c.status === 'usable'" class="coupon-btn" @click="goUse">立即使用</view>
							<text v-else class="coupon-state">{{ c.status === 'used' ? '已使用' : '已过期' }}</text>
						</view>
					</view>
				</view>

				<!-- 空态 -->
				<view v-if="!current.length" class="empty app-card">
					<text class="empty-icon">🎫</text>
					<text class="empty-text">{{ emptyText }}</text>
					<text class="empty-sub">{{ emptySub }}</text>
					<view v-if="tab === 'usable'" class="empty-btn" @click="goCenter">去领券中心看看</view>
				</view>

				<text class="foot">— 优惠券使用记录可在「已使用 / 已过期」中查看 —</text>
			</block>
		</view>
	</view>
</template>

<script>
import { getMyCoupons, redeemCoupon } from '@/api/request'

const TABS = [
	{ key: 'usable', label: '可用' },
	{ key: 'used', label: '已使用' },
	{ key: 'expired', label: '已过期' },
]

export default {
	data() {
		return {
			TABS,
			tab: 'usable',
			code: '',
			rows: [],
			counts: { usable: 0, used: 0, expired: 0 },
			loading: true,
			redeeming: false,
		}
	},
	computed: {
		/** 把后端字段翻译成展示文案，模板里不再写逻辑 */
		current() {
			return this.rows
				.filter((r) => r.status === this.tab)
				.map((r) => ({ ...r, display: this.decorate(r) }))
		},
		emptyText() {
			if (this.tab === 'usable') return '暂无可用优惠券'
			if (this.tab === 'used') return '暂无已使用的优惠券'
			return '暂无已过期的优惠券'
		},
		emptySub() {
			return this.tab === 'usable' ? '去领券中心领一张，下单就能抵扣' : '用过的券会归档到这里'
		},
	},
	methods: {
		decorate(r) {
			const isPercent = r.type === 'percent'
			const value = Number(r.value) || 0
			const min = Number(r.minAmount) || 0
			const fmt = (d) => {
				if (!d) return ''
				const dt = new Date(d)
				if (Number.isNaN(dt.getTime())) return ''
				const p = (n) => String(n).padStart(2, '0')
				return `${dt.getFullYear()}.${p(dt.getMonth() + 1)}.${p(dt.getDate())}`
			}
			const end = fmt(r.endAt)
			return {
				type: r.type,
				// 折扣券显示「8.5 折」，满减显示金额
				value: isPercent ? String(value) : value.toFixed(2),
				threshold: min > 0 ? `满 ￥${min.toFixed(0)} 可用` : '无门槛',
				badge: isPercent ? '折扣券' : '满减券',
				scope:
					r.scope === 'category' && r.category
						? `仅限「${r.category}」类目`
						: '全场通用',
				valid: end ? `有效期至 ${end}` : '长期有效',
			}
		},
		async load() {
			if (!uni.getStorageSync('token')) {
				this.loading = false
				uni.showToast({ title: '请先登录', icon: 'none' })
				setTimeout(() => uni.navigateTo({ url: '/pages/login/index' }), 700)
				return
			}
			this.loading = true
			try {
				const res = await getMyCoupons(uni.getStorageSync('userId'))
				this.rows = (res && res.list) || []
				this.counts = (res && res.counts) || { usable: 0, used: 0, expired: 0 }
			} catch (e) {
				this.rows = []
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
		goCenter() {
			uni.navigateTo({ url: '/pages/coupon-center/index' })
		},
		goUse() {
			// 券在结算时选用，这里把买家送回家去挑商品
			uni.reLaunch({ url: '/pages/index/index' })
		},
		async redeem() {
			const code = this.code.trim()
			if (!code || this.redeeming) return
			this.redeeming = true
			try {
				const res = await redeemCoupon({
					userId: Number(uni.getStorageSync('userId')),
					code,
				})
				const title = (res && res.coupon && res.coupon.title) || '优惠券'
				this.code = ''
				this.tab = 'usable'
				uni.showToast({ title: `已兑换「${title}」`, icon: 'none' })
				await this.load()
			} catch (e) {
				/* request() 已统一弹错：兑换码无效 / 已领过 / 已领完 都带原因 */
			} finally {
				this.redeeming = false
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
	min-width: 108rpx;
	text-align: right;
	font-size: 25rpx;
	color: var(--brand-1);
}

/* ===== 页签 ===== */
.tabs {
	display: flex;
	background: #fff;
	border-bottom: 1rpx solid var(--border-soft);
}

.tab {
	flex: 1;
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: center;
	padding: 24rpx 0 20rpx;
}

.tab-txt {
	font-size: 27rpx;
	color: var(--text-2);
}

.tab.is-on .tab-txt {
	color: var(--brand-1);
	font-weight: 700;
}

.tab-line {
	position: absolute;
	bottom: 0;
	width: 56rpx;
	height: 6rpx;
	border-radius: 3rpx 3rpx 0 0;
	background: var(--brand-1);
}

/* ===== 券卡 ===== */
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

.coupon.is-dead .coupon-left {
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

.coupon-state {
	font-size: 22rpx;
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

/* ===== 兑换码 ===== */
.redeem {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 16rpx 22rpx;
	background: var(--bg-card);
	border-radius: 999rpx;
	box-shadow: var(--shadow-card);
}

.redeem-icon {
	flex: none;
	font-size: 30rpx;
}

.redeem-input {
	flex: 1;
	min-width: 0;
	height: 60rpx;
	font-size: 26rpx;
	color: var(--text-1);
}

.ph {
	color: var(--text-3);
}

.redeem-btn {
	flex: none;
	padding: 14rpx 34rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 25rpx;
	font-weight: 700;
}

.redeem-btn.is-off {
	opacity: 0.5;
}

.foot {
	margin-top: 32rpx;
	text-align: center;
	font-size: 22rpx;
	color: var(--text-3);
}

/* ===== 空态 ===== */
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
	text-align: center;
}

.empty-btn {
	margin-top: 20rpx;
	padding: 18rpx 64rpx;
	border-radius: var(--radius-pill);
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 27rpx;
	font-weight: 600;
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
.tb-action {
	margin-right: 100px;
}
</style>
