<template>
	<view class="page">
		<!-- ===== 品牌区（三端共用） ===== -->
		<view class="brand">
			<!-- #ifdef APP-PLUS -->
			<!-- 连点 5 次改服务器地址：APP 打不开数据时，这里是唯一能操作的地方 -->
			<view class="logo" @click="onLogoTap">
				<text class="logo-glyph">优</text>
			</view>
			<!-- #endif -->
			<!-- #ifndef APP-PLUS -->
			<view class="logo">
				<text class="logo-glyph">优</text>
			</view>
			<!-- #endif -->
			<text class="brand-name">优品商城</text>
			<text class="brand-sub">正品保障 · 极速发货</text>
		</view>

		<!-- ===== H5 / APP：账号密码登录（照 UI 图） =====
		     两端同一套界面与接口；联系方式入口在下方「其他登录方式」里。 -->
		<view class="form">
			<text class="form-title">账号密码登录</text>

			<view class="field" :class="{ 'is-focus': focus === 'username' }">
				<view class="field-ico is-user"></view>
				<input
					class="field-input"
					:value="form.username"
					maxlength="32"
					placeholder="请输入账号 / 手机号"
					placeholder-class="ph"
					cursor-spacing="140"
					:focus="focus === 'username'"
					@input="form.username = $event.detail.value"
					@focus="focus = 'username'"
					@blur="focus = ''"
				/>
			</view>

			<view class="field" :class="{ 'is-focus': focus === 'password' }">
				<view class="field-ico is-lock"></view>
				<input
					class="field-input"
					:password="!showPwd"
					:value="form.password"
					maxlength="32"
					placeholder="请输入密码"
					placeholder-class="ph"
					cursor-spacing="140"
					:focus="focus === 'password'"
					@input="form.password = $event.detail.value"
					@focus="focus = 'password'"
					@blur="focus = ''"
					@confirm="loginByPassword"
				/>
				<view class="field-eye" @click="showPwd = !showPwd">
					<view class="eye-ico" :class="showPwd ? 'is-on' : 'is-off'"></view>
				</view>
			</view>

			<!-- 记住账号 / 注册账号 同一行 -->
			<view class="row">
				<view class="remember" @click="toggleRemember">
					<view class="box" :class="{ 'is-on': remember }">
						<view v-if="remember" class="tick"></view>
					</view>
					<text class="remember-txt">记住账号</text>
				</view>
				<text class="link-sm" @click="goRegister">注册账号</text>
			</view>

			<view class="btn-main" :class="{ 'is-disabled': loading }" @click="loginByPassword">
				<view v-if="loading" class="spinner"></view>
				<text class="btn-main-txt">{{ loading ? '登录中...' : '登录' }}</text>
			</view>

			<!-- 忘记密码（手机号登录入口已挪到下方「其他登录方式」里，避免同一页两个重复入口） -->
			<text class="forgot" @click="goForgot">忘记密码？</text>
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
			<view class="social-item" @click="goPhoneLogin">
				<view class="social-btn">
					<view class="social-ico is-phone"></view>
				</view>
				<text class="social-name">手机号</text>
			</view>
		</view>


		<!-- ===== 协议（三端共用，统一在页面底部） =====
		     ⚠ 标签必须和父级写在同一行：换行留下的空白文本节点会在 H5/APP 里
		     生成一个 ~16px 的行盒，把协议行整体往下顶，和 UI 图对不齐。 -->
		<view class="agree"><agree-check v-model="agreed" :center="true" /></view>
	</view>
</template>

<script>
import { wechatLogin, login, setApiOrigin, resetApiOrigin, getApiOriginInfo } from '@/api/request'
import { K_CONSENT } from '@/common/agreements'
import { startOnboarding, goOnboarding } from '@/common/onboarding'
import AgreeCheck from '@/components/agree-check.vue'

/** 记住账号的存储键：只存账号，绝不存密码 */
const K_REMEMBER = 'login_remember_username'

