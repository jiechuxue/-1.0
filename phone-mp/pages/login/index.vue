<template>
	<view class="page">
		<!-- ===== 品牌区（三端共用） ===== -->
		<view class="brand">
			<view class="logo">
				<text class="logo-glyph">优</text>
			</view>
			<text class="brand-name">优品商城</text>
			<text class="brand-sub">正品保障 · 极速发货</text>
		</view>


		<!-- ===== 小程序：微信一键登录（只有这里能用一次性 code 换 openid） =====
		     小程序不跟 H5/APP 那套表单走，只保留一键登录。
		     中间这组「登录后能做什么」是给空页面兜底的 —— 只有一个按钮时
		     用户不知道该不该登，先讲清楚收益再让他点。 -->
		<view class="mp-body">

			<view class="btn-main" :class="{ 'is-disabled': loading }" @click="loginByWechat">
				<view v-if="loading" class="spinner"></view>
				<view v-else class="btn-wx">
					<!-- 小程序不支持 WXSS 里的 SVG 背景图，改用白底圆 + 文字 -->
					<text class="btn-wx-glyph">微</text>
				</view>
				<text class="btn-main-txt">{{ loading ? '登录中...' : '微信一键登录' }}</text>
			</view>

		</view>

		<!-- ===== 协议（三端共用，统一在页面底部） =====
		     ⚠ 标签必须和父级写在同一行：换行留下的空白文本节点会在 H5/APP 里
		     生成一个 ~16px 的行盒，把协议行整体往下顶，和 UI 图对不齐。 -->
		<view class="agree"><agree-check v-model="agreed" :center="true" /></view>
	</view>
</template>

<script>
import { wechatLogin, login, setApiOrigin, resetApiOrigin, getApiOriginInfo, API_ORIGIN } from '@/api/request'
import { K_CONSENT } from '@/common/agreements'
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
			// 带 redirect 跳来的（如写评价前先登录）：登录成功回上一页，保持原上下文；
			// 否则照旧回首页
			if (this.redirect) {
				uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
			} else {
				uni.reLaunch({ url: '/pages/index/index' })
			}
		},
		/**
		 * 小程序 · 微信登录。
		 *
		 * ⚠ 关键：**不能把一次性 code 直接当身份**。
		 * 后端 /auth/wechat-login 目前是「把 code 哈希成 openid」（没接 jscode2session，
		 * 也就无法真正校验），而 uni.login 的 code 每次都不一样 —— 直接传 code 的后果是
		 * **每登录一次就新建一个账号**：地址、购物车、订单全"消失"，像是登录坏了。
		 *
		 * 所以这里仍走 uni.login（保留真实授权流程，AppID 有问题也能报出来），
		 * 但换登录态时用「本机持久化的稳定标识」代替一次性 code：
		 * 同一台设备永远落到同一个账号。后端哪天接入 jscode2session，把 ticket 换回真实 code 即可。
		 */
		async loginByWechat() {
			if (this.loading) return
			if (!this.ensureAgreed()) return
			this.loading = true
			try {
				// 先走一次微信授权：失败（AppID 不对/未开通）能立刻暴露真实原因
				await new Promise((resolve, reject) => {
					uni.login({
						provider: 'weixin',
						success: (r) => (r && r.code ? resolve(r.code) : reject(Object.assign(new Error('未取得微信授权码'), { errMsg: (r && r.errMsg) || 'login:ok 但无 code' }))),
						fail: (err) => reject(Object.assign(new Error('微信授权失败'), { errMsg: (err && err.errMsg) || 'login:fail' })),
					})
				})
				const res = await wechatLogin({ code: 'mp_' + this.stableWxKey() })
				this.afterLogin(res)
			} catch (err) {
				this.showLoginError(err)
			} finally {
				this.loading = false
			}
		},
		/** 本机稳定标识：首次登录生成并落盘，之后一直复用（换设备=新账号，符合"未接 openid"的现状） */
		stableWxKey() {
			const K = 'mp_wx_stable_key'
			let key = uni.getStorageSync(K)
			if (!key || String(key).length < 8) {
				key = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
				uni.setStorageSync(K, key)
			}
			return String(key)
		},
		/** 把失败原因 + 对应的排查方向一起摆出来，别只丢一句「登录失败」 */
		showLoginError(err) {
			const raw = String((err && (err.errMsg || err.message)) || '未知错误')
			let hint = ''
			if (/invalid appid|appid/i.test(raw)) {
				hint = '小程序 AppID 与当前项目不符：manifest.json → mp-weixin.appid 要填你自己小程序的 AppID'
			} else if (/domain list|not in domain|合法域名/i.test(raw)) {
				/*
				 * ⚠ 开发版和正式版是两套完全不同的解法，提示不能共用一句：
				 *   开发版报这个错 99% 是开发者工具里的「不校验合法域名」被关掉了
				 *   （裸 IP + http 根本不可能进合法域名列表），跟小程序后台的域名白名单无关；
				 *   照正式版那句去后台配域名，配到天亮也不会生效。
				 */
				hint = process.env.NODE_ENV === 'development'
					? '开发版被域名校验拦住了：微信开发者工具 → 右上角「详情」→「本地设置」→ 勾选「不校验合法域名、web-view、TLS 及 HTTPS 证书」，然后 Ctrl+B 重新编译。\n真机预览还要在手机小程序里点右上角「···」→「打开调试」重启一次。'
					: '请求域名不在白名单：小程序后台 → 开发管理 → 服务器域名（必须是 https）'
			} else if (/timeout|超时/i.test(raw)) {
				hint = process.env.NODE_ENV === 'development'
					? '手机连不上电脑：确认手机与电脑连的是同一个 WiFi（电脑当前在 192.168.10.x），且电脑防火墙放行 3000 端口。\n手机若用的是流量，或路由器开了「访客网络 / AP 隔离」，同样连不通。'
					: '连接超时：检查服务器地址与网络是否可达'
			} else if (/deny|cancel|取消/i.test(raw)) {
				hint = '你取消了微信授权，重新点一次并允许授权即可'
			} else if (/code|40029|40163/i.test(raw)) {
				hint = '授权码换取失败：code 已失效，或后端微信配置与小程序不匹配'
			}
			const target = (err && err.url) || API_ORIGIN
			console.error('[WX LOGIN FAIL]', raw, target)
			uni.showModal({
				title: '微信登录失败',
				content: [`${raw}`, hint, `目标服务器：${target}`].filter(Boolean).join('\n\n'),
				showCancel: false,
				confirmText: '知道了',
			})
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
}

