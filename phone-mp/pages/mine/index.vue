<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 顶部渐变头图 ===== -->
		<view class="hero">
			<view class="hero-top">
				<view class="hero-top-spacer"></view>
			</view>

			<view class="hero-user" @click="loggedIn ? null : goLogin()">
				<view class="avatar">
					<image v-if="avatarUrl" class="avatar-img" :src="avatarUrl" mode="aspectFill" />
					<text v-else class="avatar-txt">{{ avatarChar }}</text>
				</view>
				<view class="hero-meta">
					<view class="name-row">
						<text class="nick ellipsis">{{ displayName }}</text>
						<text v-if="loggedIn" class="vip">{{ roleLabel }}</text>
					</view>
					<text class="slogan">{{ loggedIn ? '优品商城 · 精选好物 · 品质生活' : '登录后查看订单与收货地址' }}</text>
				</view>
			</view>

			<!-- 真实数据速览：订单 / 待付款 / 待收货 / 收货地址 -->
			<view class="hero-stats">
				<view v-for="s in heroStats" :key="s.key" class="stat" @click="onStat(s)">
					<text class="stat-num tnum">{{ s.value }}</text>
					<text class="stat-lab">{{ s.label }}</text>
				</view>
			</view>
		</view>

		<!-- ===== 内容区（上浮压住头图） ===== -->
		<view class="body">
			<!-- 我的订单 -->
			<view class="app-card orders-card">
				<view class="card-head">
					<text class="card-title">我的订单</text>
					<view class="card-more" @click="goOrderTab('all')">
						<text>查看全部</text>
						<text class="more-arrow">›</text>
					</view>
				</view>
				<view class="order-grid">
					<view v-for="o in orderEntries" :key="o.label" class="og" @click="goOrderTab(o.tab)">
						<view class="og-icon" :style="{ background: o.bg }">
							<text class="og-emoji">{{ o.icon }}</text>
							<!-- 角标：带该状态的真实单数，为 0 不显示 -->
							<text v-if="orderCounts[o.badge]" class="og-badge tnum">{{ orderCounts[o.badge] }}</text>
						</view>
						<text class="og-label">{{ o.label }}</text>
					</view>
				</view>
			</view>

			<!-- 常用服务 -->
			<view class="app-card service-card">
				<text class="card-title">常用服务</text>
				<view class="service-grid">
					<view v-for="s in services" :key="s.label" class="sg" @click="onService(s)">
						<view class="sg-icon" :style="{ background: s.bg }">
							<text class="sg-emoji">{{ s.icon }}</text>
						</view>
						<text class="sg-label">{{ s.label }}</text>
					</view>
				</view>
			</view>
		</view>

		<tab-bar current="mine" />
	</view>
</template>

<script>
import TabBar from '@/components/tab-bar.vue'
import { fullImage, getProfile, getAddressList, getOrderList, getMyAfterSales, getFavoriteCount, getMyCoupons } from '@/api/request'
import { listFootprints } from '@/common/footprint'

/** 我的订单入口：图标底色调成浅彩，和设计图一致；badge 指向真实计数 */
const ORDER_ENTRIES = [
	{ label: '待付款', icon: '💳', bg: '#ffe1ec', tab: 'unpaid', badge: 'unpaid' },
	{ label: '待发货', icon: '📦', bg: '#ffeadb', tab: 'toship', badge: 'toship' },
	{ label: '待收货', icon: '🚚', bg: '#e4eeff', tab: 'toreceive', badge: 'toreceive' },
	{ label: '待评价', icon: '✏️', bg: '#ece3ff', tab: 'done', badge: '' },
	{ label: '退款/售后', icon: '🔁', bg: '#ddf4f1', tab: 'all', badge: 'aftersale' },
]

/** 常用服务：能落到真实页面的直接跳，其余先给明确提示（不假装有） */
const SERVICES = [
	{ label: '收货地址', icon: '📍', bg: '#ffe1ec', type: 'addr' },
	{ label: '在线客服', icon: '🎧', bg: '#ece3ff', type: 'service' },
	{ label: '会员中心', icon: '💎', bg: '#fff2d9', type: 'member' },
	{ label: '领券中心', icon: '🎫', bg: '#e4eeff', type: 'coupon-center' },
	{ label: '关注的店铺', icon: '🏬', bg: '#e4eeff', type: 'follows' },
	{ label: '加入我们', icon: '🤝', bg: '#ffe1ec', type: 'join' },
	{ label: '帮助中心', icon: '❓', bg: '#ddf4f1', type: 'help' },
	{ label: '设置', icon: '⚙️', bg: '#ece3ff', type: 'setting' },
]

