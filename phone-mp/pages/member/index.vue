<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 头部：深棕金渐变 ===== -->
		<view class="hero">
			<view class="hero-top">
				<view class="back" @click="goBack"><text class="back-arrow">‹</text></view>
				<text class="hero-title">会员中心</text>
				<text class="rules" @click="showRules">规则 ›</text>
			</view>

			<!-- 会员卡 -->
			<view class="vip-card">
				<view class="vc-top">
					<view class="vc-left">
						<text class="vc-crown">👑</text>
						<text class="vc-level">{{ level.name }}</text>
					</view>
					<view class="vc-chip">
						<text class="vc-chip-text">可用券 {{ couponCount }} 张</text>
					</view>
				</view>

				<text class="vc-no">{{ memberNo }}</text>

				<view class="vc-bar">
					<view class="vc-bar-fill" :style="{ width: barPercent + '%' }"></view>
				</view>
				<view class="vc-foot">
					<text class="vc-growth">累计消费 ¥{{ spent }}</text>
					<text class="vc-next">{{ nextLabel }}</text>
				</view>
			</view>
		</view>

		<!-- ===== 权益 ===== -->
		<view class="card perks">
			<view v-for="p in PERKS" :key="p.title" class="perk">
				<text class="perk-icon">{{ p.icon }}</text>
				<text class="perk-title">{{ p.title }}</text>
				<text class="perk-desc">{{ perkState(p.key) }}</text>
			</view>
		</view>

		<!-- ===== 会员等级 ===== -->
		<view class="card">
			<view class="card-head">
				<text class="card-title">会员等级</text>
				<text class="card-extra">等级越高 · 权益越多</text>
			</view>
			<view class="levels">
				<view
					v-for="l in LEVELS"
					:key="l.name"
					class="level"
					:class="{ 'is-on': l.name === level.name }"
				>
					<text class="level-name">{{ l.name }}</text>
					<text class="level-need">¥{{ l.min }} 起</text>
				</view>
			</view>
			<text class="tips">等级门槛按累计消费金额：白银 ¥0 / 黄金 ¥1000 / 铂金 ¥5000 / 钻石 ¥10000，实时按真实订单计算。</text>
		</view>

		<!-- ===== 会员任务 ===== -->
		<view class="card">
			<view class="card-head">
				<text class="card-title">会员任务</text>
				<text class="card-extra">共 {{ tasks.length }} 项任务</text>
			</view>

			<view v-for="t in tasks" :key="t.title" class="task">
				<text class="task-icon">{{ t.icon }}</text>
				<view class="task-main">
					<text class="task-title">{{ t.title }}</text>
					<text class="task-desc">{{ t.desc }}</text>
				</view>
				<view class="task-act" :class="{ 'is-off': !t.action }" @click="runTask(t)">
					<text class="task-act-text">{{ t.button }}</text>
				</view>
			</view>
		</view>

		<text class="foot">会员权益随平台运营调整，以实际可用为准</text>

		<!-- 首屏加载遮罩：数据到位前盖住，避免先刷「白银 ¥0」再跳成真实等级 -->
		<view v-if="!loaded" class="loading-mask">
			<view class="loading-spinner"></view>
			<text class="loading-text">加载中…</text>
		</view>
	</view>
</template>

<script>
import { getProfile, getOrderList, getMyCoupons } from '@/api/request'

/** 等级阶梯：门槛按累计消费金额（默认白银 0，消费满额逐级升级） */
const LEVELS = [
	{ name: '白银', min: 0 },
	{ name: '黄金', min: 1000 },
	{ name: '铂金', min: 5000 },
	{ name: '钻石', min: 10000 },
]

/**
 * 权益区（6 格按设计图排布）。
 * ⚠ 后端并没有「权益开关」这套表，所以每格下面显示的是**能算出来的真实状态**：
 * 算不出来的明说「暂未开通」，不画成可用。
 */
const PERKS = [
	{ key: 'discount', icon: '🎫', title: '专属折扣' },
	{ key: 'birthday', icon: '🎂', title: '生日礼包' },
	{ key: 'freight', icon: '🚚', title: '免运费' },
	{ key: 'points', icon: '⚡', title: '积分翻倍' },
	{ key: 'service', icon: '🎧', title: '优先客服' },
	{ key: 'trial', icon: '🧪', title: '新品试用' },
]

