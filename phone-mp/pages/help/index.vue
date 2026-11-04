<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 顶栏 ===== -->
		<view class="top">
			<view class="back" @click="goBack"><text class="back-arrow">‹</text></view>
			<text class="top-title">帮助中心</text>
			<text class="top-act" @click="goSupport">在线客服</text>
		</view>

		<view class="body">
			<!-- ===== 搜索 ===== -->
			<view class="search">
				<text class="search-icon">🔍</text>
				<input
					class="search-input"
					v-model="keyword"
					placeholder="输入您想咨询的问题，如「怎么退款」"
					placeholder-class="ph"
				/>
				<text v-if="keyword" class="search-clear" @click="keyword = ''">✕</text>
			</view>

			<!-- ===== 问题分类 ===== -->
			<view class="card">
				<text class="card-title">问题分类</text>
				<view class="cats">
					<view
						v-for="c in FAQ_CATS"
						:key="c.key"
						class="cat"
						:class="{ 'is-on': cat === c.key }"
						@click="pickCat(c.key)"
					>
						<view class="cat-icon" :style="{ background: c.bg }">
							<text class="cat-emoji">{{ c.icon }}</text>
						</view>
						<text class="cat-label">{{ c.label }}</text>
					</view>
				</view>
			</view>

			<!-- ===== 热门问题 ===== -->
			<view class="card">
				<view class="card-head">
					<text class="card-title">热门问题</text>
					<text class="card-extra">共 {{ list.length }} 条 ›</text>
				</view>

				<view v-if="!list.length" class="empty">
					<text class="empty-icon">🔍</text>
					<text class="empty-text">没找到相关问题，换个说法试试</text>
					<view class="empty-btn" @click="goSupport">直接问客服</view>
				</view>

				<view v-for="(f, i) in list" :key="f.id" class="qa">
					<view class="qa-q" @click="toggle(f.id)">
						<text class="qa-no">{{ 'Q' + (i + 1) }}</text>
						<text class="qa-text">{{ f.q }}</text>
						<text class="qa-arrow" :class="{ 'is-open': openId === f.id }">⌄</text>
					</view>
					<view v-if="openId === f.id" class="qa-a">
						<text class="qa-a-text">{{ f.a }}</text>
						<view v-if="f.action" class="qa-act" @click="openAction(f.action)">
							<text class="qa-act-text">{{ f.action.label }} ›</text>
						</view>
					</view>
				</view>
			</view>

			<!-- ===== 没找到答案 ===== -->
			<view class="ask-card">
				<view class="ask-icon"><text class="ask-emoji">💬</text></view>
				<view class="ask-main">
					<text class="ask-title">没找到想要的答案？</text>
					<text class="ask-sub">{{ askSub }}</text>
				</view>
				<view class="ask-btn" @click="goSupport"><text class="ask-btn-text">咨询客服</text></view>
			</view>

			<text class="foot">常见问题共 {{ FAQS.length }} 条 · 均来自平台自有功能说明</text>
		</view>
	</view>
</template>

<script>
import { FAQS, FAQ_CATS } from '@/common/faq'

/** 订单页是 tabBar 页，跳它必须 reLaunch（项目既有约定） */
const isTabPage = (url) => url.indexOf('/pages/order/index') === 0

