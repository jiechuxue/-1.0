<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶栏 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">我的信息</text>
			<view class="tb-save" :class="{ 'is-off': !dirty || saving }" @click="save">{{ saving ? '保存中' : '保存' }}</view>
		</view>

		<!-- 渐变头图 + 头像 + 更换头像（照 UI 图：昵称不再压在头像下面，改到卡片里当一行） -->
		<view class="hero">
			<view class="avatar">
				<image v-if="avatarUrl" class="avatar-pic" :src="avatarUrl" mode="aspectFill" />
				<text v-else class="avatar-txt">{{ avatarChar }}</text>
			</view>
			<view class="avatar-btn" @click="changeAvatar">
				<text class="avatar-btn-txt">{{ uploading ? '上传中…' : '更换头像' }}</text>
			</view>
		</view>

		<view class="body">
			<!-- 基本资料 -->
			<view class="app-card">
				<view class="row" @click="openEdit('nickname', '昵称', '请输入昵称')">
					<text class="row-label">昵称</text>
					<text class="row-value" :class="{ 'is-empty': !form.nickname }">{{ form.nickname || '未设置' }}</text>
					<text class="row-arrow">›</text>
				</view>
				<view class="row" @click="openEdit('gender', '性别', '', 'text', 'gender')">
					<text class="row-label">性别</text>
					<text class="row-value" :class="{ 'is-empty': !form.gender }">{{ form.gender || '未设置' }}</text>
					<text class="row-arrow">›</text>
				</view>
				<view class="row" @click="openEdit('birthday', '生日', '', 'text', 'date')">
					<text class="row-label">生日</text>
					<text class="row-value tnum" :class="{ 'is-empty': !form.birthday }">{{ form.birthday || '未设置' }}</text>
					<text class="row-arrow">›</text>
				</view>
				<!-- 所在地：uni 自带的 mode="region" 在 H5 端没有区域数据源，弹层会是一片空白，
				     所以改用 multiSelector + 本地省市区数据（common/regions.js），
				     两端（微信小程序 / H5）行为一致。 -->
				<picker
					class="region-picker"
					mode="multiSelector"
					:range="regionColumns"
					:value="regionIndexes"
					@columnchange="onRegionColumnChange"
					@change="onRegionPick"
				>
					<view class="row">
						<text class="row-label">所在地</text>
						<text class="row-value" :class="{ 'is-empty': !regionText }">{{ regionText || '未设置' }}</text>
						<text class="row-arrow">›</text>
					</view>
				</picker>
			</view>

			<!-- 账号与认证 -->
			<view class="app-card">
				<view class="row" @click="openEdit('phone', '手机号', '请输入 11 位手机号', 'number')">
					<text class="row-label">手机号</text>
					<text class="row-value tnum">{{ maskPhone(form.phone) || '未绑定' }}</text>
					<text class="row-tag" :class="{ 'is-on': !!form.phone }">{{ form.phone ? '已绑定' : '未绑定' }}</text>
				</view>
				<view class="row is-static">
					<text class="row-label">微信</text>
					<text class="row-value" :class="{ 'is-empty': !form.wechatBound }">{{ form.wechatBound ? '已绑定' : '未绑定' }}</text>
				</view>
				<!-- 实名认证：不再只读展示 —— 点进去是完整的认证流程页（传证件照 / 人脸核验） -->
				<view class="row" @click="goVerify">
					<text class="row-label">实名认证</text>
					<text class="row-value" :class="{ 'is-empty': !form.realName }">{{ form.realName || '未认证' }}</text>
					<text class="row-tag" :class="{ 'is-on': !!form.realName }">{{ form.realName ? '已认证' : '未认证' }}</text>
					<text class="row-arrow">›</text>
				</view>
			</view>

			<!-- 个性签名：直接编辑，不留弹层（较长文本用弹层体验反而差） -->
			<view class="app-card">
				<view class="sign-head">
					<text class="row-label">个性签名</text>
					<text class="sign-count tnum">{{ (form.bio || '').length }}/60</text>
				</view>
				<textarea
					class="sign-input"
					auto-height
					maxlength="60"
					:value="form.bio"
					placeholder="写点什么介绍一下自己吧"
					placeholder-class="ph"
					@input="onBioInput"
				/>
			</view>

			<!-- 注销入口 -->
			<view class="danger-card" @click="onDeleteAccount">
				<text class="danger-note">注销后账号无法登录，历史订单脱敏保留</text>
				<text class="danger-act">注销账号 ›</text>
			</view>
		</view>

		<!-- 编辑弹层 -->
		<view v-if="editVisible" class="sheet-mask" @click="editVisible = false">
			<view class="sheet" @click.stop>
				<view class="sheet-head">
					<text class="sheet-title">{{ editLabel }}</text>
					<view class="sheet-close" @click="editVisible = false">✕</view>
				</view>
				<view class="sheet-body">
					<!-- 普通文本 -->
					<input
						v-if="editType === 'input'"
						class="edit-input"
						:type="editInputType"
						:value="editValue"
						:placeholder="editPlaceholder"
						placeholder-class="ph"
						@input="editValue = $event.detail.value"
					/>
					<!-- 性别：几个胶囊按钮，比调 picker 快 -->
					<view v-else-if="editType === 'gender'" class="gender-row">
						<view
							v-for="g in GENDERS"
							:key="g"
							class="gender-btn"
							:class="{ 'is-on': editValue === g }"
							@click="editValue = g"
						>
							<text class="gender-txt">{{ g }}</text>
						</view>
					</view>
					<!-- 生日：系统日期选择器（上限到今天，不许选未来） -->
					<picker
						v-else-if="editType === 'date'"
						mode="date"
						:value="editValue"
						start="1900-01-01"
						:end="today"
						@change="onDatePick"
					>
						<view class="edit-input is-picker">
							<text class="picker-txt" :class="{ 'is-empty': !editValue }">{{ editValue || '请选择日期' }}</text>
						</view>
					</picker>
				</view>
				<view class="sheet-actions">
					<view class="sa-btn cancel" @click="editVisible = false">取消</view>
					<view class="sa-btn save" @click="confirmEdit">确定</view>
				</view>
			</view>
		</view>
	</view>
