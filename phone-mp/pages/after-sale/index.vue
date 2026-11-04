<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶栏 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">申请售后</text>
			<view class="tb-btn is-ghost"></view>
		</view>

		<view v-if="loading" class="tip">加载中…</view>

		<view v-else-if="!order" class="empty app-card">
			<text class="empty-icon">🗂️</text>
			<text class="empty-text">订单不存在或不可申请售后</text>
			<view class="empty-btn" @click="goBack">返回</view>
		</view>

		<block v-else>
			<view class="body">
				<!-- 商品 -->
				<view class="app-card goods-card">
					<view class="goods-row">
						<view class="goods-thumb">
							<image v-if="productImage" class="goods-pic" :src="productImage" mode="aspectFill" />
							<text v-else class="goods-ph">🛍️</text>
						</view>
						<view class="goods-meta">
							<text class="goods-name ellipsis-2">{{ order.productName }}</text>
							<text v-if="order.specName" class="goods-spec">规格：{{ order.specName }}</text>
							<text class="goods-price tnum">￥{{ yuan(order.price) }}</text>
						</view>
					</view>
				</view>

				<!-- 售后类型 -->
				<view class="app-card">
					<view class="card-title">售后类型</view>
					<view class="type-list">
						<view
							v-for="t in TYPES"
							:key="t.value"
							class="type-opt"
							:class="{ 'is-active': form.type === t.value }"
							@click="form.type = t.value"
						>
							<view class="type-head">
								<text class="type-name">{{ t.label }}</text>
								<text v-if="form.type === t.value" class="type-tick">✓</text>
							</view>
							<text class="type-desc">{{ t.desc }}</text>
						</view>
					</view>
				</view>

				<!-- 售后原因 -->
				<view class="app-card">
					<view class="card-title">售后原因</view>
					<view class="reason-list">
						<view
							v-for="r in REASONS"
							:key="r"
							class="reason-tag"
							:class="{ 'is-active': form.reason === r }"
							@click="form.reason = r"
						>{{ r }}</view>
					</view>
				</view>

				<!-- 退款金额 -->
				<view class="app-card amount-card">
					<view class="amount-head">
						<text class="card-title is-inline">退款金额</text>
						<view class="amount-right">
							<text class="amount-max">最多 ￥{{ yuan(order.totalAmount) }}，含运费 ￥{{ yuan(shipping) }}</text>
							<text class="amount-back">{{ refundBackText }}</text>
						</view>
					</view>
					<text class="amount-value tnum">￥{{ yuan(order.totalAmount) }}</text>
				</view>

				<!-- 补充说明 -->
				<view class="app-card">
					<view class="card-title">退款原因补充</view>
					<textarea
						class="detail-input"
						:value="form.detail"
						placeholder="补充说明有助于商家更快处理（选填）"
						placeholder-class="ph"
						maxlength="200"
						auto-height
						@input="form.detail = $event.detail.value"
					/>
					<text class="counter tnum">{{ form.detail.length }} / 200</text>
				</view>

				<!-- 上传凭证 -->
				<view class="app-card">
					<view class="card-title-row">
						<text class="card-title is-inline">上传凭证</text>
						<text class="card-hint">选填，最多 {{ MAX_IMAGES }} 张</text>
					</view>
					<view class="proof-list">
						<view v-for="(img, i) in form.images" :key="img" class="proof-item">
							<image class="proof-pic" :src="img" mode="aspectFill" @click="preview(i)" />
							<view class="proof-del" @click.stop="removeImage(i)">✕</view>
						</view>
						<view v-if="form.images.length < MAX_IMAGES" class="proof-add" @click="chooseImage">
							<text class="proof-plus">＋</text>
							<text class="proof-txt">{{ uploading ? '上传中…' : '上传图片' }}</text>
						</view>
					</view>
				</view>

				<view class="bottom-space"></view>
			</view>

			<!-- 底部提交 -->
			<view class="submitbar">
				<view class="submit-btn" :class="{ 'is-off': !canSubmit }" @click="submit">
					{{ submitting ? '提交中…' : '提交申请' }}
				</view>
				<text class="submit-hint">客服将在 24 小时内处理</text>
			</view>
		</block>
	</view>
</template>

<script>
import { getOrderDetail, getProductDetail, applyAfterSale, fullImage, uploadImage } from '@/api/request'

/** 售后类型：与后端 AFTER_SALE_TYPES 白名单一致，乱传会被 400 挡下 */
const TYPES = [
	{ value: 'refund', label: '仅退款', desc: '未收到货或与商家协商' },
	{ value: 'return', label: '退货退款', desc: '已收到货，需要退还商品' },
	{ value: 'exchange', label: '换货', desc: '规格或颜色不合适，申请换货' },
]

