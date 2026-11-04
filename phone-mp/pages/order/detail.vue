<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 渐变头图：状态 + 进度 ===== -->
		<view class="hero" :style="{ background: statusBg }">
			<view class="hero-bar">
				<view class="hero-btn" @click="goBack">‹</view>
				<text class="hero-bar-title">订单详情</text>
				<view class="hero-btn is-ghost"></view>
			</view>

			<view v-if="order" class="hero-status">
				<text class="hero-emoji">{{ statusIcon }}</text>
				<view class="hero-status-txt">
					<text class="hero-title">{{ order.status }}</text>
					<text class="hero-sub">{{ statusHint }}</text>
				</view>
			</view>

			<!-- 进度：由订单真实状态定位，不是装饰 -->
			<view v-if="order && showSteps" class="steps">
				<view v-for="(s, i) in STEPS" :key="s" class="step">
					<view class="step-dot" :class="{ 'is-done': i <= stepIndex, 'is-future': i > stepIndex }">
						<text v-if="i < stepIndex" class="step-tick">✓</text>
						<text v-else-if="i === stepIndex" class="step-num">{{ i + 1 }}</text>
					</view>
					<text class="step-label" :class="{ 'is-done': i <= stepIndex }">{{ s }}</text>
					<view v-if="i < STEPS.length - 1" class="step-line" :class="{ 'is-done': i < stepIndex }"></view>
				</view>
			</view>
		</view>

		<view class="body">
			<!-- 未登录 -->
			<view v-if="!loggedIn" class="empty app-card">
				<text class="empty-icon">🔒</text>
				<text class="empty-text">登录后查看订单详情</text>
				<view class="empty-btn" @click="goLogin">去登录</view>
			</view>

			<!-- 加载 / 空态 -->
			<view v-else-if="loading" class="tip">加载中…</view>
			<view v-else-if="!order" class="empty app-card">
				<text class="empty-icon">🗂️</text>
				<text class="empty-text">订单不存在或已删除</text>
				<view class="empty-btn" @click="goBack">返回</view>
			</view>

			<block v-else>
				<!-- 配送方式：商家填过物流就显示真实单号，没填就明说没填（不编轨迹） -->
				<view class="app-card ship-card">
					<view class="ship-top">
						<text class="ship-icon">{{ isPickup ? '🏬' : '🚚' }}</text>
						<view class="ship-main">
							<text class="ship-title">{{ isPickup ? '门店自提' : '快递配送' }}</text>
							<text class="ship-sub">{{ shipHint }}</text>
						</view>
					</view>

					<view v-if="hasLogistics" class="ship-logi">
						<view class="logi-row">
							<text class="logi-label">快递公司</text>
							<text class="logi-val">{{ order.carrier || '商家未填' }}</text>
						</view>
						<view class="logi-row">
							<text class="logi-label">运单号</text>
							<view class="logi-no">
								<text class="logi-val tnum">{{ order.trackingNo || '商家未填' }}</text>
								<text v-if="order.trackingNo" class="logi-copy" @click="copyTracking">复制</text>
							</view>
						</view>
						<view v-if="order.shippedAt" class="logi-row">
							<text class="logi-label">发货时间</text>
							<text class="logi-val tnum">{{ fmtTime(order.shippedAt) }}</text>
						</view>
					</view>
					<view v-else class="ship-note">
						{{ order.status === '待付款' ? '付款后由商家安排发货' : '商家发货后可在此查看快递公司与运单号' }}
					</view>
				</view>

				<!-- 收货 / 自取 -->
					<view class="app-card addr-card">
						<view v-if="isPickup" class="addr-line">
							<view class="addr-avatar">店</view>
							<view class="addr-body">
								<text class="addr-name">{{ pickupStoreName || '门店自取' }}</text>
								<text class="addr-full">{{ pickupStoreAddress || '到店出示订单核销自提' }}</text>
							</view>
						</view>
					<view v-else-if="order.address" class="addr-line">
						<view class="addr-avatar">{{ (order.address.name || '').charAt(0) }}</view>
						<view class="addr-body">
							<view class="addr-main">
								<text class="addr-name">{{ order.address.name }}</text>
								<text class="addr-phone tnum">{{ order.address.phone }}</text>
							</view>
							<text class="addr-full">{{ addressText(order.address) }}</text>
						</view>
					</view>
					<view v-else class="addr-empty">地址已删除</view>
				</view>

				<!-- 商品 -->
				<view class="app-card goods-card">
					<view class="goods-head">
						<text class="shop-name ellipsis">{{ shopName || '商家' }}</text>
						<text class="goods-status">{{ order.status }}</text>
					</view>
					<!-- 一行一件：多商品订单逐条列出；老订单没有 items，回退到单件字段（就一行） -->
					<view v-for="g in goodsRows" :key="g.key" class="goods-row">
						<view class="goods-img">
							<image v-if="g.image" class="goods-img-pic" :src="g.image" mode="aspectFill" />
							<text v-else class="goods-icon">🛍️</text>
						</view>
						<view class="goods-meta">
							<text class="goods-name ellipsis-2">{{ g.productName || '未命名商品' }}</text>
							<text v-if="g.specName" class="goods-spec">{{ g.specName }}</text>
							<text v-if="g.productNo" class="goods-spec">编号 {{ g.productNo }}</text>
							<view class="goods-sub">
								<text class="goods-price tnum">￥{{ yuan(g.price) }}</text>
								<text class="goods-qty tnum">×{{ g.quantity }}</text>
							</view>
						</view>
					</view>
					<view class="goods-total">
						<text>共 {{ totalUnits }} 件 · 实付</text>
						<text class="goods-total-amount tnum">￥{{ yuan(order.totalAmount) }}</text>
					</view>
				</view>

				<!-- 订单信息 -->
				<view class="app-card info-card">
					<view class="info-row">
						<text class="info-label">订单编号</text>
						<view class="info-val-wrap">
							<text class="info-val tnum">{{ order.orderNo }}</text>
							<view class="copy-btn" @click="copy(order.orderNo)">复制</view>
						</view>
					</view>
					<view class="info-row">
						<text class="info-label">下单时间</text>
						<text class="info-val tnum">{{ fmtTime(order.createdAt) }}</text>
					</view>
					<view class="info-row">
						<text class="info-label">支付方式</text>
						<text class="info-val">{{ payText(order.paymentMethod) }}</text>
					</view>
					<view class="info-row">
						<text class="info-label">配送方式</text>
						<text class="info-val">{{ isPickup ? '门店自取' : '快递配送' }}</text>
					</view>
					<view v-if="etaText" class="info-row info-row-block">
						<text class="info-label">{{ isPickup ? '预计备货' : '预计送达' }}</text>
						<text class="info-val info-val-multi">{{ etaText }}</text>
					</view>
					<view class="info-row">
						<!-- 多商品订单这里列的是首件编号，逐件编号在商品清单每行里 -->
						<text class="info-label">{{ isMulti ? '首件编号' : '商品编号' }}</text>
						<text class="info-val tnum">{{ order.productNo || '—' }}</text>
					</view>
					<view v-if="invoiceRow" class="info-row info-row-block">
						<text class="info-label">发票</text>
						<text class="info-val info-val-multi">{{ invoiceRow }}</text>
					</view>
					<view v-if="order.remark" class="info-row info-row-block">
						<text class="info-label">订单备注</text>
						<text class="info-val info-val-multi">{{ order.remark }}</text>
					</view>
				</view>
			</block>
		</view>

		<!-- ===== 底部操作栏 ===== -->
		<view v-if="order" class="actionbar">
			<view class="abtn abtn-ghost" @click="goService">联系客服</view>
			<view
				v-for="a in actions"
				:key="a.key"
				class="abtn"
				:class="`abtn-${a.tone}`"
				@click="runAction(a.key)"
			>{{ a.label }}</view>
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
import { getOrderDetail, getShopInfo, getProductDetail, fullImage, updateOrder, updateOrderStatus, deleteOrder, applyAfterSale } from '@/api/request'
import CashierSheet from '@/components/cashier-sheet.vue'