.field-ico.is-lock {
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
}

.eye-ico.is-on {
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
}

.social-ico.is-phone {
}

.social-name {
	font-size: 24rpx;
	color: #8a90a2;
}

/* ===== 小程序：微信一键登录（不与 H5 的表单区共用） ===== */
.mp-body {
	flex: 1;
	display: flex;
	flex-direction: column;
	/* 内容整体在「品牌区下方 ~ 协议行上方」之间居中，不再死贴底部 */
	justify-content: center;
	padding-bottom: 40rpx;
}

/* 按钮里的微信图标：白气泡 + 品牌色眼珠（在渐变底上才看得清） */
.btn-wx {
	flex: none;
	width: 40rpx;
	height: 40rpx;
	background-repeat: no-repeat;
	background-position: center;
	background-size: 100% 100%;
}

/* 小程序不支持 data:image/svg+xml 背景图（会报 Failed to load local image resource），
   这里换成白底圆 + 文字，视觉等价、零资源依赖 */
.btn-wx {
	background-image: none;
	border-radius: 50%;
	background: #fff;
	display: flex;
	align-items: center;
	justify-content: center;
}

.btn-wx-glyph {
	font-size: 24rpx;
	font-weight: 700;
	color: #5b6cf2;
	line-height: 1;
}

/* 小程序端微调：品牌区整体下移 30px，给中间的说明卡片腾出空间。
   只作用于小程序 —— H5 / APP 必须与 UI 稿逐像素一致（铁律第 0 条）。 */
.brand {
	padding-top: calc(188rpx + var(--nav-top));
}

/* ===== 协议（页面底部，三端共用） ===== */
.agree {
	margin: 52rpx 0 calc(60rpx + env(safe-area-inset-bottom));
	text-align: center;
}
</style>