/** 常见原因：后端 reason 是自由字符串（≤50），这些只是快捷选项，不是枚举 */
const REASONS = ['七天无理由退货', '质量问题', '描述不符', '少件/漏发', '发货太慢', '包装破损']

const MAX_IMAGES = 3

export default {
	data() {
		return {
			id: '',
			loading: true,
			order: null,
			productImage: '',
			uploading: false,
			submitting: false,
			TYPES,
			REASONS,
			MAX_IMAGES,
			form: { type: 'refund', reason: '', detail: '', images: [] },
		}
	},
	computed: {
		/** 运费 = 实付 - 商品金额（项目运费恒 0，这里如实算，不写死） */
		shipping() {
			const total = Number(this.order && this.order.totalAmount)
			const goods = Number(this.order && this.order.price) * Number(this.order && this.order.quantity)
			const diff = total - goods
			return Math.max(0, Number.isFinite(diff) ? diff : 0)
		},
		/** 退款原路返回哪个渠道：按订单真实支付方式说，没记录就不承诺 */
		refundBackText() {
			const m = this.order && this.order.paymentMethod
			const map = { wechat: '退款将原路返回微信支付', alipay: '退款将原路返回支付宝', member: '退款将原路返回会员账户', card: '退款将原路返回银行卡' }
			return map[m] || '退款将按原支付方式退回'
		},
		canSubmit() {
			return !!this.form.reason && !this.submitting && !this.uploading
		},
	},
	methods: {
		yuan(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/order/index' })
		},
		preview(i) {
			uni.previewImage({ urls: this.form.images, current: this.form.images[i] })
		},
		removeImage(i) {
			this.form.images = this.form.images.filter((_, k) => k !== i)
		},
		/** 选图 → 立即上传拿到 url（提交时只传 url 列表） */
		chooseImage() {
			if (this.uploading) return
			uni.chooseImage({
				count: MAX_IMAGES - this.form.images.length,
				sizeType: ['compressed'],
				success: async (res) => {
					const files = res.tempFilePaths || []
					if (!files.length) return
					this.uploading = true
					uni.showLoading({ title: '上传中…' })
					try {
						for (const f of files) {
							const data = await uploadImage(f)
							const url = data && (data.url || data.path)
							if (url) this.form.images.push(fullImage(url))
						}
					} catch (e) {
						uni.showToast({ title: (e && e.message) || '上传失败', icon: 'none' })
					} finally {
						uni.hideLoading()
						this.uploading = false
					}
				},
			})
		},

		async load() {
			this.loading = true
			try {
				const data = await getOrderDetail(this.id)
				this.order = data || null
			} catch (e) {
				this.order = null
			} finally {
				this.loading = false
			}
			if (this.order && this.order.productId) {
				try {
					const p = await getProductDetail(this.order.productId)
					this.productImage = fullImage(p && p.image) || ''
				} catch (e) {
					/* 拿不到就用图标兜底 */
				}
			}
		},

		async submit() {
			if (!this.canSubmit) {
				if (!this.form.reason) uni.showToast({ title: '请选择售后原因', icon: 'none' })
				return
			}
			this.submitting = true
			try {
				await applyAfterSale(this.order.id, {
					reason: this.form.reason,
					detail: this.form.detail.trim() || undefined,
					type: this.form.type,
					images: this.form.images.length ? this.form.images : undefined,
				})
				uni.showToast({ title: '已提交，商家会尽快处理', icon: 'none' })
				setTimeout(() => uni.reLaunch({ url: '/pages/order/index' }), 800)
			} catch (e) {
				/* request() 已统一弹错 */
			} finally {
				this.submitting = false
			}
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
	padding-bottom: calc(180rpx + env(safe-area-inset-bottom));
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

.tb-btn.is-ghost {
	visibility: hidden;
}

.tb-title {
	flex: 1;
	min-width: 0;
	text-align: center;
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
}

/* ===== 内容 ===== */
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

.app-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	padding: 24rpx 26rpx;
	box-shadow: var(--shadow-card);
}

.card-title {
	font-size: 28rpx;
	font-weight: 700;
	color: var(--text-1);
	margin-bottom: 18rpx;
}

.card-title.is-inline {
	margin-bottom: 0;
}

.card-title-row {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	margin-bottom: 18rpx;
}

.card-hint {
	font-size: 22rpx;
	color: var(--text-3);
}

/* 商品 */
.goods-row {
	display: flex;
	gap: 20rpx;
}

.goods-thumb {
	flex: none;
	width: 132rpx;
	height: 132rpx;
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

.goods-price {
	margin-top: auto;
	font-size: 30rpx;
	font-weight: 800;
	color: var(--price);
}

/* 售后类型 */
.type-list {
	display: flex;
	flex-wrap: wrap;
	gap: 18rpx;
}

.type-opt {
	/* 两列：flex-basis 的 calc 在 uni 的 H5 下不稳，直接用 width 更可靠 */
	width: calc(50% - 9rpx);
	box-sizing: border-box;
	padding: 20rpx 20rpx 18rpx;
	border: 2rpx solid var(--border-soft);
	border-radius: var(--radius-md);
	display: flex;
	flex-direction: column;
	gap: 8rpx;
	transition: border-color 0.2s, background 0.2s;
}

.type-opt.is-active {
	border-color: var(--brand-1);
	background: rgba(74, 111, 245, 0.06);
}

.type-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10rpx;
}

.type-name {
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
}

.type-tick {
	font-size: 26rpx;
	font-weight: 800;
	color: var(--brand-1);
}

.type-desc {
	font-size: 21rpx;
	line-height: 1.45;
	color: var(--text-3);
}

/* 原因标签 */
.reason-list {
	display: flex;
	flex-wrap: wrap;
	gap: 16rpx;
}

.reason-tag {
	padding: 12rpx 26rpx;
	border-radius: 999rpx;
	border: 1.5rpx solid var(--border);
	background: var(--bg-page);
	font-size: 25rpx;
	color: var(--text-2);
	transition: all 0.2s;
}

.reason-tag.is-active {
	border-color: var(--brand-1);
	background: rgba(74, 111, 245, 0.08);
	color: var(--brand-1);
	font-weight: 600;
}

/* 退款金额 */
.amount-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 16rpx;
}

.amount-right {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 6rpx;
}

.amount-max {
	font-size: 21rpx;
	color: var(--text-3);
	text-align: right;
}

.amount-back {
	font-size: 21rpx;
	color: var(--text-3);
	text-align: right;
}

.amount-value {
	display: block;
	margin-top: 14rpx;
	font-size: 44rpx;
	font-weight: 800;
	color: var(--price);
}

/* 补充说明 */
.detail-input {
	width: 100%;
	box-sizing: border-box;
	min-height: 120rpx;
	padding: 18rpx 20rpx;
	border-radius: var(--radius-md);
	background: var(--bg-page);
	font-size: 26rpx;
	line-height: 1.6;
	color: var(--text-1);
}

.ph {
	color: var(--text-3);
}

.counter {
	display: block;
	margin-top: 10rpx;
	text-align: right;
	font-size: 21rpx;
	color: var(--text-3);
}

/* 凭证 */
.proof-list {
	display: flex;
	flex-wrap: wrap;
	gap: 18rpx;
}

.proof-item {
	position: relative;
	width: 150rpx;
	height: 150rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: var(--bg-page);
}

.proof-pic {
	width: 100%;
	height: 100%;
}

.proof-del {
	position: absolute;
	top: 0;
	right: 0;
	width: 40rpx;
	height: 40rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 0 0 0 16rpx;
	background: rgba(15, 23, 42, 0.6);
	color: #fff;
	font-size: 22rpx;
}

.proof-add {
	width: 150rpx;
	height: 150rpx;
	border-radius: var(--radius-md);
	border: 2rpx dashed #cfd7e3;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 6rpx;
}

.proof-plus {
	font-size: 44rpx;
	line-height: 1;
	color: var(--text-3);
}

.proof-txt {
	font-size: 21rpx;
	color: var(--text-3);
}

.bottom-space {
	height: 20rpx;
}

/* ===== 底部提交 ===== */
.submitbar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 30;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10rpx;
	padding: 16rpx 32rpx calc(16rpx + env(safe-area-inset-bottom));
	background: rgba(255, 255, 255, 0.97);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-top: 1rpx solid var(--border-soft);
}

.submit-btn {
	width: 100%;
	height: 88rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 30rpx;
	font-weight: 700;
	box-shadow: 0 10rpx 24rpx rgba(106, 90, 238, 0.28);
}

.submit-btn.is-off {
	opacity: 0.5;
	box-shadow: none;
}

.submit-hint {
	font-size: 21rpx;
	color: var(--text-3);
}

/* ===== 空态 ===== */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 16rpx;
	padding: 120rpx 40rpx;
	margin: 20rpx 24rpx 0;
}

.empty-icon {
	font-size: 80rpx;
	opacity: 0.9;
}

.empty-text {
	font-size: 28rpx;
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
}
</style>
