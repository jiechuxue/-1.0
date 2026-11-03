<template>
	<view v-if="visible" class="rps-mask" @click="close">
		<view class="rps-panel" @click.stop>
			<view class="rps-head">
				<text class="rps-title">退款进度</text>
				<view class="rps-close" @click="close">✕</view>
			</view>

			<!-- 加载中 -->
			<view v-if="loading" class="rps-state">
				<text class="rps-state-icon">⏳</text>
				<text class="rps-state-text">加载中…</text>
			</view>

			<!-- 加载失败 -->
			<view v-else-if="error" class="rps-state">
				<text class="rps-state-icon">⚠️</text>
				<text class="rps-state-text">{{ error }}</text>
				<view class="rps-retry" @click="load">重新加载</view>
			</view>

			<!-- 空态 -->
			<view v-else-if="!list.length" class="rps-state">
				<text class="rps-state-icon">🛒</text>
				<text class="rps-state-text">暂无退款/售后记录</text>
				<text class="rps-state-sub">提交退款申请后，进度会显示在这里</text>
			</view>

			<!-- 列表 -->
			<scroll-view v-else scroll-y class="rps-list" :style="{ height: listHeight }">
				<view v-for="row in list" :key="row.id" class="rps-item">
					<image
						v-if="row.productImage"
						class="rps-img"
						:src="fullImage(row.productImage)"
						mode="aspectFill"
					/>
					<view v-else class="rps-img rps-img-ph">🛍️</view>

					<view class="rps-main">
						<text class="rps-name">{{ row.productName }}</text>
						<text v-if="row.specName && row.specName !== row.productName" class="rps-spec">
							{{ row.specName }}
						</text>

						<view class="rps-meta">
							<text class="rps-no tnum">{{ row.afterSaleNo }}</text>
							<text class="rps-time tnum">{{ timeLabel(row.createdAt) }}</text>
						</view>

						<view class="rps-foot">
							<text class="rps-type">{{ typeLabel(row.type) }}</text>
							<view class="rps-amount tnum">￥{{ moneyText(row.amount) }}</view>
							<text class="rps-status" :class="'is-' + (row.status || 'pending')">
								{{ statusLabel(row.status) }}
							</text>
						</view>

						<!-- 把订单详情发给店铺：推送一条带订单/售后信息的消息进该商家会话 -->
						<view class="rps-send" @click="sendToShop(row)">发送给店铺</view>
					</view>
				</view>
			</scroll-view>
		</view>
	</view>
</template>

<script>
import { getMyAfterSales, getOrderDetail, sendMessage, fullImage } from '@/api/request'

/** 售后类型 → 中文（与后端 AFTER_SALE_TYPES 一致） */
const TYPE_LABEL = { refund: '仅退款', return: '退货退款', exchange: '换货' }
/** 售后状态 → 中文（与后端 AFTER_SALE_STATUSES 一致） */
const STATUS_LABEL = {
	pending: '待处理',
	processing: '处理中',
	completed: '已完成',
	rejected: '已拒绝',
	closed: '已关闭',
}

/**
 * 退款进度底部弹窗：展示当前买家的售后商品列表。
 * 支持按 merchantId 收口（聊天页在某店铺会话里点开时只显示该店），
 * merchantId 传 0 / 不传则显示全部售后记录。
 */
