<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 头图 -->
		<view class="hero">
			<view class="hero-bar">
				<view class="hero-back" @click="goBack">‹</view>
				<text class="hero-title">限时秒杀</text>
				<view class="hero-back is-ghost"></view>
			</view>

			<text class="hero-h1">今日秒杀</text>
			<text class="hero-h2">大牌好物 · 低价限时</text>

			<!-- 倒计时：按真实时间算 -->
			<view class="count-wrap">
				<text class="count-label">{{ countLabel }}</text>
				<view class="count-box tnum">{{ countdown.h }}</view>
				<text class="count-colon">:</text>
				<view class="count-box tnum">{{ countdown.m }}</view>
				<text class="count-colon">:</text>
				<view class="count-box tnum">{{ countdown.s }}</view>
			</view>

			<!-- 场次：首个时段取自后端 home_settings 的真实配置 -->
			<view class="sessions">
				<view
					v-for="s in sessions"
					:key="s.time"
					class="session"
					:class="[`is-${s.state}`]"
					@click="pickSession(s)"
				>
					<text class="session-time tnum">{{ s.time }}</text>
					<text class="session-tag">{{ stateLabel(s.state) }}</text>
				</view>
			</view>
		</view>

		<view class="body">
			<view v-if="loading" class="tip">加载中…</view>

			<view v-else-if="!goods.length" class="empty">
				<text class="empty-icon">⚡</text>
				<text class="empty-text">{{ emptyText }}</text>
				<text class="empty-sub">换个场次看看，或稍后再来</text>
			</view>

			<view v-else class="list">
				<view v-for="g in goods" :key="g.id" class="item" @click="goDetail(g)">
					<view class="thumb">
						<image class="thumb-pic" :src="imgOf(g)" mode="aspectFill" lazy-load />
					</view>
					<view class="info">
						<text class="name ellipsis-2">{{ g.name }}</text>
						<!-- 库存是真的（stock），不是「仅剩 X 件」的营销话术 -->
						<text class="stock">仅剩 {{ g.stock }} 件</text>
						<text class="price tnum">￥{{ yuan(g.price) }}</text>
					</view>
					<view class="grab" @click.stop="goDetail(g)">马上抢</view>
				</view>

				<text class="foot">— 秒杀商品按下单顺序先到先得，售完即止 —</text>
			</view>
		</view>
	</view>
</template>

<script>
import { getProductList, getHomeSettings, fullImage } from '@/api/request'
import { visibleProducts } from '@/common/product'

const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
	)

/**
 * 场次排期。
 * ⚠ 时段表属于**运营排期**（和首页 Banner 文案同理），写死不算编数据；
 *   而「当前哪一场在抢」是按**真实时间**算出来的，不是写死的状态。
 *   第一场的起止时间若被后端 home_settings.sale 配置过，则以配置为准。
 */
const BASE_SESSIONS = ['10:00', '12:00', '14:00', '20:00']
const SESSION_HOURS = 2

const toMinutes = (hhmm) => {
	const [h, m] = String(hhmm).split(':').map((n) => parseInt(n, 10) || 0)
	return h * 60 + m
}

