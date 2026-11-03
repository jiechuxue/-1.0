<template>
	<view class="page">
		<!-- ===== 品牌区（与账号密码登录页完全一致） ===== -->
		<view class="brand">
			<view class="logo">
				<text class="logo-glyph">优</text>
			</view>
			<text class="brand-name">优品商城</text>
			<text class="brand-sub">正品保障 · 极速发货</text>
		</view>

		<!-- ===== 手机号验证码登录 ===== -->
		<view class="form">
			<text class="form-title">手机号登录</text>

			<!-- 手机号：+86 前缀 + 竖分隔线 + 输入 -->
			<view class="field" :class="{ 'is-focus': focus === 'phone' }">
				<view class="field-ico is-phone"></view>
				<text class="prefix">+86</text>
				<view class="prefix-line"></view>
				<input
					class="field-input is-phone"
					type="number"
					:value="form.phone"
					maxlength="11"
					placeholder="请输入手机号"
					placeholder-class="ph"
					cursor-spacing="140"
					:focus="focus === 'phone'"
					@input="onPhoneInput"
					@focus="focus = 'phone'"
					@blur="focus = ''"
				/>
			</view>

			<!-- 验证码：右侧浅蓝胶囊「获取验证码」 -->
			<view class="field" :class="{ 'is-focus': focus === 'code' }">
				<view class="field-ico is-msg"></view>
				<input
					class="field-input is-code"
					type="number"
					:value="form.code"
					maxlength="6"
					placeholder="请输入验证码"
					placeholder-class="ph"
					cursor-spacing="140"
					:focus="focus === 'code'"
					@input="form.code = $event.detail.value"
					@focus="focus = 'code'"
					@blur="focus = ''"
					@confirm="doLogin"
				/>
				<view class="code-btn" :class="{ 'is-sent': countdown > 0 || sending }" @click="sendCode">
					<text class="code-btn-txt">{{ codeBtnText }}</text>
				</view>
			</view>

			<view class="btn-main" :class="{ 'is-disabled': loading }" @click="doLogin">
				<view v-if="loading" class="spinner"></view>
				<text class="btn-main-txt">{{ loading ? '登录中...' : '登 录' }}</text>
			</view>

			<!-- 切回账号密码登录 -->
			<view class="switch-row" @click="goPassword">
				<text class="switch-tip">密码登录更方便？</text>
				<text class="switch-link">使用账号密码登录</text>
			</view>
		</view>

		<view class="spacer"></view>

		<!-- ===== 其他登录方式 ===== -->
		<view class="divider">
			<view class="divider-line"></view>
			<text class="divider-txt">其他登录方式</text>
			<view class="divider-line"></view>
		</view>

		<view class="social">
			<view class="social-item" @click="loginByWechatApp">
				<view class="social-btn">
					<view class="social-ico is-wx"></view>
				</view>
				<text class="social-name">微信</text>
			</view>
		</view>

		<!-- ===== 协议（与账号密码登录页同一套） =====
		     ⚠ 标签必须和父级写在同一行：换行留下的空白文本节点会在 H5/APP 里
		     生成一个 ~16px 的行盒，把协议行整体往下顶。 -->
		<view class="agree"><agree-check v-model="agreed" :center="true" /></view>
	</view>
</template>

<script>
import { sendSmsCode, smsLogin, wechatLogin } from '@/api/request'
import { K_CONSENT } from '@/common/agreements'
import { startOnboarding, goOnboarding } from '@/common/onboarding'
import AgreeCheck from '@/components/agree-check.vue'

/** 手机号：中国大陆 11 位，与后端 DTO 的校验规则保持一致 */
const PHONE_RE = /^1[3-9]\d{9}$/