const STATUS_BG = {
	待付款: 'linear-gradient(135deg, #f59e0b, #f97316)',
	待发货: 'linear-gradient(135deg, #3b82f6, #2563eb)',
	待收货: 'linear-gradient(135deg, #4a6ff5, #7d5bee)',
	已完成: 'linear-gradient(135deg, #10b981, #059669)',
	已取消: 'linear-gradient(135deg, #9aa3b5, #6b7280)',
	已退款: 'linear-gradient(135deg, #9aa3b5, #6b7280)',
}

const STATUS_ICON = {
	待付款: '💰',
	待发货: '📦',
	待收货: '🚚',
	已完成: '✅',
	已取消: '🚫',
	已退款: '💸',
}

/** 进度四步：与订单状态一一对应（已取消/已退款不展示进度） */
const STEPS = ['已下单', '已发货', '运输中', '已完成']

const STATUS_STEP = { 待付款: 0, 待发货: 1, 待收货: 2, 已完成: 3 }

/** 与订单列表页同一套售后理由，两个入口口径一致 */
const AFTER_SALE_OPTIONS = [
	{ type: 'refund', reason: '买家不想要了' },
	{ type: 'refund', reason: '商品破损或有瑕疵' },
	{ type: 'return', reason: '质量问题，需退货退款' },
	{ type: 'exchange', reason: '规格或颜色不合适，申请换货' },
]

