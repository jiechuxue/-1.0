<template>
	<view class="page">
		<!-- 顶栏 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">设置</text>
			<view class="tb-btn is-ghost"></view>
		</view>

		<view class="body">
			<!-- 账号与安全 -->
			<view class="group-title">账号与安全</view>
			<view class="app-card">
				<view class="row" @click="goProfile">
					<text class="row-icon">👤</text>
					<text class="row-label">个人信息</text>
					<text class="row-value tnum">{{ user.phone ? maskPhone(user.phone) : '未绑定' }}</text>
					<text class="arrow">›</text>
				</view>
				<!-- 实名认证：点进去是完整认证流程页（证件照上传 / 人脸核验） -->
				<view class="row" @click="goVerify">
					<text class="row-icon">🛡️</text>
					<text class="row-label">实名认证</text>
					<text class="row-value">{{ user.realName || '未认证' }}</text>
					<text class="row-tag" :class="{ 'is-on': !!user.realName }">{{ user.realName ? '已认证' : '未认证' }}</text>
					<text class="arrow">›</text>
				</view>
				<!-- 黑名单：会话页「⋯ → 拉黑此商家」拉黑的店铺都汇总到这里，可逐个解除 -->
				<view class="row" @click="goBlacklist">
					<text class="row-icon">🚫</text>
					<text class="row-label">黑名单</text>
					<text class="row-value">{{ blockTotal ? blockTotal + ' 个店铺' : '暂无' }}</text>
					<text class="arrow">›</text>
				</view>
			</view>

			<!-- 通用 -->
			<view class="group-title">通用</view>
			<view class="app-card">
				<view class="row" @click="goAddress">
					<text class="row-icon">📍</text>
					<text class="row-label">收货地址</text>
					<text class="row-value">{{ addressCount }} 个</text>
					<text class="arrow">›</text>
				</view>
				<view class="row" @click="goNotifications">
					<text class="row-icon">🔔</text>
					<text class="row-label">消息通知</text>
					<text class="row-value">平台通知</text>
					<text class="arrow">›</text>
				</view>
				<picker class="pick-row" :range="themeOptions" :value="themeIndex" @change="onThemeChange">
					<view class="row">
						<text class="row-icon">🌙</text>
						<text class="row-label">深色模式</text>
						<text class="row-value">{{ themeOptions[themeIndex] }}</text>
						<text class="arrow">›</text>
					</view>
				</picker>
				<picker class="pick-row" :range="langOptions" :value="langIndex" @change="onLangChange">
					<view class="row">
						<text class="row-icon">🌐</text>
						<text class="row-label">语言 / Language</text>
						<text class="row-value">{{ langOptions[langIndex] }}</text>
						<text class="arrow">›</text>
					</view>
				</picker>
				<view class="row" @click="clearCache">
					<text class="row-icon">🧹</text>
					<text class="row-label">清除缓存</text>
					<text class="row-value">{{ cacheText }}</text>
					<text class="arrow">›</text>
				</view>
			</view>

			<!-- 其他 -->
			<view class="group-title">其他</view>
			<view class="app-card">
				<view class="row" @click="goFeedback">
					<text class="row-icon">💬</text>
					<text class="row-label">意见反馈</text>
					<text class="arrow">›</text>
				</view>
				<view class="row" @click="goAgreement('user')">
					<text class="row-icon">📄</text>
					<text class="row-label">用户协议</text>
					<text class="arrow">›</text>
				</view>
				<view class="row" @click="goAgreement('privacy')">
					<text class="row-icon">🔒</text>
					<text class="row-label">隐私政策</text>
					<text class="arrow">›</text>
				</view>
				<view class="row" @click="checkUpdate">
					<text class="row-icon">🔄</text>
					<text class="row-label">检查更新</text>
					<text class="row-value tnum">v{{ version }}</text>
					<text class="arrow">›</text>
				</view>
				<view class="row" @click="about">
					<text class="row-icon">ℹ️</text>
					<text class="row-label">关于优品商城</text>
					<text class="row-value">v{{ version }}</text>
					<text class="arrow">›</text>
				</view>
			</view>

			<!-- 退出登录 -->
			<view v-if="loggedIn" class="logout" @click="logout">退出登录</view>

			<text class="foot">优品商城 v{{ version }}</text>
		</view>

		<!-- 更新弹层：设置页手动查，不自动弹 -->
		<app-update ref="updater" />
	</view>
</template>

<script>
import { getProfile, getAddressList } from '@/api/request'
import { blockCount } from '@/common/chat-prefs'
import { isApp, getLocalVersion } from '@/common/app-update'
import AppUpdate from '@/components/app-update.vue'

