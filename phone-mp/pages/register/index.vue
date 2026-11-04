<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶部品牌区（与登录页同款） -->
		<view class="hero">
			<view class="nav-back" @click="goBack">
				<text class="nav-back-icon">‹</text>
			</view>
			<view class="brand">
				<view class="brand-logo">
					<text class="brand-logo-glyph">优</text>
				</view>
				<text class="brand-name">注册账号</text>
				<text class="brand-slogan">开启你的优品使用体验</text>
			</view>
		</view>

		<!-- 表单区 -->
		<view class="form-wrap">
			<view class="field" :class="{ 'is-focus': focus === 'username' && !errOf('username') }">
				<text class="field-icon">账号</text>
				<input
					class="field-input"
					:value="form.username"
					maxlength="32"
					placeholder="3-32 位用户名"
					placeholder-class="ph"
					cursor-spacing="160"
					:focus="focus === 'username'"
					@input="form.username = $event.detail.value"
					@focus="focus = 'username'"
					@blur="focus = ''"
				/>
				<view v-if="form.username" class="field-clear" @click="form.username = ''">✕</view>
			</view>
			<text v-if="errOf('username')" class="err">{{ errOf('username') }}</text>

			<view class="field" :class="{ 'is-focus': focus === 'phone' && !errOf('phone') }">
				<text class="field-icon">手机</text>
				<input
					class="field-input"
					type="number"
					maxlength="11"
					:value="form.phone"
					placeholder="请输入 11 位手机号"
					placeholder-class="ph"
					cursor-spacing="160"
					:focus="focus === 'phone'"
					@input="form.phone = $event.detail.value"
					@focus="focus = 'phone'"
					@blur="focus = ''"
				/>
				<view v-if="form.phone" class="field-clear" @click="form.phone = ''">✕</view>
			</view>
			<text v-if="errOf('phone')" class="err">{{ errOf('phone') }}</text>

			<view class="field" :class="{ 'is-focus': focus === 'email' && !errOf('email') }">
				<text class="field-icon">邮箱</text>
				<input
					class="field-input"
					type="email"
					:value="form.email"
					placeholder="选填，用于找回密码"
					placeholder-class="ph"
					cursor-spacing="160"
					:focus="focus === 'email'"
					@input="form.email = $event.detail.value"
					@focus="focus = 'email'"
					@blur="focus = ''"
				/>
				<view v-if="form.email" class="field-clear" @click="form.email = ''">✕</view>
			</view>
			<text v-if="errOf('email')" class="err">{{ errOf('email') }}</text>

			<view
				class="field"
				:class="{
					'is-focus': (focus === 'password' || focus === 'confirm') && !errOf('password'),
				}"
			>
				<text class="field-icon">密码</text>
				<input
					class="field-input"
					:type="showPwd ? 'text' : 'password'"
					maxlength="32"
					:value="form.password"
					placeholder="6-32 位密码"
					placeholder-class="ph"
					cursor-spacing="160"
					:focus="focus === 'password'"
					@input="form.password = $event.detail.value"
					@focus="focus = 'password'"
					@blur="focus = ''"
				/>
				<view v-if="form.password" class="field-eye" @click="showPwd = !showPwd">
					<text>{{ showPwd ? '🙈' : '👁' }}</text>
				</view>
			</view>
			<text v-if="errOf('password')" class="err">{{ errOf('password') }}</text>

			<view class="field">
				<text class="field-icon">确认</text>
				<input
					class="field-input"
					:type="showConfirm ? 'text' : 'password'"
					maxlength="32"
					:value="form.confirm"
					placeholder="再次输入密码"
					placeholder-class="ph"
					cursor-spacing="160"
					:focus="focus === 'confirm'"
					@input="form.confirm = $event.detail.value"
					@focus="focus = 'confirm'"
					@blur="focus = ''"
				/>
				<view v-if="form.confirm" class="field-eye" @click="showConfirm = !showConfirm">
					<text>{{ showConfirm ? '🙈' : '👁' }}</text>
				</view>
			</view>
			<text v-if="errOf('confirm')" class="err">{{ errOf('confirm') }}</text>

			<view class="submit" :class="{ 'is-disabled': loading }" @click="doRegister">
				<view v-if="loading" class="spinner"></view>
				<text>{{ loading ? '注册中...' : '注 册' }}</text>
			</view>
		</view>

		<view class="foot">
			<!-- 协议勾选统一放页面底部 -->
			<agree-check v-model="agreed" :center="true" />
			<view class="foot-login">
				<text class="foot-text">已有账号？</text>
				<text class="foot-link" @click="goLogin">去登录</text>
			</view>
		</view>
	</view>
</template>

<script>
import { register } from '@/api/request'
import { K_CONSENT } from '@/common/agreements'
import AgreeCheck from '@/components/agree-check.vue'

