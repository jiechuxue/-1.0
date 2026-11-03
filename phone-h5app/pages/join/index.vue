<template>
	<view class="page">
		<!-- ===== 头部：紫渐变 + 返回 + 标题 ===== -->
		<view class="hero">
			<view class="hero-top">
				<view class="back" @click="goBack">
					<text class="back-arrow">‹</text>
				</view>
				<text class="hero-title">商家入驻</text>
				<view class="back is-ghost"></view>
			</view>

			<text class="hero-slogan">入驻优品商城 · 开启您的生意</text>
			<text class="hero-sub">个人 / 企业均可申请，审核通过即可上架商品</text>

			<!-- 政策说明（静态文案，不是接口数据） -->
			<view class="perks">
				<view v-for="p in PERKS" :key="p.text" class="perk">
					<text class="perk-icon">{{ p.icon }}</text>
					<text class="perk-text">{{ p.text }}</text>
				</view>
			</view>
		</view>

		<!-- ===== 四步流程 ===== -->
		<view class="steps">
			<view v-for="(s, i) in STEPS" :key="s.title" class="step">
				<view class="step-dot" :class="{ 'is-active': stepIndex === i, 'is-done': stepIndex > i }">
					<text class="step-num">{{ stepIndex > i ? '✓' : i + 1 }}</text>
				</view>
				<text class="step-title">{{ s.title }}</text>
				<text class="step-desc">{{ s.desc }}</text>
				<view v-if="i < STEPS.length - 1" class="step-line" :class="{ 'is-done': stepIndex > i }"></view>
			</view>
		</view>

		<!-- ===== 已提交过：展示真实申请状态 ===== -->
		<block v-if="submitted">
			<view class="card">
				<text class="card-title">我的入驻申请</text>
				<view class="kv">
					<text class="kv-k">申请编号</text>
					<text class="kv-v tnum">{{ submitted.applicationNo || '--' }}</text>
				</view>
				<view class="kv">
					<text class="kv-k">店铺名称</text>
					<text class="kv-v">{{ submitted.shopName }}</text>
				</view>
				<view class="kv">
					<text class="kv-k">主营类目</text>
					<text class="kv-v">{{ submitted.category }}</text>
				</view>
				<view class="kv">
					<text class="kv-k">提交时间</text>
					<text class="kv-v tnum">{{ timeText(submitted.createdAt) }}</text>
				</view>
				<view class="status-row">
					<text class="status-tag" :class="'is-' + statusKey(submitted.status)">{{ statusText(submitted.status) }}</text>
					<text class="status-desc">{{ STATUS_DESC[statusKey(submitted.status)] }}</text>
				</view>
				<text v-if="submitted.reviewRemark" class="review-note">审核意见：{{ submitted.reviewRemark }}</text>

				<!-- 被打回 → 给重新提交入口。
				     后端 create 只拦「审核中」和「已通过但没用注册码」两种情况，
				     rejected 本来就是允许重新提交的；原来页面把整块表单藏了，
				     用户被拒一次就彻底卡死，只能看着状态发呆。 -->
				<view v-if="statusKey(submitted.status) === 'rejected'" class="retry-btn" @click="startRetry">
					<text class="retry-btn-txt">修改资料重新提交</text>
				</view>
			</view>

			<!-- 审核通过：展示商家注册码 + 商家端注册链接（与网页端「通用设置」一致） -->
			<view v-if="submitted.status === 'approved'" class="card">
				<text class="card-title">开店注册</text>

				<view class="code-box">
					<text class="code-label">你的商家注册码</text>
					<view class="code-row">
						<text class="code-value tnum">{{ submitted.grantedCode || '--' }}</text>
						<view class="code-copy" @click="copyText(submitted.grantedCode)">复制</view>
					</view>
					<text v-if="submitted.codeUsedAt" class="code-tip is-used">
						该注册码已于 {{ timeText(submitted.codeUsedAt) }} 使用，一次性码用后即失效。
					</text>
					<text v-else class="code-tip">一次性注册码，仅限申请人本人使用 —— 注册时校验申请手机号，请勿外传。</text>
				</view>

				<!-- 码还没用掉才给注册入口：用过之后点进去只会撞「注册码不正确」 -->
				<view v-if="!submitted.codeUsedAt" class="portal">
					<view class="portal-btn" @click="goMerchantRegister">去商家端注册</view>
					<text class="portal-hint">凭注册码到商家端完成开店，打开登录页后点「立即注册」</text>
					<text class="portal-link tnum">{{ merchantRegisterUrl }}</text>
					<view class="portal-copy" @click="copyText(merchantRegisterUrl)">复制注册链接</view>
				</view>

				<view class="steps-mini">
					<text>① 打开商家端登录页，从「立即注册」入口继续</text>
					<text>② 填写注册码与手机号，手机号须与申请时的 {{ submitted.phone }} 一致</text>
					<text>③ 设置用户名与密码提交，该账号即为本店店主</text>
				</view>
			</view>

			<view class="card">
				<text class="card-title">后续流程</text>
				<view v-for="(s, i) in STEPS" :key="s.title" class="flow">
					<text class="flow-dot" :class="{ 'is-done': stepIndex > i, 'is-active': stepIndex === i }">{{ stepIndex > i ? '✓' : i + 1 }}</text>
					<view class="flow-main">
						<text class="flow-title">{{ s.title }}</text>
						<text class="flow-desc">{{ s.desc }}</text>
					</view>
				</view>
			</view>
		</block>

		<!-- ===== 未提交：申请表 ===== -->
		<block v-else-if="authed">
			<!-- 重新提交时说明一句：为什么又回到表单、上次被拒的理由是什么 -->
			<view v-if="retrying" class="retry-tip">
				<text class="retry-tip-title">重新提交</text>
				<text class="retry-tip-txt">{{ lastRemark ? '上次未通过：' + lastRemark : '已填入上次提交的资料，修改后重新提交即可' }}</text>
			</view>

			<!-- 基础信息 -->
			<view class="card">
				<text class="card-title">基础信息</text>

				<view class="field">
					<text class="field-label">店铺名称<text class="req">*</text></text>
					<input
						class="field-input"
						v-model="form.shopName"
						placeholder="请输入店铺名称（2-20 字）"
						placeholder-class="ph"
						maxlength="20"
					/>
				</view>

				<view class="field">
					<text class="field-label">联系人<text class="req">*</text></text>
					<input
						class="field-input"
						v-model="form.contactName"
						placeholder="请输入联系人姓名"
						placeholder-class="ph"
						maxlength="20"
					/>
				</view>

				<view class="field">
					<text class="field-label">手机号<text class="req">*</text></text>
					<input
						class="field-input tnum"
						v-model="form.phone"
						type="number"
						maxlength="11"
						placeholder="请输入 11 位手机号"
						placeholder-class="ph"
					/>
				</view>
			</view>

			<!-- 经营类目 -->
			<view class="card">
				<view class="card-head">
					<text class="card-title">经营类目<text class="req">*</text></text>
					<text class="card-extra">{{ form.category ? '已选 1 个' : '请选择 1 个' }}</text>
				</view>
				<view class="cats">
					<view
						v-for="c in CATEGORIES"
						:key="c"
						class="cat"
						:class="{ 'is-on': form.category === c }"
						@click="pickCategory(c)"
					>
						<text class="cat-text">{{ c }}</text>
					</view>
				</view>
				<text class="tips">主营类目用于商品归类与审核参考，请选择最贴近你实际经营的一项。</text>
			</view>

			<!-- 资质上传：后端暂无执照字段，如实说明而不是做能传但存不上去的上传框 -->
			<view class="card">
				<text class="card-title">资质上传</text>
				<view class="uploads">
					<view class="upload is-off">
						<text class="upload-plus">＋</text>
						<text class="upload-text">上传执照</text>
						<text class="upload-req"><text class="req">*</text> 营业执照</text>
					</view>
					<view class="upload is-off">
						<text class="upload-plus">＋</text>
						<text class="upload-text">上传图片</text>
						<text class="upload-req">经营许可证（选填）</text>
					</view>
				</view>
				<text class="tips">资质图片上传暂未开放，可先提交开店资料，平台会在审核环节向你索取执照。</text>
			</view>
		</block>

		<!-- ===== 未登录 ===== -->
		<view v-else class="card gate">
			<text class="gate-icon">🏪</text>
			<text class="gate-text">登录后即可提交入驻申请</text>
			<view class="gate-btn" @click="goLogin">去登录</view>
		</view>

		<!-- ===== 底部固定条 ===== -->
		<view v-if="authed && !submitted" class="submitbar">
			<view class="sb-info">
				<text class="sb-title">预计 1~3 个工作日完成审核</text>
				<text class="sb-sub">审核结果将通知你本人</text>
			</view>
			<view class="sb-btn" :class="{ 'is-off': submitting }" @click="submit">
				{{ submitting ? '提交中…' : '提交申请' }}
			</view>
		</view>
		<view v-else class="bottom-space"></view>
	</view>
