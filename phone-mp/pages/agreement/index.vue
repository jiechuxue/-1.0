<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 顶栏 ===== -->
		<view class="top">
			<view class="back" @click="goBack"><text class="back-arrow">‹</text></view>
			<text class="top-title">{{ doc.title }}</text>
			<!-- 右侧占位：与左侧返回箭头等宽，标题才真正居中 -->
			<view class="back is-ghost"></view>
		</view>

		<!-- ===== 协议切换 ===== -->
		<view class="tabs">
			<view
				v-for="t in TABS"
				:key="t.key"
				class="tab"
				:class="{ 'is-on': doc.key === t.key }"
				@click="switchTo(t.key)"
			>
				<text class="tab-txt">{{ t.label }}</text>
			</view>
		</view>

		<view class="body">
			<view class="doc">
				<text class="doc-title">{{ doc.title }}</text>
				<view class="doc-meta">
					<text class="meta-chip">版本 {{ VERSION }}</text>
					<text class="meta-chip">生效日期 {{ EFFECTIVE }}</text>
				</view>

				<view class="lead">
					<text class="lead-txt">{{ doc.lead }}</text>
				</view>

				<view v-for="(s, si) in doc.sections" :key="si" class="sec">
					<text class="sec-h">{{ s.h }}</text>
					<text v-for="(p, pi) in s.ps" :key="'p' + pi" class="sec-p">{{ p }}</text>

					<view v-if="s.list" class="li-wrap">
						<view v-for="(it, li) in s.list" :key="'l' + li" class="li">
							<text class="li-dot">·</text>
							<text class="li-txt">{{ it }}</text>
						</view>
					</view>

					<text v-for="(p, qi) in s.psAfter || []" :key="'q' + qi" class="sec-p">{{ p }}</text>
				</view>

				<view class="doc-end">
					<text class="doc-end-txt">{{ PLATFORM }} · 本页内容自 {{ EFFECTIVE }} 起生效</text>
				</view>
			</view>
		</view>

		<!-- ===== 底部操作栏 =====
		     ⚠ 类名必须叫 actionbar：App.vue 里点名给这类固定栏做了宽屏限宽收口 -->
		<view class="actionbar">
			<view class="btn-ghost" @click="goBack">
				<text class="btn-ghost-txt">返回</text>
			</view>
			<view class="btn-main" @click="agreeAndBack">
				<text class="btn-main-txt">我已阅读并同意</text>
			</view>
		</view>
	</view>
</template>

<script>
import { AGREEMENTS, VERSION, EFFECTIVE, PLATFORM, K_CONSENT, pickAgreement } from '@/common/agreements'

