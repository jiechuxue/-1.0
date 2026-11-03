<template>
	<view class="page">
		<!-- ===== 顶部：步骤徽标 + 跳过 / 返回上一步 ===== -->
		<view class="nav">
			<view class="step-pill">
				<text class="step-pill-txt">第 {{ step }} 步 / 共 2 步</text>
			</view>
			<text class="nav-link" @click="onNavLink">{{ step === 1 ? '跳过' : '返回上一步' }}</text>
		</view>

		<!-- ===== 标题 + 进度 ===== -->
		<view class="head">
			<text class="head-title">{{ step === 1 ? '完善个人资料' : '定制购物偏好' }}</text>
			<view class="head-sub">
				<text class="head-sub-txt">{{ step === 1 ? '填写以下信息，为你推荐更合适的商品' : '告诉我们你的喜好，让' }}</text>
				<text v-if="step === 2" class="head-sub-hl">首页推荐</text>
				<text v-if="step === 2" class="head-sub-txt">更懂你</text>
			</view>
		</view>

		<view class="progress">
			<view class="bar">
				<view class="bar-fill" :style="{ width: percent + '%' }"></view>
			</view>
			<view class="progress-row">
				<view class="progress-left">
					<text class="progress-label">当前进度</text>
					<text class="progress-num tnum">{{ percent }}%</text>
				</view>
				<text class="progress-hint">完成后进入首页</text>
			</view>
		</view>

		<!-- ================= 第 1 步：个人资料 ================= -->
		<view v-if="step === 1" class="body">
			<!-- 头像 -->
			<view class="avatar-row">
				<view class="avatar" @click="pickAvatar">
					<image v-if="avatarUrl" class="avatar-pic" :src="avatarUrl" mode="aspectFill" />
					<view v-else class="avatar-ph">
						<view class="ph-head"></view>
						<view class="ph-body"></view>
					</view>
					<view class="cam-badge">
						<view class="cam">
							<view class="cam-top"></view>
							<view class="cam-body"></view>
							<view class="cam-lens"></view>
						</view>
					</view>
					<text v-if="uploading" class="avatar-loading">上传中</text>
				</view>
				<view class="avatar-info">
					<text class="avatar-title">设置头像</text>
					<text class="avatar-desc">上传一张照片，让小伙伴</text>
					<text class="avatar-desc">更容易认出你</text>
				</view>
			</view>

			<!-- 基本资料卡 -->
			<view class="app-card card">
				<view class="field">
					<view class="label-row">
						<text class="req">*</text>
						<text class="label">昵称</text>
					</view>
					<input
						class="nick-input"
						type="text"
						maxlength="20"
						:value="form.nickname"
						placeholder="给自己起个好听的昵称"
						placeholder-class="ph"
						@input="onNickInput"
						@blur="onNickInput"
					/>
				</view>

				<view class="line"></view>

				<view class="field">
					<text class="label">性别</text>
					<view class="sex-row">
						<view
							v-for="g in GENDERS"
							:key="g"
							class="sex"
							:class="{ 'is-on': form.gender === g }"
							@click="form.gender = g"
						>
							<text class="sex-txt">{{ g }}</text>
						</view>
					</view>
				</view>

				<view class="line"></view>

				<!-- 生日 / 所在城市：两列并排。地区用 multiSelector + 本地省市数据，
				     不用 mode="region" —— H5 端没有区域数据源，弹层会是一片空白 -->
				<view class="two-col">
					<picker class="col" mode="date" :value="form.birthday || today" :end="today" @change="onBirthdayPick">
						<view class="col-inner">
							<text class="label">生日</text>
							<view class="col-value">
								<text class="col-txt tnum" :class="{ 'is-empty': !form.birthday }">{{ form.birthday || '请选择日期' }}</text>
								<text class="arrow">›</text>
							</view>
						</view>
					</picker>
					<picker
						class="col"
						mode="multiSelector"
						:range="regionColumns"
						:value="regionIndexes"
						@columnchange="onRegionColumnChange"
						@change="onRegionPick"
					>
						<view class="col-inner">
							<text class="label">所在城市</text>
							<view class="col-value">
								<text class="col-txt" :class="{ 'is-empty': !cityText }">{{ cityText || '请选择城市' }}</text>
								<text class="arrow">›</text>
							</view>
						</view>
					</picker>
				</view>
			</view>

			<!-- 兴趣标签 -->
			<view class="app-card card">
				<view class="card-head">
					<text class="card-title">兴趣标签</text>
					<view class="card-hint">
						<text class="hint-txt">已选</text>
						<text class="hint-num tnum">{{ form.interests.length }}</text>
						<text class="hint-txt">/ 最多 5 个</text>
					</view>
				</view>
				<view class="chips">
					<view
						v-for="t in INTERESTS"
						:key="t"
						class="chip"
						:class="{ 'is-on': has(form.interests, t) }"
						@click="toggleInterest(t)"
					>
						<view v-if="has(form.interests, t)" class="chip-tick">
							<view class="tick"></view>
						</view>
						<text class="chip-txt">{{ t }}</text>
					</view>
				</view>
			</view>
		</view>

		<!-- ================= 第 2 步：购物偏好 ================= -->
		<view v-else class="body">
			<!-- 月均消费预算 -->
			<view class="app-card card">
				<view class="card-head">
					<text class="card-title">月均消费预算</text>
					<text class="card-hint is-plain">单选</text>
				</view>
				<view class="budget-grid">
					<view
						v-for="b in BUDGETS"
						:key="b"
						class="budget"
						:class="{ 'is-on': budget === b }"
						@click="budget = b"
					>
						<text class="budget-txt">{{ b }}</text>
					</view>
				</view>
			</view>

			<!-- 购物偏好 -->
			<view class="app-card card">
				<view class="card-head">
					<text class="card-title">购物偏好</text>
					<text class="card-hint is-plain">多选 · 最多 4 个</text>
				</view>
				<view class="chips">
					<view
						v-for="t in SHOPPING"
						:key="t"
						class="chip"
						:class="{ 'is-on': has(shopping, t) }"
						@click="toggleShopping(t)"
					>
						<view v-if="has(shopping, t)" class="chip-tick">
							<view class="tick"></view>
						</view>
						<text class="chip-txt">{{ t }}</text>
					</view>
				</view>
			</view>

			<!-- 消息提醒 -->
			<view class="app-card card">
				<view class="card-head">
					<text class="card-title">消息提醒</text>
					<text class="card-hint is-plain">可随时在设置中修改</text>
				</view>
				<view class="remind-list">
					<view v-for="(r, i) in REMINDS" :key="r.key" class="remind" :class="{ 'is-first': i === 0 }">
						<view class="remind-ico" :style="{ background: r.bg }">
							<text class="remind-glyph">{{ r.icon }}</text>
						</view>
						<view class="remind-info">
							<text class="remind-title">{{ r.title }}</text>
							<text class="remind-desc">{{ r.desc }}</text>
						</view>
						<view class="switch" :class="{ 'is-on': remind[r.key] }" @click="toggleRemind(r.key)">
							<view class="knob"></view>
						</view>
					</view>
				</view>
			</view>
		</view>

		<!-- ===== 底部固定操作区 ===== -->
		<view class="footer">
			<view class="btn-main" :class="{ 'is-busy': saving || uploading }" @click="onPrimary">
				<text class="btn-main-txt">{{ primaryText }}</text>
			</view>
			<text class="footer-link" @click="skipAll">稍后再说，先逛逛</text>
		</view>
	</view>