</template>

<script>
import { createMerchantApplication, getMyMerchantApplication } from '@/api/request'

/**
 * 商家端（商家工作台）登录页。
 *
 * 线上商家端挂在 8080（nginx 下的 /login 路由），跟买家端的 80 不是一个站。
 * ⚠ 别写 localhost：H5 在手机上打开时 localhost 指的是「手机自己」，
 *   真机 / 小程序更是直接不可达，点「去商家端注册」必然白屏。
 *
 * 本地联调商家端（vite 跑在 5175）时，把这一行临时换成
 *   `http://${location.hostname}:5175/#/login`
 * 注意必须用 hostname 而不是 localhost，原因同上。
 */
const MERCHANT_LOGIN_URL = 'http://121.40.180.141:8080/login?redirect=%2F#/login'

/** 后端未定义流程/政策表，这三组是页面静态说明文案（不是接口数据） */
const PERKS = [
	{ icon: '💰', text: '0 保证金' },
	{ icon: '🚀', text: '流量扶持' },
	{ icon: '⚡', text: '极速结算' },
]

const STEPS = [
	{ title: '提交申请', desc: '约 5 分钟' },
	{ title: '资质审核', desc: '1-3 个工作日' },
	{ title: '开启营业', desc: '即可上架' },
]

const CATEGORIES = ['手机数码', '电脑办公', '家居家具', '服饰鞋帽', '食品保健', '日用百货']

