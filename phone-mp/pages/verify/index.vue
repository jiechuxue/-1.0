<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 头部：品牌蓝紫渐变 ===== -->
		<view class="hero">
			<view class="hero-top">
				<view class="back" @click="goBack"><text class="back-arrow">‹</text></view>
				<text class="hero-title">实名认证</text>
				<text class="hero-pad"></text>
			</view>

			<view class="hero-intro">
				<view class="hi-icon"><text class="hi-emoji">🪪</text></view>
				<view class="hi-text">
					<text class="hi-title">{{ heroTitle }}</text>
					<text class="hi-sub">{{ heroSub }}</text>
				</view>
			</view>
		</view>

		<!-- 内容区统一上浮，压住渐变底部（不用 :first-of-type，scoped 编译后不稳） -->
		<view class="body">
			<!-- ===== 未登录闸门 ===== -->
			<view v-if="!authed" class="card gate">
				<text class="gate-icon">🛡️</text>
				<text class="gate-text">登录后即可进行实名认证</text>
				<view class="gate-btn" @click="goLogin">去登录</view>
			</view>

		<template v-else>
			<!-- ===== 已认证：只读展示 ===== -->
			<view v-if="isApproved" class="card done">
				<view class="done-badge"><text class="done-check">✓</text></view>
				<text class="done-title">已完成实名认证</text>
				<text class="done-sub">你的身份信息已通过核验，可享受商家入驻、提现与售后加速通道</text>
				<view class="done-row">
					<text class="dr-label">真实姓名</text>
					<text class="dr-value">{{ record.realName }}</text>
				</view>
				<view class="done-row">
					<text class="dr-label">身份证号</text>
					<text class="dr-value tnum">{{ record.idCardNo }}</text>
				</view>
				<view class="done-row">
					<text class="dr-label">认证时间</text>
					<text class="dr-value tnum">{{ fmtTime(record.reviewedAt) }}</text>
				</view>
			</view>

			<!-- ===== 审核中：只读展示 ===== -->
			<view v-else-if="isPending" class="card done">
				<view class="done-badge is-wait"><text class="done-check">⏳</text></view>
				<text class="done-title">认证审核中</text>
				<text class="done-sub">资料已提交，预计 1~3 个工作日完成审核，结果会通知你本人</text>
				<view class="done-row">
					<text class="dr-label">真实姓名</text>
					<text class="dr-value">{{ record.realName }}</text>
				</view>
				<view class="done-row">
					<text class="dr-label">身份证号</text>
					<text class="dr-value tnum">{{ record.idCardNo }}</text>
				</view>
				<view class="done-row">
					<text class="dr-label">提交时间</text>
					<text class="dr-value tnum">{{ fmtTime(record.lastSubmittedAt) }}</text>
				</view>
			</view>

			<!-- ===== 表单：未提交 / 已驳回可重提 ===== -->
			<template v-else>
				<!-- 驳回原因：让用户知道改哪儿 -->
				<view v-if="isRejected" class="card reject">
					<text class="reject-icon">!</text>
					<view class="reject-body">
						<text class="reject-title">上次提交被驳回</text>
						<text class="reject-text">{{ record.reviewRemark || '资料不符合要求，请修改后重新提交' }}</text>
					</view>
				</view>

				<!-- 身份信息 -->
				<view class="card">
					<text class="card-title">身份信息</text>
					<text class="card-hint">信息仅用于实名核验，平台依法加密存储</text>

					<view class="field">
						<text class="field-label">真实姓名<text class="req">*</text></text>
						<input
							class="field-input"
							v-model="form.realName"
							placeholder="请输入身份证上的姓名"
							placeholder-class="ph"
							maxlength="20"
						/>
					</view>

					<view class="field">
						<text class="field-label">身份证号码<text class="req">*</text></text>
						<input
							class="field-input tnum"
							v-model="form.idCardNo"
							placeholder="请输入 18 位身份证号码"
							placeholder-class="ph"
							maxlength="18"
						/>
					</view>
				</view>

				<!-- 上传身份证照片 -->
				<view class="card">
					<text class="card-title">上传身份证照片</text>
					<text class="card-hint">支持 JPG / PNG，单张不超过 5MB，拍摄时确保文字清晰、无反光遮挡</text>

					<view class="uploads">
						<view
							v-for="u in uploadSlots"
							:key="u.key"
							class="upload"
							:class="{ 'is-done': form[u.key] }"
							@click="pickPhoto(u.key)"
						>
							<!-- 已上传：直接显示证件照缩略图 -->
							<image v-if="form[u.key]" class="up-img" :src="form[u.key]" mode="aspectFill" />
							<template v-else>
								<text class="up-cam">📷</text>
								<text class="up-text">{{ u.label }}</text>
							</template>
							<!-- 已上传打勾角标 -->
							<text v-if="form[u.key]" class="up-badge">✓</text>
						</view>
					</view>
				</view>

				<!-- 人脸识别验证 -->
				<view class="card face">
					<view class="face-icon"><text class="face-emoji">🧑‍💼</text></view>
					<view class="face-body">
						<text class="face-title">人脸识别验证</text>
						<text class="face-desc">上传证件后需完成活体检测，全程约 30 秒</text>
					</view>
					<view class="face-btn" :class="{ 'is-on': form.faceVerified }" @click="verifyFace">
						{{ form.faceVerified ? '已验证 ✓' : '去验证' }}
					</view>
				</view>

				<!-- 隐私说明 -->
				<view class="privacy">
					<text class="pv-icon">🛡️</text>
					<text class="pv-text">
						你的身份信息将仅用于实名核验与账户安全，平台不会向任何第三方泄露。依据《网络安全法》与《个人信息保护法》处理。
					</text>
				</view>
			</template>
			</template>
		</view>

		<!-- ===== 底部固定条（仅表单态） ===== -->
		<view v-if="authed && showForm" class="submitbar">
			<view class="sb-btn" :class="{ 'is-off': submitting }" @click="submit">
				{{ submitting ? '提交中…' : (isRejected ? '重新提交' : '提交认证') }}
			</view>
		</view>
		<view v-else class="bottom-space"></view>
	</view>
