<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 顶部 ===== -->
		<view class="top">
			<view class="back" @click="goBack"><text class="back-arrow">‹</text></view>
			<!-- 右上角不再放「⋯」：AI 说明已写在客服卡副标题里，顶栏保持干净 -->
			<text class="top-title">平台客服</text>
		</view>

		<!-- ===== 在线客服卡 ===== -->
		<view class="cs-card">
			<view class="cs-avatar"><text class="cs-avatar-txt">客</text></view>
			<view class="cs-main">
				<view class="cs-line">
					<text class="cs-name">在线客服</text>
					<view class="cs-dot"></view>
				</view>
				<text class="cs-sub">{{ csSub }}</text>
			</view>
			<view class="cs-btn" :class="{ 'is-off': !merchantId }" @click="openChat()">
				<text class="cs-btn-txt">{{ csLoading ? '连接中' : (merchantId ? '立即咨询' : '暂不可用') }}</text>
			</view>
		</view>

		<view class="body">
			<!-- ===== 自助服务 ===== -->
			<view class="card">
				<text class="card-title">自助服务</text>
				<view class="grid">
					<view
						v-for="s in serviceList"
						:key="s.label"
						class="cell"
						:class="{ 'is-off': !s.url }"
						@click="openService(s)"
					>
						<view class="cell-icon" :style="{ background: s.bg }">
							<text class="cell-emoji">{{ s.icon }}</text>
							<!-- 不可用的项别只靠变淡：用户看不出「为什么点不动」，直接标出来 -->
							<text v-if="!s.url" class="cell-badge">未开通</text>
						</view>
						<text class="cell-label">{{ s.label }}</text>
					</view>
				</view>
			</view>

			<!-- ===== 猜你想问 ===== -->
			<view class="card">
				<view class="card-head">
					<text class="card-title">猜你想问</text>
					<text class="card-more" @click="openChat()">更多 ›</text>
				</view>
				<view v-for="q in QUESTIONS" :key="q.q" class="qa" @click="ask(q)">
					<text class="qa-tag">{{ q.tag }}</text>
					<text class="qa-text ellipsis">{{ q.q }}</text>
					<text v-if="q.hot" class="qa-hot">🔥 {{ q.hot }}</text>
					<text class="qa-arrow">›</text>
				</view>
			</view>

			<!-- ===== 客服热线 / 意见反馈 ===== -->
			<view class="card rows">
				<view class="row" @click="callHotline">
					<view class="row-ic row-ic-red"><text class="row-emoji">📞</text></view>
					<text class="row-label">客服热线</text>
					<text class="row-value">{{ hotlineOn ? hotline : '暂未开通' }}</text>
					<text class="row-arrow">›</text>
				</view>
				<view class="row" @click="goFeedback">
					<view class="row-ic row-ic-blue"><text class="row-emoji">📝</text></view>
					<text class="row-label">意见反馈</text>
					<text class="row-value">历史反馈可查</text>
					<text class="row-arrow">›</text>
				</view>
			</view>

			<text class="foot">{{ authed ? '聊天记录保存在你的账号，可随时回看' : '登录后聊天记录会保存在你的账号，随时可回看' }}</text>
		</view>

		<RefundProgressSheet
			:visible="sheetVisible"
			@update:visible="sheetVisible = $event"
		/>
	</view>
</template>

<script>
import { getMerchants, getAiStatus } from '@/api/request'
import RefundProgressSheet from '@/components/refund-progress-sheet.vue'

/** 平台客服商家的昵称（与库里 seed 的 merchant 账号一致）。
 * 「立即咨询」固定进入它的会话 —— 真客服登录该账号即可双向回复。 */
const CS_NICKNAME = '平台客服'

/**
 * 自助服务入口：每一项要么跳真实存在的页面，要么明确标成不可用。
 * ⚠ 后端**没有**发票、FAQ 配置，所以这几项不假装可用。
 *
 * 底色说明：8 个色块统一成**同明度、色相均匀**的一套浅色，
 * 免得两行深浅不一、看着一块灰一块亮（原来的第二行明显比第一行淡）。
 */