/** 后端 status 值 → 文案 */
const STATUS = {
	pending: { text: '审核中', desc: '资料已提交，平台正在审核，请耐心等待', step: 1 },
	approved: { text: '已通过', desc: '审核通过，可直接开启营业', step: 2 },
	rejected: { text: '未通过', desc: '未通过审核，可根据意见修改后重新提交', step: 1 },
}
const STATUS_DESC = {}
Object.keys(STATUS).forEach((k) => {
  STATUS_DESC[k] = STATUS[k].desc
})

export default {
	data() {
		return {
			authed: false,
			/** 已经提交过的申请（真实数据），有就不再显示表单 */
			submitted: null,
			/** 被打回后正在重填：期间 onShow 的 load() 不能再把 submitted 塞回来 */
			retrying: false,
			/** 上次的审核意见，重填时置顶提示 */
			lastRemark: '',
			form: { shopName: '', contactName: '', phone: '', category: '' },
			submitting: false,
			merchantRegisterUrl: MERCHANT_LOGIN_URL,
			PERKS,
			STEPS,
			CATEGORIES,
			STATUS_DESC,
		}
	},
	computed: {
		/** 当前走到第几步（按申请状态；未提交时停在第 1 步） */
		stepIndex() {
			if (!this.submitted) return 0
			const s = STATUS[this.statusKey(this.submitted.status)]
			return s ? s.step : 0
		},
	},
	methods: {
		statusKey(v) {
			return STATUS[v] ? v : 'pending'
		},
		statusText(v) {
			return STATUS[this.statusKey(v)].text
		},
		timeText(ts) {
			if (!ts) return '--'
			const d = new Date(ts)
			if (Number.isNaN(d.getTime())) return '--'
			const pad = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
		},
		pickCategory(c) {
			// 后端 category 是单值字符串，这里只能单选
			this.form.category = this.form.category === c ? '' : c
		},
		copyText(text) {
			if (!text) return
			uni.setClipboardData({
				data: text,
				success: () => uni.showToast({ title: '已复制', icon: 'success' }),
			})
		},
		goMerchantRegister() {
			const url = this.merchantRegisterUrl
			// #ifdef H5
			const opened = window.open(url, '_blank', 'noopener')
			if (!opened) window.location.href = url
			// #endif
			// #ifndef H5
			uni.showModal({
				title: '商家端注册',
				content: '请在浏览器打开注册链接完成开店：\n' + url,
				showCancel: false,
				confirmText: '复制链接',
				success: (r) => {
					if (r.confirm) this.copyText(url)
				},
			})
			// #endif
		},
		async load() {
			this.authed = !!uni.getStorageSync('token')
			if (!this.authed) {
				this.submitted = null
				return
			}
			// 正在重新填表：接口里那条 rejected 记录会让页面又跳回状态卡，
			// 用户刚敲的内容就白填了。这一轮直接跳过。
			if (this.retrying) return
			try {
				this.submitted = this.firstApplication(await getMyMerchantApplication())
			} catch (e) {
				// 接口失败就按「没提交过」处理，直接展示表单。
				// 该请求已设 silent，token 过期/网络抖动不会一进页面就弹错误提示。
				this.submitted = null
			}
		},
		/** 被打回 → 把上次填的资料回填进表单，让用户改完直接重提 */
		startRetry() {
			const s = this.submitted || {}
			this.form = {
				shopName: s.shopName || '',
				// 旧记录可能只有 realName（联系人/实名同义），两个都兜一下
				contactName: s.contactName || s.realName || '',
				phone: s.phone || '',
				category: s.category || '',
			}
			this.lastRemark = s.reviewRemark || ''
			this.retrying = true
			this.submitted = null
			// 表单在页面顶部，状态卡原本在更下面 —— 不滚一下用户会以为页面没反应
			uni.pageScrollTo({ scrollTop: 0, duration: 200 })
		},
		/** GET /merchant-applications/mine 返回 { list, total }，取最近一条 */
		firstApplication(res) {
			const list = res && Array.isArray(res.list) ? res.list : []
			return list.length ? list[0] : null
		},
		submit() {
			const f = this.form
			const contact = String(f.contactName || '').trim()
			if (f.shopName.trim().length < 2) return uni.showToast({ title: '店铺名称至少 2 个字', icon: 'none' })
			if (!contact) return uni.showToast({ title: '请填写联系人', icon: 'none' })
			if (contact.length > 20) return uni.showToast({ title: '联系人最多 20 个字', icon: 'none' })
			if (!/^1[3-9]\d{9}$/.test(f.phone)) return uni.showToast({ title: '请填写 11 位有效手机号', icon: 'none' })
			if (!f.category) return uni.showToast({ title: '请选择主营类目', icon: 'none' })

			this.submitting = true
			createMerchantApplication({
				shopName: f.shopName.trim(),
				/*
				 * ⚠ 两个字段都要传，别只传 contactName。
				 *   服务器上跑的后端不一定是新版：旧版 DTO 里**没有 contactName**，
				 *   而 ValidationPipe 开了 whitelist，未声明字段会被直接剔除 ——
				 *   结果后端收到 realName=undefined，一次性抛出
				 *   「请填写实名 / 实名至少 2 个字 / 实名最多 20 个字 / 实名请填写中文或英文真实姓名」五条错误。
				 *   同时传 realName 后，新旧后端都能拿到姓名：
				 *     · 旧版：只认 realName，校验通过；
				 *     · 新版：contactName 与 realName 会落到同一份姓名上，不冲突。
				 */
				contactName: contact,
				realName: contact,
				phone: f.phone.trim(),
				category: f.category,
			})
				.then(async () => {
					// 提交成功 → 退出「重填」态，之后 onShow 的 load() 恢复正常
					this.retrying = false
					this.lastRemark = ''
					uni.showToast({ title: '提交成功', icon: 'success' })
					let fresh = null
					try {
						fresh = this.firstApplication(await getMyMerchantApplication())
					} catch (e) {
						fresh = null
					}
					// 回读失败也别把表单留着让用户以为没提交成功，用刚提交的内容兜底展示
					this.submitted = fresh || {
						applicationNo: '--',
						shopName: f.shopName.trim(),
						category: f.category,
						createdAt: Date.now(),
						status: 'pending',
					}
				})
				.catch((err) => {
					/*
					 * 后端把 class-validator 的多条校验错误拼成一个长串（逗号分隔），
					 * 原样丢进 toast 会挤成两三行、还全叫「实名」——界面上根本没有这个字段。
					 * 这里只取第一条，并把「实名」换回「联系人」，跟表单标签对上。
					 */
					const raw = String((err && err.message) || '') || '提交失败'
					const first = raw.split(/[,，;；]/)[0].trim() || raw
					uni.showToast({ title: first.replace(/实名/g, '联系人'), icon: 'none' })
				})
				.then(() => {
					this.submitting = false
				})
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index' })
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/mine/index' })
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
	/* 给固定的提交栏留够高度，否则资质上传卡和协议行会被压在按钮下面 */
	padding-bottom: calc(200rpx + env(safe-area-inset-bottom));
}

/* ===== 头部 ===== */
.hero {
	background: var(--brand-grad);
	padding: calc(var(--nav-top) + 18rpx) 32rpx 56rpx;
	border-bottom-left-radius: 36rpx;
	border-bottom-right-radius: 36rpx;
}

.hero-top {
	display: flex;
	align-items: center;
	gap: 16rpx;
}

.back {
	width: 60rpx;
	height: 60rpx;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.18);
}

.back.is-ghost {
	background: transparent;
}

.back-arrow {
	font-size: 40rpx;
	line-height: 1;
	color: #fff;
	transform: translateY(-4rpx);
}

.hero-title {
	flex: 1;
	text-align: center;
	font-size: 32rpx;
	font-weight: 800;
	color: #fff;
}

.hero-slogan {
	display: block;
	margin-top: 26rpx;
	text-align: center;
	font-size: 40rpx;
	font-weight: 800;
	color: #fff;
	letter-spacing: 1rpx;
}

.hero-sub {
	display: block;
	margin-top: 10rpx;
	text-align: center;
	font-size: 24rpx;
	color: rgba(255, 255, 255, 0.86);
}

.perks {
	display: flex;
	justify-content: center;
	gap: 16rpx;
	margin-top: 26rpx;
}

.perk {
	display: flex;
	align-items: center;
	gap: 6rpx;
	padding: 10rpx 22rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.2);
}

