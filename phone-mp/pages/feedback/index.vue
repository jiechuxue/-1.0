<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶栏 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">{{ mode === 'form' ? '意见反馈' : '我的反馈' }}</text>
			<view class="tb-action" @click="toggleMode">{{ mode === 'form' ? '我的反馈' : '返回提交' }}</view>
		</view>

		<!-- ===================== 提交表单 ===================== -->
		<block v-if="mode === 'form'">
			<view class="body">
				<!-- 问题类型（必选） -->
				<view class="app-card">
					<view class="card-head">
						<text class="card-title">问题类型</text>
						<text class="card-req">必选</text>
					</view>
					<view class="type-grid">
						<view
							v-for="t in TYPES"
							:key="t.value"
							class="type-item"
							:class="{ 'is-on': form.type === t.value }"
							@click="form.type = t.value"
						>
							<view v-if="form.type === t.value" class="type-check">✓</view>
							<text class="type-glyph">{{ t.icon }}</text>
							<text class="type-label">{{ t.label }}</text>
						</view>
					</view>
				</view>

				<!-- 问题描述 -->
				<view class="app-card">
					<view class="card-head">
						<text class="card-title">问题描述</text>
						<text class="card-hint">请填写您遇到的问题或建议</text>
					</view>
					<textarea
						class="desc-input"
						:value="form.content"
						placeholder="例如：希望商城能加一个「长辈模式」，字体再大一点，图标清晰一些，家里老人用手机不太熟练…（选填，500 字以内）"
						placeholder-class="ph"
						maxlength="500"
						@input="form.content = $event.detail.value"
					/>
					<text class="counter tnum">{{ form.content.length }} / 500</text>
				</view>

				<!-- 上传截图 -->
				<view class="app-card">
					<view class="card-head">
						<text class="card-title">上传截图</text>
						<text class="card-hint">选填，最多 {{ MAX_IMAGES }} 张</text>
					</view>
					<view class="proof-list">
						<view v-for="(img, i) in form.images" :key="img" class="proof-item">
							<image class="proof-pic" :src="img" mode="aspectFill" @click="preview(i)" />
							<view class="proof-del" @click.stop="removeImage(i)">✕</view>
						</view>
						<!-- 单个上传按钮，靠右；选满 5 张后消失 -->
						<view v-if="form.images.length < MAX_IMAGES" class="proof-add" @click="chooseImage">
							<text class="proof-plus">＋</text>
							<text class="proof-txt">{{ uploading ? '上传中…' : '上传图片' }}</text>
						</view>
					</view>
				</view>

				<!-- 联系方式 -->
				<view class="app-card">
					<view class="card-head">
						<text class="card-title">联系方式</text>
						<text class="card-hint">选填，便于回访</text>
					</view>
					<input
						class="contact-input tnum"
						:value="form.contact"
						placeholder="手机号 / 邮箱"
						placeholder-class="ph"
						maxlength="50"
						@input="form.contact = $event.detail.value"
					/>
					<!-- 登录账号已绑定手机号时给个一键填充，省得手打 -->
					<view v-if="defaultContact && form.contact !== defaultContact" class="fill-btn" @click="form.contact = defaultContact">
						使用账号手机号
					</view>
				</view>

				<!-- 最近一条反馈的客服回复（只有真回复过才出现） -->
				<view v-if="latestReply" class="reply-card">
					<view class="reply-head">
						<view class="reply-tag">客服回复</view>
						<view class="status-tag" :class="'is-' + latestReply.status">
							{{ statusLabel(latestReply.status) }}
						</view>
						<text class="reply-time tnum">{{ timeLabel(latestReply.repliedAt || latestReply.createdAt) }}</text>
					</view>
					<text class="reply-body">{{ latestReply.reply }}</text>
				</view>

				<view class="bottom-space"></view>
			</view>

			<!-- 提交栏 -->
			<view class="submitbar">
				<view class="submit-btn" :class="{ 'is-off': !canSubmit }" @click="submit">
					<text class="submit-main">{{ submitting ? '提交中…' : '提交反馈' }}</text>
					<text class="submit-sub">一般 1-3 个工作日内回复</text>
				</view>
			</view>
		</block>

		<!-- ===================== 我的反馈 ===================== -->
		<block v-else>
			<view class="body">
				<view v-if="loading" class="tip">加载中…</view>

				<view v-else-if="!list.length" class="empty app-card">
					<text class="empty-icon">📮</text>
					<text class="empty-text">还没有提交过反馈</text>
					<text class="empty-sub">你的每条建议我们都会看</text>
					<view class="empty-btn" @click="mode = 'form'">去提一条</view>
				</view>

				<view v-for="f in list" :key="f.id" class="fb-card">
					<view class="fb-head">
						<view class="fb-type">{{ typeLabel(f.type) }}</view>
						<view class="status-tag" :class="'is-' + f.status">{{ statusLabel(f.status) }}</view>
						<text class="fb-time tnum">{{ timeLabel(f.createdAt) }}</text>
					</view>
					<text class="fb-content">{{ f.content }}</text>

					<view v-if="f.images && f.images.length" class="fb-imgs">
						<image
							v-for="(img, i) in f.images"
							:key="img"
							class="fb-img"
							:src="img"
							mode="aspectFill"
							@click="previewList(f.images, i)"
						/>
					</view>

					<!-- 回复区块：后端没回复就是空，不摆一个空框 -->
					<view v-if="f.reply" class="reply-card is-inline">
						<view class="reply-head">
							<view class="reply-tag">客服回复</view>
							<text class="reply-time tnum">{{ timeLabel(f.repliedAt) }}</text>
						</view>
						<text class="reply-body">{{ f.reply }}</text>
					</view>
				</view>

				<text v-if="list.length" class="foot">— 仅显示最近 {{ list.length }} 条 —</text>
			</view>
		</block>
	</view>
