<template>
	<view class="page">
		<!-- ===== 头部：深棕金渐变（与会员中心一致） ===== -->
		<view class="hero">
			<view class="hero-top">
				<view class="back" @click="goBack"><text class="back-arrow">‹</text></view>
				<text class="hero-title">会员规则</text>
				<text class="hero-side" @click="scrollToCompare">对比 ›</text>
			</view>
			<view class="hero-sub">
				<text class="hero-h1">等级越高 · 权益越多</text>
				<text class="hero-p">累计消费满额即升级，等级只升不降</text>
				<text class="hero-p">1 元 = 1 积分，实时按真实订单计算</text>
			</view>
		</view>

		<!-- ===== 四大会员等级 ===== -->
		<view class="card card-first">
			<view class="card-head">
				<text class="card-title">四大会员等级</text>
				<text class="card-extra">注册即享白银</text>
			</view>
			<view v-for="l in LEVELS" :key="l.name" class="vip" :class="l.tone">
				<view class="badge"><text class="badge-ico">{{ l.icon }}</text></view>
				<view class="v-main">
					<text class="v-name">{{ l.name }}</text>
					<text class="v-need">{{ l.need }}</text>
					<view class="chips">
						<text v-for="c in l.chips" :key="c" class="chip">{{ c }}</text>
					</view>
				</view>
				<text v-if="l.crown" class="crown-tag">最高等级</text>
			</view>
		</view>

		<!-- ===== 升级计算规则 ===== -->
		<view class="card">
			<view class="card-head">
				<text class="card-title">升级计算规则</text>
				<text class="card-extra">实时 · 自动</text>
			</view>
			<view v-for="r in RULES" :key="r.title" class="rule">
				<view class="rule-ico"><text class="rule-ico-t">{{ r.icon }}</text></view>
				<view class="rule-main">
					<text class="rule-t">{{ r.title }}</text>
					<text class="rule-d">{{ r.desc }}</text>
				</view>
			</view>
		</view>

		<!-- ===== 权益对比一览 ===== -->
		<view id="compare" class="card">
			<view class="card-head">
				<text class="card-title">权益对比一览</text>
				<text class="card-extra">✓ 为可享</text>
			</view>

			<view class="cmp">
				<!-- 表头 -->
				<view class="cmp-row cmp-head">
					<text class="cmp-c0">权益</text>
					<view v-for="l in LEVELS" :key="l.name" class="cmp-c">
						<view class="dot" :style="{ background: l.dot }"></view>
						<text class="cmp-c-t">{{ l.short }}</text>
					</view>
				</view>
				<!-- 门槛行 -->
				<view class="cmp-row is-need">
					<text class="cmp-c0">累计消费门槛</text>
					<view v-for="l in LEVELS" :key="l.name" class="cmp-c">
						<text class="need">{{ l.needShort }}</text>
					</view>
				</view>
				<!-- 权益矩阵 -->
				<view
					v-for="row in MATRIX"
					:key="row.label"
					class="cmp-row"
					:class="{ 'is-dia': row.dia }"
				>
					<text class="cmp-c0">{{ row.label }}</text>
					<view v-for="(v, i) in row.vals" :key="i" class="cmp-c">
						<text v-if="v" class="yes">✓</text>
						<text v-else class="no">—</text>
					</view>
				</view>
			</view>

			<text class="cmp-note">等级门槛按累计消费金额：白银 ¥0 / 黄金 ¥1000 / 铂金 ¥5000 / 钻石 ¥10000，实时按真实订单计算，等级只升不降。</text>
		</view>

		<text class="foot">会员权益随平台运营调整，以实际可用为准</text>
	</view>
</template>

<script>
/**
 * 会员规则 / 会员等级介绍
 * 入口：会员中心右上角「规则 ›」
 * 口径与 pages/member/index.vue 完全一致：白银 ¥0 / 黄金 ¥1000 / 铂金 ¥5000 / 钻石 ¥10000，1 元 = 1 积分。
 */

/** 四大等级：徽章色、门槛、该级新增权益 */
const LEVELS = [
	{
		name: '白银会员',
		short: '白银',
		need: '累计消费 ¥0 起 · 注册即享',
		needShort: '¥0',
		chips: ['专属折扣', '基础客服'],
		tone: 'silver',
		icon: '🥈',
		dot: '#c8cdd6',
	},
	{
		name: '黄金会员',
		short: '黄金',
		need: '累计消费满 ¥1000',
		needShort: '¥1000',
		chips: ['白银全部权益', '生日礼包', '新品试用'],
		tone: 'gold',
		icon: '🥇',
		dot: '#d9b25e',
	},
	{
		name: '铂金会员',
		short: '铂金',
		need: '累计消费满 ¥5000',
		needShort: '¥5000',
		chips: ['黄金全部权益', '免运费', '积分翻倍'],
		tone: 'platinum',
		icon: '🛡️',
		dot: '#a8c0d0',
	},
	{
		name: '钻石会员',
		short: '钻石',
		need: '累计消费满 ¥10000',
		needShort: '¥10000',
		chips: ['铂金全部权益', '专属客服经理', '新品优先购'],
		tone: 'diamond',
		icon: '👑',
		dot: '#b98825',
		crown: true,
	},
]