.perk-icon {
	font-size: 22rpx;
}

.perk-text {
	font-size: 23rpx;
	font-weight: 600;
	color: #fff;
}

/* ===== 四步流程 ===== */
.steps {
	display: flex;
	margin: -28rpx 20rpx 0;
	padding: 28rpx 12rpx 22rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
	position: relative;
}

.step {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8rpx;
	position: relative;
}

.step-dot {
	width: 52rpx;
	height: 52rpx;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	background: #eef1f6;
	color: #9aa5b5;
	font-size: 24rpx;
	font-weight: 700;
	z-index: 2;
}

.step-dot.is-active {
	background: var(--brand-grad);
	color: #fff;
	box-shadow: 0 6rpx 16rpx rgba(106, 90, 238, 0.3);
}

.step-dot.is-done {
	background: var(--brand-1);
	color: #fff;
}

.step-title {
	font-size: 23rpx;
	font-weight: 700;
	color: var(--text-1);
}

.step-desc {
	font-size: 19rpx;
	color: var(--text-3);
}

.step-line {
	position: absolute;
	top: 26rpx;
	left: 50%;
	width: 100%;
	height: 2rpx;
	background: #e6eaf0;
	z-index: 1;
}

.step-line.is-done {
	background: var(--brand-1);
}

/* ===== 卡片 ===== */
.card {
	margin: 20rpx 24rpx 0;
	padding: 28rpx 24rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.card-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
}