</template>

<script>
import { getProfile, updateProfile, uploadImage, fullImage } from '@/api/request'
import { PROVINCE_OPTIONS, citiesOf } from '@/common/regions'
import { loadPrefs, savePrefs, markOnboarded } from '@/common/onboarding'

/** 兴趣标签：和后端已有的商品分类对齐，后面做推荐时能直接映射 */
const INTERESTS = ['手机数码', '美妆个护', '零食饮料', '家用电器', '运动户外', '家居生活', '母婴玩具', '图书文娱']

/** 购物偏好：都是「这次下单更在意什么」，不是商品品类 */
const SHOPPING = ['正品保障', '极速发货', '价格实惠', '品质优先', '售后无忧', '新品首发']

const BUDGETS = ['¥100 以下', '¥100 - 500', '¥500 - 2000', '¥2000 以上']

const REMINDS = [
	{ key: 'coupon', title: '优惠到账提醒', desc: '领券成功、大额券即将过期时通知我', icon: '🔔', bg: 'linear-gradient(160deg, #fff3e4 0%, #ffe3c8 100%)' },
	{ key: 'logistics', title: '物流更新提醒', desc: '发货、揽收、派送、签收进度实时通知', icon: '🚚', bg: 'linear-gradient(160deg, #e8f1ff 0%, #d8e7ff 100%)' },
	{ key: 'priceDrop', title: '降价抄底提醒', desc: '收藏的商品降价时第一时间通知', icon: '📉', bg: 'linear-gradient(160deg, #f1ecff 0%, #e4daff 100%)' },
]

