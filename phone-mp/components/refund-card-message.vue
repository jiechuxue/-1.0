<template>
	<view class="rcm">
		<!-- 状态条：琥珀底，双方第一眼先看「这笔售后现在谁该行动」 -->
		<view class="rcm-head">
			<view class="rcm-head-badge">
				<text class="rcm-head-badge-txt">{{ isApply ? '申' : '退' }}</text>
			</view>
			<text class="rcm-head-title">{{ isApply ? '售后申请' : '退款申请' }}</text>
			<text v-if="statusLabel" class="rcm-head-status" :class="statusClass">{{ statusLabel }}</text>
		</view>

		<!-- 商品行 -->
		<view class="rcm-goods">
			<image v-if="d.image" class="rcm-img" :src="fullImage(d.image)" mode="aspectFill" />
			<view v-else class="rcm-img rcm-img-ph">
				<text class="rcm-img-ph-txt">商</text>
			</view>
			<view class="rcm-goods-main">
				<text class="rcm-name">{{ d.productName || '商品信息' }}</text>
				<text v-if="d.specName" class="rcm-spec">{{ d.specName }}</text>
				<view v-if="d.price || d.quantity" class="rcm-price-line">
					<text v-if="d.price" class="rcm-price">￥{{ moneyText(d.price) }}</text>
					<text v-if="d.quantity" class="rcm-qty">× {{ d.quantity }}</text>
				</view>
			</view>
		</view>

		<!-- 明细区 -->
		<view class="rcm-rows">
			<view v-if="d.type" class="rcm-row">
				<text class="rcm-k">{{ d.typeLabel || '退款类型' }}</text>
				<text class="rcm-v">{{ d.type }}</text>
			</view>
			<view v-if="d.reason" class="rcm-row">
				<text class="rcm-k">{{ d.reasonLabel || '退款原因' }}</text>
				<text class="rcm-v">{{ d.reason }}</text>
			</view>
			<view v-if="d.orderNo" class="rcm-row">
				<text class="rcm-k">订单编号</text>
				<text class="rcm-v tnum">{{ d.orderNo }}</text>
			</view>
			<view v-if="d.afterSaleNo" class="rcm-row">
				<text class="rcm-k">售后单号</text>
				<text class="rcm-v tnum">{{ d.afterSaleNo }}</text>
			</view>
			<view v-if="d.createdAt" class="rcm-row">
				<text class="rcm-k">申请时间</text>
				<text class="rcm-v tnum">{{ d.createdAt }}</text>
			</view>
		</view>

		<!-- 金额区：虚线隔开，金额是整张卡片的视觉重点。
		     【售后申请】没有金额口径，别硬凑一个「￥--」出来占位置 -->
		<view class="rcm-foot">
			<view v-if="d.hasAmount !== false" class="rcm-amount-wrap">
				<text class="rcm-amount-label">{{ isApply ? '订单金额' : '退款金额（原路退回）' }}</text>
				<text class="rcm-amount tnum">￥{{ moneyText(d.refundAmount || d.price) }}</text>
			</view>
			<view class="rcm-btn" @click.stop="goDetail">查看详情 ›</view>
		</view>
	</view>
</template>

<script>
import { fullImage, getOrderList } from '@/api/request'

/** 状态中文 → 配色 class（与 refund-progress-sheet 的状态色一致） */
const STATUS_CLASS = {
	待处理: 'is-pending',
	处理中: 'is-processing',
	已完成: 'is-completed',
	已拒绝: 'is-rejected',
	已关闭: 'is-closed',
}

/**
 * 退款详情卡片消息（顾客 → 店铺）。
 *
 * 消息表只有 content 文本字段，没有结构化类型 —— 所以卡片数据来自
 * 对 content 文本的解析（见 parseAfterSaleContent），而不是后端新字段。
 * 「退款进度」弹窗点「发送给店铺」产出的消息，在这里渲染成卡片；
 * 解析不出结构的消息（普通聊天）不受影响。
 */
export default {
	name: 'RefundCardMessage',
	props: {
		data: { type: Object, default: null },
	},
	computed: {
		d() {
			return this.data || {}
		},
		/** 【售后申请】是订单页发的申请消息，标题/角标/金额口径都与退款详情卡不同 */
		isApply() {
			return this.d.kind === 'apply'
		},
		statusLabel() {
			return this.d.status || ''
		},
		statusClass() {
			return STATUS_CLASS[this.d.status] || 'is-pending'
		},
	},
	methods: {
		fullImage,
		/** 入参可能是「￥3999.00」「3999」或空 —— 统一成两位小数；没有数字就给占位符 */
		moneyText(v) {
			const raw = String(v || '')
			const n = Number(raw.replace(/[^\d.]/g, ''))
			if (!raw || !/\d/.test(raw) || !Number.isFinite(n)) return '--'
			return n.toFixed(2)
		},
		goDetail() {
			return this.openByOrder()
		},
		/**
		 * 「查看详情」跳订单详情页。
		 *
		 * 卡片数据是从消息文本里解析出来的，只有新版消息带「订单ID」这行 ——
		 * 老消息（这行是后加的）用订单号回查一次订单拿 orderId；
		 * 连订单都查不到（订单已删）就明确告诉用户，别跳到一个空页面。
		 */
		async openByOrder() {
			const oid = Number(this.d.orderId) || 0
			if (oid > 0) return this.openOrder(oid)

			const no = this.d.orderNo
			if (no) {
				try {
					const res = await getOrderList({ orderNo: no, pageSize: 1 })
					const rows = Array.isArray(res) ? res : (res && res.list) || []
					const id = Number(rows[0] && rows[0].id)
					if (id > 0) return this.openOrder(id)
				} catch (e) {
					/* 查不到就走下面的兜底提示 */
				}
			}
			uni.showToast({ title: '订单信息已失效', icon: 'none' })
		},
		openOrder(id) {
			uni.navigateTo({
				url: `/pages/order/detail?id=${id}`,
				fail: () => uni.showToast({ title: '打开订单失败', icon: 'none' }),
			})
		},
	},
}
</script>

