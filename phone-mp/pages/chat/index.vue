<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 头部：品牌紫渐变 + 返回 + 标题 + 搜索 ===== -->
		<view class="hero">
			<view class="hero-top">
				<view class="back" @click="goBack">
					<text class="back-arrow">‹</text>
				</view>
				<text class="hero-title">消息中心</text>
				<view class="back is-ghost"></view>
			</view>

			<view class="search">
				<text class="search-icon">🔍</text>
				<input
					class="search-input"
					v-model="keyword"
					placeholder="搜索商家或聊天内容"
					placeholder-class="search-ph"
					confirm-type="search"
				/>
				<text v-if="keyword" class="search-clear" @click="keyword = ''">✕</text>
			</view>
		</view>

		<!-- ===== 会话列表 ===== -->
		<view class="list-card">
			<!-- 未登录门禁：会话是登录态数据，没 token 就没什么可看的 -->
			<view v-if="!authed" class="gate">
				<text class="gate-icon">💬</text>
				<text class="gate-text">登录后查看你的聊天记录</text>
				<view class="gate-btn" @click="goLogin">去登录</view>
			</view>

			<!-- 加载失败 -->
			<view v-else-if="error" class="gate">
				<text class="gate-icon">⚠️</text>
				<text class="gate-text">{{ error }}</text>
				<text class="gate-sub">网络或服务暂时不可用，稍后再试</text>
				<view class="gate-btn" @click="load">重新加载</view>
			</view>

			<!-- 空态 -->
			<view v-else-if="!rows.length && !keyword" class="gate">
				<text class="gate-icon">✉️</text>
				<text class="gate-text">还没有聊天记录</text>
				<text class="gate-sub">联系过的商家会出现在这里</text>
				<view class="gate-btn" @click="goHome">去逛逛</view>
			</view>

			<!-- 搜索无结果 -->
			<view v-else-if="!rows.length" class="gate">
				<text class="gate-icon">🔍</text>
				<text class="gate-text">没有匹配「{{ keyword }}」的会话</text>
			</view>

			<block v-else>
				<view v-for="row in rows" :key="row.key" class="conv" @click="openConv(row)">
					<image v-if="row.avatar" class="conv-avatar" :src="row.avatar" mode="aspectFill" />
					<view v-else class="conv-avatar conv-avatar-txt" :style="{ background: row.color }">
						<text class="conv-avatar-char">{{ row.initial }}</text>
					</view>

					<view class="conv-main">
						<view class="conv-line1">
							<view class="conv-name-wrap">
								<text class="conv-name ellipsis">{{ row.name }}</text>
								<text v-if="row.official" class="official">官方</text>
							</view>
							<text class="conv-time tnum">{{ row.timeLabel }}</text>
						</view>
						<view class="conv-line2">
							<text class="conv-last ellipsis">{{ row.lastMessage }}</text>
							<text v-if="row.unread > 0" class="badge tnum">{{ row.unread > 99 ? '99+' : row.unread }}</text>
						</view>
					</view>
				</view>
			</block>
		</view>

		<!-- ===== 底部说明 + 分隔线 ===== -->
		<block v-if="authed && rows.length">
			<view class="foot-tip">以上是全部商家会话</view>
			<view class="foot-line"></view>
		</block>

		<TabBar current="chat" />
	</view>
</template>

<script>
import TabBar from '@/components/tab-bar.vue'
import { getMyConversations, getDefaultMerchant, fullImage } from '@/api/request'
import { isBlocked } from '@/common/chat-prefs'

/** 头像占位配色（按商家名散列，同一家颜色稳定） */
const COLORS = [
	'linear-gradient(135deg, #4a6ff5, #7d5bee)',
	'linear-gradient(135deg, #00b8a9, #34d3ae)',
	'linear-gradient(135deg, #ff7a45, #ffb35c)',
	'linear-gradient(135deg, #5b8cff, #86b1ff)',
]

/** 客服问候语：官方入口还没有聊天记录时的默认文案（有真实消息时用真实消息） */
const GREETING = '您好，请问有什么可以帮您?'

