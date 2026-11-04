<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- ===== 标题栏（原搜索框所在的那一行）=====
		     搜索框不再挤在标题栏里：这里只放返回 + 页面标题，
		     输入框下移一行，热搜/类目等内容整体跟着下移 -->
		<view class="nav">
			<view class="nav-back" @click="goBack"><text class="nav-back-ico">‹</text></view>
			<text class="nav-title">搜索</text>
		</view>

		<!-- ===== 搜索输入（空态页） ===== -->
		<view class="top">
			<view class="search" :class="{ 'is-on': focused }">
				<text class="search-icon">🔍</text>
				<input
					class="search-input"
					type="text"
					confirm-type="search"
					:value="keyword"
					:focus="true"
					placeholder=""
					@input="onInput"
					@confirm="doSearch"
					@focus="focused = true"
					@blur="focused = false"
				/>
				<text v-if="keyword" class="search-clear" @click="onClear">✕</text>
			</view>
			<text class="cancel" @click="goBack">取消</text>
		</view>

		<view class="body">
			<!-- 历史搜索 -->
			<view v-if="history.length" class="card">
				<view class="sec-head">
					<view class="sec-title-wrap">
						<text class="sec-icon">🕐</text>
						<text class="sec-title">历史搜索</text>
					</view>
					<text class="sec-act" @click="onClearHistory">清空</text>
				</view>
				<view class="words">
					<view v-for="w in history" :key="w" class="word" @click="onPickWord(w)">
						<text class="word-text ellipsis">{{ w }}</text>
					</view>
				</view>
			</view>

			<!-- 热搜榜 -->
			<view class="card">
				<view class="sec-head">
					<view class="sec-title-wrap">
						<text class="sec-icon">🔥</text>
						<text class="sec-title">优品热搜榜</text>
					</view>
					<text class="sec-act">实时更新 ›</text>
				</view>
				<view class="rank-grid">
					<view
						v-for="(w, i) in hotWords"
						:key="w"
						class="rank-item"
						@click="onPickWord(w)"
					>
						<text class="rank-no" :class="'is-' + (i + 1)">{{ i + 1 }}</text>
						<text class="rank-word ellipsis">{{ w }}</text>
						<text v-if="i === 1" class="rank-badge">热</text>
						<text v-else-if="i === 3" class="rank-badge is-cold">荐</text>
					</view>
				</view>
			</view>

			<!-- 按类目逛 -->
			<view v-if="cats.length" class="card">
				<view class="sec-head">
					<view class="sec-title-wrap">
						<text class="sec-icon">🧭</text>
						<text class="sec-title">按类目逛</text>
					</view>
				</view>
				<view class="cat-grid">
					<view
						v-for="c in cats"
						:key="c.name"
						class="cat-item"
						@click="goCategory(c.name)"
					>
						<text class="cat-emoji">{{ c.emoji }}</text>
						<text class="cat-name ellipsis">{{ c.name }}</text>
					</view>
				</view>
			</view>

			<text class="foot">— 搜索历史仅保存在本机，可随时清空 —</text>
		</view>
	</view>
</template>

<script>
import { CATEGORIES } from '@/common/categories'
import { listHistory, addHistory, clearHistory } from '@/common/search-history'
import { getHotProducts } from '@/api/request'

/** 「按类目逛」取前 4 个真实类目（icon 是既有 emoji 配置，不是编的图） */
const CATS = CATEGORIES.slice(0, 4).map((c) => ({ name: c.short, emoji: c.icon }))