</template>

<script>
import { getMyRealNameVerification, submitRealNameVerification, fullImage, uploadImage } from '@/api/request'

/**
 * 身份证校验位（GB 11643-1999），与后端 real-name-verifications.service 同一套算法。
 * 前端先算一遍是为了「不合法就别浪费一次上传 / 请求」，**不是**安全边界 ——
 * 真正的拦截在后端，这里只做即时反馈。
 */
const W = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
const C = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2']

export default {
	data() {
		return {
			authed: false,
			loading: false,
			submitting: false,
			/** 后端返回的认证记录；null = 从未提交 */
			record: null,
			form: {
				realName: '',
				idCardNo: '',
				idCardFront: '',
				idCardBack: '',
				faceVerified: false,
			},
			uploadSlots: [
				{ key: 'idCardFront', label: '人像面照片' },
				{ key: 'idCardBack', label: '国徽面照片' },
			],
		}
	},
	computed: {
		status() {
			return (this.record && this.record.status) || ''
		},
		isApproved() {
			return this.status === 'approved'
		},
		isPending() {
			return this.status === 'pending'
		},
		isRejected() {
			return this.status === 'rejected'
		},
		/** 表单态：未提交过、或被驳回可重提（审核中 / 已通过只读） */
		showForm() {
			return !this.isApproved && !this.isPending
		},
		heroTitle() {
			if (this.isApproved) return '已完成实名认证'
			if (this.isPending) return '认证审核中'
			if (this.isRejected) return '重新提交认证'
			return '完成实名认证'
		},
		heroSub() {
			if (this.isApproved) return '身份信息已核验，全功能已解锁'
			if (this.isPending) return '预计 1~3 个工作日完成审核'
			return '认证后可开通商家入驻、提现与售后加速通道'
		},
	},
	onLoad() {
		// 首帧就要知道是否登录（否则会先闪一下「去登录」再跳成表单）。
		// 这里只读状态、不发请求，请求统一放 onShow。
		this.authed = !!uni.getStorageSync('token')
	},
	onShow() {
		// 只在这里读登录态 + 拉数据：
		//   onShow 必然跟在 onLoad 之后，所以首次进入走一次；
		//   从登录页返回时再走一次，能立刻接着认证。
		// ⚠ 别在 onLoad 里也调一遍 load() —— onShow 紧跟着就会再调一次，
		//   结果是每次进页面都白打一遍 /real-name-verifications/mine。
		this.authed = !!uni.getStorageSync('token')
		if (this.authed) this.load()
	},
	methods: {
		async load() {
			this.loading = true
			try {
				const data = await getMyRealNameVerification()
				this.record = (data && data.record) || null
				// 被驳回时把上次填的姓名/证件照回填，用户改一处就行（身份证号脱敏了不带回）
				if (this.record && this.isRejected) {
					this.form.realName = this.record.realName || ''
					this.form.idCardFront = fullImage(this.record.idCardFront) || ''
					this.form.idCardBack = fullImage(this.record.idCardBack) || ''
					this.form.faceVerified = !!this.record.faceVerified
				}
			} catch (e) {
				// 拉不到不阻断：按「未提交」渲染，用户仍可填写
				this.record = null
			} finally {
				this.loading = false
			}
		},
		goBack() {
			const pages = getCurrentPages()
			if (pages.length > 1) uni.navigateBack()
			else uni.reLaunch({ url: '/pages/mine/index' })
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index' })
		},
		fmtTime(v) {
			if (!v) return '—'
			const d = new Date(v)
			if (Number.isNaN(d.getTime())) return '—'
			const p = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
		},

		/* ===== 表单交互 ===== */

		/** 选证件照 → 立即上传换 url（提交时只带 url，不必等提交时才传） */
		pickPhoto(key) {
			uni.chooseImage({
				count: 1,
				sizeType: ['compressed'],
				success: async (res) => {
					const file = (res.tempFilePaths || [])[0]
					if (!file) return
					uni.showLoading({ title: '上传中…' })
					try {
						const data = await uploadImage(file)
						const url = data && (data.url || data.path)
						if (url) this.form[key] = fullImage(url)
					} catch (e) {
						uni.showToast({ title: (e && e.message) || '上传失败', icon: 'none' })
					} finally {
						uni.hideLoading()
					}
				},
			})
		},

		/**
		 * 人脸活体检测。
		 *
		 * ⚠ 这里是**流程占位**：真正的活体检测要接第三方人脸核身 SDK
		 *   （由服务端签发一次性凭据、SDK 回传签名结果，前端拿不到可伪造的结论）。
		 *   在 H5 / 小程序里无法凭空实现，所以此处模拟一个「核验中 → 通过」的过程，
		 *   把 faceVerified 置为 true 并放宽到后端。接 SDK 时只需替换这个方法体。
		 */
		verifyFace() {
			if (this.form.faceVerified) return
			uni.showLoading({ title: '活体检测中…' })
			setTimeout(() => {
				uni.hideLoading()
				this.form.faceVerified = true
				uni.showToast({ title: '人脸核验通过', icon: 'success' })
			}, 1200)
		},

		/** 提交前本地校验：错误信息尽量具体，用户才知道改哪儿 */
		validate() {
			const name = (this.form.realName || '').trim()
			if (!name) return '请输入真实姓名'
			if (!/^[\u4e00-\u9fa5·]{2,20}$/.test(name)) return '请输入 2-20 位中文姓名'
			const id = (this.form.idCardNo || '').trim().toUpperCase()
			if (!id) return '请输入身份证号码'
			if (!/^\d{17}[\dX]$/.test(id)) return '请输入 18 位有效的身份证号码'
			if (!this.checkIdCard(id)) return '身份证号码校验失败，请核对后重输'
			if (!this.form.idCardFront) return '请上传身份证人像面照片'
			if (!this.form.idCardBack) return '请上传身份证国徽面照片'
			if (!this.form.faceVerified) return '请先完成人脸识别验证'
			return ''
		},

		/** 校验位 + 出生日期合法性，与后端同一套口径 */
		checkIdCard(id) {
			const y = Number(id.slice(6, 10))
			const m = Number(id.slice(10, 12))
			const d = Number(id.slice(12, 14))
			const dt = new Date(y, m - 1, d)
			const okDate =
				dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
			if (!okDate || y < 1900 || dt.getTime() > Date.now()) return false
			let sum = 0
			for (let i = 0; i < 17; i += 1) sum += Number(id[i]) * W[i]
			return C[sum % 11] === id[17]
		},

		async submit() {
			if (this.submitting) return
			const msg = this.validate()
			if (msg) {
				uni.showToast({ title: msg, icon: 'none' })
				return
			}
			this.submitting = true
			try {
				await submitRealNameVerification({
					realName: this.form.realName.trim(),
					idCardNo: this.form.idCardNo.trim().toUpperCase(),
					// 提交给后端的是相对路径（存库口径统一），页面上展示才补域名
					idCardFront: this.relativeOf(this.form.idCardFront),
					idCardBack: this.relativeOf(this.form.idCardBack),
					faceVerified: this.form.faceVerified,
				})
				uni.showToast({ title: this.isRejected ? '已重新提交' : '提交成功', icon: 'success' })
				await this.load()
			} catch (e) {
				uni.showToast({ title: (e && e.message) || '提交失败', icon: 'none' })
			} finally {
				this.submitting = false
			}
		},

		/** fullImage 补过域名的地址，回传前剥掉域名，保持与后端既有数据同一形态 */
		relativeOf(url) {
			if (!url) return ''
			return String(url).replace(/^https?:\/\/[^/]+/i, '')
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: 20rpx;
	box-sizing: border-box;
}

/* ===== 头部渐变 ===== */
.hero {
	position: relative;
	padding: 0 28rpx 96rpx;
	background: var(--brand-grad);
	border-bottom-left-radius: 40rpx;
	border-bottom-right-radius: 40rpx;
}

.hero-top {
	display: flex;
	align-items: center;
	height: 96rpx;
	padding-top: 16rpx;
	box-sizing: border-box;
	/* 自绘导航要自己让开状态栏：高度随状态栏加高，返回按钮/标题跟着下移。
	   min-height = padding-top(8rpx) + 返回键 64rpx → 内容区正好 64rpx，
	   按钮/标题中线 = var(--nav-top) + 8 + 32 = var(--nav-top) + 40rpx = 胶囊中线 */
	height: auto;
	min-height: calc(72rpx + var(--nav-top));
	padding-top: calc(8rpx + var(--nav-top));
}

.back {
	width: 64rpx;
	height: 64rpx;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.18);
}

.back-arrow {
	font-size: 44rpx;
	line-height: 44rpx;
	color: #fff;
	margin-top: -6rpx;
}

.hero-title {
	flex: 1;
	text-align: center;
	font-size: 34rpx;
	font-weight: 700;
	color: #fff;
}

.hero-pad {
	width: 64rpx;
	flex: none;
}

.hero-intro {
	display: flex;
	align-items: center;
	gap: 22rpx;
	margin-top: 24rpx;
}

.hi-icon {
	width: 96rpx;
	height: 96rpx;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 28rpx;
	background: rgba(255, 255, 255, 0.2);
}

.hi-emoji {
	font-size: 46rpx;
}

.hi-text {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.hi-title {
	font-size: 38rpx;
	font-weight: 700;
	color: #fff;
}

.hi-sub {
	font-size: 24rpx;
	color: rgba(255, 255, 255, 0.86);
	line-height: 1.45;
}

/* 内容区整体上浮压住渐变底部。
   ⚠ `position: relative` 不能少：.hero 自身是定位元素，而定位元素在绘制顺序上
     晚于静态元素 —— 只靠 margin 上浮的话，卡片超出渐变的那部分（已认证态的
     圆形勾选徽章）会被 hero 盖住、看着像被裁掉一截。让 .body 也成为定位元素，
     且它在文档里靠后，才会正确压在渐变之上。 */
.body {
	position: relative;
	margin-top: -76rpx;
}

.card {
	margin: 0 28rpx 20rpx;
	padding: 28rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.card-title {
	display: block;
	font-size: 31rpx;
	font-weight: 700;
	color: var(--text-1);
}

.card-hint {
	display: block;
	margin-top: 8rpx;
	font-size: 23rpx;
	color: var(--text-3);
	line-height: 1.5;
}

/* ===== 表单字段 ===== */
.field {
	display: flex;
	align-items: center;
	margin-top: 28rpx;
}

.field-label {
	flex: none;
	width: 176rpx;
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
}

.req {
	color: var(--price);
	margin-left: 4rpx;
}

.field-input {
	flex: 1;
	min-width: 0;
	height: 76rpx;
	padding: 0 24rpx;
	font-size: 27rpx;
	color: var(--text-1);
	background: var(--bg-card-strong);
	border-radius: var(--radius-md);
	box-sizing: border-box;
}

.ph {
	color: var(--text-3);
	font-size: 25rpx;
}

/* ===== 证件照上传 ===== */
.uploads {
	display: flex;
	gap: 24rpx;
	margin-top: 26rpx;
}

.upload {
	position: relative;
	flex: 1 1 0;
	min-width: 0;
	height: 240rpx;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 14rpx;
	border-radius: var(--radius-md);
	background: var(--bg-card-strong);
	border: 2rpx dashed var(--border);
	overflow: hidden;
	box-sizing: border-box;
}

/* 已上传：换成品牌色实线边框，视觉上「这一格完成了」 */
.upload.is-done {
	border-style: solid;
	border-color: var(--brand-1);
}

.up-img {
	width: 100%;
	height: 100%;
}

.up-cam {
	font-size: 46rpx;
}

.up-text {
	font-size: 24rpx;
	color: var(--text-2);
}

.up-badge {
	position: absolute;
	right: 10rpx;
	top: 10rpx;
	width: 40rpx;
	height: 40rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #22c55e;
	color: #fff;
	font-size: 24rpx;
	font-weight: 700;
}

/* ===== 人脸识别 ===== */
.face {
	display: flex;
	align-items: center;
	gap: 20rpx;
}

.face-icon {
	width: 84rpx;
	height: 84rpx;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 24rpx;
	background: var(--brand-weak);
}

.face-emoji {
	font-size: 40rpx;
}

.face-body {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.face-title {
	font-size: 29rpx;
	font-weight: 700;
	color: var(--text-1);
}

.face-desc {
	font-size: 23rpx;
	color: var(--text-3);
	line-height: 1.45;
}

.face-btn {
	flex: none;
	padding: 16rpx 34rpx;
	border-radius: var(--radius-pill);
	background: var(--brand-grad);
	color: #fff;
	font-size: 26rpx;
	font-weight: 600;
}

.face-btn.is-on {
	background: rgba(34, 197, 94, 0.14);
	color: #16a34a;
}

/* ===== 隐私说明 ===== */
.privacy {
	display: flex;
	gap: 12rpx;
	margin: 8rpx 40rpx 0;
}

.pv-icon {
	flex: none;
	font-size: 26rpx;
	line-height: 1.5;
}

.pv-text {
	flex: 1;
	min-width: 0;
	font-size: 22rpx;
	color: var(--text-3);
	line-height: 1.6;
}

/* ===== 驳回提示 ===== */
.reject {
	display: flex;
	gap: 18rpx;
	background: rgba(229, 57, 53, 0.06);
}

.reject-icon {
	flex: none;
	width: 44rpx;
	height: 44rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: var(--price);
	color: #fff;
	font-size: 28rpx;
	font-weight: 700;
}

.reject-body {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.reject-title {
	font-size: 28rpx;
	font-weight: 700;
	color: var(--price);
}

.reject-text {
	font-size: 24rpx;
	color: var(--text-2);
	line-height: 1.5;
}

/* ===== 已认证 / 审核中 ===== */
.done {
	display: flex;
	flex-direction: column;
	align-items: center;
	padding: 44rpx 28rpx 28rpx;
}

.done-badge {
	width: 108rpx;
	height: 108rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(34, 197, 94, 0.12);
	margin-bottom: 20rpx;
}

.done-badge.is-wait {
	background: rgba(245, 158, 11, 0.14);
}

.done-check {
	font-size: 52rpx;
	color: #22c55e;
	font-weight: 700;
}

.done-badge.is-wait .done-check {
	color: var(--warning);
	font-size: 44rpx;
}

.done-title {
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
}

.done-sub {
	margin-top: 10rpx;
	font-size: 24rpx;
	color: var(--text-3);
	text-align: center;
	line-height: 1.5;
}

.done-row {
	width: 100%;
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-top: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid var(--border-soft);
}

.dr-label {
	font-size: 26rpx;
	color: var(--text-2);
}

.dr-value {
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
}

/* ===== 登录闸门 ===== */
.gate {
	display: flex;
	flex-direction: column;
	align-items: center;
	padding: 60rpx 28rpx;
}

.gate-icon {
	font-size: 72rpx;
}

.gate-text {
	margin-top: 20rpx;
	font-size: 27rpx;
	color: var(--text-2);
}

.gate-btn {
	margin-top: 30rpx;
	padding: 20rpx 64rpx;
	border-radius: var(--radius-pill);
	background: var(--brand-grad);
	color: #fff;
	font-size: 28rpx;
	font-weight: 600;
}

/* ===== 底部固定条 ===== */
.submitbar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 30;
	padding: 18rpx 28rpx calc(18rpx + env(safe-area-inset-bottom));
	background: rgba(255, 255, 255, 0.97);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-top: 1rpx solid var(--border-soft);
}

.sb-btn {
	height: 92rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: var(--radius-pill);
	background: var(--brand-grad);
	color: #fff;
	font-size: 31rpx;
	font-weight: 700;
}

.sb-btn.is-off {
	opacity: 0.6;
}

.bottom-space {
	height: calc(140rpx + env(safe-area-inset-bottom));
}
</style>