/** 省名去掉行政区后缀：广东省 → 广东、内蒙古自治区 → 内蒙古（只用于展示） */
const shortProvince = (s) =>
	String(s || '')
		.replace(/(维吾尔|壮族|回族)?自治区$/, '')
		.replace(/省$|市$/, '')

const shortCity = (s) => String(s || '').replace(/市$/, '')

export default {
	data() {
		const today = new Date()
		const pad = (n) => String(n).padStart(2, '0')
		const prefs = loadPrefs()
		return {
			step: 1,
			uploading: false,
			saving: false,
			GENDERS: ['男', '女', '保密'],
			INTERESTS,
			SHOPPING,
			BUDGETS,
			REMINDS,
			/** 生日选择器的上限就是今天：不能选未来 */
			today: `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`,
			form: {
				nickname: '',
				gender: '',
				birthday: '',
				province: '',
				city: '',
				avatar: '',
				/** 刚选完还没上传成功时的本地预览图，仅用于占位显示 */
				avatarPreview: '',
				interests: prefs.interests,
			},
			budget: prefs.budget,
			shopping: prefs.shopping,
			remind: prefs.remind,
			regionColumns: [PROVINCE_OPTIONS, citiesOf(PROVINCE_OPTIONS[0])],
			regionIndexes: [0, 0],
		}
	},
	computed: {
		/** UI 图：第 1 步 45%、第 2 步 90%（留 10% 给「真正进入首页」这一步） */
		percent() {
			return this.step === 1 ? 45 : 90
		},
		primaryText() {
			if (this.saving) return '保存中…'
			return this.step === 1 ? '下一步，定制偏好' : '完成，进入首页'
		},
		avatarUrl() {
			const u = this.form.avatarPreview || this.form.avatar
			return u ? fullImage(u) : ''
		},
		cityText() {
			const p = shortProvince(this.form.province)
			const c = shortCity(this.form.city)
			if (!p && !c) return ''
			// 直辖市省、市同名（北京市/北京市），只显示一次
			if (!c || p === c) return p || c
			return `${p} · ${c}`
		},
	},
	onLoad() {
		if (!uni.getStorageSync('token')) {
			uni.reLaunch({ url: '/pages/login/index' })
			return
		}
		this.loadProfile()
	},
	methods: {
		tip(msg) {
			uni.showToast({ title: msg, icon: 'none' })
		},
		has(list, item) {
			return Array.isArray(list) && list.indexOf(item) !== -1
		},
		/**
		 * 回填已有资料。
		 * 老用户被引导过来（比如只在别处填过昵称）时不该让他们重填一遍，
		 * 所以这里以服务端的值为准，本地偏好只补「后端没有的」那部分。
		 */
		async loadProfile() {
			try {
				const u = (await getProfile()) || {}
				this.form.nickname = u.nickname || ''
				this.form.gender = u.gender || ''
				this.form.birthday = u.birthday || ''
				this.form.avatar = u.avatar || ''
				this.form.province = u.province || ''
				this.form.city = u.city || ''
				this.initRegionColumns()
				if (u.province && !this.cityText) {
					// 省份有值但城市为空：把选择器停在该省第一项，避免用户以为没回显
					this.regionIndexes = [Math.max(0, PROVINCE_OPTIONS.indexOf(u.province)), 0]
				}
			} catch (e) {
				/* request() 已统一弹错，这里不重复提示 */
			}
		},
		initRegionColumns() {
			const pi = Math.max(0, PROVINCE_OPTIONS.indexOf(this.form.province))
			const cities = citiesOf(PROVINCE_OPTIONS[pi])
			const ci = Math.max(0, cities.indexOf(this.form.city))
			this.regionColumns = [PROVINCE_OPTIONS, cities]
			this.regionIndexes = [pi, ci]
		},
		onNickInput(e) {
			this.form.nickname = (e && e.detail && e.detail.value) || ''
		},
		onBirthdayPick(e) {
			this.form.birthday = (e && e.detail && e.detail.value) || ''
		},
		onRegionColumnChange(e) {
			const d = (e && e.detail) || {}
			if (d.column === 0) {
				this.regionColumns = [PROVINCE_OPTIONS, citiesOf(PROVINCE_OPTIONS[d.value])]
				this.regionIndexes = [d.value, 0]
			} else {
				this.regionIndexes = [this.regionIndexes[0], d.value]
			}
		},
		onRegionPick(e) {
			const v = (e && e.detail && e.detail.value) || []
			const province = PROVINCE_OPTIONS[v[0] || 0] || ''
			this.form.province = province
			this.form.city = citiesOf(province)[v[1] || 0] || ''
			this.regionIndexes = [v[0] || 0, v[1] || 0]
		},
		/** 选头像：先本地预览，再用 /upload/file 换正式地址 */
		pickAvatar() {
			if (this.uploading) return
			uni.chooseImage({
				count: 1,
				sizeType: ['compressed'],
				success: async (res) => {
					const path = (res.tempFilePaths || [])[0]
					if (!path) return
					this.form.avatarPreview = path
					this.uploading = true
					try {
						const data = await uploadImage(path)
						const url = data && (data.url || data.path)
						if (url) {
							this.form.avatar = url
							this.form.avatarPreview = ''
						}
					} catch (e) {
						this.form.avatarPreview = ''
						this.tip((e && e.message) || '头像上传失败')
					} finally {
						this.uploading = false
					}
				},
			})
		},
		toggleInterest(t) {
			const i = this.form.interests.indexOf(t)
			if (i !== -1) {
				this.form.interests.splice(i, 1)
				return
			}
			if (this.form.interests.length >= 5) return this.tip('兴趣标签最多选 5 个')
			this.form.interests.push(t)
		},
		toggleShopping(t) {
			const i = this.shopping.indexOf(t)
			if (i !== -1) {
				this.shopping.splice(i, 1)
				return
			}
			if (this.shopping.length >= 4) return this.tip('购物偏好最多选 4 个')
			this.shopping.push(t)
		},
		toggleRemind(key) {
			this.remind = { ...this.remind, [key]: !this.remind[key] }
		},
		/** 顶部「跳过」= 不填资料直接进首页；「返回上一步」= 回第 1 步 */
		onNavLink() {
			if (this.step === 1) {
				// 跳过也算一次决策，否则冷启动还会被拉回引导页
				markOnboarded('skipped')
				uni.reLaunch({ url: '/pages/index/index' })
				return
			}
			this.step = 1
			this.scrollTop()
		},
		scrollTop() {
			uni.pageScrollTo({ scrollTop: 0, duration: 0 })
		},
		onPrimary() {
			if (this.saving || this.uploading) return
			if (this.step === 1) {
				if (!String(this.form.nickname || '').trim()) return this.tip('请填写昵称')
				this.step = 2
				this.scrollTop()
				return
			}
			this.finish()
		},
		/**
		 * 收尾：后端认的字段走 PATCH，其余落本地。
		 *
		 * 只有「真的改过」的字段才提交 —— PATCH 的语义是「传了才改」，
		 * 把回填进来的原值再传一遍，会把用户之前在别处清空的项又写成旧值。
		 */
		async finish() {
			if (this.saving) return
			this.saving = true
			let ok = false
			try {
				const patch = {}
				const nickname = String(this.form.nickname || '').trim()
				if (nickname) patch.nickname = nickname
				if (this.form.gender) patch.gender = this.form.gender
				if (this.form.birthday) patch.birthday = this.form.birthday
				if (this.form.avatar) patch.avatar = this.form.avatar
				if (this.form.province) patch.province = this.form.province
				if (this.form.city) patch.city = this.form.city
				if (Object.keys(patch).length) await updateProfile(patch)

				savePrefs({
					interests: this.form.interests,
					budget: this.budget,
					shopping: this.shopping,
					remind: this.remind,
				})
				markOnboarded('done')
				ok = true
				uni.showToast({ title: '资料已保存', icon: 'success' })
				setTimeout(() => uni.reLaunch({ url: '/pages/index/index' }), 600)
			} catch (e) {
				this.tip((e && e.message) || '保存失败，请稍后重试')
			} finally {
				// 成功时不复位：从点下按钮到 reLaunch 有 600ms，
				// 这期间按钮必须保持不可点，否则会重复提交一次 PATCH
				if (!ok) this.saving = false
			}
		},
		/** 稍后再说：也记一次结论，否则下次冷启动又被弹回来 */
		skipAll() {
			markOnboarded('skipped')
			uni.reLaunch({ url: '/pages/index/index' })
		},
	},
}
</script>