export default {
	data() {
		return {
			loading: true,
			allProducts: [],
			// sessions 才是现在的主数据（每场独立时段 + 商品）；
			// 后面三个是旧字段兜底，SPA 缓存里的老配置还能正常渲染
			sale: {
				enabled: true,
				sessions: [],
				startTime: '10:00',
				endTime: '12:00',
				productIds: [],
			},
			now: new Date(),
			timer: null,
			activePick: '', // 用户手动点的场次（'' = 跟随当前时间）
		}
	},
	computed: {
		buyerProducts() {
			return visibleProducts(this.allProducts)
		},
		/**
		 * 场次列表。
		 * 后端 home_settings.sale 现在给的是 sessions（每场自带起止 + 商品）；
		 * 老数据没有 sessions 时退回旧逻辑：第一场用 startTime/endTime，其余按 2 小时一场推。
		 */
		sessions() {
			const configured = Array.isArray(this.sale.sessions)
				? this.sale.sessions
						.filter((s) => s && s.startTime && s.endTime)
						.map((s) => ({
							time: s.startTime,
							end: s.endTime,
							productIds: Array.isArray(s.productIds) ? s.productIds.map(Number) : [],
						}))
				: []

			const rows = configured.length
				? configured
				: (() => {
						const first = {
							time: this.sale.startTime || BASE_SESSIONS[0],
							end: this.sale.endTime || '',
						}
						return [
							{ time: first.time, end: first.end || this.plusHours(first.time, SESSION_HOURS) },
							...BASE_SESSIONS.filter((t) => t !== first.time).map((t) => ({
								time: t,
								end: this.plusHours(t, SESSION_HOURS),
								productIds: [],
							})),
						]
					})()

			return rows
				.map((r) => ({ ...r, state: this.stateOf(r) }))
				.sort((a, b) => toMinutes(a.time) - toMinutes(b.time))
		},
		/** 当前跟着哪一场（用户点过就用点的，否则取「正在抢」的那场，再否则取下一场） */
		currentSession() {
			if (this.activePick) return this.sessions.find((s) => s.time === this.activePick) || null
			return (
				this.sessions.find((s) => s.state === 'live') ||
				this.sessions.find((s) => s.state === 'soon') ||
				this.sessions[0] ||
				null
			)
		},
		countLabel() {
			const s = this.currentSession
			return s && s.state === 'live' ? '距结束' : '距开始'
		},
		/** 倒计时（真实时间差） */
		countdown() {
			const s = this.currentSession
			const pad = (n) => String(n).padStart(2, '0')
			if (!s) return { h: '00', m: '00', s: '00' }
			const target = this.targetDate(s)
			let diff = Math.max(0, Math.floor((target.getTime() - this.now.getTime()) / 1000))
			const h = Math.floor(diff / 3600)
			diff -= h * 3600
			const m = Math.floor(diff / 60)
			const sec = diff - m * 60
			return { h: pad(h), m: pad(m), s: pad(sec) }
		},
		/**
		 * 本场商品：优先用**当前场次**配置的商品（不同场次卖不同东西），
		 * 该场没配商品时退回整份配置的 productIds，再没有就用全部在架有货的。
		 */
		goods() {
			const sessionIds = Array.isArray(this.currentSession && this.currentSession.productIds)
				? this.currentSession.productIds
				: []
			const fallbackIds = Array.isArray(this.sale.productIds)
				? this.sale.productIds.map(Number)
				: []
			const ids = sessionIds.length ? sessionIds : fallbackIds
			if (!ids.length) return this.buyerProducts

			const map = new Map(this.buyerProducts.map((p) => [Number(p.id), p]))
			return ids.map((id) => map.get(Number(id))).filter(Boolean)
		},
		emptyText() {
			if (!this.sale.enabled) return '秒杀活动暂未开启'
			return '本场暂无秒杀商品'
		},
	},
	methods: {
		plusHours(hhmm, hours) {
			const total = toMinutes(hhmm) + hours * 60
			const h = Math.floor(total / 60) % 24
			const m = total % 60
			return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
		},
		/** 场次状态：live 正在抢 / soon 即将开始 / foreshow 预告 / done 已结束 */
		stateOf(s) {
			const nowMin = this.now.getHours() * 60 + this.now.getMinutes()
			const start = toMinutes(s.time)
			const end = toMinutes(s.end)
			if (nowMin >= start && nowMin < end) return 'live'
			if (nowMin >= end) return 'done'
			// 下一场之前的都叫「即将开始」，更远的算预告
			return start - nowMin <= 120 ? 'soon' : 'foreshow'
		},
		stateLabel(state) {
			if (state === 'live') return '已开抢'
			if (state === 'soon') return '即将开始'
			if (state === 'done') return '已结束'
			return '预告'
		},
		/** 倒计时终点：正在抢 → 结束时刻；否则 → 开始时刻 */
		targetDate(s) {
			const base = new Date(this.now)
			const hhmm = s.state === 'live' ? s.end : s.time
			const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10) || 0)
			const d = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0, 0)
			// 已过点（比如 20:00 的场在凌晨看）就顺延到明天
			if (d.getTime() <= base.getTime()) d.setDate(d.getDate() + 1)
			return d
		},
		pickSession(s) {
			this.activePick = this.activePick === s.time ? '' : s.time
		},
		yuan(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},
		imgOf(p) {
			return fullImage(p && p.image) || FALLBACK_IMG
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/index/index' })
		},
		goDetail(p) {
			if (!p || p.id == null) return
			uni.navigateTo({
				url: `/pages/product/index?id=${encodeURIComponent(p.id)}`,
				fail: () => uni.showToast({ title: '打开商品失败', icon: 'none' }),
			})
		},
		async load() {
			this.loading = true
			const [list, settings] = await Promise.allSettled([getProductList(), getHomeSettings()])
			this.allProducts =
				list.status === 'fulfilled' && Array.isArray(list.value && list.value.list)
					? list.value.list
					: []
			if (settings.status === 'fulfilled') {
				const s = settings.value && settings.value.settings && settings.value.settings.sale
				if (s) this.sale = { ...this.sale, ...s }
			}
			this.loading = false
		},
	},
	onLoad() {
		this.load()
		// 每秒推一次当前时间，倒计时和场次状态都跟着它算
		this.timer = setInterval(() => {
			this.now = new Date()
		}, 1000)
	},
	onUnload() {
		if (this.timer) clearInterval(this.timer)
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: calc(60rpx + env(safe-area-inset-bottom));
}