export default {
	components: { CashierSheet },
	/**
	 * 路由上的 ?id= 会被 uni 透传成页面组件的属性，而本组件根节点是片段（多根），
	 * Vue 无法自动继承 → 控制台刷 "Extraneous non-props attributes (id)" 警告。
	 * 订单编号本来就由 onLoad(query) 读取，这里显式关掉透传即可，行为不变。
	 */
	inheritAttrs: false,
	data() {
		return {
			id: '',
			loggedIn: false,
			loading: true,
			order: null,
			shopName: '',
			productImage: '',
			acting: false,
			STEPS,
			// 收银台：去支付时点开的底部弹层
			cashier: { visible: false, orderId: null, amount: 0 },
		}
	},
	computed: {
		/**
		 * 商品清单：新订单有 items 明细数组就逐条列出；
		 * 老订单 items 为 NULL，退回单件字段（productName/price/quantity）包成一行。
		 */
		goodsRows() {
			const o = this.order
			if (!o) return []
			const raw = Array.isArray(o.items) && o.items.length ? o.items : [o]
			return raw.map((it, i) => ({
				// key 要能区分同商品不同品种的两行，否则 v-for 复用节点会串行
				key: `${it.productId || 'p'}-${it.specName || ''}-${i}`,
				productName: it.productName || '',
				productNo: it.productNo || '',
				specName: it.specName || '',
				price: Number(it.price) || 0,
				quantity: Number(it.quantity) > 0 ? Number(it.quantity) : 1,
				// 明细自带下单时的商品图快照；老订单没有则用补拉到的商品图兜底
				image: it.image ? fullImage(it.image) : i === 0 ? this.productImage : '',
			}))
		},
		isMulti() {
			return this.goodsRows.length > 1
		},
		/** 总件数：= 各明细数量之和（新订单 order.quantity 已等于该值，老订单就是它本身） */
		totalUnits() {
			const sum = this.goodsRows.reduce((n, g) => n + g.quantity, 0)
			return sum || 1
		},
		statusBg() {
			return STATUS_BG[this.order && this.order.status] || 'var(--brand)'
		},
		statusIcon() {
			return STATUS_ICON[this.order && this.order.status] || '📋'
		},
		statusHint() {
			const s = this.order && this.order.status
			const map = {
				待付款: '请尽快完成支付',
				待发货: '商家正在为你打包',
				待收货: '包裹已发出，请保持手机畅通',
				已完成: '交易完成，感谢惠顾',
				已取消: '订单已取消',
				已退款: '订单已退款',
			}
			return map[s] || '订单状态正常推进中'
		},
		shipHint() {
			const s = this.order && this.order.status
			const map = {
				待付款: '付款后商家会尽快安排发货',
				待发货: '商家正在打包，请耐心等待',
				待收货: '包裹运输中，请保持手机畅通',
				已完成: '包裹已签收',
				已取消: '订单已取消，未产生配送',
				已退款: '订单已退款，未产生配送',
			}
			return map[s] || '以商家实际发货为准'
		},
		showSteps() {
			const s = this.order && this.order.status
			return Object.prototype.hasOwnProperty.call(STATUS_STEP, s)
		},
		stepIndex() {
			return STATUS_STEP[this.order && this.order.status] ?? 0
		},
		/**
		 * 门店自取判定，三级回退（新单靠结构化字段，老单靠老口径）：
		 *  1. deliveryType 明确写了 pickup → 自取；
		 *  2. deliveryType 是 express → 快递（新单都带这一列）；
		 *  3. 老订单这列为 NULL（加列前生成的单），只能按老口径猜：
		 *     没有收货地址、备注里带「自取」就是自取。
		 */
		isPickup() {
			const o = this.order
			if (!o) return false
			if (o.deliveryType === 'pickup') return true
			if (o.deliveryType === 'express') return false
			if (!o.address) return true
			return /自取/.test(o.remark || '')
		},
		/** 商家填过物流（快递公司 / 运单号 / 发货时间任一）才展示真实物流块 */
		hasLogistics() {
			const o = this.order
			if (!o) return false
			return !!(o.carrier || o.trackingNo || o.shippedAt)
		},
		/**
		 * 自提门店名：新单直接读 storeName 快照；
		 * 老单没有这一列，只能从备注里解析「自取门店：xxx」这条老通道。
		 */
		pickupStoreName() {
			const o = this.order
			if (o && o.storeName) return o.storeName
			const seg = this.pickupRemarkSegment()
			// 备注里是「店名 地址」拼在一起的一串，取第一段当店名
			return seg ? seg.split(/\s+/)[0] : ''
		},
		pickupStoreAddress() {
			const o = this.order || {}
			if (o.storeAddress) return o.storeAddress
			const seg = this.pickupRemarkSegment()
			if (!seg) return ''
			const rest = seg.split(/\s+/).slice(1).join(' ')
			return rest || ''
		},
		/**
		 * 预计送达 / 备货：**按常规时效估算**，不是商家的承诺（平台没有真实运力数据）。
		 * 只在还没走完的单（待付款/待发货/待收货）上显示，已完成/已取消就不必再谈预计了。
		 */
		etaText() {
			const o = this.order
			if (!o || !o.createdAt) return ''
			if (!['待付款', '待发货', '待收货'].includes(o.status)) return ''
			if (this.isPickup) return '约 2 小时内备货完成（以商家通知为准）'
			const end = new Date(new Date(o.createdAt).getTime() + 3 * 24 * 3600 * 1000)
			return `${end.getMonth() + 1} 月 ${end.getDate()} 日 前送达（按常规时效估算，以商家实际发货为准）`
		},
		/** 发票信息：不开发票（含老订单的 NULL）时不显示这一行 */
		invoiceRow() {
			const o = this.order || {}
			const type = o.invoiceType
			if (!type || type === 'none') return ''
			const parts = [o.invoiceTitle || '']
			if (type === 'company' && o.invoiceTaxNo) parts.push(`税号 ${o.invoiceTaxNo}`)
			if (o.invoiceEmail) parts.push(`发送至 ${o.invoiceEmail}`)
			const label = type === 'company' ? '单位抬头' : '个人抬头'
			return `${label}：${parts.filter(Boolean).join(' · ')}`
		},
		/** 只放后端状态机允许的下一步（与订单列表页一致，不会点出 400） */
		actions() {
			const s = this.order && this.order.status
			switch (s) {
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
				default:
					return [{ key: 'remove', label: '删除订单', tone: 'ghost' }]
			}
		},
	},
	methods: {
		goBack() {
			/*
			 * 不能只依赖 navigateBack 的 fail 回调：
			 * 购买完成后是 `reLaunch` 进详情页的，栈里只有详情页自己，
			 * 此时 navigateBack 在 H5 端会**静默失败、不触发 fail**，
			 * 表现为「点了返回没反应」（待发货详情页踩过这个坑）。
			 * 所以先看真实栈深，只有一页就直接回订单列表。
			 */
			let depth = 0
			try {
				depth = (typeof getCurrentPages === 'function' && getCurrentPages().length) || 0
			} catch (e) {
				depth = 0
			}
			if (depth > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/order/index' })
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index?redirect=order' })
		},
		goService() {
			if (!this.order) return
			uni.navigateTo({ url: `/pages/service/index?merchantId=${this.order.merchantId || ''}` })
		},
		copy(text) {
			if (!text) return
			uni.setClipboardData({
				data: String(text),
				success: () => uni.showToast({ title: '已复制', icon: 'none' }),
			})
		},
		addressText(a) {
			return [a && a.province, a && a.city, a && a.district, a && a.detail]
				.filter(Boolean)
				.join('')
		},
		payText(method) {
			return (
				{ wechat: '微信支付', alipay: '支付宝', member: '会员支付', card: '银行卡', balance: '余额支付', cash: '货到付款' }[method] ||
				method ||
				'—'
			)
		},
		/** 复制运单号：买家拿去快递App/小程序里查，比手抄靠谱 */
		copyTracking() {
			const no = (this.order && this.order.trackingNo) || ''
			if (!no) return
			uni.setClipboardData({
				data: no,
				success: () => uni.showToast({ title: '运单号已复制', icon: 'none' }),
			})
		},
		yuan(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},
		fmtTime(iso) {
			if (!iso) return ''
			const d = new Date(iso)
			if (Number.isNaN(d.getTime())) return iso
			const p = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
		},

		/* ===== 操作 ===== */
		confirm(content, title = '提示') {
			return new Promise((resolve) => {
				uni.showModal({ title, content, success: (res) => resolve(!!res.confirm), fail: () => resolve(false) })
			})
		},
		runAction(key) {
			if (this.acting) return
			const handlers = {
				cancel: () => this.doCancel(),
				pay: () => this.doPay(),
				receive: () => this.doReceive(),
				rebuy: () => this.doRebuy(),
				remove: () => this.doRemove(),
				aftersale: () => this.doAfterSale(),
			}
			const fn = handlers[key]
			if (fn) fn()
		},
		async doCancel() {
			if (!(await this.confirm('取消后库存会释放，确定取消这笔订单吗？'))) return
			this.acting = true
			try {
				await updateOrderStatus(this.order.id, '已取消')
				uni.showToast({ title: '订单已取消', icon: 'none' })
				await this.load()
			} catch (e) {
				/* 错误提示由 request() 统一弹 */
			} finally {
				this.acting = false
			}
		},
		/** 去支付：弹出收银台（视觉与结算页一致） */
		doPay() {
			this.cashier = {
				visible: true,
				orderId: this.order.id,
				amount: Number(this.order.totalAmount) || 0,
			}
		},
		/** 收银台确认支付后：写支付方式 + 推进到「待发货」 */
		async handlePaid({ orderId, paymentMethod }) {
			this.cashier.visible = false
			this.acting = true
			try {
				await updateOrder(orderId, { status: '待发货', paymentMethod })
				uni.showToast({ title: '支付成功', icon: 'success' })
				await this.load()
			} catch (e) {
				/* 同上 */
			} finally {
				this.acting = false
			}
		},
		async doReceive() {
			if (!(await this.confirm('确认已收到货？确认后订单将完成。'))) return
			this.acting = true
			try {
				await updateOrderStatus(this.order.id, '已完成')
				uni.showToast({ title: '已确认收货', icon: 'none' })
				await this.load()
			} catch (e) {
				/* 同上 */
			} finally {
				this.acting = false
			}
		},
		doRebuy() {
			const pid = this.order && this.order.productId
			if (!pid) return
			uni.navigateTo({
				url: `/pages/product/index?id=${pid}`,
				fail: () => uni.showToast({ title: '打开商品失败', icon: 'none' }),
			})
		},
		async doRemove() {
			if (!(await this.confirm('删除后这笔订单将不再出现在列表里，确定删除吗？'))) return
			this.acting = true
			try {
				await deleteOrder(this.order.id)
				uni.showToast({ title: '已删除', icon: 'none' })
				setTimeout(() => uni.reLaunch({ url: '/pages/order/index' }), 600)
			} catch (e) {
				/* 同上 */
			} finally {
				this.acting = false
			}
		},
		/** 申请售后：跳到独立的售后页（类型 / 原因 / 金额 / 凭证在那里一次选完） */
		doAfterSale() {
			uni.navigateTo({
				url: `/pages/after-sale/index?id=${this.order.id}`,
				fail: () => uni.showToast({ title: '打开申请售后失败', icon: 'none' }),
			})
		},

		/**
		 * 从备注里抠出「自取门店：」那一段（老订单专用 —— 加列之前门店信息只能写进备注）。
		 * 新订单有 storeName/storeAddress 结构化字段，不走这里。
		 */
		pickupRemarkSegment() {
			const r = (this.order && this.order.remark) || ''
			const i = r.indexOf('自取门店：')
			if (i < 0) return ''
			let seg = r.slice(i + '自取门店：'.length)
			const j = seg.indexOf('|')
			if (j >= 0) seg = seg.slice(0, j)
			return seg.trim()
		},

		/* ===== 附加信息（订单表没有商家名和商品图，单独查） ===== */
		async loadExtras() {
			const o = this.order
			if (!o) return
			if (o.merchantId) {
				try {
					const shop = await getShopInfo(o.merchantId)
					if (shop && shop.name) this.shopName = shop.name
				} catch (e) {
					/* 拿不到就显示「商家」 */
				}
			}
			if (o.productId) {
				try {
					const p = await getProductDetail(o.productId)
					this.productImage = fullImage(p && p.image) || ''
				} catch (e) {
					/* 拿不到就用图标兜底 */
				}
			}
		},

		async load() {
			this.loading = true
			this.loggedIn = !!uni.getStorageSync('token')
			if (!this.loggedIn || !this.id) {
				this.loading = false
				this.order = null
				return
			}
			try {
				const data = await getOrderDetail(this.id)
				this.order = data || null
			} catch (e) {
				this.order = null
			} finally {
				this.loading = false
			}
			if (this.order) this.loadExtras()
		},
	},
	onLoad(query) {
		this.id = String((query && query.id) || '')
		this.load()
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: 150rpx;
}

/* ===== 头图 ===== */
.hero {
	padding: calc(var(--nav-top) + 16rpx) 32rpx 118rpx;
	border-radius: 0 0 36rpx 36rpx;
}

.hero-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	height: 64rpx;
}

.hero-btn {
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.2);
	color: #fff;
	font-size: 40rpx;
	line-height: 1;
}