/** 升级计算规则 */
const RULES = [
	{
		icon: '🧾',
		title: '累计消费口径',
		desc: '仅统计「已完成」订单的实付金额，1 元 = 1 积分；已取消、已退款订单不计入。',
	},
	{
		icon: '⚡',
		title: '升级方式',
		desc: '消费达到门槛后系统实时自动升级，无需手动申请，升级即时生效。',
	},
	{
		icon: '🛡️',
		title: '等级保护',
		desc: '等级只升不降，长期有效；数据全部来自你的真实订单，实时计算。',
	},
]

/** 权益矩阵：1 = 可享，0 = 不可享（顺序对应 白银/黄金/铂金/钻石） */
const MATRIX = [
	{ label: '专属折扣券', vals: [1, 1, 1, 1] },
	{ label: '生日礼包', vals: [0, 1, 1, 1] },
	{ label: '新品试用', vals: [0, 1, 1, 1] },
	{ label: '免运费额度', vals: [0, 0, 1, 1] },
	{ label: '积分翻倍', vals: [0, 0, 1, 1] },
	{ label: '专属客服经理', vals: [0, 0, 0, 1], dia: true },
]

export default {
	data() {
		return {
			LEVELS,
			RULES,
			MATRIX,
		}
	},
	methods: {
		/** 右上角「对比 ›」：滚到权益对比表 */
		scrollToCompare() {
			uni.pageScrollTo({ selector: '#compare', duration: 280, offsetTop: -12 })
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/member/index' })
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: #f6f3ee;
	padding-bottom: calc(68rpx + env(safe-area-inset-bottom));
}

/* ===== 头部 ===== */
.hero {
	background: linear-gradient(160deg, #3b2c1a 0%, #6b4d24 55%, #8a6428 100%);
	padding: calc(44rpx + var(--nav-top)) 32rpx 128rpx;
}

.hero-top {
	display: flex;
	align-items: center;
	gap: 16rpx;
	height: 80rpx;
}

.back {
	width: 56rpx;
	height: 56rpx;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.12);
}

.back-arrow {
	font-size: 38rpx;
	line-height: 1;
	color: #f3e6c8;
	transform: translateY(-4rpx);
}

.hero-title {
	flex: 1;
	text-align: center;
	font-size: 32rpx;
	font-weight: 800;
	color: #f7ecd2;
}

.hero-side {
	flex: none;
	font-size: 24rpx;
	color: rgba(247, 236, 210, 0.85);
}

.hero-sub {
	margin-top: 36rpx;
	display: flex;
	flex-direction: column;
}

.hero-h1 {
	font-size: 48rpx;
	font-weight: 800;
	letter-spacing: 2rpx;
	color: #fdf6e3;
}

.hero-p {
	margin-top: 16rpx;
	font-size: 24rpx;
	line-height: 1.6;
	color: rgba(247, 236, 210, 0.72);
}

/* ===== 卡片 ===== */
.card {
	margin: 0 24rpx;
	padding: 32rpx 28rpx;
	background: #fff;
	border-radius: 28rpx;
	box-shadow: 0 8rpx 24rpx rgba(90, 70, 40, 0.08);
}

.card-first {
	margin-top: -104rpx;
}

.card + .card {
	margin-top: 22rpx;
}

.card-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	margin-bottom: 28rpx;
}

.card-title {
	position: relative;
	padding-left: 18rpx;
	font-size: 30rpx;
	font-weight: 800;
	color: #3f3423;
}

.card-title::before {
	content: '';
	position: absolute;
	left: 0;
	top: 50%;
	transform: translateY(-50%);
	width: 8rpx;
	height: 28rpx;
	border-radius: 4rpx;
	background: linear-gradient(180deg, #e3bd6e, #c99b45);
}

.card-extra {
	font-size: 22rpx;
	color: #a4937a;
}

/* ===== 等级卡 ===== */
.vip {
	display: flex;
	align-items: center;
	gap: 24rpx;
	padding: 28rpx;
	border-radius: 28rpx;
	border: 3rpx solid transparent;
	background: #fff;
	box-shadow: 0 8rpx 24rpx rgba(90, 70, 40, 0.08);
}

.vip + .vip {
	margin-top: 20rpx;
}

.badge {
	flex: none;
	width: 104rpx;
	height: 104rpx;
	border-radius: 32rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	box-shadow: inset 0 4rpx 12rpx rgba(255, 255, 255, 0.5);
}

.badge-ico {
	font-size: 48rpx;
	line-height: 1;
}

.v-main {
	flex: 1;
	min-width: 0;
}

.v-name {
	display: block;
	font-size: 29rpx;
	font-weight: 800;
	color: #3f3423;
}

.v-need {
	display: block;
	margin-top: 4rpx;
	font-size: 21rpx;
	color: #a4937a;
}

.chips {
	display: flex;
	flex-wrap: wrap;
	gap: 10rpx;
	margin-top: 16rpx;
}

.chip {
	padding: 6rpx 18rpx;
	border-radius: 999rpx;
	font-size: 20rpx;
	font-weight: 600;
	background: #f7f5f1;
	color: #6b5c44;
}

.vip.silver {
	border-color: #e3e1dc;
}

.vip.silver .badge {
	background: linear-gradient(160deg, #eef0f3, #c8cdd6);
}

.vip.gold {
	border-color: #ecd9a8;
}

.vip.gold .badge {
	background: linear-gradient(160deg, #f7e3ac, #c99b45);
}

.vip.platinum {
	border-color: #ccd9e2;
}

.vip.platinum .badge {
	background: linear-gradient(160deg, #e8f0f5, #a8c0d0);
}

.vip.diamond {
	border-color: #c99b45;
	background: linear-gradient(150deg, #fffdf6 0%, #fdf3dc 100%);
}

.vip.diamond .badge {
	background: linear-gradient(160deg, #f7e3ac, #c99b45);
}

.crown-tag {
	flex: none;
	align-self: flex-start;
	padding: 6rpx 18rpx;
	border-radius: 999rpx;
	font-size: 19rpx;
	font-weight: 700;
	background: linear-gradient(135deg, #e3bd6e, #c99b45);
	color: #4a3410;
}

/* ===== 规则条目 ===== */
.rule {
	display: flex;
	gap: 20rpx;
	padding: 20rpx 0;
	border-bottom: 1rpx solid #f0ece4;
}

.rule:last-child {
	border-bottom: none;
	padding-bottom: 4rpx;
}

.rule-ico {
	flex: none;
	width: 68rpx;
	height: 68rpx;
	border-radius: 20rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	background: #faf6ee;
}

.rule-ico-t {
	font-size: 30rpx;
	line-height: 1;
}

.rule-main {
	flex: 1;
	min-width: 0;
}

.rule-t {
	display: block;
	font-size: 26rpx;
	font-weight: 700;
	color: #3f3423;
}

.rule-d {
	display: block;
	margin-top: 6rpx;
	font-size: 22rpx;
	line-height: 1.65;
	color: #a4937a;
}

/* ===== 权益对比 ===== */
.cmp {
	margin-top: 4rpx;
}

.cmp-row {
	display: flex;
	align-items: stretch;
	border-top: 1rpx solid #f0ece4;
}

.cmp-head {
	border-top: none;
	background: #f7f5f1;
	border-radius: 16rpx 16rpx 0 0;
}

.cmp-c0 {
	flex: 1.4;
	padding: 18rpx 8rpx 18rpx 16rpx;
	display: flex;
	align-items: center;
	font-size: 23rpx;
	font-weight: 600;
	color: #3f3423;
}

.cmp-head .cmp-c0 {
	font-size: 21rpx;
	font-weight: 700;
	color: #6b5c44;
}

.cmp-c {
	flex: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 18rpx 4rpx;
}

.cmp-head .cmp-c-t {
	font-size: 21rpx;
	font-weight: 700;
	color: #6b5c44;
}

.dot {
	width: 14rpx;
	height: 14rpx;
	border-radius: 50%;
	margin-right: 6rpx;
}

.cmp-row.is-need {
	background: #fbfaf7;
}

.need {
	font-size: 20rpx;
	font-weight: 700;
	color: #6b5c44;
}

.yes {
	width: 34rpx;
	height: 34rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: linear-gradient(135deg, #e3bd6e, #c99b45);
	box-shadow: 0 4rpx 8rpx rgba(160, 120, 40, 0.25);
	font-size: 20rpx;
	font-weight: 800;
	color: #fff;
}

.no {
	font-size: 22rpx;
	color: #d8d2c6;
}

/* 钻石列整列浅金底 */
.cmp-row .cmp-c:last-child {
	background: #fdfaf1;
}

.cmp-head .cmp-c:last-child {
	background: #fbf3e2;
	border-radius: 0 16rpx 0 0;
}

.cmp-row.is-dia {
	background: #fdf3dd;
}

.cmp-row.is-dia .cmp-c:last-child {
	background: #fdf3dd;
}

.cmp-row.is-dia .cmp-c0 {
	color: #8a5a17;
	font-weight: 800;
}

.cmp-note {
	display: block;
	margin-top: 20rpx;
	font-size: 20rpx;
	line-height: 1.7;
	color: #a4937a;
}

/* ===== 底部 ===== */
.foot {
	display: block;
	margin-top: 36rpx;
	text-align: center;
	font-size: 21rpx;
	color: #b3a58a;
}
</style>