/* ===== 头图 ===== */
.hero {
	padding: calc(16rpx + var(--nav-top)) 24rpx 32rpx;
	background: linear-gradient(160deg, #ff8a3d 0%, #ff5a3c 45%, #f5333f 100%);
	border-radius: 0 0 40rpx 40rpx;
}

.hero-bar {
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.hero-back {
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	font-size: 44rpx;
	line-height: 1;
	color: #fff;
}

.hero-back.is-ghost {
	visibility: hidden;
}

.hero-title {
	flex: 1;
	min-width: 0;
	text-align: center;
	font-size: 34rpx;
	font-weight: 700;
	color: #fff;
	letter-spacing: 2rpx;
}

.hero-h1 {
	display: block;
	margin-top: 16rpx;
	font-size: 52rpx;
	font-weight: 800;
	color: #fff;
	letter-spacing: 2rpx;
}

.hero-h2 {
	display: block;
	margin-top: 6rpx;
	font-size: 23rpx;
	color: rgba(255, 255, 255, 0.85);
}

/* 倒计时 */
.count-wrap {
	display: flex;
	align-items: center;
	gap: 10rpx;
	margin-top: 24rpx;
}

.count-label {
	font-size: 24rpx;
	color: rgba(255, 255, 255, 0.92);
}

.count-box {
	min-width: 62rpx;
	height: 62rpx;
	padding: 0 10rpx;
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 14rpx;
	background: rgba(255, 255, 255, 0.95);
	color: #e2342d;
	font-size: 32rpx;
	font-weight: 800;
}

.count-colon {
	color: #fff;
	font-size: 28rpx;
	font-weight: 700;
}

/* 场次 */
.sessions {
	display: flex;
	gap: 16rpx;
	margin-top: 28rpx;
}

.session {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4rpx;
	padding: 14rpx 0 12rpx;
	border-radius: var(--radius-md);
	background: rgba(255, 255, 255, 0.16);
}

/* 正在抢：白底红字，一眼看出当前场 */
.session.is-live {
	background: #fff;
}

.session-time {
	font-size: 26rpx;
	font-weight: 700;
	color: rgba(255, 255, 255, 0.95);
}

.session.is-live .session-time {
	color: #e2342d;
}

.session-tag {
	font-size: 19rpx;
	color: rgba(255, 255, 255, 0.82);
}

.session.is-live .session-tag {
	color: #e2342d;
}

.session.is-done .session-time,
.session.is-done .session-tag {
	color: rgba(255, 255, 255, 0.55);
}

/* ===== 列表 ===== */
.body {
	padding: 24rpx 24rpx 0;
}

.tip {
	padding: 100rpx 0;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

.list {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.item {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 22rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.thumb {
	flex: none;
	width: 150rpx;
	height: 150rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: linear-gradient(160deg, #fff6f2, #ffeee8);
}

.thumb-pic {
	width: 100%;
	height: 100%;
}

.info {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 10rpx;
}

.name {
	font-size: 27rpx;
	font-weight: 600;
	line-height: 1.35;
	color: var(--text-1);
}

.stock {
	font-size: 21rpx;
	color: var(--text-3);
}

.price {
	font-size: 34rpx;
	font-weight: 800;
	color: var(--price);
}

.grab {
	flex: none;
	padding: 16rpx 28rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, #ff7a45, #f5333f);
	color: #fff;
	font-size: 25rpx;
	font-weight: 700;
	box-shadow: 0 8rpx 20rpx rgba(245, 51, 63, 0.3);
}

.foot {
	margin-top: 20rpx;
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
	padding: 120rpx 40rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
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
</style>