/** 与 manifest.json 的 versionName 保持一致 */
const VERSION = '1.0.0'

/** 深色模式候选项（默认「跟随系统」）；选择结果只作本地偏好记忆，不假装已切肤换肤 */
const THEME_OPTIONS = ['跟随系统', '浅色', '深色']

/** 语言候选项（默认简体中文）；同理只记录偏好，未接 i18n 不假装已切语言 */
const LANG_OPTIONS = ['简体中文', 'English']

export default {
	components: { AppUpdate },
	data() {
		return {
			loggedIn: false,
			user: {},
			addressCount: 0,
			version: VERSION,
			cacheText: '计算中…',
			themeOptions: THEME_OPTIONS,
			langOptions: LANG_OPTIONS,
			themeIndex: 0,
			langIndex: 0,
			/** 被拉黑的店铺数量（黑名单页回来要跟着变，所以 onShow 里刷新） */
			blockTotal: 0,
		}
	},
	methods: {
		maskPhone(phone) {
			const s = String(phone || '')
			if (s.length < 7) return s
			return `${s.slice(0, 3)}****${s.slice(-4)}`
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/mine/index' })
		},
		tip(msg) {
			uni.showToast({ title: msg, icon: 'none' })
		},
		/** 消息通知 → 平台通知列表（未登录由目标页自己引导） */
		goNotifications() {
			uni.navigateTo({
				url: '/pages/notifications/index',
				fail: () => this.tip('打开失败'),
			})
		},
		/** 把存储的下标夹回合法范围，脏数据一律回 0（默认项） */
		clampIndex(v, len) {
			return Number.isInteger(v) && v >= 0 && v < len ? v : 0
		},
		onThemeChange(e) {
			this.themeIndex = Number(e.detail.value)
			uni.setStorageSync('setting_theme', this.themeIndex)
		},
		onLangChange(e) {
			this.langIndex = Number(e.detail.value)
			uni.setStorageSync('setting_lang', this.langIndex)
		},
		goProfile() {
			if (!this.loggedIn) return this.goLogin()
			uni.navigateTo({ url: '/pages/profile/index' })
		},
		goAddress() {
			if (!this.loggedIn) return this.goLogin()
			uni.navigateTo({ url: '/pages/address/index' })
		},
		/** 实名认证页：本身也会拦未登录，这里先拦一道避免白跳 */
		goVerify() {
			if (!this.loggedIn) return this.goLogin()
			uni.navigateTo({ url: '/pages/verify/index' })
		},
		/** 黑名单：会话页拉黑的店铺都汇总在这一页，可逐个/清空解除 */
		goBlacklist() {
			uni.navigateTo({
				url: '/pages/blacklist/index',
				fail: () => this.tip('打开失败'),
			})
		},
		goFeedback() {
			if (!this.loggedIn) return this.goLogin()
			uni.navigateTo({
				url: '/pages/feedback/index',
				fail: () => uni.showToast({ title: '打开意见反馈失败', icon: 'none' }),
			})
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index' })
		},
		/** 用户协议 / 隐私政策：同一个阅读页，靠 type 切内容 */
		goAgreement(type) {
			uni.navigateTo({
				url: '/pages/agreement/index?type=' + type,
				fail: () => this.tip('打开失败'),
			})
		},
		/**
		 * 检查更新（手动入口）。
		 * 只有 APP 端有意义：H5 刷新一下就是最新代码，小程序走微信的版本管理，
		 * 所以非 APP 端点下去只会提示一句「应用内更新仅在 APP 端可用」。
		 */
		checkUpdate() {
			const updater = this.$refs.updater
			if (updater && updater.check) updater.check(false)
		},
		about() {
			uni.showModal({
				title: '关于优品商城',
				content: `版本 v${VERSION}\n一个用于教学演示的移动端商城。`,
				showCancel: false,
			})
		},
		/** 清除本地缓存（只清我们自己写的 key，不动整个 localStorage） */
		clearCache() {
			uni.showModal({
				title: '清除缓存',
				content: '将清除本地临时数据（登录状态会保留），确定继续吗？',
				success: (res) => {
					if (!res.confirm) return
					try {
						uni.removeStorageSync('checkout_buy')
						uni.removeStorageSync('probe_key')
					} catch (e) {}
					this.cacheText = '0.00 MB'
					uni.showToast({ title: '已清除', icon: 'none' })
				},
			})
		},

		async load() {
			// 偏好回显：之前选过就按选择恢复，没选过落默认项
			this.themeIndex = this.clampIndex(Number(uni.getStorageSync('setting_theme')), THEME_OPTIONS.length)
			this.langIndex = this.clampIndex(Number(uni.getStorageSync('setting_lang')), LANG_OPTIONS.length)
			this.loggedIn = !!uni.getStorageSync('token')
			if (!this.loggedIn) {
				this.user = {}
				this.addressCount = 0
			} else {
				const [profile, addrs] = await Promise.allSettled([
					getProfile(),
					getAddressList({ userId: uni.getStorageSync('userId') }),
				])
				if (profile.status === 'fulfilled') this.user = profile.value || {}
				if (addrs.status === 'fulfilled') {
					this.addressCount = ((addrs.value && addrs.value.list) || []).length
				}
			}
			this.measureCache()
		},
		/** 缓存大小：只统计本 App 自己写入的 key，不去算整个 localStorage */
		measureCache() {
			let bytes = 0
			try {
				const keys = ['checkout_buy', 'probe_key']
				keys.forEach((k) => {
					const v = uni.getStorageSync(k)
					if (v) bytes += JSON.stringify(v).length
				})
			} catch (e) {}
			this.cacheText = `${(bytes / 1024 / 1024).toFixed(2)} MB`
		},

		logout() {
			uni.showModal({
				title: '退出登录',
				content: '确定退出当前账号吗？',
				success: (res) => {
					if (!res.confirm) return
					uni.removeStorageSync('token')
					uni.removeStorageSync('userId')
					this.loggedIn = false
					this.user = {}
					this.addressCount = 0
					uni.showToast({ title: '已退出', icon: 'none' })
					setTimeout(() => {
						/* APP / H5：退完直接回登录页。
						   停在「我的」页的话，页面顶部还留着上一个账号的头像和昵称，
						   用户会以为没退成 —— 而且还得自己点一次登录入口。 */
						uni.reLaunch({ url: '/pages/login/index' })
						/* 小程序：微信授权态还在，回登录页只是把「一键登录」按钮再亮出来，
						   不如停在「我的」更顺 —— 这是唯一一处和小程序不同的地方。 */
					}, 600)
				},
			})
		},
	},
	onShow() {
		this.load()
		// 黑名单数量是本地数据，和网络无关：从黑名单页解除后返回要立刻刷新
		this.blockTotal = blockCount()
		// APP 里以安装包的真实 versionName 为准：常量容易和 manifest 忘记同步，
		// 显示错了会让人以为「明明更新过还是旧版本」
		if (isApp()) {
			getLocalVersion().then((v) => {
				if (v && v.versionName) this.version = v.versionName
			})
		}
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
}

.app-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	padding: 0 26rpx;
	box-shadow: var(--shadow-card);
	margin-bottom: 8rpx;
}