const SERVICES = [
	{ label: '退款/售后', icon: '🔄', bg: '#e8f0ff', url: '/pages/after-sale/index' },
	{ label: '物流查询', icon: '🚚', bg: '#fff0e0', url: '/pages/order/index?tab=toship' },
	{ label: '修改地址', icon: '📍', bg: '#ffe9ef', url: '/pages/address/index' },
	// 唯一不可用项：中性灰底，和其它彩色块一眼区分开
	{ label: '发票服务', icon: '🧾', bg: '#eef1f6', url: '' },
	{ label: '账号问题', icon: '🔐', bg: '#efeaff', url: '/pages/settings/index' },
	{ label: '支付问题', icon: '💳', bg: '#e4f5f9', url: '/pages/order/index?tab=unpaid' },
	{ label: '优惠券', icon: '🎫', bg: '#fff4dd', url: '/pages/coupon/index' },
]

/** 常见问题：点一下带着问题进聊天页（不自动发送，填进输入框由买家自己确认） */
const QUESTIONS = [
	{ tag: 'Q1', q: '怎么申请退款 / 退货退款？', hot: '常见' },
	{ tag: 'Q2', q: '订单什么时候发货？' },
	{ tag: 'Q3', q: '怎么修改收货地址？' },
	{ tag: 'Q4', q: '优惠券为什么不能叠加使用？' },
]

