<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶栏 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">购物车{{ totalCount ? ` (${totalCount})` : '' }}</text>
			<view v-if="list.length" class="tb-action" @click="manage = !manage">
				{{ manage ? '完成' : '管理' }}
			</view>
			<view v-else class="tb-action is-ghost"></view>
		</view>

		<view class="body">
			<!-- 未登录 -->
			<view v-if="!loggedIn" class="empty app-card">
				<text class="empty-icon">🔒</text>
				<text class="empty-text">登录后查看购物车</text>
				<view class="empty-btn" @click="goLogin">去登录</view>
			</view>

			<view v-else-if="loading" class="tip">加载中…</view>

			<!-- 空车 -->
			<view v-else-if="!list.length" class="empty app-card">
				<text class="empty-icon">🛒</text>
				<text class="empty-text">购物车还是空的</text>
				<text class="empty-sub">去挑点喜欢的商品吧</text>
				<view class="empty-btn" @click="goHome">去逛逛</view>
			</view>

			<block v-else>
				<!-- 按商家分组：购物车表带 merchantId，同一家店的归到一张卡里 -->
				<view v-for="g in groups" :key="g.merchantId" class="shop-card">
					<view class="shop-head">
						<text class="shop-glyph">🏬</text>
						<text class="shop-name ellipsis">{{ g.name || `商家 #${g.merchantId}` }}</text>
						<text class="shop-arrow">›</text>
					</view>

					<view v-for="it in g.items" :key="it.id" class="goods">
						<view class="check" :class="{ 'is-on': !!it.checked }" @click="toggleItem(it)">
							<text v-if="it.checked" class="check-tick">✓</text>
						</view>

						<view class="goods-thumb" @click="goProduct(it)">
							<image v-if="imgOf(it)" class="goods-pic" :src="imgOf(it)" mode="aspectFill" />
							<text v-else class="goods-ph">🛍️</text>
						</view>

						<view class="goods-main">
							<text class="goods-name ellipsis-2" @click="goProduct(it)">{{ it.productName }}</text>
							<text v-if="it.specName" class="goods-spec">{{ it.specName }}</text>
							<view class="goods-bottom">
								<text class="goods-price tnum">￥{{ yuan(it.price) }}</text>
								<view class="stepper">
									<view class="step-btn" :class="{ 'is-off': it.quantity <= 1 }" @click="dec(it)">−</view>
									<text class="step-val tnum">{{ it.quantity }}</text>
									<view class="step-btn" :class="{ 'is-off': maxed(it) }" @click="inc(it)">＋</view>
								</view>
							</view>
							<text v-if="overStock(it)" class="goods-warn">超出库存，最多可买 {{ it.stock }} 件</text>
						</view>
					</view>
				</view>

				<!-- 猜你喜欢：真实商品，点开进详情 -->
				<view v-if="recommend.length" class="rec">
					<view class="rec-title">猜你喜欢</view>
					<view class="rec-grid">
						<view v-for="p in recommend" :key="p.id" class="rec-card" @click="goRec(p)">
							<view class="rec-thumb">
								<image v-if="recImg(p)" class="rec-pic" :src="recImg(p)" mode="aspectFill" />
								<text v-else class="rec-ph">🛍️</text>
							</view>
							<text class="rec-name ellipsis-2">{{ p.name }}</text>
							<view class="rec-bottom">
								<text class="rec-price tnum">￥{{ yuan(p.price) }}</text>
								<text v-if="soldOf(p)" class="rec-sold tnum">已售 {{ soldOf(p) }}</text>
							</view>
						</view>
					</view>
				</view>
			</block>
		</view>

		<!-- ===== 底部结算栏 ===== -->
		<view v-if="loggedIn && list.length" class="bottombar">
			<view class="all" @click="toggleAll">
				<view class="check" :class="{ 'is-on': allChecked }">
					<text v-if="allChecked" class="check-tick">✓</text>
				</view>
				<text class="all-text">全选</text>
			</view>

			<block v-if="!manage">
				<view class="sum">
					<view class="sum-line">
						<text class="sum-label">合计</text>
						<text class="sum-amount tnum">￥{{ totalText }}</text>
					</view>
					<!-- 项目运费恒为 0，所以这行是实话，不是「顺丰包邮」那种承诺 -->
					<text class="sum-sub">免运费</text>
				</view>
				<view class="pay-btn" :class="{ 'is-off': !selectedIds.length }" @click="checkout">
					结算{{ selectedIds.length ? `(${selectedIds.length})` : '' }}
				</view>
			</block>

			<block v-else>
				<view class="del-btn" :class="{ 'is-off': !selectedIds.length }" @click="removeSelected">
					删除选中{{ selectedIds.length ? `(${selectedIds.length})` : '' }}
				</view>
			</block>
		</view>

		<!-- 自绘底部导航：购物车是 tab 页之一，必须带底栏 -->
		<tab-bar current="cart" />
	</view>
