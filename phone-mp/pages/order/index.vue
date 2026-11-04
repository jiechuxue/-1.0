<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶部栏 -->
		<view class="topbar">
			<view class="topbar-btn" @click="goBack">‹</view>
			<text class="topbar-title">我的订单</text>
			<view class="topbar-btn placeholder"></view>
		</view>

		<!-- 状态页签：角标是该状态的**真实订单数**，没有就整个不显示 -->
		<view class="tabs">
			<view
				v-for="t in tabs"
				:key="t.key"
				class="tab"
				:class="{ 'is-on': activeTab === t.key }"
				@click="switchTab(t.key)"
			>
				<text class="tab-label">{{ t.label }}</text>
				<text v-if="t.key !== 'all' && counts[t.key]" class="tab-badge">{{ counts[t.key] }}</text>
				<view v-if="activeTab === t.key" class="tab-line"></view>
			</view>
		</view>

		<!-- 筛选：两个都是「真的会过滤/排序」的开关，不做装饰性假下拉 -->
		<view class="filters">
			<view class="chip" :class="{ 'is-on': withinThreeMonths }" @click="toggleRange">
				{{ withinThreeMonths ? '近三个月' : '全部时间' }}
			</view>
			<view class="chip" :class="{ 'is-on': !sortDesc }" @click="toggleSort">
				成交时间 {{ sortDesc ? '↓' : '↑' }}
			</view>
			<text class="chip-total">共 {{ visibleOrders.length }} 笔</text>
		</view>

		<!-- 未登录 -->
		<view v-if="!loggedIn" class="empty app-card">
			<text class="empty-icon">📦</text>
			<text class="empty-text">登录后查看你的订单</text>
			<view class="empty-btn" @click="goLogin">去登录</view>
		</view>

		<!-- 加载中 -->
		<view v-else-if="loading && !orders.length" class="tip">加载中…</view>

		<!-- 空态：区分「一单都没有」和「当前页签下没有」 -->
		<view v-else-if="!visibleOrders.length" class="empty app-card">
			<text class="empty-icon">🧾</text>
			<text class="empty-text">{{ emptyText }}</text>
			<view v-if="!orders.length" class="empty-btn" @click="goHome">去逛逛</view>
		</view>

		<!-- 订单列表 -->
		<view v-else class="list">
			<view v-for="o in visibleOrders" :key="o.id" class="app-card ocard">
				<!-- 商家 + 状态 -->
				<view class="o-head">
					<text class="o-shop" @click="goShop(o)">{{ shopNameOf(o) }} <text class="o-arrow">›</text></text>
					<text class="o-status" :class="`is-${statusTone(o.status)}`">{{ o.status }}</text>
				</view>

				<!-- 商品行（点进订单详情） -->
				<view class="g-row" @click="openOrder(o)">
					<image class="g-thumb" :src="imageOf(o)" mode="aspectFill" />
					<view class="g-info">
						<text class="g-name ellipsis">{{ o.productName || '未命名商品' }}</text>
						<text v-if="o.specName" class="g-spec ellipsis">{{ o.specName }}</text>
						<text v-if="o.productNo" class="g-no ellipsis">编号 {{ o.productNo }}</text>
					</view>
					<view class="g-right">
						<text class="g-price tnum">￥{{ yuan(o.price) }}</text>
						<text class="g-qty tnum">×{{ o.quantity }}</text>
					</view>
				</view>

				<!-- 合计 -->
				<view class="o-total">
					<text>共 {{ o.quantity }} 件，合计：</text>
					<text class="o-amount tnum">￥{{ yuan(o.totalAmount) }}</text>
				</view>

				<!-- 时间 / 订单号 + 按状态给的操作 -->
				<view class="o-foot">
					<text class="o-time tnum">{{ fmtTime(o.createdAt) }} · {{ o.orderNo }}</text>
					<view class="o-actions">
						<view
							v-for="act in actionsOf(o)"
							:key="act.key"
							class="ob"
							:class="`ob-${act.tone}`"
							@click.stop="runAction(act.key, o)"
						>
							{{ act.label }}
						</view>
					</view>
				</view>
			</view>

			<view class="load-tip">— 已显示全部 {{ visibleOrders.length }} 笔 —</view>
		</view>
	</view>

	<cashier-sheet
		:visible="cashier.visible"
		:amount="cashier.amount"
		:order-id="cashier.orderId"
		@close="cashier.visible = false"
		@paid="handlePaid"
	/>