export default {
	data() {
		return {
			// ⚠ 模块级常量必须挂进 data()，否则模板里取不到、渲染成空且不报错
			TABS: [
				{ key: 'user', label: '用户协议' },
				{ key: 'privacy', label: '隐私政策' },
			],
			AGREEMENTS,
			VERSION,
			EFFECTIVE,
			PLATFORM,
			doc: AGREEMENTS.user,
			/** 是否从「协议勾选」流程进来的：只有这种场景点同意才回写标记 */
			fromConsent: false,
		}
	},
	onLoad(options) {
		// 支持 ?type=privacy 直接打开隐私政策（设置页、注册页会用）
		this.doc = pickAgreement(options && options.type)
		this.fromConsent = !!options && options.from === 'consent'
		uni.setNavigationBarTitle({ title: this.doc.title })
	},
	methods: {
		switchTo(key) {
			this.doc = pickAgreement(key)
			// 切 tab 后回到顶部，否则会停在上一份文档的中段，看着像「内容没换」
			uni.pageScrollTo({ scrollTop: 0, duration: 0 })
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
			if (pages.length > 1) {
				uni.navigateBack({
					fail: () => uni.reLaunch({ url: '/pages/index/index' }),
				})
			} else {
				// H5 直接打开本页时没有上一页，回首页兜底
				uni.reLaunch({ url: '/pages/index/index' })
			}
		},
		/**
		 * 「我已阅读并同意」：写一个一次性标记再返回。
		 *
		 * 为什么用 storage 而不是事件总线 / eventChannel：
		 *   登录页可能在 H5、小程序、APP 三端以不同方式被打开，storage 是唯一
		 *   三端都稳的通道；事件总线的监听还牵扯 onUnload 解绑，漏了就重复触发。
		 */
		agreeAndBack() {
			// 从「设置」直接翻进来看的，不该顺手把登录页的勾选框点亮
			if (this.fromConsent) uni.setStorageSync(K_CONSENT, Date.now())
			this.goBack()
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	/* 给底部固定栏让位 */
	padding-bottom: calc(140rpx + env(safe-area-inset-bottom));
	box-sizing: border-box;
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

.back.is-ghost {
	/* 只占位，不可点 */
	pointer-events: none;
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

/* ===== 协议切换 ===== */
.tabs {
	display: flex;
	gap: 12rpx;
	padding: 0 24rpx 20rpx;
	background: var(--bg-card);
}

.tab {
	flex: 1;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: var(--radius-pill);
	background: var(--bg-card-strong);
	border: 2rpx solid transparent;
	transition: background 0.18s ease, border-color 0.18s ease;
}

.tab.is-on {
	background: var(--brand-weak);
	border-color: rgba(74, 111, 245, 0.35);
}

.tab-txt {
	font-size: 25rpx;
	font-weight: 600;
	color: var(--text-3);
}

.tab.is-on .tab-txt {
	color: var(--brand-1);
}

/* ===== 正文 ===== */
.body {
	padding: 20rpx 24rpx 0;
}

.doc {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
	border: 1rpx solid var(--border-soft);
	padding: 34rpx 30rpx 30rpx;
}

.doc-title {
	display: block;
	font-size: 36rpx;
	font-weight: 800;
	color: var(--text-1);
	letter-spacing: 1rpx;
}

.doc-meta {
	display: flex;
	flex-wrap: wrap;
	gap: 10rpx;
	margin-top: 14rpx;
}

.meta-chip {
	font-size: 19rpx;
	color: var(--text-3);
	background: var(--bg-card-strong);
	border-radius: var(--radius-pill);
	padding: 5rpx 16rpx;
}

.lead {
	margin-top: 22rpx;
	padding: 20rpx 22rpx;
	background: var(--brand-weak);
	border-radius: var(--radius-md);
	border-left: 6rpx solid var(--brand-1);
}

.lead-txt {
	display: block;
	font-size: 23rpx;
	line-height: 1.95;
	color: var(--text-2);
	text-align: justify;
}

.sec {
	margin-top: 34rpx;
}

.sec-h {
	display: block;
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
	line-height: 1.6;
}

.sec-p {
	display: block;
	margin-top: 12rpx;
	font-size: 24rpx;
	line-height: 1.95;
	color: var(--text-2);
	text-align: justify;
}

.li-wrap {
	margin-top: 12rpx;
	padding-left: 4rpx;
}

.li {
	display: flex;
	align-items: flex-start;
	gap: 10rpx;
	margin-top: 8rpx;
}

.li-dot {
	flex: none;
	font-size: 24rpx;
	line-height: 1.95;
	color: var(--brand-1);
	font-weight: 700;
}

.li-txt {
	flex: 1;
	min-width: 0;
	font-size: 24rpx;
	line-height: 1.95;
	color: var(--text-2);
	text-align: justify;
}

.doc-end {
	margin-top: 40rpx;
	padding-top: 22rpx;
	border-top: 1rpx solid var(--border);
	text-align: center;
}

.doc-end-txt {
	font-size: 19rpx;
	color: var(--text-3);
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
	padding: 18rpx 24rpx calc(18rpx + env(safe-area-inset-bottom));
	background: var(--bg-card);
	border-top: 1rpx solid var(--border);
	box-shadow: 0 -6rpx 20rpx rgba(15, 23, 42, 0.05);
}

.btn-ghost {
	flex: none;
	width: 180rpx;
	height: 80rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: var(--radius-md);
	border: 2rpx solid var(--border-strong);
	background: var(--bg-card);
}

.btn-ghost-txt {
	font-size: 26rpx;
	font-weight: 600;
	color: var(--text-2);
}

.btn-main {
	flex: 1;
	height: 80rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: var(--radius-md);
	background: var(--brand-grad-x);
	box-shadow: 0 8rpx 20rpx rgba(74, 111, 245, 0.26);
}

.btn-main:active {
	opacity: 0.9;
}

.btn-main-txt {
	font-size: 27rpx;
	font-weight: 700;
	color: #fff;
	letter-spacing: 1rpx;
}
</style>