.card-title {
	display: block;
	font-size: 29rpx;
	font-weight: 800;
	color: var(--text-1);
	margin-bottom: 6rpx;
}

.card-head .card-title {
	margin-bottom: 0;
}

.card-extra {
	font-size: 22rpx;
	color: var(--text-3);
}

.req {
	color: #e8453c;
	font-size: 24rpx;
	margin-left: 4rpx;
}

/* ===== 表单 ===== */
.field {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 24rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.field:last-child {
	border-bottom: none;
	padding-bottom: 0;
}

.field-label {
	flex: none;
	width: 150rpx;
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
}

.field-input {
	flex: 1;
	min-width: 0;
	font-size: 27rpx;
	color: var(--text-1);
}

.ph {
	color: var(--text-3);
	font-size: 25rpx;
}

/* ===== 类目 ===== */
.cats {
	display: flex;
	flex-wrap: wrap;
	gap: 16rpx;
	margin-top: 22rpx;
}

.cat {
	padding: 16rpx 28rpx;
	border-radius: 999rpx;
	border: 2rpx solid var(--border-soft);
	background: #f7f9fc;
}

.cat.is-on {
	border-color: var(--brand-1);
	background: #eef2ff;
}

.cat-text {
	font-size: 25rpx;
	color: var(--text-2);
}

.cat.is-on .cat-text {
	color: var(--brand-1);
	font-weight: 700;
}

.tips {
	display: block;
	margin-top: 18rpx;
	font-size: 21rpx;
	line-height: 1.7;
	color: var(--text-3);
}

/* ===== 开店注册（审核通过展示注册码 + 商家端链接） ===== */
.code-box {
	padding: 22rpx 24rpx;
	border-radius: var(--radius-md);
	background: #eef2ff;
	border: 2rpx dashed rgba(106, 90, 238, 0.35);
}

.code-label {
	display: block;
	font-size: 22rpx;
	color: var(--text-3);
}

.code-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 20rpx;
	margin-top: 8rpx;
}