export default {
	components: { TabBar },
	data() {
		return {
			loggedIn: false,
			user: {},

			// 真实计数（全部来自接口）
			orderCounts: { all: 0, unpaid: 0, toship: 0, toreceive: 0, done: 0, aftersale: 0 },
			addressCount: 0,
			favCount: 0,
			couponCount: 0,
			footprintCount: 0,

			orderEntries: ORDER_ENTRIES,
			services: SERVICES,
		}
	},
	computed: {
		displayName() {
			if (!this.loggedIn) return '登录 / 注册'
			return (this.user && (this.user.nickname || this.user.username)) || '用户'
		},
		avatarChar() {
			return this.loggedIn ? this.displayName.charAt(0) : '👤'
		},
		avatarUrl() {
			return fullImage(this.user && this.user.avatar)
		},
		/** 会员标签：按账号真实角色显示，不编「黄金会员」这种买来的等级 */
		roleLabel() {
			const role = this.user && this.user.role
			if (role === 'merchant') return '商家'
			if (role === 'admin') return '管理员'
			return '普通会员'
		},
		heroStats() {
			// 收藏/优惠劵已有真实数据并已连到独立页面。
			// 足迹：记录在本机，未登录也能看。
			return [
				{ key: 'orders', label: '订单', value: this.orderCounts.all, action: 'orders' },
				{ key: 'fav', label: '收藏', value: this.favCount, action: 'fav' },
				{ key: 'footprint', label: '足迹', value: this.footprintCount, action: 'footprint' },
				{ key: 'coupon', label: '优惠劵', value: this.couponCount, action: 'coupon' },
			]
		},
	},
	methods: {
		addrFull(a) {
			return [a && a.province, a && a.city, a && a.district, a && a.detail].filter(Boolean).join('')
		},
		tip(msg) {
			uni.showToast({ title: msg, icon: 'none' })
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index' })
		},
		/** 跳订单列表并落到指定页签（订单页 onLoad 读 tab 参数） */
		goOrderTab(tab) {
			if (!this.requireLogin()) return
			uni.reLaunch({ url: `/pages/order/index?tab=${tab || 'all'}` })
		},
		onStat(s) {
			if (s.action === 'footprint') {
				uni.navigateTo({ url: '/pages/footprint/index' })
				return
			}
			if (s.action === 'todo') return this.tip(`「${s.label}」功能开发中`)
			if (s.action === 'fav') return this.goFavorite()
			if (s.action === 'coupon') return this.goCoupon()
			this.goOrderTab(s.action === 'orders' ? 'all' : s.action)
		},
		/** 收藏列表：需登录，跳「我的收藏」页 */
		goFavorite() {
			if (!this.requireLogin()) return
			uni.navigateTo({
				url: '/pages/favorite/index',
				fail: () => uni.showToast({ title: '打开收藏失败', icon: 'none' }),
			})
		},
		/** 我的优惠券：需登录，跳「我的优惠券」页 */
		goCoupon() {
			if (!this.requireLogin()) return
			uni.navigateTo({
				url: '/pages/coupon/index',
				fail: () => uni.showToast({ title: '打开优惠券失败', icon: 'none' }),
			})
		},
		onService(s) {
			if (s.type === 'addr') return this.openAddr()
			if (s.type === 'setting') return this.openSetting()
			if (s.type === 'service') {
				if (!this.requireLogin()) return
				// 进「平台客服」自助页（自助入口 + 猜你想问），再由它进具体商家会话
				uni.navigateTo({
					url: '/pages/support/index',
					fail: () => uni.showToast({ title: '打开客服失败', icon: 'none' }),
				})
				return
			}
			// 关注的店铺：接口按登录态取（未登录直接 401），所以先拦一道
			if (s.type === 'follows') {
				if (!this.requireLogin()) return
				uni.navigateTo({
					url: '/pages/shop-follows/index',
					fail: () => uni.showToast({ title: '打开关注的店铺失败', icon: 'none' }),
				})
				return
			}
			// 帮助中心：常见问题 + 分类筛选，未登录也能看（答案里需要登录的操作会再拦一次）
			if (s.type === 'help') {
				uni.navigateTo({
					url: '/pages/help/index',
					fail: () => uni.showToast({ title: '打开帮助中心失败', icon: 'none' }),
				})
				return
			}
			// 会员中心：等级 / 成长值由真实订单算出，需登录
			if (s.type === 'member') {
				if (!this.requireLogin()) return
				uni.navigateTo({
					url: '/pages/member/index',
					fail: () => uni.showToast({ title: '打开会员中心失败', icon: 'none' }),
				})
				return
			}
			// 商家入驻申请页：需登录（提交要带 userId）
			if (s.type === 'join') {
				if (!this.requireLogin()) return
				uni.navigateTo({
					url: '/pages/join/index',
					fail: () => uni.showToast({ title: '打开加入我们失败', icon: 'none' }),
				})
				return
			}
			if (s.type === 'coupon') {
				uni.navigateTo({ url: '/pages/coupon/index' })
				return
			}
			if (s.type === 'coupon-center') {
				uni.navigateTo({ url: '/pages/coupon-center/index' })
				return
			}
			this.tip(`「${s.label}」功能开发中`)
		},
		openSetting() {
			// 设置已独立成页（pages/settings/index）
			uni.navigateTo({
				url: '/pages/settings/index',
				fail: () => uni.showToast({ title: '打开设置失败', icon: 'none' }),
			})
		},
		requireLogin() {
			if (this.loggedIn) return true
			uni.showToast({ title: '请先登录', icon: 'none' })
			this.goLogin()
			return false
		},

		/* ===== 数据加载 ===== */
		async loadAll() {
			this.loggedIn = !!uni.getStorageSync('token')
			// 足迹存在本机，登录与否都能读
			this.footprintCount = listFootprints().length
			if (!this.loggedIn) {
				this.user = {}
				this.orderCounts = { all: 0, unpaid: 0, toship: 0, toreceive: 0, done: 0, aftersale: 0 }
				this.addressCount = 0
				this.favCount = 0
				this.couponCount = 0
				return
			}
			const userId = uni.getStorageSync('userId')
			// 六个接口互不依赖，并行拉；任一失败都不该让整页空白，所以用 allSettled
			const [profile, orders, addrs, sales, favs, coupons] = await Promise.allSettled([
				getProfile(),
				getOrderList({ userId, pageSize: 200 }),
				getAddressList({ userId }),
				getMyAfterSales(),
				getFavoriteCount(Number(userId)),
				getMyCoupons(Number(userId)),
			])

			if (profile.status === 'fulfilled') {
				this.user = profile.value || {}
			} else {
				// token 失效 → 回未登录态
				uni.removeStorageSync('token')
				uni.removeStorageSync('userId')
				this.loggedIn = false
				this.user = {}
				return
			}

			const orderList = (orders.status === 'fulfilled' && orders.value && orders.value.list) || []
			this.orderCounts = {
				all: orderList.length,
				unpaid: orderList.filter((o) => o.status === '待付款').length,
				toship: orderList.filter((o) => o.status === '待发货').length,
				toreceive: orderList.filter((o) => o.status === '待收货').length,
				done: orderList.filter((o) => o.status === '已完成').length,
				aftersale: (sales.status === 'fulfilled' && sales.value && sales.value.total) || 0,
			}

			const addrList = (addrs.status === 'fulfilled' && addrs.value && addrs.value.list) || []
			this.addressCount = addrList.length

			this.favCount =
				(favs.status === 'fulfilled' && favs.value && Number(favs.value.total)) || 0

			// 优惠劵：展示「可用」张数（可立即使用的才有意义），点击跳「我的优惠券」页
			this.couponCount =
				(coupons.status === 'fulfilled' &&
					coupons.value &&
					coupons.value.counts &&
					Number(coupons.value.counts.usable)) ||
				0
		},

		/* ===== 地址 ===== */
		openAddr() {
			if (!this.requireLogin()) return
			// 地址管理已独立成页（pages/address/index），不再用底部弹层
			uni.navigateTo({
				url: '/pages/address/index',
				fail: () => uni.showToast({ title: '打开收货地址失败', icon: 'none' }),
			})
		},
	},
	onShow() {
		this.loadAll()
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: 160rpx;
}

/* ===== 头图 ===== */
.hero {
	position: relative;
	padding: calc(var(--nav-top) + 20rpx) 44rpx 130rpx;
	background: var(--brand-grad);
}

.hero-top {
	display: flex;
	align-items: center;
	justify-content: space-between;
	height: 56rpx;
}

.hero-top-spacer {
	flex: 1;
}

.hero-user {
	display: flex;
	align-items: center;
	gap: 24rpx;
	margin-top: 24rpx;
}

.avatar {
	flex: none;
	width: 120rpx;
	height: 120rpx;
	border-radius: 50%;
	background: #fff;
	display: flex;
	align-items: center;
	justify-content: center;
	overflow: hidden;
	box-shadow: 0 6rpx 20rpx rgba(15, 23, 42, 0.16);
}

.avatar-img {
	width: 100%;
	height: 100%;
}

.avatar-txt {
	font-size: 52rpx;
	font-weight: 800;
	color: var(--brand-2);
}

.hero-meta {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 12rpx;
}

.name-row {
	display: flex;
	align-items: center;
	gap: 14rpx;
	min-width: 0;
}

.nick {
	max-width: 320rpx;
	font-size: 40rpx;
	font-weight: 800;
	color: #fff;
	letter-spacing: 1rpx;
}

/* 会员胶囊：金底深棕字，是整块头图里唯一的暖色，视线会先落到这 */
.vip {
	flex: none;
	padding: 4rpx 16rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, #ffe08a, #ffb02e);
	color: #7a4a06;
	font-size: 20rpx;
	font-weight: 700;
	line-height: 1.6;
}

.slogan {
	font-size: 23rpx;
	color: rgba(255, 255, 255, 0.82);
}

.hero-stats {
	display: flex;
	align-items: center;
	margin-top: 44rpx;
}

.stat {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 6rpx;
	min-width: 0;
}

.stat-num {
	font-size: 36rpx;
	font-weight: 800;
	color: #fff;
}

.stat-lab {
	font-size: 22rpx;
	color: rgba(255, 255, 255, 0.8);
}

/* ===== 内容区：上浮盖住头图下缘 ===== */
.body {
	position: relative;
	margin-top: -96rpx;
	padding: 0 24rpx;
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.app-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.card-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 28rpx 28rpx 4rpx;
}

.card-title {
	font-size: 30rpx;
	font-weight: 800;
	color: var(--text-1);
}

.card-more {
	display: flex;
	align-items: center;
	gap: 4rpx;
	font-size: 24rpx;
	color: var(--text-3);
}

.more-arrow {
	font-size: 28rpx;
	line-height: 1;
}

/* ===== 我的订单 ===== */
.orders-card {
	padding-bottom: 26rpx;
}

.order-grid {
	display: flex;
	padding: 20rpx 8rpx 0;
}

.og {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12rpx;
}

.og-icon {
	position: relative;
	width: 88rpx;
	height: 88rpx;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
}

.og-emoji {
	font-size: 40rpx;
	line-height: 1;
}

/* 角标：真实单数，右上角小圆点 */
.og-badge {
	position: absolute;
	top: -6rpx;
	right: -6rpx;
	min-width: 32rpx;
	height: 32rpx;
	padding: 0 8rpx;
	box-sizing: border-box;
	border-radius: 999rpx;
	background: var(--price);
	color: #fff;
	font-size: 20rpx;
	font-weight: 700;
	line-height: 32rpx;
	text-align: center;
	border: 2rpx solid #fff;
}

.og-label {
	font-size: 23rpx;
	color: var(--text-2);
}

/* ===== 常用服务 ===== */
.service-card {
	padding: 28rpx 16rpx 30rpx;
}

.service-card .card-title {
	display: block;
	padding: 0 12rpx 8rpx;
}

.service-grid {
	display: flex;
	flex-wrap: wrap;
}

.sg {
	width: 25%;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12rpx;
	padding: 20rpx 0 4rpx;
}

.sg-icon {
	width: 88rpx;
	height: 88rpx;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
}

.sg-emoji {
	font-size: 40rpx;
	line-height: 1;
}

.sg-label {
	font-size: 23rpx;
	color: var(--text-2);
}

</style>
