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
				<text class="brand-name">找回密码</text>
				<text class="brand-slogan">用验证码重置你的登录密码</text>
			</view>
		</view>

		<!-- 表单区 -->
		<view class="form-wrap">
			<view class="field" :class="{ 'is-focus': focus === 'account' && !errOf('account') }">
				<text class="field-icon">账号</text>
				<input
					class="field-input"
					:value="form.account"
					maxlength="100"
					placeholder="用户名或邮箱"
					placeholder-class="ph"
					cursor-spacing="160"
					:focus="focus === 'account'"
					@input="form.account = $event.detail.value"
					@focus="focus = 'account'"
					@blur="focus = ''"
				/>
				<view v-if="form.account" class="field-clear" @click="form.account = ''">✕</view>
			</view>
			<text v-if="errOf('account')" class="err">{{ errOf('account') }}</text>

			<view class="field" :class="{ 'is-focus': focus === 'code' && !errOf('code') }">
				<text class="field-icon">验证码</text>
				<input
					class="field-input code-input"
					type="number"
					maxlength="6"
					:value="form.code"
					placeholder="6 位验证码"
					placeholder-class="ph"
					cursor-spacing="160"
					:focus="focus === 'code'"
					@input="form.code = $event.detail.value"
					@focus="focus = 'code'"
					@blur="focus = ''"
				/>
				<text class="code-hint">管理员发放</text>
			</view>
			<text v-if="errOf('code')" class="err">{{ errOf('code') }}</text>

			<view
				class="field"
				:class="{
					'is-focus': (focus === 'newPassword' || focus === 'confirm') && !errOf('newPassword'),
				}"
			>
				<text class="field-icon">新密码</text>
				<input
					class="field-input"
					:type="showNew ? 'text' : 'password'"
					maxlength="32"
					:value="form.newPassword"
					placeholder="6-32 位新密码"
					placeholder-class="ph"
					cursor-spacing="160"
					:focus="focus === 'newPassword'"
					@input="form.newPassword = $event.detail.value"
					@focus="focus = 'newPassword'"
					@blur="focus = ''"
				/>
				<view v-if="form.newPassword" class="field-eye" @click="showNew = !showNew">
					<text>{{ showNew ? '🙈' : '👁' }}</text>
				</view>
			</view>
			<text v-if="errOf('newPassword')" class="err">{{ errOf('newPassword') }}</text>

			<view class="field">
				<text class="field-icon">确认</text>
				<input
					class="field-input"
					:type="showConfirm ? 'text' : 'password'"
					maxlength="32"
					:value="form.confirm"
					placeholder="再次输入新密码"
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

			<view class="submit" :class="{ 'is-disabled': loading }" @click="doReset">
				<view v-if="loading" class="spinner"></view>
				<text>{{ loading ? '提交中...' : '重置密码' }}</text>
			</view>
		</view>

		<view class="foot">
			<text class="foot-text">想起来了？</text>
			<text class="foot-link" @click="goLogin">返回登录</text>
		</view>
	</view>
</template>

<script>
import { resetPassword } from '@/api/request'

export default {
	data() {
		return {
			form: { account: '', code: '', newPassword: '', confirm: '' },
			focus: '',
			showNew: false,
			showConfirm: false,
			loading: false,
			errors: {},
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
			const { account, code, newPassword, confirm } = this.form
			if (!account.trim()) e.account = '请输入用户名或邮箱'
			if (!code.trim()) e.code = '请输入验证码'
			else if (!/^\d{6}$/.test(code.trim())) e.code = '验证码为 6 位数字'

			if (!newPassword) e.newPassword = '请输入新密码'
			else if (newPassword.length < 6) e.newPassword = '密码至少 6 位'
			else if (newPassword.length > 32) e.newPassword = '密码最多 32 位'

			if (confirm !== newPassword) e.confirm = '两次输入的密码不一致'

			this.errors = e
			return Object.keys(e).length === 0
		},
		async doReset() {
			if (this.loading) return
			if (!this.validate()) {
				uni.showToast({ title: '请检查表单填写', icon: 'none' })
				return
			}
			this.loading = true
			try {
				await resetPassword({
					account: this.form.account.trim(),
					code: this.form.code.trim(),
					newPassword: this.form.newPassword,
				})
				uni.showToast({ title: '密码已重置，请登录', icon: 'success' })
				setTimeout(() => this.goLogin(), 800)
			} catch (err) {
				uni.showToast({ title: (err && err.message) || '重置失败', icon: 'none' })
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
	width: 92rpx;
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

.code-input {
	font-variant-numeric: tabular-nums;
	letter-spacing: 6rpx;
}

.code-hint {
	flex: none;
	font-size: 20rpx;
	color: var(--text-3);
	background: var(--brand-weak);
	padding: 6rpx 14rpx;
	border-radius: var(--radius-pill);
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
	padding: 44rpx 48rpx calc(32rpx + env(safe-area-inset-bottom));
	text-align: center;
	font-size: 25rpx;
}

.foot-text {
	color: var(--text-2);
}

.foot-link {
	color: var(--brand);
	font-weight: 600;
}
</style>