<style lang="scss" scoped>
/* ⚠ 宽度交给气泡（聊天页 .bubble.is-card 的 max-width:80%）拿捏，这里不要写死 580rpx：
 * 固定宽度会解成气泡的 min-content（flex 的 min-width:auto 取的是子元素最小宽度），
 * 让气泡没法缩到 80% 以内 —— 消息行一起被撑宽，外部对话框/容器跟着被顶大。
 * width:100% 让卡片贴着气泡走，窄容器里自动收缩而不是把外层撑破。 */
.rcm {
	box-sizing: border-box;
	width: 100%;
	max-width: 100%;
	background: var(--bg-card);
	border-radius: 16rpx;
	overflow: hidden;
}

/* ===== 状态条 ===== */
.rcm-head {
	display: flex;
	align-items: center;
	gap: 12rpx;
	padding: 14rpx 20rpx;
	background: #fef3e2;
}

.rcm-head-badge {
	flex: none;
	width: 38rpx;
	height: 38rpx;
	border-radius: 50%;
	background: #ef9f27;
	display: flex;
	align-items: center;
	justify-content: center;
}

.rcm-head-badge-txt {
	color: #fff;
	font-size: 21rpx;
	font-weight: 700;
	line-height: 1;
}

.rcm-head-title {
	flex: 1;
	min-width: 0;
	font-size: 25rpx;
	font-weight: 700;
	color: #633806;
}

.rcm-head-status {
	flex: none;
	padding: 2rpx 14rpx;
	border-radius: 999rpx;
	font-size: 19rpx;
	font-weight: 600;
	background: #fac775;
	color: #633806;
}

.rcm-head-status.is-processing {
	color: #2563eb;
	background: #e8f0ff;
}
.rcm-head-status.is-completed {
	color: #16a34a;
	background: #e6f7ee;
}
.rcm-head-status.is-rejected {
	color: #dc2626;
	background: #fdecee;
}
.rcm-head-status.is-closed {
	color: #64748b;
	background: #eef1f6;
}

/* ===== 商品行 ===== */
.rcm-goods {
	display: flex;
	gap: 14rpx;
	padding: 16rpx 20rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

.rcm-img {
	flex: none;
	width: 76rpx;
	height: 76rpx;
	border-radius: 12rpx;
	background: #f3f6fb;
}

.rcm-img-ph {
	display: flex;
	align-items: center;
	justify-content: center;
}

.rcm-img-ph-txt {
	font-size: 28rpx;
	font-weight: 700;
	color: #b6c2d4;
}

.rcm-goods-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4rpx;
}

.rcm-name {
	font-size: 24rpx;
	color: var(--text-1);
	line-height: 1.35;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 1;
	overflow: hidden;
}

.rcm-spec {
	align-self: flex-start;
	padding: 1rpx 10rpx;
	border-radius: 6rpx;
	background: #f1f5f9;
	color: var(--text-2);
	font-size: 18rpx;
}

.rcm-price-line {
	display: flex;
	align-items: baseline;
	gap: 8rpx;
}

.rcm-price {
	font-size: 22rpx;
	font-weight: 600;
	color: var(--text-1);
}

.rcm-qty {
	font-size: 20rpx;
	color: var(--text-3);
}

/* ===== 明细区 ===== */
.rcm-rows {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
	padding: 12rpx 20rpx;
	border-bottom: 1rpx dashed var(--border);
}

.rcm-row {
	display: flex;
	justify-content: space-between;
	gap: 16rpx;
	font-size: 21rpx;
	line-height: 1.4;
}

.rcm-k {
	flex: none;
	color: var(--text-3);
}

.rcm-v {
	flex: 1;
	min-width: 0;
	text-align: right;
	color: var(--text-1);
	word-break: break-all;
}

/* ===== 金额区 ===== */
.rcm-foot {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 14rpx;
	padding: 14rpx 20rpx 16rpx;
}

.rcm-amount-label {
	display: block;
	font-size: 19rpx;
	color: var(--text-3);
}

.rcm-amount {
	display: block;
	margin-top: 2rpx;
	font-size: 32rpx;
	font-weight: 700;
	color: #e8453c;
	line-height: 1.1;
}

.rcm-btn {
	flex: none;
	padding: 10rpx 20rpx;
	border-radius: 999rpx;
	border: 1rpx solid #b5d4f4;
	color: var(--brand-1);
	font-size: 21rpx;
	font-weight: 600;
	line-height: 1.4;
	white-space: nowrap;
}
</style>
