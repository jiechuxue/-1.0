<template>
	<view v-if="visible" class="cashier-mask" @click="closeSheet">
		<view class="cashier" @click.stop>
			<view class="cashier-head cashier-head-simple">
				<text class="cashier-title">{{ title }}</text>
				<view class="cashier-close" @click="closeSheet">✕</view>
			</view>

			<view class="cashier-box">
				<text class="cashier-label">应付金额</text>
				<view class="cashier-amount tnum">
					<text class="cashier-symbol">￥</text>
					<text>{{ amountText }}</text>
				</view>

				<view class="cashier-methods">
					<view
						class="cashier-method"
						:class="{ 'is-active': payment === 'alipay' }"
						@click="payment = 'alipay'"
					>
						<text class="cm-icon cm-alipay">支</text>
						<text class="cm-name">支付宝支付</text>
						<text v-if="payment === 'alipay'" class="cm-check">✓</text>
					</view>
					<view
						class="cashier-method"
						:class="{ 'is-active': payment === 'wechat' }"
						@click="payment = 'wechat'"
					>
						<text class="cm-icon cm-wechat">微</text>
						<text class="cm-name">微信支付</text>
						<text v-if="payment === 'wechat'" class="cm-check">✓</text>
					</view>
					<view
						class="cashier-method"
						:class="{ 'is-active': payment === 'member' }"
						@click="payment = 'member'"
					>
						<text class="cm-icon cm-member">会</text>
						<text class="cm-name">会员支付</text>
						<text v-if="payment === 'member'" class="cm-check">✓</text>
					</view>
				</view>
			</view>

			<view class="cashier-confirm" :class="{ 'is-loading': paying }" @click="confirmPay">
				<text>{{ paying ? '支付中...' : '确认支付' }}</text>
			</view>
		</view>
	</view>
</template>

<script>
/**
 * 收银台（假支付）弹层：底部弹出「应付金额 + 支付方式 + 确认支付」。
 * 结算页、订单列表/详情的「去支付」共用这一份，避免三处各画一个弹层。
 *
 * 职责：只负责选支付方式 + 模拟支付延迟，真正的状态推进
 * （updateOrder → 待发货、跳详情、刷新列表）由父组件在 `paid` 回调里做。
 */
export default {
	name: 'CashierSheet',
	props: {
		visible: { type: Boolean, default: false },
		/** 应付金额（元） */
		amount: { type: Number, default: 0 },
		/** 要支付的订单 id，原样带回给父组件的 paid 事件 */
		orderId: { type: [Number, String], default: null },
		title: { type: String, default: '收银台' },
	},
	emits: ['close', 'paid'],
	data() {
		return {
			payment: 'wechat',
			paying: false,
		}
	},
	watch: {
		// 每次打开都回到默认：已选错的支付方式或上次「支付中」残留不该带到下一次
		visible(v) {
			if (v) {
				this.payment = 'wechat'
				this.paying = false
			}
		},
	},
	computed: {
		amountText() {
			const n = Number(this.amount)
			return (Number.isFinite(n) ? n : 0).toFixed(2)
		},
	},
	methods: {
		closeSheet() {
			if (this.paying) return
			this.$emit('close')
		},
		// 假支付：模拟回调延迟，确认成功后再把结果交还父组件去推进订单
		confirmPay() {
			if (this.paying) return
			this.paying = true
			setTimeout(() => {
				this.paying = false
				this.$emit('paid', { orderId: this.orderId, paymentMethod: this.payment })
			}, 1200)
		},
	},
}
</script>

<style lang="scss" scoped>
.cashier-mask {
	position: fixed;
	left: 0;
	top: 0;
	right: 0;
	bottom: 0;
	z-index: 999;
	background: rgba(15, 23, 42, 0.5);
	display: flex;
	align-items: flex-end;
}

.cashier {
	width: 100%;
	border-radius: 28rpx 28rpx 0 0;
	background: var(--bg-page);
	overflow: hidden;
	padding-bottom: env(safe-area-inset-bottom);
}

.cashier-head {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	height: 88rpx;
}

.cashier-title {
	font-size: 32rpx;
	font-weight: 800;
	color: var(--text-1);
}

.cashier-close {
	position: absolute;
	right: 20rpx;
	top: 50%;
	transform: translateY(-50%);
	width: 56rpx;
	height: 56rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	color: var(--text-3);
	font-size: 32rpx;
}

.cashier-box {
	padding: 24rpx 40rpx 28rpx;
}

.cashier-label {
	display: block;
	text-align: center;
	font-size: 24rpx;
	color: var(--text-2);
}

.cashier-amount {
	display: flex;
	align-items: baseline;
	justify-content: center;
	gap: 6rpx;
	margin-top: 10rpx;
	font-size: 64rpx;
	font-weight: 800;
	color: var(--text-1);
}

.cashier-symbol {
	font-size: 36rpx;
	font-weight: 700;
}

.cashier-methods {
	display: flex;
	flex-direction: column;
	gap: 16rpx;
	margin-top: 28rpx;
}

.cashier-method {
	display: flex;
	align-items: center;
	gap: 18rpx;
	padding: 22rpx 24rpx;
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-md);
	transition: border-color 0.2s, background 0.2s;
}

.cashier-method.is-active {
	border-color: var(--brand);
	background: var(--brand-weak);
}

.cm-icon {
	flex: none;
	width: 52rpx;
	height: 52rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 14rpx;
	color: #fff;
	font-size: 28rpx;
	font-weight: 700;
}

.cm-alipay {
	background: linear-gradient(135deg, #3d8dff, #1677ff);
}

.cm-wechat {
	background: linear-gradient(135deg, #07c160, #06ad56);
}

.cm-member {
	background: linear-gradient(135deg, #f59e0b, #d97706);
}

.cm-name {
	flex: 1;
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
}

.cm-check {
	flex: none;
	font-size: 30rpx;
	color: var(--brand);
}

/* ⚠ 不用固定 height 撑按钮：H5 上 fixed height + flex 居中的 <text>
   行框比字形高，中文上缘高、下缘深，底部字会被裁掉（「确认支付」下面一截没了）。
   改用内边距 + line-height:1 让按钮按内容天然撑高，字形永远装得下。 */
.cashier-confirm {
	margin: 8rpx 24rpx 20rpx;
	padding: 27rpx 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand), var(--brand-hover));
	color: #fff;
	font-size: 30rpx;
	font-weight: 700;
	line-height: 1;
	box-shadow: 0 6rpx 18rpx rgba(22, 119, 255, 0.3);
	transition: opacity 0.2s;
}

.cashier-confirm.is-loading {
	opacity: 0.65;
}
</style>