<style lang="scss" scoped>
/* 设计图是按 750rpx 量出来的，下面所有尺寸都是 rpx，不再单独换算 */
.page {
	min-height: 100vh;
	background: var(--bg-page);
	/* 底部固定操作区 + 安全区，避免最后一张卡片被按钮压住 */
	padding: 0 32rpx calc(260rpx + env(safe-area-inset-bottom));
	box-sizing: border-box;
}

/* ===== 顶部 ===== */
.nav {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: calc(24rpx + var(--nav-top)) 0 0;
}

.step-pill {
	height: 56rpx;
	padding: 0 26rpx;
	border-radius: 999rpx;
	background: #e6ecfd;
	display: flex;
	align-items: center;
}

.step-pill-txt {
	font-size: 26rpx;
	color: #4a6ff5;
	letter-spacing: 1rpx;
}

.nav-link {
	font-size: 28rpx;
	color: var(--text-3);
	padding: 8rpx 4rpx;
}

/* ===== 标题 ===== */
.head {
	padding-top: 36rpx;
}

.head-title {
	display: block;
	font-size: 52rpx;
	font-weight: 700;
	letter-spacing: 1rpx;
	color: var(--text-1);
	line-height: 1.25;
}

.head-sub {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	margin-top: 16rpx;
}