export default {
	components: { AgreeCheck },
	data() {
		return {
			redirect: '',
			loading: false,
			/** 微信登录进行中（和账号密码登录分开，两个入口各自 loading） */
			wxLoading: false,
			// 品牌 logo 连点计数：够 5 次弹出「服务器地址」设置
			tapCount: 0,
			/** H5 / APP 端账号密码表单 */
			form: { username: '', password: '' },
			focus: '',
			showPwd: false,
			/** 记住账号：默认开，只把账号名留在本机，密码不落盘 */
			remember: true,
			/**
			 * 是否已同意《用户协议》《隐私政策》。
			 * 默认不勾 —— 同意必须是用户主动行为，预勾选在法律上站不住。
			 */
			agreed: false,
		}
	},
	onLoad(options) {
		this.redirect = (options && options.redirect) || ''
		// 已登录过就直接放行进首页，避免每次冷启动都要重新登录
		if (uni.getStorageSync('token')) {
			uni.reLaunch({ url: '/pages/index/index' })
			return
		}
		// 上次勾了「记住账号」→ 回填账号（密码永远不存）
		const saved = uni.getStorageSync(K_REMEMBER)
		if (saved) {
			this.form.username = String(saved)
			this.remember = true
		}
	},
	onShow() {
		// 从协议页点「我已阅读并同意」回来：标记是一次性的，读到就清掉
		const consented = uni.getStorageSync(K_CONSENT)
		if (consented) {
			this.agreed = true
			uni.removeStorageSync(K_CONSENT)
		}
	},
	methods: {
		tip(msg) {
			uni.showToast({ title: msg, icon: 'none' })
		},
		/**
		 * 登录前置校验：必须主动勾选协议。
		 * 放在每个登录入口的最前面，而不是只在按钮上加 disabled ——
		 * 按钮置灰会让用户以为「点不动是坏了」，弹一句说明才知道要勾哪里。
		 */
		ensureAgreed() {
			if (this.agreed) return true
			uni.showToast({ title: '请先阅读并同意用户协议和隐私政策', icon: 'none' })
			return false
		},
		/**
		 * 连点品牌 logo 5 次 → 修改服务器地址（仅 APP）。
		 *
		 * 场景：服务器 IP 变了、或者打出来的包装到了别的网络，
		 * 这时所有接口都连不上，登录页是唯一还能打开的页面。
		 * 把入口放这儿，就不必为了改一个 IP 重新云打包。
		 *
		 * 留空的语义是「恢复默认」，方便改错了退回去。
		 */
		onLogoTap() {
			this.tapCount += 1
			if (this.tapCount < 5) {
				// 从第 3 次起给点反馈，否则用户不知道点着有没有用
				if (this.tapCount >= 3) this.tip(`再点 ${5 - this.tapCount} 次可修改服务器地址`)
				return
			}
			this.tapCount = 0

			const info = getApiOriginInfo()
			uni.showModal({
				title: '服务器地址',
				editable: true,
				content: info.origin,
				placeholderText: 'http://121.40.180.141',
				confirmText: '保存',
				cancelText: '取消',
				success: (r) => {
					if (!r.confirm) return
					// editable 不被支持时 r.content 是 undefined（不是空串），
					// 这里必须区分开，否则会把「不支持编辑」误当成「留空 = 恢复默认」
					if (r.content === undefined) {
						uni.showToast({ title: '当前版本不支持在线修改地址', icon: 'none' })
						return
					}
					const value = r.content.trim()
					// 留空 = 清掉热配置，回到默认地址
					if (!value) return resetApiOrigin()
					const saved = setApiOrigin(value)
					if (!saved) return

					// #ifdef APP-PLUS
					uni.showModal({
						title: '需要重启',
						content: '地址已保存，重启 APP 后生效。',
						confirmText: '立即重启',
						cancelText: '稍后',
						success: (res) => {
							if (res.confirm && typeof plus !== 'undefined') plus.runtime.restart()
						},
					})
					// #endif
				},
			})
		},
		/**
		 * 登录成功后的统一收尾：落 token / userId，再按 redirect 决定回上一页还是首页。
		 */
		afterLogin(res) {
			if (!res || !res.accessToken) throw new Error('登录失败，未获取到令牌')
			uni.setStorageSync('token', res.accessToken)
			uni.setStorageSync('userId', res.user && res.user.id)
			uni.showToast({ title: '登录成功', icon: 'success' })
			/**
			 * 新用户第一次进平台：先去「补充资料」，填完/跳过才进首页。
			 *
			 * 判断依据（昵称是否为空 + 本地有没有结论）见 common/onboarding.js：
			 * 老账号一定有昵称，不会被这个新流程拦一次；主动跳过过的也不会反复弹。
			 *
			 * 这里**优先于 redirect**：带 redirect 来的是「下单/评价前先登录」，
			 * 但新用户连资料都没填，先回去做那件事反而更乱。
			 */
			if (startOnboarding(res.user)) {
				setTimeout(() => goOnboarding(), 500)
				return
			}
			// 带 redirect 跳来的（如写评价前先登录）：登录成功回上一页，保持原上下文；
			// 否则照旧回首页
			if (this.redirect) {
				uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
			} else {
				uni.reLaunch({ url: '/pages/index/index' })
			}
		},
		/** 记住账号开关：勾上只在本机留账号名，取消则连账号一起清掉 */
		toggleRemember() {
			this.remember = !this.remember
			if (!this.remember) uni.removeStorageSync(K_REMEMBER)
		},
		/** H5 / APP · 账号密码登录（两端同一套界面与接口） */
		async loginByPassword() {
			if (this.loading) return
			if (!this.ensureAgreed()) return
			const username = String(this.form.username || '').trim()
			const password = String(this.form.password || '')
			if (!username) return this.tip('请输入账号')
			if (!password) return this.tip('请输入密码')
			this.loading = true
			try {
				const res = await login({ username, password, clientType: 'user' })
				// 登录成功才记住账号：密码写错时不该把账号也留下
				if (this.remember) uni.setStorageSync(K_REMEMBER, username)
				else uni.removeStorageSync(K_REMEMBER)
				this.afterLogin(res)
			} catch (e) {
				// 后端已把「商家账号请到商家端登录」这类具体原因放在 message 里，直接透出
				this.tip((e && e.message) || '登录失败')
			} finally {
				this.loading = false
			}
		},
		/**
		 * H5 / APP · 微信登录。
		 *
		 * APP：拉起微信授权，用**稳定的 openid** 换登录态。
		 *   为什么不用 code：小程序 code 一次性、每次都变，而后端是拿 code 的哈希当
		 *   openid —— 传 code 会每登录一次就新建一个账号；APP 的 openid 稳定，
		 *   加 `app_` 前缀哈希后，同一个人永远落到同一个账号上。
		 * H5：网页端微信登录要走公众号网页授权（AppID + 回调域名），当前后端没接这条链路，
		 *   如实提示改走账号密码，不假装能登。
		 */
		async loginByWechatApp() {
			if (this.wxLoading || this.loading) return
			// #ifndef APP-PLUS
			uni.showModal({
				title: '微信登录',
				content: '网页端暂未接入微信授权，请使用账号密码登录；微信一键登录可在 APP 或小程序内使用。',
				showCancel: false,
				confirmText: '知道了',
			})
			return
			// #endif
			// #ifdef APP-PLUS
			if (!this.ensureAgreed()) return
			this.wxLoading = true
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
			} finally {
				this.wxLoading = false
			}
			// #endif
		},
		goRegister() {
			uni.navigateTo({ url: '/pages/register/index', fail: () => this.tip('打开注册页失败') })
		},
		goForgot() {
			uni.navigateTo({ url: '/pages/forgot/index', fail: () => this.tip('打开找回密码页失败') })
		},
		/**
		 * 去手机号验证码登录页。
		 * 把 redirect 和已经输过的账号一起带过去：账号栏里填的如果就是个手机号，
		 * 到了那边就不用再敲一遍。
		 */
		goPhoneLogin() {
			const acc = String(this.form.username || '').trim()
			const isPhone = /^1[3-9]\d{9}$/.test(acc)
			const qs = []
			if (this.redirect) qs.push('redirect=' + encodeURIComponent(this.redirect))
			if (isPhone) qs.push('phone=' + acc)
			const url = '/pages/login/phone' + (qs.length ? '?' + qs.join('&') : '')
			uni.navigateTo({ url, fail: () => this.tip('打开手机号登录页失败') })
		},
	},
}
</script>