</template>

<script>
import {
	getOrderList,
	updateOrder,
	updateOrderStatus,
	deleteOrder,
	applyAfterSale,
	getProductList,
	getShopInfo,
	fullImage,
} from '@/api/request'
import CashierSheet from '@/components/cashier-sheet.vue'

/** 状态 → 颜色调性（待付款是「要你动手」的暖色，进行中是品牌色，终态是灰） */
const STATUS_TONE = {
	待付款: 'warn',
	待发货: 'brand',
	待收货: 'brand',
	已完成: 'gray',
	已取消: 'muted',
	已退款: 'muted',
	待售后: 'brand',
}

/**
 * 页签 = 后端真实存在的订单状态。
 * status 枚举：待付款 / 待发货 / 待收货 / 已完成 / 已取消 / 已退款 / 待售后
 * 已取消 / 已退款 / 待售后 的订单不出独立页签，只在「全部」里出现
 * （待售后是订单的一种进行中状态，不属于上面几个流转页签）。
 */
const TABS = [
	{ key: 'all', label: '全部', status: '' },
	{ key: 'unpaid', label: '待付款', status: '待付款' },
	{ key: 'toship', label: '待发货', status: '待发货' },
	{ key: 'toreceive', label: '待收货', status: '待收货' },
	{ key: 'done', label: '已完成', status: '已完成' },
]

/** 售后类型 → 原因文案。都是后端 AfterSaleDto 允许的取值，不编造流程 */
const AFTER_SALE_OPTIONS = [
	{ type: 'refund', reason: '买家不想要了' },
	{ type: 'refund', reason: '商品破损或有瑕疵' },
	{ type: 'return', reason: '质量问题，需退货退款' },
	{ type: 'exchange', reason: '规格或颜色不合适，申请换货' },
]

/** 商品无图时的占位（纯灰底 data URI，不依赖网络） */
const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
	)