export default {
	components: { AgreeCheck },
	data() {
		return {
			redirect: '',
			loading: false,
			/** 验证码请求进行中（和登录的 loading 分开，两个按钮互不干扰） */
			sending: false,
			form: { phone: '', code: '' },
			focus: '',
			/** 重发倒计时剩余秒数，0 表示可以点 */
			countdown: 0,
			timer: null,
			agreed: false,
		}
	},
	computed: {
		codeBtnText() {
			if (this.sending) return '发送中'
			if (this.countdown > 0) return `${this.countdown}s 后重发`
			return '获取验证码'
		},
	},
	onLoad(options) {
		this.redirect = (options && options.redirect) || ''
		// 已登录直接进首页，别让用户从登录页绕一圈
		if (uni.getStorageSync('token')) {
			uni.reLaunch({ url: '/pages/index/index' })
			return
		}
		// 从账号密码登录页带过来的手机号（用户可能已经在那里输过），直接回填
		const preset = (options && options.phone) || uni.getStorageSync('login_remember_username') || ''
		if (PHONE_RE.test(String(preset))) this.form.phone = String(preset)
	},
	onShow() {
		// 从协议页点「我已阅读并同意」回来：标记是一次性的，读到就清掉
		const consented = uni.getStorageSync(K_CONSENT)
		if (consented) {
			this.agreed = true
			uni.removeStorageSync(K_CONSENT)
		}
	},
	onUnload() {
		// 页面销毁必须停表，否则 setInterval 会在页面栈外一直跑
		this.clearTimer()
	},
	methods: {
		tip(msg) {
			uni.showToast({ title: msg, icon: 'none' })
		},
		ensureAgreed() {
			if (this.agreed) return true
			uni.showToast({ title: '请先阅读并同意用户协议和隐私政策', icon: 'none' })
			return false
		},
		/** 手机号输入：只留数字，顺手把空格/连字符剔掉（粘贴时常见） */
		onPhoneInput(e) {
			this.form.phone = String(e.detail.value || '').replace(/\D/g, '').slice(0, 11)
		},
		clearTimer() {
			if (this.timer) {
				clearInterval(this.timer)
				this.timer = null
			}
			this.countdown = 0
		},
		/** 倒计时秒数以**后端返回的 resendIn** 为准，前端不写死 60 */
		startCountdown(seconds) {
			this.clearTimer()
			this.countdown = Math.max(1, Number(seconds) || 60)
			this.timer = setInterval(() => {
				this.countdown -= 1
				if (this.countdown <= 0) this.clearTimer()
			}, 1000)
		},
		/** 获取验证码：先校手机号、再校协议，都过了才发请求 */
		async sendCode() {
			if (this.sending || this.countdown > 0) return
			const phone = String(this.form.phone || '').trim()
			if (!PHONE_RE.test(phone)) return this.tip('请输入正确的 11 位手机号')
			// 发送验证码就会把手机号交给服务端，属于个人信息处理，先取得同意
			if (!this.ensureAgreed()) return

			this.sending = true
			try {
				const res = await sendSmsCode({ phone })
				this.startCountdown((res && res.resendIn) || 60)
				// 后端未接短信服务商时会把码回传（仅非生产环境），这里直接填上，
				// 并明确告诉用户「这是开发环境」，免得以为真收到短信了
				if (res && res.devCode) {
					this.form.code = String(res.devCode)
					this.tip(`开发环境验证码：${res.devCode}`)
				} else {
					this.tip('验证码已发送')
				}
			} catch (e) {
				this.tip((e && e.message) || '验证码发送失败')
			} finally {
				this.sending = false
			}
		},
		/** 登录成功后的统一收尾，与账号密码登录页同一口径 */
		afterLogin(res) {
			if (!res || !res.accessToken) throw new Error('登录失败，未获取到令牌')
			uni.setStorageSync('token', res.accessToken)
			uni.setStorageSync('userId', res.user && res.user.id)
			uni.showToast({ title: '登录成功', icon: 'success' })
			// 新用户第一次进平台先去补充资料，判断口径见 common/onboarding.js
			if (startOnboarding(res.user)) {
				setTimeout(() => goOnboarding(), 500)
				return
			}
			if (this.redirect) {
				uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
			} else {
				uni.reLaunch({ url: '/pages/index/index' })
			}
		},
		async doLogin() {
			if (this.loading) return
			if (!this.ensureAgreed()) return
			const phone = String(this.form.phone || '').trim()
			const code = String(this.form.code || '').trim()
			if (!PHONE_RE.test(phone)) return this.tip('请输入正确的 11 位手机号')
			if (code.length !== 6) return this.tip('请输入 6 位验证码')

			this.loading = true
			try {
				const res = await smsLogin({ phone, code })
				this.clearTimer()
				this.afterLogin(res)
			} catch (e) {
				// 后端把「验证码不正确，还可尝试 N 次」这类原因放在 message 里，直接透出
				this.tip((e && e.message) || '登录失败')
			} finally {
				this.loading = false
			}
		},
		/**
		 * 回账号密码登录。
		 * 优先 navigateBack（保留原来的 redirect 上下文），
		 * 直接冷启动到这个页面时栈里没有上一页，退回 reLaunch 登录页。
		 */
		goPassword() {
			const pages = getCurrentPages()
			if (pages.length > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/login/index' })
		},
		/**
		 * 微信登录：APP 拉起微信授权；H5 走不了公众号网页授权，如实提示。
		 * 与账号密码登录页同一套逻辑，避免两页行为不一致。
		 */
		async loginByWechatApp() {
			// #ifndef APP-PLUS
			uni.showModal({
				title: '微信登录',
				content: '网页端暂未接入微信授权，请使用手机号登录；微信一键登录可在 APP 或小程序内使用。',
				showCancel: false,
				confirmText: '知道了',
			})
			return
			// #endif
			// #ifdef APP-PLUS
			if (!this.ensureAgreed()) return
			try {
				const res = await new Promise((resolve, reject) => {
					uni.login({
						provider: 'weixin',
						success: (r) => resolve(r || {}),
						fail: (err) => reject(new Error((err && err.errMsg) || '微信授权失败')),
					})
				})
				const ar = res.authResult || {}
				const ticket = ar.openid || ar.unionid || res.code || ''
				if (!ticket) throw new Error('未取得微信账号信息，请确认已安装微信')
				const data = await wechatLogin({
					code: 'app_' + ticket,
					nickname: ar.nickName || undefined,
					avatar: ar.avatarUrl || undefined,
				})
				this.afterLogin(data)
			} catch (e) {
				const raw = String((e && e.message) || '')
				let msg = raw || '微信登录失败'
				if (/cancel|取消/i.test(raw)) msg = '已取消微信登录'
				else if (/not install|未安装|no provider|not support/i.test(raw)) msg = '未检测到微信，请先安装微信'
				this.tip(msg)
			}
			// #endif
		},
		},
}
</script>

<style lang="scss" scoped>
/* ===== 图标：内联 SVG → base64 data URI =====
   为什么不用 <svg> 标签：uni-app 模板里写裸 svg 在小程序端不成立；
   也不用字体图标：APP 端要额外打包字体文件，且首屏可能闪一下方块。 */
$ico-phone: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOWFhMWI0IiBzdHJva2Utd2lkdGg9IjEuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBkPSJNMjIgMTYuOTJ2M2EyIDIgMCAwIDEtMi4xOCAyIDE5Ljc5IDE5Ljc5IDAgMCAxLTguNjMtMy4wNyAxOS41IDE5LjUgMCAwIDEtNi02QTE5Ljc5IDE5Ljc5IDAgMCAxIDIuMDggNC4xOCAyIDIgMCAwIDEgNC4wNiAyaDNhMiAyIDAgMCAxIDIgMS43MmMuMTMuOTYuMzYgMS45LjcgMi44MWEyIDIgMCAwIDEtLjQ1IDIuMTFMOC4wOSA5LjkxYTE2IDE2IDAgMCAwIDYgNmwxLjI3LTEuMjdhMiAyIDAgMCAxIDIuMTEtLjQ1Yy45MS4zNCAxLjg1LjU3IDIuODEuN0EyIDIgMCAwIDEgMjIgMTYuOTJ6Ii8+PC9zdmc+");
$ico-msg: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOWFhMWI0IiBzdHJva2Utd2lkdGg9IjEuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBkPSJNMjEgMTVhMiAyIDAgMCAxLTIgMkg3bC00IDRWNWEyIDIgMCAwIDEgMi0yaDE0YTIgMiAwIDAgMSAyIDJ6Ii8+PC9zdmc+");
$ico-wx: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PGVsbGlwc2UgY3g9IjEyLjYiIGN5PSIxMy4yIiByeD0iOS42IiByeT0iOC4xIiBmaWxsPSIjMDdDMTYwIi8+PGVsbGlwc2UgY3g9IjIzLjIiIGN5PSIyMS4yIiByeD0iNy4zIiByeT0iNi4zIiBmaWxsPSIjMDdDMTYwIi8+PGVsbGlwc2UgY3g9IjIzLjIiIGN5PSIyMS4yIiByeD0iNy4zIiByeT0iNi4zIiBmaWxsPSIjZmZmIiBvcGFjaXR5PSIuOSIvPjxlbGxpcHNlIGN4PSIyMy4yIiBjeT0iMjEuMiIgcng9IjYuNiIgcnk9IjUuNiIgZmlsbD0iIzA3QzE2MCIvPjxjaXJjbGUgY3g9IjkuMyIgY3k9IjExLjEiIHI9IjEuMzUiIGZpbGw9IiNmZmYiLz48Y2lyY2xlIGN4PSIxNS45IiBjeT0iMTEuMSIgcj0iMS4zNSIgZmlsbD0iI2ZmZiIvPjxjaXJjbGUgY3g9IjIwLjYiIGN5PSIxOS42IiByPSIxLjEiIGZpbGw9IiNmZmYiLz48Y2lyY2xlIGN4PSIyNS44IiBjeT0iMTkuNiIgcj0iMS4xIiBmaWxsPSIjZmZmIi8+PC9zdmc+");

.page {
	min-height: 100vh;
	/* 与账号密码登录页同一张底：不是纯白也不是纯灰 */
	background: linear-gradient(180deg, #f8f9fc 0%, #f2f4fa 100%);
	display: flex;
	flex-direction: column;
	box-sizing: border-box;
	padding: 0 56rpx;
}

/* ===== 品牌区 ===== */
.brand {
	padding-top: calc(128rpx + var(--nav-top));
	display: flex;
	flex-direction: column;
	align-items: center;
}

.logo {
	width: 128rpx;
	height: 128rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 38rpx;
	background: linear-gradient(135deg, #4a6ff5, #7d5bee);
	box-shadow: 0 20rpx 48rpx rgba(74, 111, 245, 0.28);
}

.logo-glyph {
	font-size: 62rpx;
	font-weight: 600;
	color: #fff;
	letter-spacing: -2rpx;
	line-height: 1;
}

.brand-name {
	margin-top: 32rpx;
	font-size: 44rpx;
	font-weight: 600;
	letter-spacing: 2rpx;
	color: var(--text-1);
}

.brand-sub {
	margin-top: 14rpx;
	font-size: 26rpx;
	color: #8a90a2;
	letter-spacing: 1rpx;
}

/* ===== 表单区 ===== */
.form {
	margin-top: 76rpx;
}

.form-title {
	display: block;
	text-align: center;
	font-size: 34rpx;
	font-weight: 600;
	letter-spacing: 1rpx;
	color: var(--text-1);
}

.field {
	position: relative;
	display: flex;
	align-items: center;
	/* ⚠ 必须 border-box：height 是「含描边的总高」，否则 52px 会变成 53px */
	box-sizing: border-box;
	height: 104rpx;
	margin-top: 28rpx;
	background: #fff;
	border: 2rpx solid #e6e9f2;
	border-radius: 28rpx;
	transition: border-color 0.18s ease, box-shadow 0.18s ease;
}

.field.is-focus {
	border-color: #4a6ff5;
	box-shadow: 0 0 0 6rpx rgba(74, 111, 245, 0.12);
}

.field-ico {
	position: absolute;
	left: 32rpx;
	top: 50%;
	transform: translateY(-50%);
	width: 38rpx;
	height: 38rpx;
	background-repeat: no-repeat;
	background-position: center;
	background-size: 100% 100%;
	pointer-events: none;
}

.field-ico.is-phone {
	background-image: $ico-phone;
}

.field-ico.is-msg {
	background-image: $ico-msg;
}

/* +86 前缀与竖分隔线：国内用户占绝大多数，默认区号写死，不做下拉 */
.prefix {
	margin-left: 90rpx;
	font-size: 30rpx;
	font-weight: 500;
	color: var(--text-1);
}

.prefix-line {
	width: 2rpx;
	height: 32rpx;
	background: #e6e9f2;
	margin: 0 20rpx;
	flex: none;
}

.field-input {
	flex: 1;
	min-width: 0;
	height: 100%;
	font-size: 30rpx;
	color: var(--text-1);
}

.field-input.is-phone {
	padding-right: 32rpx;
}

/* 右边留出「获取验证码」按钮的位置，否则长数字会压在按钮底下 */
.field-input.is-code {
	padding: 0 210rpx 0 90rpx;
}

.ph {
	color: #b6bccd;
	font-size: 30rpx;
}

/* 验证码按钮：浅蓝胶囊。不用实心渐变 —— 主 CTA 只留给「登录」 */
.code-btn {
	position: absolute;
	right: 20rpx;
	top: 50%;
	transform: translateY(-50%);
	height: 60rpx;
	padding: 0 24rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 30rpx;
	background: rgba(74, 111, 245, 0.09);
}

.code-btn.is-sent {
	background: rgba(26, 29, 41, 0.05);
}

.code-btn-txt {
	font-size: 24rpx;
	font-weight: 500;
	color: #4a6ff5;
	white-space: nowrap;
}

.code-btn.is-sent .code-btn-txt {
	color: #8a90a2;
}

/* 主按钮：胶囊形（radius = 高度的一半） */
.btn-main {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 12rpx;
	width: 100%;
	height: 104rpx;
	margin-top: 48rpx;
	border-radius: 52rpx;
	background: linear-gradient(135deg, #4a6ff5, #7d5bee);
	box-shadow: 0 16rpx 40rpx rgba(74, 111, 245, 0.3);
	transition: transform 0.12s ease, box-shadow 0.12s ease, opacity 0.2s ease;
}

.btn-main:active {
	transform: translateY(2rpx);
	box-shadow: 0 8rpx 24rpx rgba(74, 111, 245, 0.26);
}

.btn-main.is-disabled {
	opacity: 0.7;
}

.btn-main-txt {
	font-size: 34rpx;
	font-weight: 600;
	letter-spacing: 4rpx;
	color: #fff;
}

.spinner {
	width: 30rpx;
	height: 30rpx;
	border: 4rpx solid rgba(255, 255, 255, 0.35);
	border-top-color: #fff;
	border-radius: 50%;
	animation: spin 0.7s linear infinite;
}

@keyframes spin {
	to {
		transform: rotate(360deg);
	}
}

.switch-row {
	margin-top: 32rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
}

.switch-tip {
	font-size: 26rpx;
	color: #8a90a2;
}

.switch-link {
	font-size: 26rpx;
	font-weight: 500;
	color: #4a6ff5;
}

/* ===== 底部 ===== */
.spacer {
	flex: 1;
	min-height: 48rpx;
}

.divider {
	display: flex;
	align-items: center;
	gap: 24rpx;
}

.divider-line {
	flex: 1;
	height: 2rpx;
	background: #e3e7f0;
}

.divider-txt {
	flex: none;
	font-size: 24rpx;
	color: #a8aebf;
}

.social {
	display: flex;
	justify-content: center;
	gap: 112rpx;
	margin-top: 44rpx;
}

.social-item {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 18rpx;
}

/* 白底圆形按钮 + 彩色图标（不是彩色圆底 + 白字） */
.social-btn {
	box-sizing: border-box;
	width: 96rpx;
	height: 96rpx;
	border-radius: 50%;
	background: #fff;
	border: 2rpx solid #e6e9f2;
	display: flex;
	align-items: center;
	justify-content: center;
	box-shadow: 0 4rpx 16rpx rgba(26, 29, 41, 0.05);
}

.social-ico {
	width: 46rpx;
	height: 46rpx;
	background-repeat: no-repeat;
	background-position: center;
	background-size: 100% 100%;
}

.social-ico.is-wx {
	background-image: $ico-wx;
}



.social-name {
	font-size: 24rpx;
	color: #8a90a2;
}

/* 协议行：与账号密码登录页同位（底部对齐） */
.agree {
	padding: 52rpx 0 60rpx;
	display: flex;
	justify-content: center;
}
</style>