/** 字符串散列，只为让头像底色稳定 */
function hash(s) {
	let h = 0
	for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
	return h
}

export default {
	components: { TabBar },
	data() {
		return {
			authed: false,
			keyword: '',
			/** 全部会话（真实数据），搜索在前端过滤 */
			list: [],
			/** 会话加载失败的错误文案；有值时不显示空态，避免把失败误当成「没有聊天记录」 */
			error: '',
		}
	},
	computed: {
		rows() {
			const kw = this.keyword.trim()
			if (!kw) return this.list
			return this.list.filter(
				(it) => (it.name || '').indexOf(kw) > -1 || (it.lastMessage || '').indexOf(kw) > -1
			)
		},
	},
	methods: {
		/**
		 * 拉会话列表。
		 * 列表主体是真实会话（GET /messages/my-conversations）；
		 * 另外在「还没和默认商家聊过」时补一条平台客服入口（真实存在的客服页），
		 * 用问候作文案、没有真实消息时不显示时间。
		 */
		async load() {
			this.authed = !!uni.getStorageSync('token')
			if (!this.authed) {
				this.list = []
				this.error = ''
				return
			}
			let raw = []
			try {
				// request() 已经剥掉 {code,data,message} 外壳，这里直接拿到数组
				const res = await getMyConversations()
				raw = Array.isArray(res) ? res : []
			} catch (e) {
				// 真失败就亮错误态，别退回「还没有聊天记录」—— 那是两种完全不同的情况
				this.error = (e && e.message) || '加载失败'
				this.list = []
				return
			}
			this.error = ''

			// 已拉黑的商家不在消息中心露出（拉黑在会话菜单里做，这里必须同步生效，
			// 否则「拉黑」就只是个弹提示的假开关）；置顶会话排到最前。
			// 拉黑数据统一读 common/chat-prefs —— 设置页的黑名单页读的是同一份。
			const rows = raw
				.map((it) => this.mapRow(it))
				.filter((r) => !isBlocked(r.merchantId))
				.map((r) => ({ ...r, pinned: !!uni.getStorageSync('chat_pin_' + r.merchantId) }))
				.sort((a, b) => Number(b.pinned) - Number(a.pinned))
			let official = null
			try {
				// 同样已剥外壳，直接就是 { merchantId, name, source }
				const m = await getDefaultMerchant()
				if (m && m.merchantId) {
					// 只在「还没和默认商家聊过」时补一条平台客服入口，
					// 否则这个商家自己的会话行已经在了，重复列一条反而让人搞不清是哪家店。
					// ⚠ 不给真实商家行打「官方」标签：那是店铺，不是平台。
					// ⚠ 默认商家被拉黑时也不能补：它已经被上面过滤掉了，再补一条
					// 就会和已有的「平台客服」行重复（列表里出现两个平台客服）。
					if (
						!rows.some((r) => r.merchantId === Number(m.merchantId)) &&
						!isBlocked(Number(m.merchantId))
					) {
						official = {
							key: 'official-' + m.merchantId,
							merchantId: Number(m.merchantId),
							name: '平台客服',
							avatar: '',
							lastMessage: GREETING,
							timeLabel: '',
							unread: 0,
							official: true,
							initial: '服',
							color: COLORS[0],
						}
					}
				}
			} catch (e) {
				/* 拿不到默认商家就不显示官方入口，不编 */
			}

			this.list = official ? [official, ...rows] : rows
		},
		/**
	 * 会话预览文案。
	 * ⚠ 结构化卡片消息（【订单详情】/【售后申请】）是十几行的多行文本，
	 * 直接塞给 <text> 会整段铺开把会话行撑爆（uni-text 保留 \n 换行）。
	 * 压成一行摘要：[订单详情] 仅退款 · 星曜·全能本 Pro 16 —— 微信同款口径。
	 */
	previewText(raw) {
		const s = String(raw || '').trim()
		if (!s) return '暂无消息'
		const tag = s.indexOf('【订单详情】') === 0 ? '订单详情' : s.indexOf('【售后申请】') === 0 ? '售后申请' : ''
		if (tag) {
			const map = {}
			s.split('\n').forEach((l) => {
				const i = l.indexOf('：')
				if (i > 0) map[l.slice(0, i).trim()] = l.slice(i + 1).trim()
			})
			// 商品行剥掉「× 数量」和括号规格，预览里只留名字主干
			const goods = (map['商品'] || '').replace(/×\s*\d+$/, '').replace(/（.*?）/, '').trim()
			const bits = [map['退款类型'] || map['售后类型'] || '', goods].filter(Boolean)
			const body = bits.join(' · ')
			return `[${tag}]${body ? ' ' + body : ''}`
		}
		// 普通消息也兜一层：把换行压空格、限制长度，别让任何多行内容破坏会话行
		return s.replace(/\s+/g, ' ').slice(0, 60)
	},
	mapRow(it) {
			// merchantId=0 是「平台通知」哨兵会话：单方广播、不可回复，
			// 名字固定为「平台通知」，用官方标签 + 固定占位色区分真实商家
			const merchantId = Number(it.merchantId)
			if (merchantId === 0) {
				return {
					key: 'c-0',
					merchantId: 0,
					name: '平台通知',
					avatar: fullImage(it.avatar) || '',
					lastMessage: this.previewText(it.lastMessage),
					timeLabel: this.timeLabel(it.lastAt),
					unread: Number(it.unread || 0),
					official: true,
					initial: '通',
					color: COLORS[0],
				}
			}
			const name = it.name || '商家'
			return {
				key: 'c-' + merchantId,
				merchantId,
				name,
				avatar: fullImage(it.avatar) || '',
				lastMessage: this.previewText(it.lastMessage),
				timeLabel: this.timeLabel(it.lastAt),
				unread: Number(it.unread || 0),
				official: false,
				initial: name.slice(0, 1),
				color: COLORS[Math.abs(hash(name)) % COLORS.length],
			}
		},
		/** 刚刚 / 昨天 14:32 / 周三 —— 和设计图一致的时间口径 */
		timeLabel(ts) {
			if (!ts) return ''
			const d = new Date(ts)
			if (Number.isNaN(d.getTime())) return ''
			const pad = (n) => String(n).padStart(2, '0')
			const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
			const now = new Date()
			const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
			const diff = now.getTime() - d.getTime()
			if (d.getTime() >= startToday) {
				if (diff < 60 * 1000) return '刚刚'
				return hm
			}
			if (d.getTime() >= startToday - 24 * 3600 * 1000) return `昨天 ${hm}`
			const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
			const startWeek = startToday - ((now.getDay() + 6) % 7) * 24 * 3600 * 1000
			if (d.getTime() >= startWeek) return week
			return `${d.getMonth() + 1}月${d.getDate()}日`
		},
		openConv(row) {
			// merchantId=0 是平台通知，必须放行（原来的 !merchantId 守卫会挡住它）
			if (row.merchantId == null) return
			uni.navigateTo({
				url: `/pages/service/index?merchantId=${row.merchantId}&name=${encodeURIComponent(row.name)}`,
				fail: () => uni.showToast({ title: '打开会话失败', icon: 'none' }),
			})
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index' })
		},
		goHome() {
			uni.reLaunch({ url: '/pages/index/index' })
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/index/index' })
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
	padding-bottom: calc(180rpx + env(safe-area-inset-bottom));
}

/* ===== 头部 ===== */
.hero {
	background: var(--brand-grad);
	padding: calc(var(--nav-top) + 20rpx) 32rpx 72rpx;
	border-bottom-left-radius: 40rpx;
	border-bottom-right-radius: 40rpx;
}

.hero-top {
	display: flex;
	align-items: center;
	gap: 16rpx;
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
	font-size: 42rpx;
	line-height: 1;
	color: #fff;
	transform: translateY(-4rpx);
}

.back.is-ghost {
	background: transparent;
}

.hero-title {
	flex: 1;
	text-align: center;
	font-size: 34rpx;
	font-weight: 800;
	color: #fff;
	letter-spacing: 1rpx;
}

/* ===== 搜索框 ===== */
.search {
	margin-top: 28rpx;
	height: 76rpx;
	display: flex;
	align-items: center;
	gap: 12rpx;
	padding: 0 24rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.22);
}

.search-icon {
	font-size: 26rpx;
	opacity: 0.9;
}

.search-input {
	flex: 1;
	min-width: 0;
	font-size: 26rpx;
	color: #fff;
}

:deep(.search-ph),
.search-ph {
	color: rgba(255, 255, 255, 0.75);
	font-size: 26rpx;
}

.search-clear {
	width: 36rpx;
	height: 36rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.28);
	color: #fff;
	font-size: 20rpx;
	line-height: 1;
}