</template>

<script>
import TabBar from '@/components/tab-bar.vue'
import {
	getCartList,
	updateCartQuantity,
	updateCartChecked,
	updateCartAllChecked,
	deleteCartItem,
	deleteCheckedCart,
	getShopInfo,
	getProductList,
	getHotProducts,
	fullImage,
} from '@/api/request'

const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
	)

export default {
	components: { TabBar },
	data() {
		return {
			loggedIn: false,
			loading: false,
			list: [],
			shopMap: {}, // merchantId -> 店铺名
			soldMap: {}, // productId -> 真实成交量（取自热销榜）
			recommend: [],
			manage: false,
			acting: false,
		}
	},
	computed: {
		totalCount() {
			return this.list.reduce((n, it) => n + Number(it.quantity || 0), 0)
		},
		/** 按 merchantId 分组（购物车表自带 merchantId） */
		groups() {
			const order = []
			const map = {}
			this.list.forEach((it) => {
				const k = it.merchantId
				if (!map[k]) {
					map[k] = { merchantId: k, name: this.shopMap[k] || '', items: [] }
					order.push(map[k])
				}
				map[k].items.push(it)
			})
			return order
		},
		selected() {
			return this.list.filter((it) => !!it.checked)
		},
		selectedIds() {
			return this.selected.map((it) => it.id)
		},
		allChecked() {
			return this.list.length > 0 && this.list.every((it) => !!it.checked)
		},
		totalPrice() {
			return this.selected.reduce(
				(sum, it) => sum + Number(it.price || 0) * Number(it.quantity || 0),
				0
			)
		},
		totalText() {
			return this.totalPrice.toFixed(2)
		},
	},
	methods: {
		yuan(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},
		imgOf(it) {
			return fullImage(it && it.image) || FALLBACK_IMG
		},
		recImg(p) {
			return fullImage(p && p.image) || FALLBACK_IMG
		},
		soldOf(p) {
			const n = Number(this.soldMap[p && p.id])
			return Number.isFinite(n) && n > 0 ? n : null
		},
		maxed(it) {
			const stock = Number(it.stock)
			return Number.isFinite(stock) && Number(it.quantity) >= stock
		},
		overStock(it) {
			const stock = Number(it.stock)
			return Number.isFinite(stock) && Number(it.quantity) > stock
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/index/index' })
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index' })
		},
		goHome() {
			uni.reLaunch({ url: '/pages/index/index' })
		},
		goProduct(it) {
			if (!it.productId) return
			uni.navigateTo({ url: `/pages/product/index?id=${it.productId}` })
		},
		goRec(p) {
			uni.navigateTo({ url: `/pages/product/index?id=${p.id}` })
		},

		/* ===== 数据 ===== */
		async load() {
			this.loading = true
			this.loggedIn = !!uni.getStorageSync('token')
			if (!this.loggedIn) {
				this.list = []
				this.loading = false
				return
			}
			try {
				const res = await getCartList({ userId: uni.getStorageSync('userId') })
				this.list = (res && res.list) || []
			} catch (e) {
				this.list = []
			} finally {
				this.loading = false
			}
			if (this.list.length) {
				this.loadShops()
				this.loadExtras()
			} else {
				this.loadRecommend()
			}
		},
		/** 购物车表里没有店铺名，按 merchantId 单独查（同一商家只查一次） */
		async loadShops() {
			const ids = [...new Set(this.list.map((it) => it.merchantId).filter(Boolean))]
			await Promise.all(
				ids.map(async (id) => {
					if (this.shopMap[id]) return
					try {
						const shop = await getShopInfo(id)
						if (shop && shop.name) this.shopMap = { ...this.shopMap, [id]: shop.name }
					} catch (e) {
						/* 拿不到就显示「商家 #id」 */
					}
				})
			)
		},
		/** 成交量只有热销榜有，用来给「猜你喜欢」标注已售 */
		async loadExtras() {
			try {
				const hot = await getHotProducts(200)
				const map = {}
				;(Array.isArray(hot) ? hot : []).forEach((p) => {
					map[p.id] = Number(p.sold) || 0
				})
				this.soldMap = map
			} catch (e) {
				this.soldMap = {}
			}
			this.loadRecommend()
		},
		async loadRecommend() {
			try {
				const res = await getProductList({ pageSize: 30 })
				const all = (res && res.list) || []
				const off = all.filter((p) => p.status === 'on' && Number(p.stock) > 0)
				const inCart = new Set(this.list.map((it) => Number(it.productId)))
				this.recommend = off.filter((p) => !inCart.has(Number(p.id))).slice(0, 4)
			} catch (e) {
				this.recommend = []
			}
		},

		/* ===== 勾选 ===== */
		async toggleItem(it) {
			const next = !it.checked
			this.list = this.list.map((x) => (x.id === it.id ? { ...x, checked: next ? 1 : 0 } : x))
			try {
				await updateCartChecked(it.id, next)
			} catch (e) {
				this.load()
			}
		},
		async toggleAll() {
			const next = !this.allChecked
			this.list = this.list.map((x) => ({ ...x, checked: next ? 1 : 0 }))
			try {
				await updateCartAllChecked(uni.getStorageSync('userId'), next)
			} catch (e) {
				this.load()
			}
		},

		/* ===== 数量 ===== */
		async inc(it) {
			if (this.maxed(it)) {
				uni.showToast({ title: '已达库存上限', icon: 'none' })
				return
			}
			await this.setQty(it, Number(it.quantity) + 1)
		},
		async dec(it) {
			if (Number(it.quantity) <= 1) return
			await this.setQty(it, Number(it.quantity) - 1)
		},
		async setQty(it, qty) {
			if (this.acting) return
			this.acting = true
			const prev = this.list
			this.list = this.list.map((x) => (x.id === it.id ? { ...x, quantity: qty } : x))
			try {
				await updateCartQuantity(it.id, qty)
			} catch (e) {
				this.list = prev // 失败回滚，避免界面和后端不一致
			} finally {
				this.acting = false
			}
		},

		/* ===== 删除 ===== */
		removeSelected() {
			const ids = this.selectedIds
			if (!ids.length) return
			uni.showModal({
				title: '删除选中商品',
				content: `确定把这 ${ids.length} 件商品移出购物车吗？`,
				success: async (res) => {
					if (!res.confirm) return
					try {
						await deleteCheckedCart(uni.getStorageSync('userId'))
						uni.showToast({ title: '已删除', icon: 'none' })
						this.manage = false
						this.load()
					} catch (e) {
						/* request() 统一弹错 */
					}
				},
			})
		},

		/* ===== 结算 ===== */
		checkout() {
			const picked = this.selected
			if (!picked.length) {
				uni.showToast({ title: '请先勾选商品', icon: 'none' })
				return
			}
			// 超库存的先拦下，别带着一个买不到的数量去结算
			const over = picked.find((it) => this.overStock(it))
			if (over) {
				uni.showToast({ title: `「${over.productName}」数量超出库存`, icon: 'none' })
				return
			}
			/*
			 * 一张订单只属于一个商家（订单表带 merchantId，商家端按它收单），
			 * 所以一次结算只能勾同一家店的商品。跨店勾选如实拦下来，
			 * 不做「把 A 店商品记在 B 店订单下」这种脏数据。
			 */
			const merchantIds = [...new Set(picked.map((it) => it.merchantId).filter(Boolean))]
			if (merchantIds.length > 1) {
				uni.showModal({
					title: '一次结算一家店',
					content: '勾选的商品来自不同店铺，一笔订单只能结算同一家店的商品，请分开结算。',
					showCancel: false,
				})
				return
			}

			/*
			 * 多商品一起结算：下单接口现在支持 items 明细数组，
			 * 每条明细带 cartId —— 支付成功后才按 cartId 逐条把购物车清掉。
			 * payload 顶上那几项（productId/price/quantity…）保留为「第一条明细」，
			 * 兼容只认单件字段的旧结算页与旧版本客户端。
			 */
			const items = picked.map((it) => ({
				cartId: it.id,
				productId: it.productId,
				merchantId: it.merchantId,
				productName: it.productName,
				productNo: it.productNo,
				specName: it.specName || '',
				price: Number(it.price),
				quantity: Number(it.quantity),
				image: it.image || '',
			}))
			const first = items[0]
			uni.setStorageSync('checkout_buy', {
				// 「立即购买」没有购物车记录，payload 不带 cartId，结算时不删车
				cartId: first.cartId,
				productId: first.productId,
				merchantId: first.merchantId,
				productName: first.productName,
				productNo: first.productNo,
				specName: first.specName,
				price: first.price,
				quantity: first.quantity,
				image: first.image,
				items,
			})
			uni.navigateTo({
				url: '/pages/checkout/index',
				fail: () => uni.showToast({ title: '打开结算页失败', icon: 'none' }),
			})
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
	/* 清结算栏(~116rpx) + tab-bar(~98rpx) + 底部安全区 */
	padding-bottom: calc(220rpx + env(safe-area-inset-bottom));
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
	min-width: 64rpx;
	text-align: right;
	font-size: 26rpx;
	color: var(--text-2);
}

.tb-action.is-ghost {
	visibility: hidden;
}

/* ===== 列表 ===== */
.body {
	padding: 20rpx 24rpx 0;
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.tip {
	padding: 120rpx 40rpx;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

.shop-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	padding: 22rpx 24rpx 8rpx;
	box-shadow: var(--shadow-card);
}

.shop-head {
	display: flex;
	align-items: center;
	gap: 12rpx;
	padding-bottom: 18rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

.shop-glyph {
	font-size: 28rpx;
	line-height: 1;
}

.shop-name {
	flex: 1;
	min-width: 0;
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
}

.shop-arrow {
	flex: none;
	font-size: 28rpx;
	color: var(--text-3);
}

/* 商品行 */
.goods {
	display: flex;
	align-items: center;
	gap: 18rpx;
	padding: 22rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.goods:last-child {
	border-bottom: none;
}

.check {
	flex: none;
	width: 40rpx;
	height: 40rpx;
	border-radius: 50%;
	border: 2rpx solid #cfd7e3;
	display: flex;
	align-items: center;
	justify-content: center;
	background: #fff;
	box-sizing: border-box;
}

.check.is-on {
	background: var(--brand-1);
	border-color: var(--brand-1);
}

.check-tick {
	font-size: 22rpx;
	font-weight: 800;
	color: #fff;
	line-height: 1;
}

.goods-thumb {
	flex: none;
	width: 140rpx;
	height: 140rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: linear-gradient(135deg, #f7f9fc, #eef2f7);
	display: flex;
	align-items: center;
	justify-content: center;
}

.goods-pic {
	width: 100%;
	height: 100%;
}

.goods-ph {
	font-size: 52rpx;
}

.goods-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.goods-name {
	font-size: 26rpx;
	font-weight: 600;
	line-height: 1.4;
	color: var(--text-1);
}

.goods-spec {
	align-self: flex-start;
	padding: 2rpx 12rpx;
	border-radius: 6rpx;
	background: #f1f5f9;
	font-size: 21rpx;
	color: var(--text-2);
}

.goods-bottom {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	margin-top: 4rpx;
}

.goods-price {
	font-size: 32rpx;
	font-weight: 800;
	color: var(--price);
}

.goods-warn {
	font-size: 21rpx;
	color: var(--price);
}

/* 数量步进器 */
.stepper {
	flex: none;
	display: flex;
	align-items: center;
	border-radius: 10rpx;
	overflow: hidden;
	background: #f3f6fa;
}

.step-btn {
	width: 52rpx;
	height: 52rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 30rpx;
	color: var(--text-1);
	background: #fff;
	border: 1rpx solid var(--border-soft);
	box-sizing: border-box;
}

.step-btn.is-off {
	color: #c8d0dc;
}

.step-val {
	min-width: 56rpx;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-1);
}

/* ===== 猜你喜欢 ===== */
.rec {
	margin-top: 8rpx;
}

.rec-title {
	padding: 18rpx 0 16rpx;
	text-align: center;
	font-size: 25rpx;
	font-weight: 700;
	color: var(--text-2);
}

.rec-grid {
	display: flex;
	flex-wrap: wrap;
	gap: 20rpx;
}

.rec-card {
	width: calc((100% - 20rpx) / 2);
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	overflow: hidden;
	box-shadow: var(--shadow-card);
}

.rec-thumb {
	position: relative;
	width: 100%;
	height: 0;
	padding-top: 100%;
	background: linear-gradient(135deg, #f7f9fc, #eef2f7);
}

.rec-pic {
	position: absolute;
	/* inset 是 CSS 简写，小程序端部分 WebView 不识别；
	   一旦被忽略，fixed 遮罩 / 绝对定位层没有尺寸，会塌成 0 或退化成内容尺寸，
	   所以显式写四个方向。 */
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	width: 100%;
	height: 100%;
}

.rec-ph {
	position: absolute;
	left: 50%;
	top: 50%;
	transform: translate(-50%, -50%);
	font-size: 64rpx;
}

.rec-name {
	padding: 16rpx 18rpx 6rpx;
	font-size: 25rpx;
	line-height: 1.4;
	color: var(--text-1);
	min-height: 70rpx;
}

.rec-bottom {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	padding: 0 18rpx 18rpx;
}

.rec-price {
	font-size: 32rpx;
	font-weight: 800;
	color: var(--price);
}

.rec-sold {
	font-size: 21rpx;
	color: var(--text-3);
}

/* ===== 底部结算栏 ===== */
.bottombar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 98rpx; /* 抬到自绘 tab-bar（约 98rpx）之上，底部安全区由 tab-bar 兜底 */
	z-index: 30;
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 16rpx 24rpx;
	background: rgba(255, 255, 255, 0.97);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-top: 1rpx solid var(--border-soft);
	box-shadow: 0 -6rpx 24rpx rgba(15, 23, 42, 0.06);
}

.all {
	display: flex;
	align-items: center;
	gap: 10rpx;
}

.all-text {
	font-size: 26rpx;
	color: var(--text-2);
}

.sum {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 2rpx;
}

.sum-line {
	display: flex;
	align-items: baseline;
	gap: 8rpx;
}

.sum-label {
	font-size: 24rpx;
	color: var(--text-2);
}

.sum-amount {
	font-size: 38rpx;
	font-weight: 800;
	color: var(--price);
}

.sum-sub {
	font-size: 20rpx;
	color: var(--text-3);
}

.pay-btn {
	flex: none;
	min-width: 220rpx;
	height: 84rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 29rpx;
	font-weight: 700;
	box-shadow: 0 8rpx 20rpx rgba(106, 90, 238, 0.28);
}

.del-btn {
	flex: none;
	min-width: 240rpx;
	height: 84rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: var(--price);
	color: #fff;
	font-size: 29rpx;
	font-weight: 700;
}

.pay-btn.is-off,
.del-btn.is-off {
	opacity: 0.5;
	box-shadow: none;
}

/* ===== 空态 ===== */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 16rpx;
	padding: 130rpx 40rpx;
	margin-top: 20rpx;
}

.empty-icon {
	font-size: 84rpx;
	opacity: 0.9;
}

.empty-text {
	font-size: 30rpx;
	font-weight: 700;
	color: var(--text-1);
}

.empty-sub {
	font-size: 25rpx;
	color: var(--text-3);
}

.empty-btn {
	margin-top: 20rpx;
	padding: 20rpx 76rpx;
	border-radius: var(--radius-pill);
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 28rpx;
	font-weight: 600;
	box-shadow: 0 10rpx 22rpx rgba(106, 90, 238, 0.24);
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
/* 只在按钮真正显示时才让位 —— 列表为空时这里是隐藏占位（.is-ghost），
 * 让它也让位会把标题挤得偏离屏幕中心。 */
.tb-action:not(.is-ghost) {
	margin-right: 100px;
}
</style>