export default {
	components: { RefundProgressSheet },
	data() {
		return {
			merchantId: 0,
			merchantName: '',
			/** 客服账号是否还在解析中：解析完仍没有，就该说「暂不可用」而不是永远「连接中」 */
			csLoading: true,
			/** 是否登录：底部那行提示要说对（已登录还写「登录后」就自相矛盾了） */
			authed: false,
			/** 客服热线：平台对外客服号码 */
			hotlineOn: true,
			hotline: '15888283664',
			/** 退款/售后入口打开的售后商品底部弹窗显隐 */
			sheetVisible: false,
			SERVICES,
			QUESTIONS,
		}
	},
	computed: {
		serviceList() {
			return SERVICES
		},
		csSub() {
			// 平台客服会话已接 AI 自动应答：文案如实说明"AI 秒回 + 可转人工"，
			// 别写成"真人客服在线"——用户有权知道对面是谁
			if (this.merchantName) return `${this.merchantName} · AI 秒回，可转人工`
			// 解析完还是没有客服账号：如实说不可用，别用「接入中」骗用户一直等
			return this.csLoading ? '正在为你接入客服…' : '客服暂不可用，可拨打服务热线'
		},
	},
	methods: {
		/** 平台客服就是会话对象：优先问后端 AI 状态拿 csMerchantId，
		 * 拿不到再退回「按昵称在商家列表里找」的老办法。
		 * 只靠商家列表的话，一旦库里没 seed 平台客服账号，
		 * merchantId 永远是 0 —— 按钮卡在「连接中」、点了只弹「客服接入中，请稍候」。 */
		async load() {
			this.csLoading = true
			if (!uni.getStorageSync('token')) {
				this.csLoading = false
				return
			}
			try {
				const st = await getAiStatus()
				const id = Number((st && st.csMerchantId) || 0)
				if (id > 0) {
					this.merchantId = id
					this.merchantName = CS_NICKNAME
					this.csLoading = false
					return
				}
			} catch (e) {
				/* 状态接口挂了，走下面的兜底 */
			}
			try {
				const list = await getMerchants()
				const cs = (Array.isArray(list) ? list : []).find((m) => m.name === CS_NICKNAME)
				if (cs && cs.merchantId) {
					this.merchantId = Number(cs.merchantId)
					this.merchantName = CS_NICKNAME
				} else {
					this.merchantId = 0
				}
			} catch (e) {
				this.merchantId = 0
			} finally {
				this.csLoading = false
			}
		},
		openService(s) {
			// 退款/售后 改为底部弹窗展示售后卡片，不再跳订单页/申请页
			if (s.label === '退款/售后') {
				this.openRefundProgress()
				return
			}
			if (!s.url) {
				uni.showToast({ title: '该功能暂未开放', icon: 'none' })
				return
			}
			if (s.url.indexOf('/pages/order/index') === 0) {
				// 订单页是 tabBar 页，必须 reLaunch（项目既有约定）
				uni.reLaunch({ url: s.url, fail: () => uni.showToast({ title: '打开失败', icon: 'none' }) })
				return
			}
			uni.navigateTo({ url: s.url, fail: () => uni.showToast({ title: '打开失败', icon: 'none' }) })
		},
		openRefundProgress() {
			if (!uni.getStorageSync('token')) {
				uni.navigateTo({ url: '/pages/login/index' })
				return
			}
			this.sheetVisible = true
		},
		/** 进聊天页；带 q 时把问题预填进输入框 */
		openChat(q) {
			if (!uni.getStorageSync('token')) {
				uni.navigateTo({ url: '/pages/login/index' })
				return
			}
			if (!this.merchantId) {
				uni.showToast({
					title: this.csLoading ? '客服接入中，请稍候' : '客服暂不可用，可拨打服务热线',
					icon: 'none',
				})
				return
			}
			let url = `/pages/service/index?merchantId=${this.merchantId}&name=${encodeURIComponent(this.merchantName || '')}`
			if (q) url += '&q=' + encodeURIComponent(q)
			uni.navigateTo({ url, fail: () => uni.showToast({ title: '打开会话失败', icon: 'none' }) })
		},
		ask(q) {
			this.openChat(q.q)
		},
		callHotline() {
			uni.makePhoneCall({
				phoneNumber: this.hotline,
				fail: () => {},
			})
		},
		goFeedback() {
			if (!uni.getStorageSync('token')) {
				uni.navigateTo({ url: '/pages/login/index' })
				return
			}
			uni.navigateTo({ url: '/pages/feedback/index' })
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/index/index' })
		},
	},
	onShow() {
		this.authed = !!uni.getStorageSync('token')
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

/* ===== 顶部 ===== */
.top {
	position: relative;
	z-index: 1;
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: calc(16rpx + var(--nav-top)) 28rpx 16rpx;
	/* UI 图顶栏是白底黑字：紫色渐变只留给下面的「在线客服」卡 */
	background: var(--bg-page);
}

.back {
	width: 56rpx;
	height: 56rpx;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
}

.back-arrow {
	font-size: 40rpx;
	line-height: 1;
	color: var(--text-1);
	transform: translateY(-4rpx);
}

.top-title {
	/* 绝对居中：左侧有返回键，右侧（小程序）还有胶囊让位，flex 居中会偏 */
	position: absolute;
	left: 50%;
	top: 50%;
	transform: translate(-50%, -50%);
	font-size: 32rpx;
	font-weight: 800;
	color: var(--text-1);
	white-space: nowrap;
}

/* ===== 客服卡 ===== */
.cs-card {
	display: flex;
	align-items: center;
	gap: 20rpx;
	margin: 12rpx 24rpx 0;
	padding: 28rpx 26rpx;
	border-radius: var(--radius-lg);
	/* UI 图取色：左蓝 → 右紫，并带一点左上高光 */
	background: radial-gradient(320rpx 200rpx at 12% 0%, rgba(255, 255, 255, 0.22), transparent 62%),
		linear-gradient(100deg, #4a6ff5 0%, #6f5cf7 58%, #8b5cf6 100%);
	box-shadow: 0 14rpx 30rpx rgba(74, 111, 245, 0.28);
	position: relative;
	z-index: 2;
}

.cs-avatar {
	flex: none;
	width: 88rpx;
	height: 88rpx;
	border-radius: 22rpx;
	background: #fff;
	display: flex;
	align-items: center;
	justify-content: center;
}

.cs-avatar-txt {
	font-size: 36rpx;
	font-weight: 800;
	color: #4a6ff5;
}

.cs-main {
	flex: 1;
	min-width: 0;
}

.cs-line {
	display: flex;
	align-items: center;
	gap: 10rpx;
}

.cs-name {
	font-size: 30rpx;
	font-weight: 800;
	color: #fff;
}

.cs-dot {
	width: 12rpx;
	height: 12rpx;
	border-radius: 50%;
	background: #4ade80;
}

.cs-sub {
	display: block;
	margin-top: 8rpx;
	font-size: 21rpx;
	color: rgba(255, 255, 255, 0.82);
}

.cs-btn {
	flex: none;
	padding: 18rpx 32rpx;
	border-radius: 999rpx;
	background: #fff;
	box-shadow: 0 8rpx 18rpx rgba(30, 45, 120, 0.16);
}

.cs-btn.is-off {
	opacity: 0.6;
}

.cs-btn-txt {
	font-size: 26rpx;
	font-weight: 700;
	color: #4a6ff5;
}

/* ===== 卡片 ===== */
.body {
	padding: 22rpx 24rpx 0;
}

.card {
	margin-bottom: 22rpx;
	padding: 28rpx 24rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.card-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.card-title {
	font-size: 29rpx;
	font-weight: 800;
	color: var(--text-1);
}

.card-more {
	font-size: 23rpx;
	color: var(--text-3);
}

/* ===== 自助服务宫格 ===== */
.grid {
	display: flex;
	flex-wrap: wrap;
	margin-top: 12rpx;
}

.cell {
	width: 25%;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12rpx;
	padding: 20rpx 0;
}

.cell.is-off {
	/* 有「未开通」角标说明原因，就不用压到几乎看不见了 */
	opacity: 0.62;
}

.cell-icon {
	position: relative;
	width: 76rpx;
	height: 76rpx;
	border-radius: 24rpx;
	display: flex;
	align-items: center;
	justify-content: center;
}

/* 「未开通」角标：绝对定位压在图标右上角，不参与布局 ——
 * 否则这一格会被撑高，flex 换行后整行基线就不齐了。
 * ⚠ 别往外飘太多（原来 -14rpx 悬在图标外面看着像贴歪了），贴着角就行。
 */
.cell-badge {
	position: absolute;
	right: -4rpx;
	top: -4rpx;
	padding: 2rpx 8rpx;
	border-radius: 999rpx;
	background: #f04438;
	color: #fff;
	font-size: 15rpx;
	line-height: 1.5;
	white-space: nowrap;
}

.cell-emoji {
	font-size: 34rpx;
	line-height: 1;
}

.cell-label {
	font-size: 23rpx;
	color: var(--text-2);
}

/* ===== 猜你想问 ===== */
.qa {
	display: flex;
	align-items: center;
	gap: 14rpx;
	padding: 26rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.qa:last-child {
	border-bottom: none;
	padding-bottom: 0;
}

.qa-tag {
	flex: none;
	padding: 2rpx 12rpx;
	border-radius: 6rpx;
	background: #eef2ff;
	color: var(--brand-1);
	font-size: 20rpx;
	font-weight: 700;
}

.qa-text {
	flex: 1;
	min-width: 0;
	font-size: 26rpx;
	color: var(--text-1);
}

.qa-hot {
	flex: none;
	padding: 4rpx 12rpx;
	border-radius: 999rpx;
	background: #ffeeed;
	font-size: 19rpx;
	font-weight: 600;
	color: #e8453c;
}

.qa-arrow {
	flex: none;
	font-size: 30rpx;
	color: var(--text-3);
	line-height: 1;
}

/* ===== 行（热线 / 反馈） ===== */
.rows {
	padding-top: 8rpx;
	padding-bottom: 8rpx;
}

.row {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 26rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.row:last-child {
	border-bottom: none;
}

.row-ic {
	width: 60rpx;
	height: 60rpx;
	border-radius: 18rpx;
	display: flex;
	align-items: center;
	justify-content: center;
}

.row-ic-red {
	background: #fdecee;
}

.row-ic-blue {
	background: #e9f0ff;
}

.row-emoji {
	font-size: 28rpx;
}

.row-label {
	flex: 1;
	min-width: 0;
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
}

.row-value {
	flex: none;
	font-size: 23rpx;
	color: var(--text-3);
}

.row-arrow {
	flex: none;
	font-size: 30rpx;
	color: var(--text-3);
	line-height: 1;
}

/* ===== 底部 ===== */
.foot {
	display: block;
	margin-top: 34rpx;
	text-align: center;
	font-size: 21rpx;
	color: var(--text-3);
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
.top {
	padding-right: 100px;
}
</style>