/* ===== 会话卡片 ===== */
.list-card {
	margin: -44rpx 24rpx 0;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
	overflow: hidden;
}

.conv {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 26rpx 24rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

.conv:last-child {
	border-bottom: none;
}

.conv:active {
	background: #f7f9fc;
}

.conv-avatar {
	flex: none;
	width: 92rpx;
	height: 92rpx;
	border-radius: 24rpx;
	background: #eef2f7;
}

.conv-avatar-txt {
	display: flex;
	align-items: center;
	justify-content: center;
}

.conv-avatar-char {
	font-size: 38rpx;
	font-weight: 800;
	color: #fff;
}

.conv-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 10rpx;
}

.conv-line1 {
	display: flex;
	align-items: center;
	gap: 10rpx;
}

/* 名称 + 「官方」标签作为一组靠左，时间单独靠右。
 * ⚠ 原来 .conv-name 是 flex:1，会把「官方」挤到中间、贴着时间那一侧（和 UI 图不符）。 */
.conv-name-wrap {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 10rpx;
}

.conv-name {
	min-width: 0;
	font-size: 29rpx;
	font-weight: 700;
	color: var(--text-1);
}

.official {
	flex: none;
	padding: 2rpx 12rpx;
	border-radius: 6rpx;
	background: #eef2ff;
	color: var(--brand-1);
	font-size: 20rpx;
	font-weight: 600;
}