export default {
	data() {
		return {
			keyword: '',
			cat: '',
			openId: '',
			FAQS,
			FAQ_CATS,
		}
	},
	computed: {
		/** 关键词 + 分类双重过滤（都在前端做，搜索词不进 URL、不落存储） */
		list() {
			const kw = this.keyword.trim().toLowerCase()
			return FAQS.filter((f) => {
				if (this.cat && f.cat !== this.cat) return false
				if (!kw) return true
				return (f.q + f.a).toLowerCase().indexOf(kw) > -1
			})
		},
		askSub() {
			return this.cat
				? '也可以先在上面切换问题分类看看'
				: '把你的问题发给客服，商家看到后会直接回复'
		},
	},
	methods: {
		toggle(id) {
			this.openId = this.openId === id ? '' : id
		},
		pickCat(key) {
			this.cat = this.cat === key ? '' : key
			this.openId = ''
		},
		openAction(action) {
			if (!action || !action.url) return
			if (!uni.getStorageSync('token') && action.url !== '/pages/support/index') {
				uni.navigateTo({ url: '/pages/login/index' })
				return
			}
			if (isTabPage(action.url)) {
				uni.reLaunch({ url: action.url, fail: () => uni.showToast({ title: '打开失败', icon: 'none' }) })
				return
			}
			uni.navigateTo({ url: action.url, fail: () => uni.showToast({ title: '打开失败', icon: 'none' }) })
		},
		goSupport() {
			if (!uni.getStorageSync('token')) {
				uni.navigateTo({ url: '/pages/login/index' })
				return
			}
			uni.navigateTo({ url: '/pages/support/index' })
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
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: calc(60rpx + env(safe-area-inset-bottom));
}

/* ===== 顶栏 ===== */
.top {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: calc(16rpx + var(--nav-top)) 28rpx 22rpx;
	background: var(--bg-card);
}

.back {
	flex: none;
	width: 48rpx;
	height: 56rpx;
	display: flex;
	align-items: center;
	justify-content: flex-start;
}

.back-arrow {
	font-size: 48rpx;
	font-weight: 300;
	line-height: 1;
	color: var(--text-1);
	transform: translateY(-4rpx);
}

.top-title {
	flex: 1;
	text-align: center;
	font-size: 33rpx;
	font-weight: 800;
	color: var(--text-1);
}

.top-act {
	flex: none;
	font-size: 26rpx;
	font-weight: 600;
	color: var(--brand-1);
}

/* ===== 搜索 ===== */
.body {
	padding: 20rpx 24rpx 0;
}

.search {
	display: flex;
	align-items: center;
	gap: 12rpx;
	height: 76rpx;
	padding: 0 24rpx;
	background: #f2f5fa;
	border-radius: var(--radius-pill);
	border: 2rpx solid #d9e6ff;
}

.search-icon {
	flex: none;
	font-size: 26rpx;
	opacity: 0.6;
}

.search-input {
	flex: 1;
	min-width: 0;
	font-size: 25rpx;
	color: var(--brand-1);
}

.ph {
	color: #9fb0d0;
	font-size: 25rpx;
}

.search-clear {
	flex: none;
	width: 34rpx;
	height: 34rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #dbe1ea;
	color: #fff;
	font-size: 20rpx;
}

/* ===== 卡片 ===== */
.card {
	margin-top: 20rpx;
	padding: 28rpx 24rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.card-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
}

.card-title {
	font-size: 30rpx;
	font-weight: 800;
	color: var(--text-1);
}

.card-extra {
	font-size: 23rpx;
	color: var(--text-3);
}

/* ===== 分类宫格 ===== */
.cats {
	display: flex;
	margin-top: 20rpx;
}

.cat {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12rpx;
	padding: 12rpx 0;
}

.cat-icon {
	width: 84rpx;
	height: 84rpx;
	border-radius: 26rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 2rpx solid transparent;
}

.cat.is-on .cat-icon {
	border-color: var(--brand-1);
}

.cat-emoji {
	font-size: 36rpx;
	line-height: 1;
}

.cat-label {
	font-size: 23rpx;
	color: var(--text-2);
}

.cat.is-on .cat-label {
	color: var(--brand-1);
	font-weight: 700;
}

/* ===== 问答 ===== */
.qa {
	border-bottom: 1rpx solid var(--border-soft);
}

.qa:last-child {
	border-bottom: none;
}

.qa-q {
	display: flex;
	align-items: center;
	gap: 14rpx;
	padding: 26rpx 0;
}

.qa-no {
	flex: none;
	font-size: 24rpx;
	font-weight: 800;
	color: var(--brand-1);
}

.qa-text {
	flex: 1;
	min-width: 0;
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
}

.qa-arrow {
	flex: none;
	font-size: 30rpx;
	color: var(--text-3);
	line-height: 1;
	transition: transform 0.2s ease;
}

.qa-arrow.is-open {
	transform: rotate(180deg);
	color: var(--brand-1);
}

.qa-a {
	padding: 0 0 26rpx;
}

.qa-a-text {
	display: block;
	padding: 20rpx 22rpx;
	border-radius: var(--radius-md);
	background: #f5f8ff;
	font-size: 24rpx;
	line-height: 1.75;
	color: var(--text-2);
}

.qa-act {
	margin-top: 16rpx;
}

.qa-act-text {
	font-size: 24rpx;
	font-weight: 700;
	color: var(--brand-1);
}

/* ===== 空态 ===== */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
	padding: 60rpx 20rpx;
}

.empty-icon {
	font-size: 60rpx;
}

.empty-text {
	font-size: 25rpx;
	color: var(--text-3);
}

.empty-btn {
	margin-top: 6rpx;
	padding: 14rpx 40rpx;
	border-radius: var(--radius-pill);
	background: var(--brand-grad);
	color: #fff;
	font-size: 25rpx;
	font-weight: 600;
}

/* ===== 咨询客服卡 ===== */
.ask-card {
	display: flex;
	align-items: center;
	gap: 20rpx;
	margin-top: 20rpx;
	padding: 26rpx 24rpx;
	background: linear-gradient(135deg, #eef2ff 0%, #f4efff 100%);
	border-radius: var(--radius-lg);
	border: 2rpx solid #e2e7ff;
}

.ask-icon {
	flex: none;
	width: 80rpx;
	height: 80rpx;
	border-radius: 50%;
	background: #fff;
	display: flex;
	align-items: center;
	justify-content: center;
	box-shadow: 0 6rpx 16rpx rgba(90, 110, 220, 0.14);
}

.ask-emoji {
	font-size: 34rpx;
}

.ask-main {
	flex: 1;
	min-width: 0;
}

.ask-title {
	display: block;
	font-size: 27rpx;
	font-weight: 800;
	color: var(--text-1);
}

.ask-sub {
	display: block;
	margin-top: 8rpx;
	font-size: 21rpx;
	color: var(--text-3);
}

.ask-btn {
	flex: none;
	padding: 16rpx 30rpx;
	border-radius: 999rpx;
	background: #fff;
	border: 2rpx solid var(--brand-1);
}

.ask-btn-text {
	font-size: 24rpx;
	font-weight: 700;
	color: var(--brand-1);
}

/* ===== 页脚 ===== */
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
.top-act {
	margin-right: 100px;
}
</style>