export default {
	components: { AgreeCheck },
	data() {
		return {
			form: { username: '', phone: '', email: '', password: '', confirm: '' },
			focus: '',
			showPwd: false,
			showConfirm: false,
			loading: false,
			errors: {},
			/** 是否已同意协议：默认不勾，必须用户主动勾选 */
			agreed: false,
		}
	},
	onShow() {
		// 从协议页点「我已阅读并同意」回来：标记一次性，读到即清
		const consented = uni.getStorageSync(K_CONSENT)
		if (consented) {
			this.agreed = true
			uni.removeStorageSync(K_CONSENT)
		}
	},
	methods: {
		goBack() {
			uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/login/index' }) })
		},
		goLogin() {
			uni.navigateBack({ delta: 1 })
		},
		errOf(key) {
			return this.errors[key] || ''
		},
		validate() {
			const e = {}
			const { username, phone, email, password, confirm } = this.form
			if (!username.trim()) e.username = '请输入用户名'
			else if (username.trim().length < 3) e.username = '用户名至少 3 位'
			else if (username.trim().length > 32) e.username = '用户名最多 32 位'

			if (!phone.trim()) e.phone = '请输入手机号'
			else if (!/^1[3-9]\d{9}$/.test(phone.trim())) e.phone = '请输入正确的 11 位手机号'

			if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) e.email = '邮箱格式不正确'

			if (!password) e.password = '请输入密码'
			else if (password.length < 6) e.password = '密码至少 6 位'
			else if (password.length > 32) e.password = '密码最多 32 位'

			if (confirm !== password) e.confirm = '两次输入的密码不一致'

			this.errors = e
			return Object.keys(e).length === 0
		},
		async doRegister() {
			if (this.loading) return
			// 协议优先于表单校验：连协议都没同意，纠表单细节没有意义
			if (!this.agreed) {
				uni.showToast({ title: '请先阅读并同意用户协议和隐私政策', icon: 'none' })
				return
			}
			if (!this.validate()) {
				uni.showToast({ title: '请检查表单填写', icon: 'none' })
				return
			}
			this.loading = true
			try {
				await register({
					username: this.form.username.trim(),
					phone: this.form.phone.trim(),
					password: this.form.password,
					email: this.form.email.trim() || undefined,
					clientType: 'user',
				})
				uni.showToast({ title: '注册成功，请登录', icon: 'success' })
				setTimeout(() => this.goLogin(), 800)
			} catch (err) {
				uni.showToast({ title: (err && err.message) || '注册失败', icon: 'none' })
			} finally {
				this.loading = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	display: flex;
	flex-direction: column;
	box-sizing: border-box;
	padding-bottom: env(safe-area-inset-bottom);
}

/* ===== 顶栏品牌区（与登录页同款） ===== */
.hero {
	position: relative;
	padding: 90rpx 48rpx 56rpx;
	/* 90rpx 是按 Android 25px 状态栏给的视觉值，换成运行时精确高度，iOS 不会再顶进状态栏 */
	padding-top: calc(90rpx - 25px + var(--nav-top));
	background: linear-gradient(180deg, #eaf2ff 0%, var(--bg-page) 100%);
	display: flex;
	flex-direction: column;
	align-items: center;
}

.nav-back {
	position: absolute;
	top: calc(20rpx + var(--nav-top));
	left: 24rpx;
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.9);
	border: 1rpx solid rgba(0, 0, 0, 0.04);
	box-shadow: 0 6rpx 18rpx rgba(37, 99, 235, 0.1);
}

.nav-back-icon {
	font-size: 46rpx;
	line-height: 1;
	color: var(--text-1);
	margin-top: -4rpx;
}

.brand {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
}

.brand-logo {
	width: 128rpx;
	height: 128rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 34rpx;
	background: linear-gradient(135deg, #2563eb, #6d5bff);
	box-shadow: 0 14rpx 36rpx rgba(37, 99, 235, 0.3);
}

.brand-logo-glyph {
	font-size: 62rpx;
	font-weight: 800;
	color: #fff;
}

.brand-name {
	margin-top: 2rpx;
	font-size: 40rpx;
	font-weight: 800;
	letter-spacing: 4rpx;
	color: var(--text-1);
}

.brand-slogan {
	font-size: 22rpx;
	color: var(--text-3);
	letter-spacing: 2rpx;
}

/* ===== 表单区 ===== */
.form-wrap {
	flex: 1;
	padding: 24rpx 48rpx 0;
}

.field {
	display: flex;
	align-items: center;
	gap: 20rpx;
	height: 100rpx;
	padding: 0 28rpx;
	margin-top: 24rpx;
	background: #f5f7fa;
	border-radius: 18rpx;
	border: 2rpx solid transparent;
	transition: border-color 0.2s ease, background 0.2s ease;
}

.field.is-focus {
	border-color: var(--brand);
	background: #fff;
}

.field-icon {
	flex: none;
	width: 68rpx;
	text-align: center;
	font-size: 24rpx;
	color: var(--text-2);
	letter-spacing: 1rpx;
}

.field-input {
	flex: 1;
	height: 100%;
	font-size: 30rpx;
	color: var(--text-1);
}

.ph {
	color: #b4bfd0;
}

.field-clear,
.field-eye {
	flex: none;
	width: 44rpx;
	height: 44rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
}

.field-clear {
	background: #dbe1ea;
	color: #fff;
	font-size: 20rpx;
}

.field-eye {
	font-size: 30rpx;
}

.field-eye text {
	line-height: 1;
}

.err {
	display: block;
	margin: 10rpx 12rpx 4rpx;
	font-size: 22rpx;
	color: var(--price);
}

.submit {
	margin-top: 44rpx;
	height: 98rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 14rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand), #6d5bff);
	color: #fff;
	font-size: 32rpx;
	font-weight: 700;
	letter-spacing: 4rpx;
	box-shadow: 0 14rpx 32rpx rgba(37, 99, 235, 0.26);
	transition: transform 0.15s ease, opacity 0.2s ease;
}

.submit:active {
	transform: scale(0.98);
}

.submit.is-disabled {
	opacity: 0.7;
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

/* ===== 底部 ===== */
.foot {
	padding: 30rpx 48rpx calc(32rpx + env(safe-area-inset-bottom));
	text-align: center;
	font-size: 25rpx;
}

/* 协议勾选 + 「已有账号？去登录」上下两行，各自居中 */
.foot-login {
	margin-top: 6rpx;
}

.foot-text {
	color: var(--text-2);
}

.foot-link {
	color: var(--brand);
	font-weight: 600;
}
</style>