export default {
	name: 'RefundProgressSheet',
	props: {
		visible: { type: Boolean, default: false },
		/** 0 / null = 全部售后；>0 = 只看该商家的售后 */
		merchantId: { type: Number, default: 0 },
	},
	data() {
		return {
			list: [],
			loading: false,
			error: '',
			/** scroll-view 的显式高度：记录少时贴合内容，多了就封顶在 62vh 内部滚动 */
			listHeight: '62vh',
		}
	},
	watch: {
		visible(v) {
			if (v) this.load()
		},
	},
	methods: {
		// 模板里要用它拼图片绝对地址；import 进来的函数不会自动挂到实例上
		fullImage,
		async load() {
			this.loading = true
			this.error = ''
			try {
				// 只展示关联订单仍在「待售后」的诉求；已完成的退款/退货（订单已转「已退款」）不再堆在这里
				const params = {
					orderStatus: '待售后',
					...(this.merchantId ? { merchantId: this.merchantId } : {}),
				}
				// request() 已剥 {code,data,message} 外壳，这里拿到 { list, total, ... }
				const res = await getMyAfterSales(params)
				this.list = Array.isArray(res?.list) ? res.list : []
				this.$nextTick(() => this.measureList())
			} catch (e) {
				this.list = []
				this.error = (e && e.message) || '加载失败'
			} finally {
				this.loading = false
			}
		},
		close() {
			this.$emit('update:visible', false)
		},
		/**
		 * 量一行的高度，把列表高度定成「内容高度」和 62vh 中较小的那个。
		 * 只有一两条记录时别撑满半屏，记录多了就封顶在 62vh 里滚动。
		 */
		measureList() {
			if (!this.list.length) return
			const info = uni.getSystemInfoSync()
			const cap = (info.windowHeight || 667) * 0.62
			uni
				.createSelectorQuery()
				.in(this)
				.select('.rps-item')
				.boundingClientRect((rect) => {
					if (!rect || !rect.height) {
						this.listHeight = Math.round(cap) + 'px'
						return
					}
					const h = Math.min(rect.height * this.list.length + 16, cap)
					this.listHeight = Math.round(h) + 'px'
				})
				.exec()
		},
		/**
		 * 把订单详情发给店铺：以买家的身份给该售后单所属商家发一条带订单信息的消息。
		 * 拉最新订单详情组装正文（拉不到就退回售后单快照），再走站内消息通道发给商家。
		 */
		async sendToShop(row) {
			if (!row || !row.merchantId) {
				uni.showToast({ title: '缺少店铺信息', icon: 'none' })
				return
			}
			if (!uni.getStorageSync('token')) {
				uni.navigateTo({ url: '/pages/login/index' })
				return
			}
			const ok = await new Promise((resolve) => {
				uni.showModal({
					title: '发送给店铺',
					content: '把这笔订单的详情发给该店铺，等待商家回复？',
					success: (res) => resolve(!!res.confirm),
					fail: () => resolve(false),
				})
			})
			if (!ok) return

			uni.showLoading({ title: '发送中…' })
			try {
				// 先拉最新订单详情，让发给商家的内容是最新的；失败则退回售后单快照
				let order = null
				try {
					order = await getOrderDetail(row.orderId)
				} catch (e) {
					/* 拿不到就用售后单快照，不阻塞发送 */
				}
				const content = this.buildOrderContent(row, order)
				await sendMessage({ content, merchantId: row.merchantId })
				uni.hideLoading()
				uni.showToast({ title: '已发送给店铺', icon: 'success' })
			} catch (e) {
				uni.hideLoading()
				/* request() 已统一弹错 */
			}
		},
		/**
		 * 组装发给商家的订单详情文本。
		 *
		 * 这是「顾客 → 店铺退款详情卡片」的数据源：聊天页（pages/service）
		 * 会把以【订单详情】开头的消息解析成卡片渲染，所以这里的每一行
		 * 都是「key：value」格式，加字段时保持这个约定即可。
		 * 旧版字段（金额/售后一行式）聊天页仍兼容解析，老消息不会坏。
		 */
		buildOrderContent(row, order) {
			const o = order || row
			const qty = o.quantity ? ` × ${o.quantity}` : ''
			const spec = (o.specName && o.specName !== o.productName) ? `（${o.specName}）` : ''
			const lines = [
				'【订单详情】',
				`订单号：${o.orderNo || row.orderNo || ''}`,
				// 订单 id 是卡片「查看详情」跳订单详情页的依据；老消息没这行，卡片会用订单号回查
				`订单ID：${o.orderId || row.orderId || ''}`,
				// 商品 id 是卡片「查看详情」跳商品详情页的依据；老消息没这行，聊天页会用订单号回查
				`商品ID：${o.productId || row.productId || ''}`,
				`商品：${o.productName || row.productName || ''}${spec}${qty}`,
			]
			if (o.totalAmount != null) lines.push(`订单金额：￥${Number(o.totalAmount).toFixed(2)}`)
			if (row.amount != null) lines.push(`退款金额：￥${Number(row.amount).toFixed(2)}`)
			lines.push(`退款类型：${this.typeLabel(row.type)}`)
			lines.push(`退款原因：${row.reason || '买家未填写'}`)
			lines.push(`售后单号：${row.afterSaleNo || ''}`)
			lines.push(`售后状态：${this.statusLabel(row.status)}`)
			lines.push(`申请时间：${this.fullTime(row.createdAt)}`)
			if (row.productImage) lines.push(`商品图：${row.productImage}`)
			return lines.join('\n')
		},
		/** 卡片「申请时间」用的完整时间戳文本（列表小字用的 dateLabel 是另一个口径，别混用） */
		fullTime(t) {
			if (!t) return ''
			const d = new Date(t)
			if (Number.isNaN(d.getTime())) return ''
			const pad = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
		},
		typeLabel(t) {
			return TYPE_LABEL[t] || '退款'
		},
		statusLabel(s) {
			return STATUS_LABEL[s] || '未知'
		},
		moneyText(v) {
			return Number(v || 0).toFixed(2)
		},
		timeLabel(t) {
			if (!t) return ''
			const d = new Date(t)
			if (Number.isNaN(d.getTime())) return ''
			const pad = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
		},
	},
}
</script>