export default {
	components: { CashierSheet },
	data() {
		return {
			loggedIn: false,
			loading: false,
			orders: [],
			activeTab: 'all',
			// 近三个月开关：默认关（全部时间），打开后按 createdAt 过滤
			withinThreeMonths: false,
			// 成交时间：默认新→旧
			sortDesc: true,
			// 商品图 / 商家名缓存：订单表里没有这两个字段，靠商品列表与店铺接口补
			productMap: {},
			shopMap: {},
			acting: false,
			tabs: TABS,
			// 收银台：去支付时点开的底部弹层
			cashier: { visible: false, orderId: null, amount: 0 },
		}
	},
	computed: {
		/** 每个页签的真实件数（全部 = 订单总数） */
		counts() {
			const map = { all: this.orders.length }
			TABS.forEach((t) => {
				if (t.status) map[t.key] = this.orders.filter((o) => o.status === t.status).length
			})
			return map
		},

		/** 当前页签 + 时间范围（+ 排序）后的列表 */
		visibleOrders() {
			const tab = TABS.find((t) => t.key === this.activeTab)
			let list = this.orders
			if (tab && tab.status) list = list.filter((o) => o.status === tab.status)

			if (this.withinThreeMonths) {
				const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000
				list = list.filter((o) => {
					const at = new Date(o.createdAt || 0).getTime()
					return Number.isFinite(at) && at >= cutoff
				})
			}

			return [...list].sort((a, b) => {
				const ta = new Date(a.createdAt || 0).getTime() || 0
				const tb = new Date(b.createdAt || 0).getTime() || 0
				return this.sortDesc ? tb - ta : ta - tb
			})
		},

		/** 空态文案：区分「一单都没有」和「当前页签下没有」 */
		emptyText() {
			if (!this.orders.length) return '还没有订单，去挑点好物吧'
			const tab = TABS.find((t) => t.key === this.activeTab)
			if (this.withinThreeMonths) return `近三个月没有「${tab ? tab.label : ''}」订单`
			return `没有「${tab ? tab.label : ''}」的订单`
		},
	},
	onLoad(query) {
		// 从「我的」页的订单入口进来时会带 tab（unpaid / toship / toreceive / done）
		const key = query && query.tab
		if (key && TABS.some((t) => t.key === key)) this.activeTab = key
	},
	onShow() {
		this.load()
	},
	onPullDownRefresh() {
		this.load(true).finally(() => uni.stopPullDownRefresh())
	},
	methods: {
		/* ===== 数据 ===== */
		async load(force = false) {
			this.loggedIn = !!uni.getStorageSync('token')
			if (!this.loggedIn) {
				this.orders = []
				return
			}
			if (this.loading && !force) return
			this.loading = true
			try {
				// 页签切换与角标都在本地算，所以一次把订单拉回来（pageSize 给足）
				const data = await getOrderList({
					userId: uni.getStorageSync('userId'),
					pageSize: 200,
				})
				this.orders = Array.isArray(data && data.list) ? data.list : []
				this.loadExtras()
			} catch (e) {
				// token 失效：清掉回未登录态（与网页端一致，不装作「没有订单」）
				uni.removeStorageSync('token')
				uni.removeStorageSync('userId')
				this.loggedIn = false
				this.orders = []
			} finally {
				this.loading = false
			}
		},

		/** 订单表没有商品图 / 商家名，靠商品列表和店铺接口补齐（两者都是公开接口） */
		async loadExtras() {
			this.loadProductMap()
			const ids = [...new Set(this.orders.map((o) => Number(o.merchantId)).filter((n) => n > 0))]
			ids.forEach((id) => this.loadShopName(id))
		},

		async loadProductMap() {
			if (Object.keys(this.productMap).length) return
			try {
				const data = await getProductList()
				const map = {}
				;(data && data.list ? data.list : []).forEach((p) => {
					map[p.id] = p
				})
				this.productMap = map
			} catch (e) {
				// 拉不到就统一走占位图，不影响订单展示
			}
		},

		async loadShopName(id) {
			if (this.shopMap[id] || !id) return
			// 先占位，避免同一商家被并发请求多次
			this.shopMap[id] = ''
			try {
				const data = await getShopInfo(id)
				if (data && data.name) this.shopMap = { ...this.shopMap, [id]: data.name }
			} catch (e) {
				// 拿不到就显示「商家 #id」
			}
		},

		/* ===== 展示 ===== */
		imageOf(o) {
			const p = this.productMap[o.productId]
			return fullImage(p && p.image) || FALLBACK_IMG
		},
		shopNameOf(o) {
			return this.shopMap[Number(o.merchantId)] || `商家 #${o.merchantId}`
		},
		statusTone(status) {
			return STATUS_TONE[status] || 'gray'
		},
		yuan(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},
		fmtTime(iso) {
			if (!iso) return ''
			const d = new Date(iso)
			if (Number.isNaN(d.getTime())) return String(iso)
			const p = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
		},

		/* ===== 交互 ===== */
		switchTab(key) {
			this.activeTab = key
		},
		toggleRange() {
			this.withinThreeMonths = !this.withinThreeMonths
		},
		toggleSort() {
			this.sortDesc = !this.sortDesc
		},
		goBack() {
			// 「我的」→「我的订单」入口用的是 reLaunch（可独立打开），栈上没有上一页，
			// 所以返回键确定直接回到「我的」，不用再绕 navigateBack。
			uni.reLaunch({ url: '/pages/mine/index' })
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index' })
		},
		goHome() {
			uni.reLaunch({ url: '/pages/index/index' })
		},
		openOrder(o) {
			uni.navigateTo({ url: `/pages/order/detail?id=${o.id}` })
		},
		goShop(o) {
			const id = Number(o.merchantId)
			if (!id) return
			uni.navigateTo({
				url: `/pages/shop/index?id=${id}`,
				fail: () => uni.showToast({ title: '打开店铺失败', icon: 'none' }),
			})
		},
		goProduct(o) {
			if (!o.productId) return
			uni.navigateTo({
				url: `/pages/product/index?id=${o.productId}`,
				fail: () => uni.showToast({ title: '打开商品失败', icon: 'none' }),
			})
		},

		/**
		 * 按状态给操作按钮。
		 * 只放后端状态机**真的允许**的那一步（见 api/request.js 的注释），
		 * 所以不会出现「点了报 400」的按钮。
		 */
		actionsOf(o) {
			switch (o.status) {
				case '待付款':
					return [
						{ key: 'cancel', label: '取消订单', tone: 'ghost' },
						{ key: 'pay', label: '去支付', tone: 'primary' },
					]
				case '待发货':
					return [{ key: 'aftersale', label: '申请售后', tone: 'ghost' }]
				case '待收货':
					return [
						{ key: 'aftersale', label: '申请售后', tone: 'ghost' },
						{ key: 'receive', label: '确认收货', tone: 'primary' },
					]
				case '已完成':
					return [
						{ key: 'aftersale', label: '申请售后', tone: 'ghost' },
						{ key: 'rebuy', label: '再次购买', tone: 'primary' },
					]
				// 待售后订单正由商家处理，买家这边无需再操作（进度在「退款/售后」记录里看）
				case '待售后':
					return []
				case '已取消':
				case '已退款':
					return [{ key: 'remove', label: '删除订单', tone: 'ghost' }]
				default:
					return []
			}
		},

		runAction(key, o) {
			if (this.acting) return
			const handlers = {
				cancel: () => this.doCancel(o),
				pay: () => this.doPay(o),
				receive: () => this.doReceive(o),
				rebuy: () => this.goProduct(o),
				remove: () => this.doRemove(o),
				aftersale: () => this.doAfterSale(o),
			}
			const fn = handlers[key]
			if (fn) fn()
		},

		confirm(content, title = '提示') {
			return new Promise((resolve) => {
				uni.showModal({
					title,
					content,
					success: (res) => resolve(!!res.confirm),
					fail: () => resolve(false),
				})
			})
		},

		/** 取消订单：后端会同时把占用的库存还回去 */
		async doCancel(o) {
			if (!(await this.confirm('取消后库存会释放，确定取消这笔订单吗？'))) return
			this.acting = true
			try {
				await updateOrderStatus(o.id, '已取消')
				uni.showToast({ title: '订单已取消', icon: 'none' })
				this.load(true)
			} catch (e) {
				// request() 已经弹过错误提示
			} finally {
				this.acting = false
			}
		},

		/** 去支付：弹出收银台选支付方式（邮件在同款收银台里选，行为与结算页一致） */
		doPay(o) {
			this.cashier = { visible: true, orderId: o.id, amount: Number(o.totalAmount) || 0 }
		},
		/** 收银台确认支付后：写支付方式 + 把状态推进到「待发货」 */
		async handlePaid({ orderId, paymentMethod }) {
			this.cashier.visible = false
			this.acting = true
			try {
				await updateOrder(orderId, { status: '待发货', paymentMethod })
				uni.showToast({ title: '支付成功', icon: 'success' })
				this.load(true)
			} catch (e) {
				/* 错误提示由 request() 统一弹 */
			} finally {
				this.acting = false
			}
		},

		async doReceive(o) {
			if (!(await this.confirm('确认已收到货？确认后订单将完成。'))) return
			this.acting = true
			try {
				await updateOrderStatus(o.id, '已完成')
				uni.showToast({ title: '已确认收货', icon: 'none' })
				this.load(true)
			} catch (e) {
				/* 同上 */
			} finally {
				this.acting = false
			}
		},

		async doRemove(o) {
			if (!(await this.confirm('删除后这笔订单将不再出现在列表里，确定删除吗？'))) return
			this.acting = true
			try {
				await deleteOrder(o.id)
				uni.showToast({ title: '已删除', icon: 'none' })
				this.load(true)
			} catch (e) {
				/* 同上 */
			} finally {
				this.acting = false
			}
		},

		/**
		 * 申请售后：选一个真实原因（对应后端 reason + type），
		 * 提交后由服务端把订单信息组装成站内消息发给商家 —— 前端不拼订单内容。
		 */
		/** 申请售后：跳到独立的售后页（类型 / 原因 / 金额 / 凭证在那里一次选完） */
		doAfterSale(o) {
			uni.navigateTo({
				url: `/pages/after-sale/index?id=${o.id}`,
				fail: () => uni.showToast({ title: '打开申请售后失败', icon: 'none' }),
			})
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: linear-gradient(180deg, #eaf2ff 0%, var(--bg-page) 22%, #fdfdff 100%);
	padding-bottom: calc(40rpx + env(safe-area-inset-bottom));
}

.app-card {
	background: var(--bg-card);
	border-radius: 32rpx;
	box-shadow: var(--shadow-card);
}

/* ===== 顶部栏 ===== */
.topbar {
	position: sticky;
	top: 0;
	z-index: 20;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	padding: calc(16rpx + var(--nav-top)) 20rpx 12rpx;
	background: rgba(255, 255, 255, 0.96);
	backdrop-filter: saturate(180%) blur(12rpx);
}

.topbar-btn {
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #f1f5f9;
	color: var(--text-1);
	font-size: 40rpx;
}

.topbar-btn.placeholder {
	background: transparent;
}

.topbar-title {
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
}

/* ===== 状态页签 ===== */
.tabs {
	display: flex;
	padding: 4rpx 16rpx 0;
	box-sizing: border-box;
	overflow: hidden;
	background: rgba(255, 255, 255, 0.96);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-bottom: 1rpx solid var(--border-soft);
}

/* ⚠ flex 子项默认 min-width:auto（= 内容宽度），标签一多就撑破容器：
   实测 5 个页签时 .tabs 被撑到 459px（视口 375），整页横向溢出。
   必须显式 min-width:0 才收得住。 */
.tab {
	position: relative;
	flex: 1 1 0;
	min-width: 0;
	text-align: center;
	padding: 14rpx 0 18rpx;
}

.tab-label {
	font-size: 28rpx;
	color: var(--text-2);
	white-space: nowrap;
}

.tab.is-on .tab-label {
	color: var(--text-1);
	font-weight: 700;
}

/* 当前页签的渐变下划线（与设计图一致） */
.tab-line {
	position: absolute;
	left: 50%;
	bottom: 8rpx;
	transform: translateX(-50%);
	width: 44rpx;
	height: 6rpx;
	border-radius: 999rpx;
	background: linear-gradient(90deg, #4a6ff5 0%, #7d5bee 100%);
}

/* 角标：该状态的真实订单数。
   用**行内**而不是绝对定位 —— 页签宽度只有屏幕的 1/5（约 72px），
   再叠一个绝对定位的角标必然压到文字上。行内排布让「文字 + 角标」当一个整体居中。 */
.tab-badge {
	display: inline-block;
	min-width: 30rpx;
	height: 30rpx;
	margin-left: 6rpx;
	padding: 0 8rpx;
	box-sizing: border-box;
	border-radius: 999rpx;
	background: var(--price);
	color: #fff;
	font-size: 19rpx;
	line-height: 30rpx;
	text-align: center;
	vertical-align: 6rpx;
	box-shadow: 0 4rpx 12rpx rgba(229, 57, 53, 0.4);
}

/* ===== 筛选 ===== */
.filters {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 20rpx 32rpx 0;
}

.chip {
	height: 56rpx;
	line-height: 56rpx;
	padding: 0 24rpx;
	border-radius: 999rpx;
	background: #fff;
	border: 1rpx solid #e8ecf3;
	font-size: 23rpx;
	color: #6b7280;
}

.chip.is-on {
	color: var(--brand);
	border-color: #b9c8fb;
	background: #eef2fe;
	font-weight: 600;
}

.chip-total {
	margin-left: auto;
	font-size: 22rpx;
	color: var(--text-3);
}

/* ===== 列表 ===== */
.list {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
	padding: 20rpx 32rpx 0;
}

.ocard {
	padding: 22rpx 28rpx 18rpx;
}

.o-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding-bottom: 18rpx;
}

.o-shop {
	flex: 1;
	min-width: 0;
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.o-arrow {
	color: var(--text-3);
	font-weight: 400;
}

.o-status {
	flex: none;
	font-size: 25rpx;
	font-weight: 700;
}

.o-status.is-warn { color: var(--warning); }
.o-status.is-brand { color: var(--brand); }
.o-status.is-gray { color: var(--text-2); }
.o-status.is-muted { color: var(--text-3); }

.g-row {
	display: flex;
	align-items: center;
	gap: 22rpx;
}

.g-thumb {
	flex: none;
	width: 108rpx;
	height: 108rpx;
	border-radius: 22rpx;
	background: linear-gradient(135deg, #f7f9fc, #eef2f7);
}

.g-info {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.g-name {
	font-size: 26rpx;
	font-weight: 500;
	color: var(--text-1);
}

.g-spec {
	font-size: 21rpx;
	color: var(--brand);
}

.g-no {
	font-size: 21rpx;
	color: var(--text-3);
}

.g-right {
	flex: none;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 6rpx;
}

.g-price {
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
}

.g-qty {
	font-size: 21rpx;
	color: var(--text-3);
}

.o-total {
	display: flex;
	align-items: baseline;
	justify-content: flex-end;
	gap: 8rpx;
	padding: 16rpx 0 14rpx;
	font-size: 23rpx;
	color: var(--text-2);
}

.o-amount {
	font-size: 31rpx;
	font-weight: 800;
	color: var(--text-1);
}

.o-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding-top: 14rpx;
	border-top: 1rpx solid var(--border-soft);
}

.o-time {
	flex: 1;
	min-width: 0;
	font-size: 21rpx;
	color: var(--text-3);
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.o-actions {
	flex: none;
	display: flex;
	align-items: center;
	gap: 16rpx;
}

/* 操作按钮：与设计图一致的胶囊；主操作走品牌渐变，次操作描边 */
.ob {
	height: 56rpx;
	line-height: 54rpx;
	padding: 0 28rpx;
	border-radius: 999rpx;
	font-size: 24rpx;
	font-weight: 500;
	text-align: center;
}

.ob-ghost {
	color: var(--text-2);
	border: 1rpx solid #e2e6ee;
	background: #fff;
}

.ob-primary {
	color: #fff;
	border: 1rpx solid transparent;
	background: linear-gradient(90deg, #4a6ff5 0%, #7d5bee 100%);
	box-shadow: 0 8rpx 20rpx rgba(93, 106, 240, 0.3);
}

/* ===== 状态块 ===== */
.tip {
	padding: 140rpx 40rpx;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 18rpx;
	margin: 40rpx 32rpx 0;
	padding: 110rpx 40rpx;
}

.empty-icon {
	font-size: 76rpx;
	opacity: 0.9;
}

.empty-text {
	font-size: 27rpx;
	color: var(--text-3);
}

.empty-btn {
	margin-top: 16rpx;
	padding: 18rpx 64rpx;
	border-radius: 999rpx;
	background: linear-gradient(90deg, #4a6ff5 0%, #7d5bee 100%);
	color: #fff;
	font-size: 27rpx;
	font-weight: 600;
	box-shadow: 0 10rpx 22rpx rgba(93, 106, 240, 0.26);
}

.load-tip {
	padding: 8rpx 0 4rpx;
	text-align: center;
	font-size: 21rpx;
	color: #b6bdc9;
}
</style>