</template>

<script>
import { createFeedback, getMyFeedbacks, getProfile, uploadImage, fullImage } from '@/api/request'

/** 四个类型与后端 FEEDBACK_TYPES 白名单一一对应 */
const TYPES = [
	{ value: 'bug', label: '功能异常', icon: '🐞' },
	{ value: 'suggest', label: '产品建议', icon: '💡' },
	{ value: 'purchase', label: '购买问题', icon: '🛒' },
	{ value: 'other', label: '其他', icon: '📝' },
]

const MAX_IMAGES = 5

export default {
	data() {
		return {
			TYPES,
			MAX_IMAGES,
			mode: 'form',
			form: { type: 'suggest', content: '', images: [], contact: '' },
			uploading: false,
			submitting: false,
			loading: false,
			list: [],
			defaultContact: '',
		}
	},
	computed: {
		canSubmit() {
			return !!this.form.content.trim() && !this.submitting && !this.uploading
		},
		/** 最近一条「已被回复」的反馈 —— 表单页顶部回显它 */
		latestReply() {
			return this.list.find((f) => f.reply) || null
		},
	},
	methods: {
		typeLabel(v) {
			const hit = TYPES.find((t) => t.value === v)
			return hit ? hit.label : '其他'
		},
		statusLabel(s) {
			if (s === 'done') return '已处理'
			if (s === 'processing') return '处理中'
			return '待处理'
		},
		timeLabel(t) {
			if (!t) return ''
			const d = new Date(t)
			if (Number.isNaN(d.getTime())) return ''
			const p = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/mine/index' })
		},
		toggleMode() {
			this.mode = this.mode === 'form' ? 'list' : 'form'
			if (this.mode === 'list') this.load()
		},
		preview(i) {
			uni.previewImage({ urls: this.form.images, current: this.form.images[i] })
		},
		previewList(urls, i) {
			uni.previewImage({ urls, current: urls[i] })
		},
		removeImage(i) {
			this.form.images = this.form.images.filter((_, k) => k !== i)
		},
		chooseImage() {
			if (this.uploading) return
			uni.chooseImage({
				count: Math.max(1, MAX_IMAGES - this.form.images.length),
				sizeType: ['compressed'],
				success: async (res) => {
					const files = res.tempFilePaths || []
					if (!files.length) return
					this.uploading = true
					uni.showLoading({ title: '上传中…' })
					try {
						for (const f of files) {
							const data = await uploadImage(f)
							const url = data && (data.url || data.path)
							if (url) this.form.images.push(fullImage(url))
						}
					} catch (e) {
						uni.showToast({ title: (e && e.message) || '上传失败', icon: 'none' })
					} finally {
						uni.hideLoading()
						this.uploading = false
					}
				},
			})
		},

		async load() {
			if (!uni.getStorageSync('token')) return
			this.loading = true
			try {
				const res = await getMyFeedbacks()
				this.list = (res && res.list) || []
			} catch (e) {
				this.list = []
			} finally {
				this.loading = false
			}
		},
		async loadProfile() {
			if (!uni.getStorageSync('token')) return
			try {
				const u = await getProfile()
				if (u && u.phone) this.defaultContact = u.phone
			} catch (e) {
				/* 拿不到就不显示一键填充 */
			}
		},

		async submit() {
			if (!this.canSubmit) {
				if (!this.form.content.trim()) uni.showToast({ title: '请填写问题描述', icon: 'none' })
				return
			}
			if (!uni.getStorageSync('token')) {
				uni.showToast({ title: '请先登录', icon: 'none' })
				return uni.navigateTo({ url: '/pages/login/index' })
			}
			this.submitting = true
			try {
				await createFeedback({
					userId: Number(uni.getStorageSync('userId')),
					type: this.form.type,
					content: this.form.content.trim(),
					images: this.form.images.length ? this.form.images : undefined,
					contact: this.form.contact.trim() || undefined,
				})
				uni.showToast({ title: '已提交，感谢反馈', icon: 'none' })
				// 提交完清空表单，并切到列表让买家看到刚提的那条
				this.form = { type: 'suggest', content: '', images: [], contact: '' }
				await this.load()
				this.mode = 'list'
			} catch (e) {
				/* request() 已统一弹错 */
			} finally {
				this.submitting = false
			}
		},
	},
	onLoad(query) {
		// 支持 ?mode=list 直接进「我的反馈」（从别处直达时用）
		if (query && query.mode === 'list') this.mode = 'list'
		this.load()
		this.loadProfile()
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: calc(40rpx + env(safe-area-inset-bottom));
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

.tb-action {
	flex: none;
	min-width: 120rpx;
	text-align: right;
	font-size: 26rpx;
	color: var(--brand-1);
}

/* ===== 通用卡片 ===== */
.body {
	padding: 20rpx 24rpx 0;
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.app-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	padding: 24rpx 26rpx;
	box-shadow: var(--shadow-card);
}

.card-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.card-title {
	font-size: 28rpx;
	font-weight: 700;
	color: var(--text-1);
}

.card-req,
.card-hint {
	font-size: 22rpx;
	color: var(--text-3);
}

/* ===== 问题类型 ===== */
.type-grid {
	display: flex;
	gap: 16rpx;
}

.type-item {
	position: relative;
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10rpx;
	padding: 22rpx 6rpx 18rpx;
	border: 2rpx solid var(--border-soft);
	border-radius: var(--radius-md);
	transition: border-color 0.2s, background 0.2s;
}

.type-item.is-on {
	border-color: var(--brand-1);
	background: rgba(74, 111, 245, 0.06);
}

.type-glyph {
	font-size: 40rpx;
	line-height: 1;
}

.type-label {
	font-size: 22rpx;
	color: var(--text-2);
	white-space: nowrap;
}

.type-item.is-on .type-label {
	color: var(--brand-1);
	font-weight: 600;
}

/* 选中角标 */
.type-check {
	position: absolute;
	top: -12rpx;
	right: -12rpx;
	width: 40rpx;
	height: 40rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: var(--brand-1);
	color: #fff;
	font-size: 22rpx;
	font-weight: 800;
}

/* ===== 描述 ===== */
.desc-input {
	width: 100%;
	box-sizing: border-box;
	min-height: 200rpx;
	padding: 20rpx;
	border-radius: var(--radius-md);
	background: var(--bg-page);
	font-size: 26rpx;
	line-height: 1.6;
	color: var(--text-1);
}

.ph {
	color: var(--text-3);
	font-size: 25rpx;
}

.counter {
	display: block;
	margin-top: 12rpx;
	text-align: right;
	font-size: 21rpx;
	color: var(--text-3);
}

/* ===== 截图 ===== */
.proof-list {
	display: flex;
	flex-wrap: wrap;
	gap: 14rpx;
}

.proof-item {
	position: relative;
	width: 124rpx;
	height: 124rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: var(--bg-page);
}

.proof-pic {
	width: 100%;
	height: 100%;
}

.proof-del {
	position: absolute;
	top: 0;
	right: 0;
	width: 40rpx;
	height: 40rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 0 0 0 16rpx;
	background: rgba(15, 23, 42, 0.6);
	color: #fff;
	font-size: 22rpx;
}

.proof-add {
	width: 124rpx;
	height: 124rpx;
	border-radius: var(--radius-md);
	border: 2rpx dashed #cfd7e3;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 4rpx;
	/* 单个上传按钮推到本行右侧，缩略图靠左、加号靠右 */
	margin-left: auto;
}

.proof-plus {
	font-size: 38rpx;
	line-height: 1;
	color: var(--text-3);
}

.proof-txt {
	font-size: 19rpx;
	color: var(--text-3);
}

/* ===== 联系方式 ===== */
.contact-input {
	width: 100%;
	box-sizing: border-box;
	height: 76rpx;
	padding: 0 20rpx;
	border-radius: var(--radius-md);
	background: var(--bg-page);
	font-size: 27rpx;
	color: var(--text-1);
}

.fill-btn {
	align-self: flex-start;
	margin-top: 14rpx;
	padding: 8rpx 20rpx;
	border-radius: 999rpx;
	background: rgba(74, 111, 245, 0.1);
	color: var(--brand-1);
	font-size: 22rpx;
}

/* ===== 客服回复 ===== */
.reply-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	border-left: 8rpx solid var(--success);
	padding: 22rpx 24rpx;
	box-shadow: var(--shadow-card);
}

.reply-card.is-inline {
	margin-top: 18rpx;
	box-shadow: none;
	background: #f7fbf8;
}

.reply-head {
	display: flex;
	align-items: center;
	gap: 12rpx;
	margin-bottom: 12rpx;
}

.reply-tag {
	font-size: 25rpx;
	font-weight: 700;
	color: var(--text-1);
}

.reply-time {
	flex: 1;
	text-align: right;
	font-size: 21rpx;
	color: var(--text-3);
}

.reply-body {
	font-size: 26rpx;
	line-height: 1.65;
	color: var(--text-1);
}

/* 状态标签 */
.status-tag {
	flex: none;
	padding: 4rpx 14rpx;
	border-radius: 8rpx;
	font-size: 20rpx;
	font-weight: 600;
}

.status-tag.is-done {
	color: #0f9d58;
	background: rgba(15, 157, 88, 0.12);
}

.status-tag.is-processing {
	color: var(--brand-1);
	background: rgba(74, 111, 245, 0.12);
}

.status-tag.is-pending {
	color: var(--text-3);
	background: #f1f5f9;
}

/* ===== 提交按钮 ===== */
/* 给固定的提交栏留够高度，否则最后一张卡片会被压在按钮下面 */
.bottom-space {
	height: 170rpx;
}

.submitbar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 30;
	padding: 16rpx 32rpx calc(16rpx + env(safe-area-inset-bottom));
	background: rgba(255, 255, 255, 0.97);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-top: 1rpx solid var(--border-soft);
}