.code-value {
	flex: 1;
	min-width: 0;
	font-size: 40rpx;
	font-weight: 800;
	letter-spacing: 3rpx;
	color: var(--brand-1);
	word-break: break-all;
}

.code-copy {
	flex: none;
	padding: 10rpx 26rpx;
	border-radius: 999rpx;
	background: var(--brand-grad);
	color: #fff;
	font-size: 24rpx;
	font-weight: 700;
}

.code-tip {
	display: block;
	margin-top: 14rpx;
	font-size: 21rpx;
	line-height: 1.7;
	color: var(--text-3);
}

.code-tip.is-used {
	color: #b88230;
}

.portal {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
	margin-top: 26rpx;
}

.portal-btn {
	width: 100%;
	height: 84rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: var(--brand-grad);
	color: #fff;
	font-size: 30rpx;
	font-weight: 800;
	box-shadow: 0 10rpx 24rpx rgba(106, 90, 238, 0.3);
}

.portal-hint {
	font-size: 21rpx;
	color: var(--text-3);
}

.portal-link {
	width: 100%;
	padding: 16rpx 20rpx;
	border-radius: var(--radius-md);
	background: #f5f7fc;
	font-size: 22rpx;
	color: var(--brand-1);
	word-break: break-all;
}

.portal-copy {
	padding: 10rpx 30rpx;
	border-radius: 999rpx;
	border: 2rpx solid var(--brand-1);
	color: var(--brand-1);
	font-size: 24rpx;
	font-weight: 700;
}

.steps-mini {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
	margin-top: 26rpx;
	padding: 20rpx 22rpx;
	border-radius: var(--radius-md);
	background: #fafbfd;
}

.steps-mini text {
	font-size: 22rpx;
	line-height: 1.7;
	color: var(--text-2);
}

/* ===== 资质上传（后端暂无字段，如实置灰） ===== */
.uploads {
	display: flex;
	gap: 18rpx;
	margin-top: 20rpx;
}

.upload {
	flex: 1;
	height: 168rpx;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	border-radius: var(--radius-md);
	border: 2rpx dashed #cfd7e3;
	background: #f8fafc;
}

.upload.is-off {
	opacity: 0.6;
}

.upload-plus {
	font-size: 40rpx;
	line-height: 1;
	color: var(--text-3);
}

.upload-text {
	font-size: 25rpx;
	color: var(--text-2);
}

.upload-req {
	font-size: 20rpx;
	color: var(--text-3);
}

/* ===== 提交栏 ===== */
.submitbar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 30;
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 18rpx 28rpx calc(18rpx + env(safe-area-inset-bottom));
	background: rgba(255, 255, 255, 0.97);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-top: 1rpx solid var(--border-soft);
}