.hero-btn.is-ghost {
	background: transparent;
}

.hero-bar-title {
	font-size: 30rpx;
	font-weight: 600;
	color: #fff;
}

.hero-status {
	display: flex;
	align-items: center;
	gap: 20rpx;
	margin-top: 28rpx;
}

.hero-emoji {
	font-size: 56rpx;
	line-height: 1;
}

.hero-status-txt {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.hero-title {
	font-size: 44rpx;
	font-weight: 800;
	color: #fff;
	letter-spacing: 1rpx;
}

.hero-sub {
	font-size: 24rpx;
	color: rgba(255, 255, 255, 0.88);
}

/* 进度条 */
.steps {
	display: flex;
	margin-top: 44rpx;
	padding: 0 8rpx;
}

.step {
	flex: 1;
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10rpx;
	min-width: 0;
}

.step-dot {
	width: 40rpx;
	height: 40rpx;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	background: rgba(255, 255, 255, 0.28);
	color: rgba(255, 255, 255, 0.9);
	font-size: 20rpx;
	font-weight: 700;
}

.step-dot.is-done {
	background: #fff;
	color: var(--brand-2);
}

/* 还没走到的步骤：只留一个淡圆点，不写数字 */
.step-dot.is-future {
	background: rgba(255, 255, 255, 0.18);
}

.step-tick {
	font-size: 22rpx;
	font-weight: 800;
}

.step-num {
	font-size: 20rpx;
	font-weight: 800;
}

.step-label {
	font-size: 21rpx;
	color: rgba(255, 255, 255, 0.7);
}

.step-label.is-done {
	color: #fff;
	font-weight: 600;
}

/* 连线：从本点的右侧连到下一个点的中心 */
.step-line {
	position: absolute;
	top: 19rpx;
	left: calc(50% + 26rpx);
	width: calc(100% - 52rpx);
	height: 3rpx;
	border-radius: 3rpx;
	background: rgba(255, 255, 255, 0.28);
}

.step-line.is-done {
	background: #fff;
}

/* ===== 内容区：上浮压住头图 ===== */
.body {
	position: relative;
	margin-top: -86rpx;
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.app-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	margin: 0 24rpx;
	padding: 26rpx 28rpx;
	box-shadow: var(--shadow-card);
}

.tip {
	padding: 120rpx 40rpx;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

/* ===== 配送方式 ===== */
.ship-top {
	display: flex;
	align-items: center;
	gap: 18rpx;
}

.ship-icon {
	font-size: 40rpx;
	line-height: 1;
}

.ship-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.ship-title {
	font-size: 28rpx;
	font-weight: 700;
	color: var(--text-1);
}

.ship-sub {
	font-size: 24rpx;
	color: var(--text-2);
}

/* 明确说明没接快递接口，而不是编一条假轨迹 */
.ship-note {
	margin-top: 18rpx;
	padding-top: 16rpx;
	border-top: 1rpx dashed var(--border);
	font-size: 21rpx;
	color: var(--text-3);
}

/* 物流明细：商家填过单号后展示 */
.ship-logi {
	margin-top: 18rpx;
	padding-top: 16rpx;
	border-top: 1rpx dashed var(--border);
	display: flex;
	flex-direction: column;
	gap: 12rpx;
}

.logi-row {
	display: flex;
	align-items: center;
	gap: 16rpx;
}

.logi-label {
	flex: none;
	width: 132rpx;
	font-size: 23rpx;
	color: var(--text-3);
}

.logi-val {
	flex: 1;
	min-width: 0;
	font-size: 25rpx;
	color: var(--text-1);
	word-break: break-all;
}

.logi-no {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.logi-copy {
	flex: none;
	padding: 4rpx 16rpx;
	border-radius: 999rpx;
	background: rgba(74, 111, 245, 0.1);
	color: var(--brand-1);
	font-size: 21rpx;
}

/* ===== 收货 ===== */
.addr-line {
	display: flex;
	align-items: center;
	gap: 20rpx;
}

.addr-avatar {
	flex: none;
	width: 76rpx;
	height: 76rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 32rpx;
	font-weight: 700;
}

.addr-body {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.addr-main {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8rpx 14rpx;
}

.addr-name {
	font-size: 29rpx;
	font-weight: 700;
	color: var(--text-1);
}

.addr-phone {
	font-size: 24rpx;
	letter-spacing: 1rpx;
	font-variant-numeric: tabular-nums;
	color: var(--text-2);
}

.addr-full {
	font-size: 24rpx;
	line-height: 1.6;
	color: var(--text-2);
	word-break: break-all;
}

.addr-empty {
	padding: 12rpx 0;
	font-size: 25rpx;
	color: var(--text-3);
}

/* ===== 商品 ===== */
.goods-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding-bottom: 20rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

.shop-name {
	flex: 1;
	min-width: 0;
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
}

.goods-status {
	flex: none;
	font-size: 22rpx;
	font-weight: 600;
	color: var(--brand-2);
}

.goods-row {
	display: flex;
	gap: 20rpx;
	padding: 20rpx 0;
}

/* 多商品：一行一件，第二件起加条分隔线 */
.goods-row + .goods-row {
	border-top: 1rpx solid var(--border-soft);
}

.goods-img {
	flex: none;
	width: 140rpx;
	height: 140rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: var(--radius-md);
	background: linear-gradient(135deg, #f7f9fc, #eef2f7);
	overflow: hidden;
}

.goods-img-pic {
	width: 100%;
	height: 100%;
}

.goods-icon {
	font-size: 56rpx;
}

.goods-meta {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.goods-name {
	font-size: 27rpx;
	font-weight: 600;
	line-height: 1.4;
	color: var(--text-1);
}

.goods-spec {
	font-size: 23rpx;
	color: var(--text-3);
}

.goods-sub {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	margin-top: auto;
}

.goods-price {
	font-size: 30rpx;
	font-weight: 800;
	color: var(--price);
}

.goods-qty {
	font-size: 24rpx;
	color: var(--text-3);
}

.goods-total {
	display: flex;
	align-items: baseline;
	justify-content: flex-end;
	gap: 8rpx;
	padding-top: 18rpx;
	border-top: 1rpx solid var(--border-soft);
	font-size: 24rpx;
	color: var(--text-2);
}

.goods-total-amount {
	font-size: 34rpx;
	font-weight: 800;
	color: var(--price);
}

/* ===== 订单信息 ===== */
.info-card {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.info-row {
	display: flex;
	align-items: flex-start;
	gap: 20rpx;
}

.info-label {
	flex: none;
	width: 140rpx;
	font-size: 25rpx;
	color: var(--text-3);
}

.info-val {
	flex: 1;
	min-width: 0;
	font-size: 25rpx;
	color: var(--text-1);
	word-break: break-all;
}

.info-val-wrap {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 14rpx;
}

.info-val-wrap .info-val {
	flex: 0 1 auto;
}

.copy-btn {
	flex: none;
	padding: 4rpx 16rpx;
	border-radius: 8rpx;
	border: 1rpx solid var(--brand);
	color: var(--brand);
	font-size: 21rpx;
}

.info-row-block {
	align-items: flex-start;
}

.info-val-multi {
	line-height: 1.6;
}

/* ===== 底部操作栏 ===== */
.actionbar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 30;
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
	background: rgba(255, 255, 255, 0.97);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-top: 1rpx solid var(--border-soft);
	box-shadow: 0 -6rpx 24rpx rgba(15, 23, 42, 0.06);
}

.abtn {
	flex: 1;
	height: 76rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	font-size: 27rpx;
	font-weight: 700;
}

.abtn-ghost {
	border: 1.5rpx solid var(--border);
	color: var(--text-2);
	background: #fff;
}

.abtn-primary {
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	box-shadow: 0 8rpx 20rpx rgba(106, 90, 238, 0.28);
}

/* ===== 空态 ===== */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 18rpx;
	padding: 120rpx 40rpx;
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
	padding: 18rpx 72rpx;
	border-radius: var(--radius-pill);
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 27rpx;
	font-weight: 600;
	box-shadow: 0 10rpx 22rpx rgba(106, 90, 238, 0.24);
}
</style>