export default {
	data() {
		return {
			profile: {},
			orders: [],
			coupons: [],
			/** 首次数据到位前盖一层薄加载态，避免一进来先刷「白银 ¥0」再跳成真实等级 */
			loaded: false,
			PERKS,
			LEVELS,
		}
	},
	computed: {
		/** 已完成订单（已完成才是有效消费；已取消/已退款不算） */
		doneOrders() {
			return (this.orders || []).filter((o) => o && o.status === '已完成')
		},
		/**
		 * 累计消费金额：已完成订单实付金额之和（1 元 = 1 积分），等级门槛按它逐级升级。
		 * 全部来自真实订单实付，不做任何加成 —— 住的多的自然升级，页面口径与之一致。
		 */
		spent() {
			const paid = this.doneOrders.reduce((sum, o) => {
				// 优先用订单实付总额；老数据没有这列时回退 单价 × 数量 - 优惠
				const total = Number(o.totalAmount)
				const gross =
					Number.isFinite(total) && total > 0
						? total
						: Number(o.price) * Number(o.quantity || 1) - (Number(o.discountAmount) || 0)
				return sum + Math.max(0, gross)
			}, 0)
			return Math.floor(paid)
		},
		level() {
			let cur = LEVELS[0]
			LEVELS.forEach((l) => {
				if (this.spent >= l.min) cur = l
			})
			return cur
		},
		nextLevel() {
			return LEVELS.find((l) => l.min > this.spent) || null
		},
		/** 还差多少累计消费能升到下一级；到顶返回 0 */
		remaining() {
			return this.nextLevel ? Math.max(0, this.nextLevel.min - this.spent) : 0
		},
		nextLabel() {
			if (!this.nextLevel) return '已达最高等级'
			return `还差 ¥${this.remaining} 升级 ${this.nextLevel.name}`
		},
		barPercent() {
			const cur = this.level.min
			const next = this.nextLevel ? this.nextLevel.min : cur + 1
			if (next <= cur) return 100
			return Math.min(100, Math.round(((this.spent - cur) / (next - cur)) * 100))
		},
		memberNo() {
			const name = String((this.profile && this.profile.username) || '')
			const tag = name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'VIP'
			return `NO.${(this.profile && this.profile.id) || '--'} ${tag}`
		},
		couponCount() {
			const list = Array.isArray(this.coupons) ? this.coupons : []
			return list.filter((c) => (c.status || 'usable') === 'usable').length
		},
		/** 当前能用的折扣券里最低几折（没有就是暂无） */
		bestDiscount() {
			const list = (Array.isArray(this.coupons) ? this.coupons : []).filter(
				(c) => (c.status || 'usable') === 'usable' && c.type === 'percent'
			)
			if (!list.length) return null
			return Math.min.apply(null, list.map((c) => Number(c.value) || 10))
		},
		tasks() {
			const p = this.profile || {}
			const profileDone = !!(p.birthday && (p.realName || p.phone))
			return [
				{
					key: 'sign',
					icon: '📅',
					title: '每日签到',
					desc: '签到功能暂未开放',
					button: '暂不可用',
					action: '',
				},
				{
					key: 'profile',
					icon: '🪪',
					title: '完善个人资料',
					desc: profileDone ? '生日与联系方式已完善' : '绑定生日、实名认证',
					button: profileDone ? '已完成' : '去完善',
					action: profileDone ? '' : 'profile',
				},
				{
					key: 'invite',
					icon: '👥',
					title: '邀请好友下单',
					desc: '邀请功能暂未开放',
					button: '暂不可用',
					action: '',
				},
				{
					key: 'review',
					icon: '⭐',
					title: '完成订单评价',
					desc: this.doneOrders.length ? `已完成订单 ${this.doneOrders.length} 笔` : '暂无已完成订单',
					button: '去评价',
					action: 'order',
				},
			]
		},
	},
	methods: {
		/** 每格权益的真实状态；算不出来的直说「暂未开通」 */
		perkState(key) {
			switch (key) {
				case 'discount': {
					const d = this.bestDiscount
					return d ? `低至 ${d} 折` : '暂无可用折扣券'
				}
				case 'birthday': {
					const b = String((this.profile && this.profile.birthday) || '')
					if (!b) return '未设置生日'
					const month = Number(b.slice(5, 7))
					return month === new Date().getMonth() + 1 ? '本月生日月' : '生日月当月可领'
				}
				case 'points': {
					const n = Number((this.profile && this.profile.points) || 0)
					return n ? `当前积分 ${n}` : '暂无积分'
				}
				default:
					// 免运费 / 优先客服 / 新品试用：后端没有对应规则或记录，不能假装可用
					return '暂未开通'
			}
		},
		async load() {
			this.loaded = false
			const token = uni.getStorageSync('token')
			if (!token) {
				this.loaded = true
				uni.showToast({ title: '请先登录', icon: 'none' })
				return
			}
			const userId = uni.getStorageSync('userId')
			const jobs = [getProfile(), getOrderList({ userId, pageSize: 200 }), getMyCoupons(Number(userId))]
			const [profile, orders, coupons] = await Promise.all(
				jobs.map((j) => j.catch(() => null))
			)
			this.profile = profile || {}
			this.orders = Array.isArray(orders) ? orders : (orders && orders.list) || []
			this.coupons = Array.isArray(coupons) ? coupons : (coupons && coupons.list) || []
			this.loaded = true
		},
		/** 下拉刷新：重新拉取会员数据（需 pages.json 对本页开启 enablePullDownRefresh） */
		onPullDownRefresh() {
			this.load().finally(() => uni.stopPullDownRefresh())
		},
		showRules() {
			uni.showModal({
				title: '会员规则',
				showCancel: false,
				content:
					'等级门槛按累计消费金额（1 元 = 1 积分，默认白银）：黄金满 ¥1000 / 铂金满 ¥5000 / 钻石满 ¥10000。' +
					'数据来自你的真实订单实付金额，实时计算。',
			})
		},
		runTask(t) {
			if (!t.action) {
				if (t.key === 'sign' || t.key === 'invite') {
					uni.showToast({ title: '该功能暂未开放', icon: 'none' })
					return
				}
				return
			}
			if (t.action === 'profile') {
				uni.navigateTo({ url: '/pages/profile/index' })
				return
			}
			if (t.action === 'order') {
				uni.reLaunch({ url: '/pages/order/index?tab=all' })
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
	},
	onShow() {
		this.load()
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: #f6f3ee;
	padding-bottom: calc(60rpx + env(safe-area-inset-bottom));
}

/* ===== 头部 ===== */
.hero {
	background: linear-gradient(160deg, #3b2c1a 0%, #6b4d24 55%, #8a6428 100%);
	padding: calc(12rpx + var(--nav-top)) 32rpx 96rpx;
}

.hero-top {
	position: relative;
	display: flex;
	align-items: center;
	gap: 16rpx;
}

.back {
	width: 56rpx;
	height: 56rpx;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.12);
}

.back-arrow {
	font-size: 38rpx;
	line-height: 1;
	color: #f3e6c8;
	transform: translateY(-4rpx);
}

/* 页面居中：绝对定位到整行中线，不受左侧返回键 / 右侧「规则」宽度影响；
   top:50% 相对 56rpx 的返回键行 → 中线 = var(--nav-top) + 40rpx = 胶囊中线 */
.hero-title {
	position: absolute;
	left: 0;
	right: 0;
	top: 50%;
	transform: translateY(-50%);
	text-align: center;
	font-size: 32rpx;
	font-weight: 800;
	color: #f7ecd2;
}

.rules {
	flex: none;
	margin-left: auto;
	font-size: 24rpx;
	color: rgba(247, 236, 210, 0.85);
}

/* ===== 会员卡 ===== */
.vip-card {
	margin-top: 30rpx;
	padding: 28rpx 28rpx 26rpx;
	border-radius: 24rpx;
	background: linear-gradient(135deg, #f7e3ac 0%, #e3bd6e 48%, #c99b45 100%);
	box-shadow: 0 14rpx 30rpx rgba(60, 40, 10, 0.3);
}

.vc-top {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.vc-left {
	display: flex;
	align-items: center;
	gap: 10rpx;
}

.vc-crown {
	font-size: 34rpx;
}

.vc-level {
	font-size: 32rpx;
	font-weight: 800;
	color: #4a3410;
	letter-spacing: 1rpx;
}

.vc-chip {
	padding: 8rpx 20rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.5);
}

.vc-chip-text {
	font-size: 21rpx;
	font-weight: 600;
	color: #6b4c17;
}

.vc-no {
	display: block;
	margin-top: 18rpx;
	font-size: 22rpx;
	letter-spacing: 2rpx;
	color: rgba(74, 52, 16, 0.78);
	font-variant-numeric: tabular-nums;
}

.vc-bar {
	height: 12rpx;
	margin-top: 20rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.45);
	overflow: hidden;
}

.vc-bar-fill {
	height: 100%;
	border-radius: 999rpx;
	background: linear-gradient(90deg, #8a5a17, #4a2f08);
}

.vc-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-top: 14rpx;
}

.vc-growth {
	font-size: 22rpx;
	font-weight: 700;
	color: #4a3410;
}

.vc-next {
	font-size: 21rpx;
	color: rgba(74, 52, 16, 0.72);
}

/* ===== 卡片 ===== */
.card {
	margin: -64rpx 24rpx 0;
	padding: 28rpx 24rpx;
	background: #fff;
	border-radius: var(--radius-lg);
	box-shadow: 0 8rpx 24rpx rgba(90, 70, 40, 0.08);
}

.card + .card {
	margin-top: 22rpx;
}

.card-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
}

.card-title {
	font-size: 29rpx;
	font-weight: 800;
	color: #3f3423;
}

.card-extra {
	font-size: 22rpx;
	color: #a4937a;
}

/* ===== 权益 ===== */
.perks {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx 0;
}

.perk {
	width: 33.33%;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 6rpx;
	padding: 12rpx 0;
}

.perk-icon {
	width: 72rpx;
	height: 72rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 22rpx;
	background: linear-gradient(160deg, #fdf3dc, #f6e5bb);
	font-size: 34rpx;
}

.perk-title {
	margin-top: 4rpx;
	font-size: 25rpx;
	font-weight: 700;
	color: #3f3423;
}

.perk-desc {
	font-size: 20rpx;
	color: #a4937a;
}

/* ===== 等级 ===== */
.levels {
	display: flex;
	gap: 16rpx;
	margin-top: 24rpx;
}

.level {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8rpx;
	padding: 20rpx 0;
	border-radius: var(--radius-md);
	background: #f7f5f1;
	border: 2rpx solid transparent;
}

.level.is-on {
	background: linear-gradient(160deg, #fdf3dc, #f2dfb2);
	border-color: #c99b45;
}

.level-name {
	font-size: 26rpx;
	font-weight: 700;
	color: #6b5c44;
}

.level.is-on .level-name {
	color: #8a5a17;
}

.level-need {
	font-size: 20rpx;
	color: #b3a58a;
}

.tips {
	display: block;
	margin-top: 20rpx;
	font-size: 21rpx;
	line-height: 1.7;
	color: #a4937a;
}

/* ===== 任务 ===== */
.task {
	display: flex;
	align-items: center;
	gap: 18rpx;
	padding: 24rpx 0;
	border-bottom: 1rpx solid #f0ece4;
}

.task:last-child {
	border-bottom: none;
	padding-bottom: 0;
}

.task-icon {
	flex: none;
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 20rpx;
	background: #faf6ee;
	font-size: 30rpx;
}

.task-main {
	flex: 1;
	min-width: 0;
}

.task-title {
	display: block;
	font-size: 27rpx;
	font-weight: 700;
	color: #3f3423;
}

.task-desc {
	display: block;
	margin-top: 6rpx;
	font-size: 21rpx;
	color: #a4937a;
}

.task-act {
	flex: none;
	padding: 14rpx 26rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, #e8c877, #c99b45);
}

.task-act.is-off {
	background: #f2efe9;
}

.task-act-text {
	font-size: 23rpx;
	font-weight: 700;
	color: #4a3410;
}

.task-act.is-off .task-act-text {
	color: #b3a58a;
}

/* ===== 底部 ===== */
.foot {
	display: block;
	margin-top: 36rpx;
	text-align: center;
	font-size: 21rpx;
	color: #b3a58a;
}

/* ===== 首屏加载遮罩 ===== */
.loading-mask {
	position: fixed;
	left: 0;
	top: 0;
	right: 0;
	bottom: 0;
	z-index: 90;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 18rpx;
	background: rgba(246, 243, 238, 0.92);
}

.loading-spinner {
	width: 56rpx;
	height: 56rpx;
	border-radius: 50%;
	border: 6rpx solid #e9d9b0;
	border-top-color: #b98825;
	animation: loading-rotate 0.8s linear infinite;
}

.loading-text {
	font-size: 24rpx;
	color: #a4937a;
}

@keyframes loading-rotate {
	to {
		transform: rotate(360deg);
	}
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
.rules {
	margin-right: 100px;
}
</style>