<style lang="scss" scoped>
/* ===== 图标：内联 SVG → base64 data URI =====
   为什么不用 <svg> 标签：uni-app 模板里写裸 svg 在小程序端不成立；
   为什么不用字体图标：多一份字体文件，且 APP 端首屏会闪一下方框。
   data URI 在 H5 / APP 的 webview 里表现完全一致。 */
$ico-user: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOWFhMWI0IiBzdHJva2Utd2lkdGg9IjEuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48Y2lyY2xlIGN4PSIxMiIgY3k9IjgiIHI9IjMuNiIvPjxwYXRoIGQ9Ik00LjggMjBjLjYtMy43IDMuNi01LjYgNy4yLTUuNnM2LjYgMS45IDcuMiA1LjYiLz48L3N2Zz4=");
$ico-lock: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOWFhMWI0IiBzdHJva2Utd2lkdGg9IjEuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48cmVjdCB4PSI0LjUiIHk9IjEwLjUiIHdpZHRoPSIxNSIgaGVpZ2h0PSI5LjUiIHJ4PSIyLjYiLz48cGF0aCBkPSJNOC4yIDEwLjVWNy44YTMuOCAzLjggMCAwIDEgNy42IDB2Mi43Ii8+PC9zdmc+");
$ico-eye: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOWFhMWI0IiBzdHJva2Utd2lkdGg9IjEuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48cGF0aCBkPSJNMi41IDEyUzYgNS44IDEyIDUuOCAyMS41IDEyIDIxLjUgMTIgMTggMTguMiAxMiAxOC4yIDIuNSAxMiAyLjUgMTJaIi8+PGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iMi44Ii8+PC9zdmc+");
$ico-eyeoff: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOWFhMWI0IiBzdHJva2Utd2lkdGg9IjEuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48cGF0aCBkPSJNMi41IDEyUzYgNS44IDEyIDUuOCAyMS41IDEyIDIxLjUgMTIgMTggMTguMiAxMiAxOC4yIDIuNSAxMiAyLjUgMTJaIi8+PGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iMi44Ii8+PHBhdGggZD0iTTQuMiAxOS44IDE5LjggNC4yIi8+PC9zdmc+");
$ico-wx: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PGVsbGlwc2UgY3g9IjEyLjYiIGN5PSIxMy4yIiByeD0iOS42IiByeT0iOC4xIiBmaWxsPSIjMDdDMTYwIi8+PGVsbGlwc2UgY3g9IjIzLjIiIGN5PSIyMS4yIiByeD0iNy4zIiByeT0iNi4zIiBmaWxsPSIjMDdDMTYwIi8+PGVsbGlwc2UgY3g9IjIzLjIiIGN5PSIyMS4yIiByeD0iNy4zIiByeT0iNi4zIiBmaWxsPSIjZmZmIiBvcGFjaXR5PSIuOSIvPjxlbGxpcHNlIGN4PSIyMy4yIiBjeT0iMjEuMiIgcng9IjYuNiIgcnk9IjUuNiIgZmlsbD0iIzA3QzE2MCIvPjxjaXJjbGUgY3g9IjkuMyIgY3k9IjExLjEiIHI9IjEuMzUiIGZpbGw9IiNmZmYiLz48Y2lyY2xlIGN4PSIxNS45IiBjeT0iMTEuMSIgcj0iMS4zNSIgZmlsbD0iI2ZmZiIvPjxjaXJjbGUgY3g9IjIwLjYiIGN5PSIxOS42IiByPSIxLjEiIGZpbGw9IiNmZmYiLz48Y2lyY2xlIGN4PSIyNS44IiBjeT0iMTkuNiIgcj0iMS4xIiBmaWxsPSIjZmZmIi8+PC9zdmc+");
$ico-wx-white: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PGVsbGlwc2UgY3g9IjEyLjYiIGN5PSIxMy4yIiByeD0iOS42IiByeT0iOC4xIiBmaWxsPSIjZmZmIi8+PGVsbGlwc2UgY3g9IjIzLjIiIGN5PSIyMS4yIiByeD0iOC4yIiByeT0iNy4yIiBmaWxsPSIjNWI2Y2YyIi8+PGVsbGlwc2UgY3g9IjIzLjIiIGN5PSIyMS4yIiByeD0iNyIgcnk9IjYiIGZpbGw9IiNmZmYiLz48Y2lyY2xlIGN4PSI5LjMiIGN5PSIxMS4xIiByPSIxLjQiIGZpbGw9IiM1YjZjZjIiLz48Y2lyY2xlIGN4PSIxNS45IiBjeT0iMTEuMSIgcj0iMS40IiBmaWxsPSIjNWI2Y2YyIi8+PGNpcmNsZSBjeD0iMjAuNiIgY3k9IjE5LjYiIHI9IjEuMSIgZmlsbD0iIzViNmNmMiIvPjxjaXJjbGUgY3g9IjI1LjgiIGN5PSIxOS42IiByPSIxLjEiIGZpbGw9IiM1YjZjZjIiLz48L3N2Zz4=");
$ico-phone: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOWFhMWI0IiBzdHJva2Utd2lkdGg9IjEuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBkPSJNMjIgMTYuOTJ2M2EyIDIgMCAwIDEtMi4xOCAyIDE5Ljc5IDE5Ljc5IDAgMCAxLTguNjMtMy4wNyAxOS41IDE5LjUgMCAwIDEtNi02QTE5Ljc5IDE5Ljc5IDAgMCAxIDIuMDggNC4xOCAyIDIgMCAwIDEgNC4wNiAyaDNhMiAyIDAgMCAxIDIgMS43MmMuMTMuOTYuMzYgMS45LjcgMi44MWEyIDIgMCAwIDEtLjQ1IDIuMTFMOC4wOSA5LjkxYTE2IDE2IDAgMCAwIDYgNmwxLjI3LTEuMjdhMiAyIDAgMCAxIDIuMTEtLjQ1Yy45MS4zNCAxLjg1LjU3IDIuODEuN0EyIDIgMCAwIDEgMjIgMTYuOTJ6Ii8+PC9zdmc+");