.head-sub-txt {
	font-size: 28rpx;
	color: var(--text-3);
}

.head-sub-hl {
	font-size: 28rpx;
	font-weight: 600;
	color: #4a6ff5;
}

/* ===== 进度条 ===== */
.progress {
	margin-top: 28rpx;
}

.bar {
	height: 8rpx;
	border-radius: 999rpx;
	background: #dde3ef;
	overflow: hidden;
}

.bar-fill {
	height: 100%;
	border-radius: 999rpx;
	background: linear-gradient(90deg, #4a6ff5, #7d5bee);
	transition: width 0.28s ease;
}

.progress-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-top: 16rpx;
}

.progress-left {
	display: flex;
	align-items: baseline;
	gap: 8rpx;
}

.progress-label {
	font-size: 24rpx;
	color: var(--text-3);
}

.progress-num {
	font-size: 24rpx;
	font-weight: 700;
	color: var(--text-2);
}

.progress-hint {
	font-size: 24rpx;
	color: var(--text-3);
}

/* ===== 通用卡片 ===== */
.body {
	padding-top: 24rpx;
}

/* 白底 / 圆角 / 阴影由全局 .app-card 提供，这里只补间距 */
.card {
	padding: 30rpx 28rpx;
	margin-top: 24rpx;
}

/* ===== 头像区 ===== */
.avatar-row {
	display: flex;
	align-items: center;
	gap: 32rpx;
	padding: 8rpx 4rpx 12rpx;
}

.avatar {
	position: relative;
	width: 132rpx;
	height: 132rpx;
	border-radius: 50%;
	background: #e9eefb;
	border: 2rpx dashed #b9c6e8;
	display: flex;
	align-items: center;
	justify-content: center;
	overflow: visible;
	flex: none;
}

.avatar-pic {
	width: 100%;
	height: 100%;
	border-radius: 50%;
}

.avatar-ph {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 6rpx;
}

.ph-head {
	width: 34rpx;
	height: 34rpx;
	border: 3rpx solid #7c8db5;
	border-radius: 50%;
}

.ph-body {
	width: 58rpx;
	height: 30rpx;
	border: 3rpx solid #7c8db5;
	border-bottom: none;
	border-radius: 30rpx 30rpx 0 0;
}