.group-title {
	padding: 26rpx 12rpx 14rpx;
	font-size: 23rpx;
	color: var(--text-3);
}

/* 行 */
.row {
	display: flex;
	align-items: center;
	gap: 18rpx;
	padding: 28rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.row:last-child {
	border-bottom: none;
}

/* picker 包了一层元素，.row 不再是卡片末位，需要显式补回分隔线 */
.pick-row {
	display: block;
}

.pick-row .row {
	border-bottom: 1rpx solid var(--border-soft);
}

.row-icon {
	flex: none;
	width: 52rpx;
	height: 52rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 14rpx;
	background: var(--bg-page);
	font-size: 26rpx;
}

.row-label {
	flex: 1;
	min-width: 0;
	font-size: 27rpx;
	color: var(--text-1);
}

.row-value {
	flex: none;
	max-width: 300rpx;
	font-size: 25rpx;
	color: var(--text-3);
}

.row-tag {
	flex: none;
	padding: 4rpx 14rpx;
	border-radius: 8rpx;
	font-size: 21rpx;
	font-weight: 600;
	color: var(--text-3);
	background: #f1f5f9;
}

.row-tag.is-on {
	color: var(--brand-1);
	background: rgba(74, 111, 245, 0.1);
}

.arrow {
	flex: none;
	font-size: 30rpx;
	color: var(--text-3);
}

/* 退出 */
.logout {
	margin-top: 32rpx;
	padding: 30rpx 0;
	text-align: center;
	border-radius: var(--radius-lg);
	background: var(--bg-card);
	color: var(--price);
	font-size: 29rpx;
	font-weight: 700;
	box-shadow: var(--shadow-card);
}

.foot {
	margin-top: 36rpx;
	text-align: center;
	font-size: 21rpx;
	color: var(--text-3);
}
</style>