</template>

<script>
import { getProfile, updateProfile, fullImage, uploadImage, deleteAccount } from '@/api/request'
import { PROVINCE_OPTIONS, citiesOf } from '@/common/regions'

/** 性别可选项（后端 UpdateProfileDto 用 @IsIn 限了这三个值） */
const GENDERS = ['男', '女', '保密']

export default {
	data() {
		return {
			user: {},
			saving: false,
			uploading: false,
			GENDERS,
			// 可编辑字段的本地副本，保存时只提交改动过的
			form: {
				nickname: '',
				gender: '',
				birthday: '',
				bio: '',
				province: '',
				city: '',
				district: '',
				phone: '',
				email: '',
				realName: '',
				avatar: '',
				wechatBound: false,
			},
			origin: {
				nickname: '',
				gender: '',
				birthday: '',
				bio: '',
				province: '',
				city: '',
				district: '',
				phone: '',
				email: '',
			},
			editVisible: false,
			editKey: '',
			editLabel: '',
			editPlaceholder: '',
			editInputType: 'text',
			/** 弹层形态：input 文本框 / gender 性别胶囊 / date 日期选择 */
			editType: 'input',
			editValue: '',
			/** 所在地选择器（multiSelector 两列）当前列数据与选中下标 */
			regionColumns: [[], []],
			regionIndexes: [0, 0],
		}
	},
	computed: {
		displayFallback() {
			return (this.user && this.user.username) || '未登录'
		},
		avatarUrl() {
			return fullImage(this.user && this.user.avatar)
		},
		avatarChar() {
			return String(this.form.nickname || this.displayFallback).charAt(0)
		},
		/** 有没有改过（决定「保存」按钮是否可点） */
		dirty() {
			return ['nickname', 'gender', 'birthday', 'bio', 'province', 'city', 'district', 'phone', 'email', 'avatar'].some(
				(k) => this.form[k] !== this.origin[k]
			)
		},
		/** 所在地展示：省市区（UI 图只到市级，district 有值也会拼在后面） */
		regionText() {
			return [this.form.province, this.form.city, this.form.district].filter(Boolean).join(' ')
		},
		/** 生日选择器上限 = 今天（不许选未来） */
		today() {
			const d = new Date()
			const pad = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
		},
	},
	methods: {
		/** 跳转实名认证页：认证通过后本页的 realName 会在 onShow 重新拉取时刷新。
			未登录先回车登录（与设置页同一口径），并给导航加失败兜底。 */
		goVerify() {
			if (!uni.getStorageSync('token')) {
				uni.navigateTo({ url: '/pages/login/index' })
				return
			}
			uni.navigateTo({
				url: '/pages/verify/index',
				fail: () => uni.showToast({ title: '打开实名认证失败', icon: 'none' }),
			})
		},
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

		async load() {
			if (!uni.getStorageSync('token')) {
				uni.showToast({ title: '请先登录', icon: 'none' })
				setTimeout(() => uni.navigateTo({ url: '/pages/login/index' }), 600)
				return
			}
			try {
				const u = (await getProfile()) || {}
				this.user = u
				const next = {
					nickname: u.nickname || '',
					gender: u.gender || '',
					// 后端已经把 birthday 统一成 YYYY-MM-DD 字符串了，直接当文本用
					birthday: u.birthday || '',
					bio: u.bio || '',
					province: u.province || '',
					city: u.city || '',
					district: u.district || '',
					phone: u.phone || '',
					email: u.email || '',
					realName: u.realName || '',
					avatar: u.avatar || '',
					wechatBound: !!u.wechatBound,
				}
				this.form = { ...next }
				// origin 不带 realName / wechatBound：这两个是只读的，不参与「有没有改过」的判断
				this.origin = { ...next }
				this.origin.realName = undefined
				this.origin.wechatBound = undefined
				// 所在地选择器的列数据依赖已保存的省/市，得等 form 填好再建
				this.initRegionColumns()
			} catch (e) {
				/* request() 已统一弹错 */
			}
		},

		/**
		 * 打开编辑弹层。
		 * type: input（默认）/ gender（性别胶囊）/ date（日期选择）
		 */
		openEdit(key, label, placeholder, inputType = 'text', type = 'input') {
			this.editKey = key
			this.editLabel = label
			this.editPlaceholder = placeholder
			this.editInputType = inputType
			this.editType = type
			this.editValue = this.form[key] || ''
			this.editVisible = true
		},
		/** 生日选择器回调 */
		onDatePick(e) {
			this.editValue = (e && e.detail && e.detail.value) || ''
			this.confirmEdit()
		},
		/** 地区选择器回调：只取省、市 */
		/**
		 * 所在地选择器（multiSelector 两列）初始化 + 回显已保存的省/市。
		 * 必须在 load() 之后调：列数据依赖 form.province。
		 */
		initRegionColumns() {
			const pi = Math.max(0, PROVINCE_OPTIONS.indexOf(this.form.province))
			const cities = citiesOf(PROVINCE_OPTIONS[pi])
			const ci = Math.max(0, cities.indexOf(this.form.city))
			this.regionColumns = [PROVINCE_OPTIONS, cities]
			this.regionIndexes = [pi, ci]
		},
		/** 左边那列（省）换了，右边的市要跟着换成新省份的，否则第二列还是旧数据 */
		onRegionColumnChange(e) {
			const d = (e && e.detail) || {}
			if (d.column === 0) {
				const pi = d.value
				this.regionColumns = [PROVINCE_OPTIONS, citiesOf(PROVINCE_OPTIONS[pi])]
				this.regionIndexes = [pi, 0]
			} else {
				this.regionIndexes = [this.regionIndexes[0], d.value]
			}
		},
		/** 确认选择：detail.value 是两列的**下标**（不是文本） */
		onRegionPick(e) {
			const v = (e && e.detail && e.detail.value) || []
			const province = PROVINCE_OPTIONS[v[0] || 0] || ''
			this.form.province = province
			this.form.city = citiesOf(province)[v[1] || 0] || ''
		},
		onBioInput(e) {
			this.form.bio = e.detail.value
		},
		/** 更换头像：选图 → 传 /upload/file → 拿到 url 记进 form，点保存才真正落库 */
		changeAvatar() {
			if (this.uploading) return
			uni.chooseImage({
				count: 1,
				sizeType: ['compressed'],
				success: async (res) => {
					const path = (res.tempFilePaths || [])[0]
					if (!path) return
					this.uploading = true
					uni.showLoading({ title: '上传中…' })
					try {
						const data = await uploadImage(path)
						const url = data && (data.url || data.path)
						if (url) {
							this.form.avatar = url
							// 立刻让头像区域跟着变，用户能马上看到效果
							this.user = { ...this.user, avatar: url }
						}
					} catch (e) {
						uni.showToast({ title: (e && e.message) || '头像上传失败', icon: 'none' })
					} finally {
						uni.hideLoading()
						this.uploading = false
					}
				},
			})
		},
		/**
		 * 注销账号：一个只有「确认 / 取消」的二次确认，确认后直接注销。
		 *
		 * 注销是**不可逆**的：账号停用、用户名与联系方式匿名化、购物车/收藏/关注/
		 * 优惠券/收货地址清空；历史订单与售后单脱敏保留（商家还要对账）。
		 * 所以文案把后果写清楚，但不再要求用户去联系客服绕一圈。
		 */
		onDeleteAccount() {
			uni.showModal({
				title: '注销账号',
				content: '注销后该账号将无法登录，购物车、收藏、优惠券与收货地址会被清空且无法恢复；历史订单将脱敏保留。确定注销吗？',
				confirmText: '确认',
				cancelText: '取消',
				confirmColor: '#e8453c',
				success: async (r) => {
					if (!r.confirm) return
					uni.showLoading({ title: '注销中…', mask: true })
					try {
						await deleteAccount()
						// token 已失效，本地登录态必须一起清掉，否则下次进页面只会狂刷「Token无效」
						uni.removeStorageSync('token')
						uni.removeStorageSync('userId')
						uni.removeStorageSync('userInfo')
						uni.hideLoading()
						uni.showToast({ title: '账号已注销', icon: 'none' })
						setTimeout(() => uni.reLaunch({ url: '/pages/login/index' }), 800)
					} catch (e) {
						uni.hideLoading()
						/* request() 已统一弹错 */
					}
				},
			})
		},
		confirmEdit() {
			const v = String(this.editValue || '').trim()
			if (this.editKey === 'phone' && v && !/^1\d{10}$/.test(v)) {
				uni.showToast({ title: '请输入 11 位手机号', icon: 'none' })
				return
			}
			if (this.editKey === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
				uni.showToast({ title: '邮箱格式不正确', icon: 'none' })
				return
			}
			this.form = { ...this.form, [this.editKey]: v }
			this.editVisible = false
		},

		async save() {
			if (!this.dirty || this.saving) return
			const patch = {}
			// 只提交改动过的字段。realName / wechatBound 是只读的，不在列表里
			;['nickname', 'gender', 'birthday', 'bio', 'province', 'city', 'district', 'phone', 'email', 'avatar'].forEach(
				(k) => {
					if (this.form[k] !== this.origin[k]) patch[k] = this.form[k]
				}
			)
			this.saving = true
			try {
				await updateProfile(patch)
				uni.showToast({ title: '已保存', icon: 'success' })
				await this.load()
			} catch (e) {
				/* 同上 */
			} finally {
				this.saving = false
			}
		},
	},
	onShow() {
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

.tb-title {
	flex: 1;
	min-width: 0;
	text-align: center;
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
}

.tb-save {
	flex: none;
	min-width: 88rpx;
	text-align: right;
	font-size: 28rpx;
	font-weight: 600;
	color: var(--brand-1);
}

.tb-save.is-off {
	color: var(--text-3);
	font-weight: 400;
}

/* ===== 头图 ===== */
.hero {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 20rpx;
	padding: 48rpx 40rpx 120rpx;
	background: var(--brand-grad);
}

.avatar {
	width: 168rpx;
	height: 168rpx;
	border-radius: 50%;
	background: #fff;
	display: flex;
	align-items: center;
	justify-content: center;
	overflow: hidden;
	box-shadow: 0 10rpx 28rpx rgba(15, 23, 42, 0.2);
}

.avatar-pic {
	width: 100%;
	height: 100%;
}

.avatar-txt {
	font-size: 72rpx;
	font-weight: 800;
	color: var(--brand-2);
}

.hero-name {
	font-size: 32rpx;
	font-weight: 700;
	color: #fff;
}

/* ===== 内容 ===== */
.body {
	position: relative;
	margin-top: -80rpx;
	padding: 0 24rpx;
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.app-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	padding: 0 26rpx;
	box-shadow: var(--shadow-card);
}

.row {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 30rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.row:last-child {
	border-bottom: none;
}

.row-label {
	flex: none;
	width: 140rpx;
	font-size: 27rpx;
	color: var(--text-2);
}

.row-value {
	flex: 1;
	min-width: 0;
	text-align: right;
	font-size: 27rpx;
	color: var(--text-1);
}

.row-value.is-empty {
	color: var(--text-3);
}

.row-arrow {
	flex: none;
	font-size: 30rpx;
	color: var(--text-3);
}

.row-tag {
	flex: none;
	margin-left: 16rpx;
	padding: 4rpx 16rpx;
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

.row.is-static .row-value {
	color: var(--text-2);
}

.note {
	padding: 4rpx 12rpx 0;
	font-size: 22rpx;
	line-height: 1.6;
	color: var(--text-3);
}

/* ===== 编辑弹层 ===== */
.sheet-mask {
	position: fixed;
	/* inset 是 CSS 简写，小程序端部分 WebView 不识别；
	   一旦被忽略，fixed 遮罩 / 绝对定位层没有尺寸，会塌成 0 或退化成内容尺寸，
	   所以显式写四个方向。 */
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	z-index: 100;
	background: rgba(15, 23, 42, 0.45);
	display: flex;
	align-items: flex-end;
}

.sheet {
	width: 100%;
	background: var(--bg-card);
	border-radius: 32rpx 32rpx 0 0;
	padding-bottom: env(safe-area-inset-bottom);
}

.sheet-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 24rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

.sheet-title {
	font-size: 30rpx;
	font-weight: 700;
	color: var(--text-1);
}

.sheet-close {
	width: 52rpx;
	height: 52rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #f1f5f9;
	color: var(--text-2);
	font-size: 24rpx;
}

.sheet-body {
	padding: 28rpx 32rpx;
}

.edit-input {
	width: 100%;
	box-sizing: border-box;
	height: 88rpx;
	padding: 0 24rpx;
	border-radius: var(--radius-md);
	background: var(--bg-page);
	font-size: 28rpx;
	color: var(--text-1);
}

.ph {
	color: var(--text-3);
}

.sheet-actions {
	display: flex;
	gap: 20rpx;
	padding: 0 32rpx calc(24rpx + env(safe-area-inset-bottom));
}

.sa-btn {
	flex: 1;
	padding: 22rpx 0;
	text-align: center;
	border-radius: 999rpx;
	font-size: 28rpx;
	font-weight: 600;
}

.sa-btn.cancel {
	border: 1.5rpx solid var(--border);
	color: var(--text-2);
}

.sa-btn.save {
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
}
/* ===== 更换头像按钮（渐变头里那颗胶囊） ===== */
.avatar-btn {
	margin-top: 18rpx;
	padding: 10rpx 28rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.22);
}

.avatar-btn-txt {
	font-size: 23rpx;
	color: #fff;
}

/* 地区 picker 包着整行，得是块级，否则行高会塌 */
.region-picker {
	display: block;
}

/* ===== 个性签名 ===== */
.sign-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.sign-count {
	font-size: 21rpx;
	color: var(--text-3);
}

.sign-input {
	width: 100%;
	box-sizing: border-box;
	margin-top: 12rpx;
	/* 加长：不写死高度（auto-height 还会随输入增高），只给一个更高的最小休息高度，
	   让留白一眼能看出是「多行输入」而非一行文字 */
	min-height: 160rpx;
	padding: 22rpx 26rpx;
	border-radius: var(--radius-md);
	border: 1rpx solid var(--border-soft);
	background: #fbfcfe;
	font-size: 27rpx;
	line-height: 1.6;
	color: var(--text-1);
	transition: border-color 0.2s, background-color 0.2s, box-shadow 0.2s;
	box-shadow: inset 0 1rpx 3rpx rgba(31, 45, 81, 0.04);
}

.sign-input:focus,
.sign-input:active {
	border-color: var(--brand-1);
	background: #fff;
	box-shadow: inset 0 1rpx 3rpx rgba(106, 90, 238, 0.08);
}

/* ===== 注销入口 ===== */
.danger-card {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-top: 24rpx;
	padding: 28rpx;
	border-radius: var(--radius-md);
	background: var(--bg-card);
	box-shadow: var(--shadow-card);
}

.danger-note {
	font-size: 24rpx;
	color: var(--text-3);
}

.danger-act {
	font-size: 24rpx;
	font-weight: 600;
	color: #ef4444;
}

/* ===== 性别选择 ===== */
.gender-row {
	display: flex;
	gap: 20rpx;
}

.gender-btn {
	flex: 1;
	padding: 20rpx 0;
	text-align: center;
	border-radius: var(--radius-md);
	background: #f4f6fb;
	border: 1rpx solid transparent;
}

.gender-btn.is-on {
	background: rgba(74, 111, 245, 0.1);
	border-color: var(--brand-1);
}

.gender-txt {
	font-size: 27rpx;
	color: var(--text-2);
}

.gender-btn.is-on .gender-txt {
	color: var(--brand-1);
	font-weight: 700;
}

/* ===== 日期 picker 里那层假输入框 ===== */
.edit-input.is-picker {
	display: flex;
	align-items: center;
}

.picker-txt {
	font-size: 28rpx;
	color: var(--text-1);
}

.picker-txt.is-empty {
	color: #b8c0cf;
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
.tb-save {
	margin-right: 100px;
}
</style>