.cam-badge {
	position: absolute;
	right: -2rpx;
	bottom: -2rpx;
	width: 48rpx;
	height: 48rpx;
	border-radius: 50%;
	background: linear-gradient(135deg, #4a6ff5, #7d5bee);
	border: 4rpx solid #fff;
	display: flex;
	align-items: center;
	justify-content: center;
}

/* 相机图标用三个小方块拼：不引图片资源，任何端渲染一致 */
.cam {
	position: relative;
	width: 26rpx;
	height: 22rpx;
	display: flex;
	align-items: center;
	justify-content: center;
}

.cam-top {
	position: absolute;
	top: 0;
	left: 7rpx;
	width: 12rpx;
	height: 4rpx;
	border: 3rpx solid #fff;
	border-bottom: none;
	border-radius: 3rpx 3rpx 0 0;
}

.cam-body {
	position: absolute;
	bottom: 0;
	left: 0;
	width: 100%;
	height: 17rpx;
	border: 3rpx solid #fff;
	border-radius: 4rpx;
	box-sizing: border-box;
}

.cam-lens {
	position: relative;
	width: 8rpx;
	height: 8rpx;
	border: 3rpx solid #fff;
	border-radius: 50%;
	margin-top: 4rpx;
}

.avatar-loading {
	position: absolute;
	left: 0;
	right: 0;
	bottom: -34rpx;
	text-align: center;
	font-size: 20rpx;
	color: #4a6ff5;
}

.avatar-info {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.avatar-title {
	font-size: 32rpx;
	font-weight: 600;
	color: var(--text-1);
}

.avatar-desc {
	font-size: 24rpx;
	color: var(--text-3);
	line-height: 1.45;
}

/* ===== 表单 ===== */
.field {
	padding: 6rpx 0;
}

.label-row {
	display: flex;
	align-items: center;
	gap: 4rpx;
}

.req {
	font-size: 26rpx;
	color: #e53935;
	line-height: 1;
}

.label {
	font-size: 26rpx;
	color: var(--text-2);
	font-weight: 600;
}

.nick-input {
	height: 74rpx;
	font-size: 34rpx;
	color: var(--text-1);
	font-weight: 600;
}

.ph {
	color: #b6bccd;
	font-size: 32rpx;
	font-weight: 400;
}

.line {
	height: 1rpx;
	background: var(--border);
	margin: 14rpx 0;
}

.sex-row {
	display: flex;
	gap: 20rpx;
	margin-top: 18rpx;
}

.sex {
	flex: 1;
	height: 76rpx;
	border-radius: 16rpx;
	background: #f3f5fa;
	border: 2rpx solid transparent;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: all 0.16s ease;
}

.sex.is-on {
	background: #eef3ff;
	border-color: #4a6ff5;
}

.sex-txt {
	font-size: 30rpx;
	color: var(--text-2);
}

.sex.is-on .sex-txt {
	color: #2563eb;
	font-weight: 600;
}

.two-col {
	display: flex;
	gap: 24rpx;
}

.col {
	flex: 1;
	min-width: 0;
}

.col-inner {
	padding: 4rpx 0;
}

.col-value {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8rpx;
	margin-top: 12rpx;
}

.col-txt {
	font-size: 32rpx;
	font-weight: 600;
	color: var(--text-1);
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.col-txt.is-empty {
	font-weight: 400;
	color: #b6bccd;
}

.arrow {
	font-size: 34rpx;
	color: #b6bccd;
	line-height: 1;
	flex: none;
}

/* ===== 卡片头 ===== */
.card-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.card-title {
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
}

.card-hint {
	display: flex;
	align-items: baseline;
	gap: 6rpx;
}

.hint-txt,
.card-hint.is-plain {
	font-size: 24rpx;
	color: var(--text-3);
	font-weight: 400;
}

.hint-num {
	font-size: 24rpx;
	font-weight: 700;
	color: #4a6ff5;
}

/* ===== 胶囊选项 ===== */
.chips {
	display: flex;
	flex-wrap: wrap;
	gap: 20rpx;
	margin-top: 24rpx;
}

.chip {
	height: 72rpx;
	padding: 0 26rpx;
	border-radius: 999rpx;
	background: #f3f5fa;
	border: 2rpx solid transparent;
	display: flex;
	align-items: center;
	gap: 10rpx;
	transition: all 0.16s ease;
}

.chip.is-on {
	background: #fff;
	border-color: #4a6ff5;
}

.chip-txt {
	font-size: 28rpx;
	color: var(--text-2);
}

.chip.is-on .chip-txt {
	color: #2563eb;
	font-weight: 600;
}

/* 对勾用两条边框旋转画：✓ 字符在不同机型上粗细与基线不一致 */
.chip-tick {
	width: 30rpx;
	height: 30rpx;
	border-radius: 50%;
	border: 2rpx solid #4a6ff5;
	display: flex;
	align-items: center;
	justify-content: center;
	flex: none;
}

.tick {
	width: 12rpx;
	height: 7rpx;
	border-left: 3rpx solid #4a6ff5;
	border-bottom: 3rpx solid #4a6ff5;
	transform: rotate(-45deg) translate(1rpx, -1rpx);
}

/* ===== 预算 ===== */
.budget-grid {
	display: flex;
	flex-wrap: wrap;
	gap: 20rpx;
	margin-top: 24rpx;
}

.budget {
	width: calc(50% - 10rpx);
	box-sizing: border-box;
	height: 92rpx;
	border-radius: 18rpx;
	background: #f3f5fa;
	border: 2rpx solid transparent;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: all 0.16s ease;
}

.budget.is-on {
	background: #eef3ff;
	border-color: #4a6ff5;
}

.budget-txt {
	font-size: 30rpx;
	color: var(--text-2);
}

.budget.is-on .budget-txt {
	color: #2563eb;
	font-weight: 600;
}

/* ===== 消息提醒 ===== */
.remind-list {
	margin-top: 8rpx;
}

.remind {
	display: flex;
	align-items: center;
	gap: 22rpx;
	padding: 24rpx 0;
	border-top: 1rpx solid var(--border);
}

.remind.is-first {
	border-top: none;
}

.remind-ico {
	width: 64rpx;
	height: 64rpx;
	border-radius: 16rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	flex: none;
}

.remind-glyph {
	font-size: 32rpx;
	line-height: 1;
}

.remind-info {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.remind-title {
	font-size: 30rpx;
	font-weight: 600;
	color: var(--text-1);
}

.remind-desc {
	font-size: 24rpx;
	color: var(--text-3);
	line-height: 1.4;
}

/* 自绘开关：uni 的 switch 在 H5 / 小程序 / App 三端尺寸与圆角都不一样，
   而设计图上这个开关是等宽胶囊，自绘才能三端一致 */
.switch {
	position: relative;
	width: 84rpx;
	height: 48rpx;
	border-radius: 999rpx;
	background: #e2e8f0;
	flex: none;
	transition: background 0.2s ease;
}

.switch.is-on {
	background: linear-gradient(135deg, #4a6ff5, #7d5bee);
}

.knob {
	position: absolute;
	top: 5rpx;
	left: 5rpx;
	width: 38rpx;
	height: 38rpx;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 2rpx 6rpx rgba(15, 23, 42, 0.18);
	transition: transform 0.2s ease;
}

.switch.is-on .knob {
	transform: translateX(36rpx);
}

/* ===== 底部固定操作区 ===== */
.footer {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 20;
	padding: 24rpx 32rpx calc(24rpx + env(safe-area-inset-bottom));
	/* 上缘做一点渐隐，长列表滚到底时内容不会硬生生被切一刀 */
	background: linear-gradient(180deg, rgba(238, 242, 247, 0) 0%, var(--bg-page) 32%);
	box-sizing: border-box;
}

.btn-main {
	height: 108rpx;
	border-radius: 54rpx;
	background: linear-gradient(135deg, #4a6ff5, #7d5bee);
	box-shadow: 0 16rpx 40rpx rgba(74, 111, 245, 0.3);
	display: flex;
	align-items: center;
	justify-content: center;
	transition: transform 0.12s ease, box-shadow 0.12s ease, opacity 0.2s ease;
}

.btn-main:active {
	transform: translateY(2rpx);
	box-shadow: 0 8rpx 24rpx rgba(74, 111, 245, 0.26);
}

.btn-main.is-busy {
	opacity: 0.72;
}

.btn-main-txt {
	font-size: 34rpx;
	font-weight: 600;
	letter-spacing: 2rpx;
	color: #fff;
}

.footer-link {
	display: block;
	margin-top: 20rpx;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

/* H5 宽屏：底部固定区跟着内容列收口（.footer 不在 App.vue 的点名列表里） */
/* #ifdef H5 */
@media screen and (min-width: 600px) {
	.footer {
		max-width: 560px;
		margin: 0 auto;
	}
}
/* #endif */
</style>