.page {
	min-height: 100vh;
	/* UI 图底色：#F8F9FC → #F2F4FA 竖向渐变，不是纯白也不是纯灰 */
	background: linear-gradient(180deg, #f8f9fc 0%, #f2f4fa 100%);
	display: flex;
	flex-direction: column;
	box-sizing: border-box;
	padding: 0 56rpx;
}

/* ===== 品牌区 ===== */
.brand {
	/* UI 图 64px；APP 再让开状态栏，H5 桌面下 --nav-top 为 0，与 UI 图完全一致 */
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

/* 输入框之间、以及标题到第一个输入框，间距统一 14px（照 UI 图实测） */
.field {
	position: relative;
	display: flex;
	align-items: center;
	/* ⚠ 必须 border-box：height 是「含描边的总高」，否则 52px 会变成 53px，
	   一路把下面的按钮/分割线顶下去，和 UI 图差 10 多像素 */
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

.field-ico.is-user {
	background-image: $ico-user;
}

.field-ico.is-lock {
	background-image: $ico-lock;
}

.field-input {
	flex: 1;
	min-width: 0;
	height: 100%;
	/* 左边让开图标位（UI 图 padding-left: 45px） */
	padding: 0 32rpx 0 90rpx;
	font-size: 30rpx;
	color: var(--text-1);
}

.ph {
	color: #b6bccd;
	font-size: 30rpx;
}

.field-eye {
	position: absolute;
	right: 28rpx;
	top: 50%;
	transform: translateY(-50%);
	width: 44rpx;
	height: 44rpx;
	display: flex;
	align-items: center;
	justify-content: center;
}

.eye-ico {
	width: 44rpx;
	height: 44rpx;
	background-repeat: no-repeat;
	background-position: center;
	background-size: 100% 100%;
}

.eye-ico.is-off {
	background-image: $ico-eye;
}

.eye-ico.is-on {
	background-image: $ico-eyeoff;
}

/* 记住账号 + 注册账号 */
.row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-top: 32rpx;
}

.remember {
	display: flex;
	align-items: center;
	gap: 16rpx;
}

.box {
	box-sizing: border-box;
	width: 34rpx;
	height: 34rpx;
	border-radius: 10rpx;
	border: 3rpx solid #cfd4e2;
	background: #fff;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: background 0.15s ease, border-color 0.15s ease;
}

.box.is-on {
	background: linear-gradient(135deg, #4a6ff5, #7d5bee);
	border-color: transparent;
}

/* 对勾用两条边框旋转画：✓ 字符在不同机型上粗细/基线不一致 */
.tick {
	width: 15rpx;
	height: 8rpx;
	border-left: 3rpx solid #fff;
	border-bottom: 3rpx solid #fff;
	transform: rotate(-45deg) translate(1rpx, -1rpx);
}

.remember-txt {
	font-size: 26rpx;
	color: #8a90a2;
}

.link-sm {
	font-size: 26rpx;
	font-weight: 500;
	color: #4a6ff5;
}

/* 主按钮：胶囊形（UI 图 radius 26px = 高度的一半） */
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

/* 忘记密码：单个居中链接 */
.forgot {
	display: block;
	margin-top: 32rpx;
	text-align: center;
	font-size: 28rpx;
	color: #4a6ff5;
}

/* ===== 底部（把其他登录方式压到页面下方） ===== */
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

.social-ico.is-phone {
	background-image: $ico-phone;
}

.social-name {
	font-size: 24rpx;
	color: #8a90a2;
}


/* ===== 协议（页面底部，三端共用） ===== */
.agree {
	margin: 52rpx 0 calc(60rpx + env(safe-area-inset-bottom));
	text-align: center;
}
</style>