<style lang="scss" scoped>
.rps-mask {
	position: fixed;
	/* ⚠ 不能用 inset: 0 简写：小程序 / 部分 webview 不认，会退化成「按内容撑开的静态定位」，
	   弹窗只剩顶部标题露在视口里，下面的进度列表全被裁掉（用户看到的就是"退款进度条看不见"） */
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	z-index: 999;
	background: rgba(15, 23, 42, 0.45);
	display: flex;
	align-items: flex-end;
	justify-content: center;
}

.rps-panel {
	width: 100%;
	max-height: 88vh;
	display: flex;
	flex-direction: column;
	background: #fff;
	border-radius: 32rpx 32rpx 0 0;
	overflow: hidden;
}

.rps-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 30rpx 32rpx 22rpx;
	border-bottom: 1rpx solid var(--border-soft);
	flex: none;
}

.rps-title {
	font-size: 32rpx;
	font-weight: 800;
	color: var(--text-1);
}

.rps-close {
	width: 56rpx;
	height: 56rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #f1f5f9;
	color: var(--text-2);
	font-size: 28rpx;
}

/* 状态（加载/失败/空） */
.rps-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
	padding: 90rpx 40rpx calc(60rpx + env(safe-area-inset-bottom));
}

.rps-state-icon {
	font-size: 64rpx;
	opacity: 0.85;
}

.rps-state-text {
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
}

.rps-state-sub {
	font-size: 23rpx;
	color: var(--text-3);
	text-align: center;
}

.rps-retry {
	margin-top: 8rpx;
	padding: 16rpx 56rpx;
	border-radius: 999rpx;
	background: var(--brand-grad);
	color: #fff;
	font-size: 26rpx;
	font-weight: 600;
}

/* 列表 */
.rps-list {
	/**
	 * scroll-view 必须有确定高度才会滚：uni 的 scroll-view 外层是 height:100%，
	 * 父级高度是 auto 时整块塌成 0 —— 表现就是弹窗只剩个标题，进度条"看不见"。
	 * 这里给显式高度，超出部分在框内滚动。
	 */
	height: 62vh;
	padding: 8rpx 0 calc(16rpx + env(safe-area-inset-bottom));
	box-sizing: border-box;
}

.rps-item {
	display: flex;
	gap: 20rpx;
	padding: 22rpx 32rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

.rps-item:last-child {
	border-bottom: none;
}

.rps-img {
	flex: none;
	width: 96rpx;
	height: 96rpx;
	border-radius: 16rpx;
	background: #f3f6fb;
}

.rps-img-ph {
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 38rpx;
}

.rps-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.rps-name {
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
}

.rps-spec {
	display: inline-flex;
	align-self: flex-start;
	padding: 2rpx 12rpx;
	border-radius: 8rpx;
	background: #f1f5f9;
	color: var(--text-2);
	font-size: 21rpx;
}

.rps-meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
}

.rps-no {
	font-size: 21rpx;
	color: var(--text-3);
}

.rps-time {
	font-size: 21rpx;
	color: var(--text-3);
}

.rps-foot {
	display: flex;
	align-items: center;
	gap: 14rpx;
	margin-top: 2rpx;
}

.rps-type {
	flex: none;
	font-size: 23rpx;
	color: var(--text-2);
}

.rps-amount {
	flex: 1;
	min-width: 0;
	font-size: 25rpx;
	font-weight: 700;
	color: #e8453c;
	text-align: right;
}

.rps-status {
	flex: none;
	padding: 4rpx 14rpx;
	border-radius: 999rpx;
	font-size: 21rpx;
	font-weight: 600;
}

.rps-status.is-pending {
	color: #d97706;
	background: #fef3e2;
}
.rps-status.is-processing {
	color: #2563eb;
	background: #e8f0ff;
}
.rps-status.is-completed {
	color: #16a34a;
	background: #e6f7ee;
}
.rps-status.is-rejected {
	color: #dc2626;
	background: #fdecee;
}
.rps-status.is-closed {
	color: #64748b;
	background: #eef1f6;
}

/* 发送给店铺：右侧小胶囊，主操作走品牌渐变 */
.rps-send {
	align-self: flex-start;
	margin-top: 10rpx;
	padding: 8rpx 22rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1.4;
}
</style>