.submit-btn {
	height: 96rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 16rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	box-shadow: 0 10rpx 24rpx rgba(106, 90, 238, 0.28);
}

.submit-btn.is-off {
	opacity: 0.5;
	box-shadow: none;
}

.submit-main {
	font-size: 31rpx;
	font-weight: 800;
}

.submit-sub {
	font-size: 21rpx;
	opacity: 0.9;
}

/* ===== 我的反馈列表 ===== */
.tip {
	padding: 100rpx 0;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

.fb-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	padding: 24rpx 26rpx;
	box-shadow: var(--shadow-card);
}

.fb-head {
	display: flex;
	align-items: center;
	gap: 12rpx;
	margin-bottom: 16rpx;
}

.fb-type {
	font-size: 25rpx;
	font-weight: 700;
	color: var(--text-1);
}

.fb-time {
	flex: 1;
	text-align: right;
	font-size: 21rpx;
	color: var(--text-3);
}

.fb-content {
	display: block;
	font-size: 26rpx;
	line-height: 1.65;
	color: var(--text-2);
	word-break: break-word;
}

.fb-imgs {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-top: 16rpx;
}

.fb-img {
	width: 140rpx;
	height: 140rpx;
	border-radius: var(--radius-md);
	background: var(--bg-page);
}

.foot {
	margin-top: 24rpx;
	text-align: center;
	font-size: 21rpx;
	color: var(--text-3);
}

/* ===== 空态 ===== */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
	padding: 110rpx 40rpx;
}

.empty-icon {
	font-size: 80rpx;
}

.empty-text {
	font-size: 29rpx;
	font-weight: 700;
	color: var(--text-1);
}

.empty-sub {
	font-size: 23rpx;
	color: var(--text-3);
}

.empty-btn {
	margin-top: 20rpx;
	padding: 18rpx 64rpx;
	border-radius: var(--radius-pill);
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 27rpx;
	font-weight: 600;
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
.tb-action {
	margin-right: 100px;
}
</style>