.sb-info {
	flex: 1;
	min-width: 0;
}

.sb-title {
	display: block;
	font-size: 25rpx;
	font-weight: 700;
	color: var(--text-1);
}

.sb-sub {
	display: block;
	margin-top: 4rpx;
	font-size: 20rpx;
	color: var(--text-3);
}

.sb-btn {
	flex: none;
	min-width: 220rpx;
	height: 84rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: var(--brand-grad);
	color: #fff;
	font-size: 30rpx;
	font-weight: 800;
	box-shadow: 0 10rpx 24rpx rgba(106, 90, 238, 0.3);
}

.sb-btn.is-off {
	opacity: 0.6;
}

.bottom-space {
	height: 160rpx;
}

/* ===== 申请状态 ===== */
.kv {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 20rpx;
	padding: 18rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.kv-k {
	font-size: 25rpx;
	color: var(--text-3);
}

.kv-v {
	font-size: 25rpx;
	color: var(--text-1);
	font-weight: 600;
	text-align: right;
}

.status-row {
	display: flex;
	align-items: center;
	gap: 14rpx;
	margin-top: 22rpx;
}

.status-tag {
	padding: 6rpx 20rpx;
	border-radius: 999rpx;
	font-size: 23rpx;
	font-weight: 700;
	background: #fff4e5;
	color: #d98600;
}

.status-tag.is-approved {
	background: #e8f8ef;
	color: #1a9d5c;
}

.status-tag.is-rejected {
	background: #fdeef0;
	color: #e8453c;
}

.status-desc {
	flex: 1;
	font-size: 22rpx;
	color: var(--text-3);
	line-height: 1.6;
}

.review-note {
	display: block;
	margin-top: 16rpx;
	padding: 18rpx 20rpx;
	border-radius: var(--radius-md);
	background: #fff8f0;
	font-size: 23rpx;
	line-height: 1.7;
	color: #a16207;
}

/* 被打回后的「修改资料重新提交」——和底部提交按钮同一套渐变，让它看起来是主操作 */
.retry-btn {
	margin-top: 24rpx;
	height: 84rpx;
	border-radius: 999rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--brand-grad);
	box-shadow: 0 10rpx 24rpx rgba(106, 90, 238, 0.3);
}

.retry-btn-txt {
	font-size: 29rpx;
	font-weight: 800;
	color: #fff;
}

/* 重填提示：把上次的审核意见顶在表单最上面，用户不用来回翻 */
.retry-tip {
	margin-bottom: 20rpx;
	padding: 22rpx 24rpx;
	border-radius: var(--radius-lg);
	background: #fff8f0;
	border: 2rpx solid #ffe3bd;
}

.retry-tip-title {
	display: block;
	margin-bottom: 6rpx;
	font-size: 24rpx;
	font-weight: 700;
	color: #b45309;
}

.retry-tip-txt {
	display: block;
	font-size: 23rpx;
	line-height: 1.6;
	color: #a16207;
}

.flow {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 18rpx 0;
}

.flow-dot {
	flex: none;
	width: 40rpx;
	height: 40rpx;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	background: #eef1f6;
	color: #9aa5b5;
	font-size: 21rpx;
	font-weight: 700;
}

.flow-dot.is-active {
	background: var(--brand-grad);
	color: #fff;
}

.flow-dot.is-done {
	background: var(--brand-1);
	color: #fff;
}

.flow-main {
	flex: 1;
	min-width: 0;
}

.flow-title {
	display: block;
	font-size: 26rpx;
	font-weight: 700;
	color: var(--text-1);
}

.flow-desc {
	display: block;
	margin-top: 2rpx;
	font-size: 21rpx;
	color: var(--text-3);
}

/* ===== 门禁 ===== */
.gate {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
	padding: 80rpx 40rpx;
}

.gate-icon {
	font-size: 72rpx;
}

.gate-text {
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
}

.gate-btn {
	margin-top: 16rpx;
	padding: 18rpx 64rpx;
	border-radius: var(--radius-pill);
	background: var(--brand-grad);
	color: #fff;
	font-size: 27rpx;
	font-weight: 600;
}
</style>