export default {
	data() {
		return {
			keyword: '',
			focused: false,
			history: [],
			hotWords: [],
			cats: CATS,
		}
	},
	onLoad(query) {
		// 从首页带着词进来时：直接跳结果页，输入页只负责「没词」的空态
		const kw = String((query && query.kw) || '').trim()
		if (kw) {
			addHistory(kw)
			uni.redirectTo({
				url: '/pages/search-list/index?kw=' + encodeURIComponent(kw),
			})
			return
		}
		this.refreshHistory()
		this.loadHot()
	},
	methods: {
		/**
		 * 热搜榜：取真实热销商品名的首段（前端已有热销数据源）。
		 * 拿不到就留空 —— 不拿假词凑榜。
		 */
		async loadHot() {
			try {
				const list = await getHotProducts(10)
				const rows = Array.isArray(list) ? list : []
				this.hotWords = rows
					.map((p) => String(p.name || '').split(/\s+/)[0])
					.filter((s, i, arr) => s && arr.indexOf(s) === i)
					.slice(0, 6)
			} catch (e) {
				this.hotWords = []
			}
		},
		onInput(e) {
			this.keyword = e && e.detail ? e.detail.value : ''
		},
		onClear() {
			this.keyword = ''
		},
		doSearch() {
			const kw = String(this.keyword || '').trim()
			if (!kw) return
			addHistory(kw)
			uni.navigateTo({ url: '/pages/search-list/index?kw=' + encodeURIComponent(kw) })
		},
		onPickWord(w) {
			this.keyword = String(w || '')
			this.doSearch()
		},
		onClearHistory() {
			uni.showModal({
				title: '清空搜索历史',
				content: '清空后不可恢复，确定吗？',
				success: (res) => {
					if (!res.confirm) return
					clearHistory()
					this.history = []
				},
			})
		},
		refreshHistory() {
			this.history = listHistory()
		},
		goCategory(name) {
			uni.navigateTo({ url: '/pages/category/index?name=' + encodeURIComponent(name) })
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
		this.refreshHistory()
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: 60rpx;
}

/* ===== 顶部搜索 ===== */
/* ===== 标题栏 ===== */
.nav {
	/* 标题用绝对定位居中：flex 布局里会被左右元素/Dock 胶囊让位挤偏 */
	position: relative;
	display: flex;
	align-items: center;
	gap: 10rpx;
	padding: calc(10rpx + var(--nav-top)) 28rpx 10rpx;
	background: var(--bg-card);
}

.nav-back {
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
}

.nav-back-ico {
	font-size: 46rpx;
	line-height: 1;
	color: var(--text-1);
	margin-top: -4rpx;
}

.nav-title {
	/* 相对整条标题栏居中，不受左侧返回键 / 右侧微信胶囊让位影响 */
	position: absolute;
	left: 50%;
	top: 50%;
	transform: translate(-50%, -50%);
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
	white-space: nowrap;
}

/* 搜索框一行：**不在白色顶栏里**，落在顶栏下方的内容区（透明底），
   输入框自己是一颗白胶囊，和灰色页面底拉开层次 */
.top {
	display: flex;
	align-items: center;
	gap: 20rpx;
	box-sizing: border-box;
	width: 100%;
	padding: 20rpx 28rpx 6rpx;
	background: transparent;
}

.search {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 10rpx;
	height: 76rpx;
	padding: 0 24rpx;
	border-radius: var(--radius-pill);
	background: #fff;
	border: 2rpx solid #e8ecf3;
	transition: border-color 0.15s ease;
}

/* 聚焦时给蓝框，和设计图一致 */
.search.is-on {
	border-color: var(--brand-1);
	background: #fff;
	box-shadow: 0 6rpx 18rpx rgba(74, 111, 245, 0.12);
}

.search-icon {
	flex: none;
	font-size: 24rpx;
	opacity: 0.55;
}

.search-input {
	flex: 1;
	min-width: 0;
	font-size: 26rpx;
	color: var(--text-1);
}

.search-clear {
	flex: none;
	width: 34rpx;
	height: 34rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #dbe1ea;
	color: #fff;
	font-size: 20rpx;
}

.cancel {
	flex: none;
	font-size: 27rpx;
	color: var(--brand-1);
}

/* ===== 卡片 ===== */
.body {
	padding: 24rpx 24rpx 0;
}

.card {
	margin-bottom: 24rpx;
	padding: 28rpx 24rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.sec-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 24rpx;
}

.sec-title-wrap {
	display: flex;
	align-items: center;
	gap: 10rpx;
}

.sec-icon {
	font-size: 26rpx;
}

.sec-title {
	font-size: 28rpx;
	font-weight: 800;
	color: var(--text-1);
}

.sec-act {
	font-size: 23rpx;
	color: var(--text-3);
}

/* ===== 历史胶囊 ===== */
.words {
	display: flex;
	flex-wrap: wrap;
	gap: 18rpx;
}

.word {
	max-width: 320rpx;
	padding: 14rpx 26rpx;
	border-radius: var(--radius-pill);
	background: #f2f4f9;
	color: var(--text-2);
	font-size: 24rpx;
}

.word-text {
	display: block;
	white-space: nowrap;
}

/* ===== 热搜榜（两列） ===== */
.rank-grid {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	row-gap: 20rpx;
}

.rank-item {
	width: calc((100% - 20rpx) / 2);
	display: flex;
	align-items: center;
	gap: 12rpx;
	min-width: 0;
}

.rank-no {
	flex: none;
	width: 34rpx;
	height: 34rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 8rpx;
	background: #f2f4f9;
	color: var(--text-3);
	font-size: 21rpx;
	font-weight: 800;
	font-style: italic;
}

.rank-no.is-1 {
	background: #ffe9ec;
	color: #e8453c;
}

.rank-no.is-2 {
	background: #fff3e4;
	color: #f08a24;
}

.rank-no.is-3 {
	background: #fff7e6;
	color: #e8a33d;
}

.rank-word {
	flex: 1;
	min-width: 0;
	font-size: 25rpx;
	color: var(--text-1);
}

.rank-badge {
	flex: none;
	padding: 0 8rpx;
	border-radius: 4rpx;
	background: #ffe9ec;
	color: #e8453c;
	font-size: 18rpx;
	font-weight: 700;
}

.rank-badge.is-cold {
	background: #e8f0ff;
	color: #3b6fd4;
}

/* ===== 按类目逛 ===== */
.cat-grid {
	display: flex;
	gap: 18rpx;
}

.cat-item {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10rpx;
	padding: 22rpx 8rpx;
	border-radius: var(--radius-md);
	background: #f7f9fc;
}

.cat-emoji {
	font-size: 40rpx;
	line-height: 1;
}

.cat-name {
	max-width: 100%;
	font-size: 22rpx;
	color: var(--text-2);
	text-align: center;
}

/* ===== 底部说明 ===== */
.foot {
	display: block;
	margin-top: 40rpx;
	text-align: center;
	font-size: 22rpx;
	color: var(--text-3);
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
.nav {
	padding-right: 100px;
}
</style>