.conv-time {
	flex: none;
	font-size: 22rpx;
	color: var(--text-3);
}

.conv-line2 {
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.conv-last {
	flex: 1;
	min-width: 0;
	/* ⚠ 不能依赖 .ellipsis 兜底：uni 的 <text> 在 H5 上自带 white-space:pre-wrap
	 *（为了支持 \n），多行 lastMessage（如订单详情原文）会整段铺开撑爆会话行。
	 * 这里直接锁死单行，再配合 previewText() 把结构化消息压成一行摘要。 */
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
	font-size: 24rpx;
	color: var(--text-2);
}

.badge {
	flex: none;
	min-width: 34rpx;
	height: 34rpx;
	padding: 0 10rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: #e8453c;
	color: #fff;
	font-size: 20rpx;
	font-weight: 700;
}

/* ===== 底部说明 ===== */
.foot-tip {
	margin-top: 44rpx;
	text-align: center;
	font-size: 23rpx;
	color: var(--text-3);
}

.foot-line {
	width: 120rpx;
	height: 6rpx;
	margin: 16rpx auto 0;
	border-radius: 999rpx;
	background: #d8dee8;
}

/* ===== 空态 / 门禁 ===== */
.gate {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
	padding: 90rpx 40rpx;
}

.gate-icon {
	font-size: 72rpx;
	opacity: 0.85;
}

.gate-text {
	font-size: 28rpx;
	font-weight: 700;
	color: var(--text-1);
}

.gate-sub {
	font-size: 23rpx;
	color: var(--text-3);
}

.gate-btn {
	margin-top: 16rpx;
	padding: 18rpx 64rpx;
	border-radius: var(--radius-pill);
	background: var(--brand-grad);
	color: #fff;
	font-size: 27rpx;
	font-weight: 600;
	box-shadow: 0 10rpx 22rpx rgba(106, 90, 238, 0.24);
}
</style>
