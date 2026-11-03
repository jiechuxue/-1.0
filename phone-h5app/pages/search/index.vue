<template>
	<view class="page">
		<!-- ===== 顶部：搜索框 + 取消（照 UI 图，无标题栏）=====
		     搜索框是页面唯一的焦点，顶栏做成白底、下面内容区浅灰，
		     靠这层明暗差把「输入区」和「内容区」分开。 -->
		<view class="top">
			<view class="search" :class="{ 'is-on': focused }">
				<view class="mag"></view>
				<input
					class="search-input"
					type="text"
					confirm-type="search"
					:value="keyword"
					:focus="true"
					placeholder="搜索商品名称、编号、分类"
					placeholder-style="color:#9aa6b8;font-size:26rpx"
					@input="onInput"
					@confirm="doSearch"
					@focus="focused = true"
					@blur="focused = false"
				/>
				<view v-if="keyword" class="clr" @click.stop="onClear">
					<text class="clr-x">✕</text>
				</view>
				<view class="cam" @click.stop="onCamera">
					<view class="cam-lens"></view>
				</view>
			</view>
			<text class="cancel" @click="goBack">取消</text>
		</view>

		<view class="body">
			<!-- ===== 历史搜索 =====
			     本机存储，没有记录时整张卡片不占位（空卡片比没有更难看） -->
			<view v-if="history.length" class="card">
				<view class="sec-head">
					<view class="sec-title-wrap">
						<text class="sec-icon">🕐</text>
						<text class="sec-title">历史搜索</text>
					</view>
					<view class="sec-act" @click="onClearHistory">
						<view class="bin"></view>
						<text class="sec-act-txt">清空</text>
					</view>
				</view>
				<view class="words">
					<view v-for="w in history" :key="w" class="word" @click="onPickWord(w)">
						<text class="word-text ellipsis">{{ w }}</text>
					</view>
				</view>
			</view>

			<!-- ===== 热搜榜 =====
			     词条取自真实热销商品（按成交量），拿不到就整卡不显示，不摆假词 -->
			<view v-if="hotWords.length" class="card">
				<view class="sec-head">
					<view class="sec-title-wrap">
						<text class="sec-icon">🔥</text>
						<text class="sec-title">优品热搜榜</text>
					</view>
					<text class="sec-act sec-act-txt">实时更新 ›</text>
				</view>
				<view class="rank-grid">
					<view
						v-for="(item, i) in hotWords"
						:key="item.word"
						class="rank-item"
						@click="onPickWord(item.word)"
					>
						<text class="rank-no" :class="{ 'is-top': i < 3 }">{{ i + 1 }}</text>
						<text class="rank-word ellipsis">{{ item.word }}</text>
						<text v-if="item.badge" class="rank-badge" :class="{ 'is-blue': item.badge === '荐' }">{{ item.badge }}</text>
					</view>
				</view>
			</view>

			<!-- ===== 按类目逛逛 ===== -->
			<view v-if="cats.length" class="card">
				<view class="sec-head">
					<view class="sec-title-wrap">
						<text class="sec-icon">🧭</text>
						<text class="sec-title">按类目逛逛</text>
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
						<text class="cat-name ellipsis">{{ c.label }}</text>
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

/**
 * 「按类目逛逛」的 4 个入口。
 * 用真实类目 key（点了能进分类页且真的有货），文案/图标取 categories.js，
 * 不另造一套名字 —— 否则同一类目在分类页和搜索页叫两个名，用户会以为不是一回事。
 */
const FEATURED = ['appliance', 'daily', 'food', 'Beauty']
const CATS = FEATURED.map((name) => CATEGORIES.find((c) => c.name === name))
	.filter(Boolean)
	.map((c) => ({ name: c.name, label: c.short, emoji: c.icon }))

export default {
	data() {
		return {
			keyword: '',
			focused: true,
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
				const words = rows
					.map((p) => String(p.name || '').split(/\s+/)[0])
					.filter((s, i, arr) => s && arr.indexOf(s) === i)
					.slice(0, 6)
				// 角标只是视觉标记：前三名里 1、3 标「热」，第 2 名标「荐」（同设计图）
				this.hotWords = words.map((word, i) => ({
					word,
					badge: i === 1 ? '荐' : i === 0 || i === 2 ? '热' : '',
				}))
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
		onCamera() {
			// 没有图搜后端，就不做「点了没反应」的假按钮，明确告诉用户
			uni.showToast({ title: '拍照搜索暂未开放', icon: 'none' })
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
}

/* ===== 顶部搜索行 =====
   白底 + 只包住搜索框，下面内容区是浅灰，层次一眼能分出来 */
.top {
	display: flex;
	align-items: center;
	gap: 22rpx;
	box-sizing: border-box;
	width: 100%;
	padding: calc(20rpx + var(--nav-top)) 28rpx 22rpx;
	background: var(--bg-card);
}

/* 小程序右上角是微信胶囊，取消键必须让位，否则会被盖住 */
/* #ifdef MP-WEIXIN */
.top {
	padding-right: 210rpx;
}
/* #endif */

.search {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 12rpx;
	height: 74rpx;
	padding: 0 26rpx;
	border-radius: var(--radius-pill);
	background: #f3f5f9;
	border: 3rpx solid transparent;
	box-sizing: border-box;
	transition: background-color 0.16s ease, border-color 0.16s ease;
}

/* 聚焦：浅蓝底 + 蓝框（设计图就是这个状态） */
.search.is-on {
	background: #eef3ff;
	border-color: var(--brand-1);
}

/* 放大镜：CSS 画的，比 emoji 更贴设计图的细线条 */
.mag {
	flex: none;
	position: relative;
	width: 24rpx;
	height: 24rpx;
	border: 3rpx solid var(--brand-1);
	border-radius: 50%;
	box-sizing: border-box;
}

.mag::after {
	content: '';
	position: absolute;
	right: -7rpx;
	bottom: -6rpx;
	width: 3rpx;
	height: 12rpx;
	border-radius: 2rpx;
	background: var(--brand-1);
	transform: rotate(-45deg);
}

.search-input {
	flex: 1;
	min-width: 0;
	height: 100%;
	font-size: 26rpx;
	color: var(--text-1);
}

/* 清除：灰底白叉，和输入框右端留一点距离 */
.clr {
	flex: none;
	width: 34rpx;
	height: 34rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #c8d0dd;
}

.clr-x {
	font-size: 20rpx;
	line-height: 1;
	color: #fff;
}

/* 相机：圆角矩形机身 + 圆镜头 */
.cam {
	flex: none;
	width: 36rpx;
	height: 28rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 2.5rpx solid #9aa6b8;
	border-radius: 7rpx;
	box-sizing: border-box;
}

.cam-lens {
	width: 12rpx;
	height: 12rpx;
	border: 2.5rpx solid #9aa6b8;
	border-radius: 50%;
	box-sizing: border-box;
}

.cancel {
	flex: none;
	white-space: nowrap;
	font-size: 28rpx;
	color: var(--brand-1);
}

/* ===== 内容区 ===== */
.body {
	padding: 20rpx 28rpx 0;
}

.card {
	margin-bottom: 20rpx;
	padding: 26rpx 28rpx 28rpx;
	background: var(--bg-card);
	border-radius: 30rpx;
	box-shadow: 0 4rpx 16rpx rgba(15, 23, 42, 0.04);
}

/* ===== 卡片标题 ===== */
.sec-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 22rpx;
}

.sec-title-wrap {
	display: flex;
	align-items: center;
	gap: 10rpx;
	min-width: 0;
}

.sec-icon {
	flex: none;
	font-size: 34rpx;
	line-height: 1;
}

.sec-title {
	font-size: 29rpx;
	font-weight: 800;
	color: var(--text-1);
	letter-spacing: 0.5rpx;
}

.sec-act {
	flex: none;
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.sec-act-txt {
	font-size: 23rpx;
	color: var(--text-3);
}

/* 垃圾桶：小尺寸下靠「盖 + 桶身」两条轮廓认形 */
.bin {
	position: relative;
	width: 18rpx;
	height: 20rpx;
	border: 2rpx solid #b6bfcc;
	border-top: none;
	border-radius: 0 0 4rpx 4rpx;
	box-sizing: border-box;
}

.bin::before {
	content: '';
	position: absolute;
	left: -5rpx;
	top: -5rpx;
	width: 26rpx;
	height: 2rpx;
	background: #b6bfcc;
	border-radius: 2rpx;
}

.bin::after {
	content: '';
	position: absolute;
	left: 50%;
	top: -10rpx;
	width: 8rpx;
	height: 3rpx;
	background: #b6bfcc;
	border-radius: 2rpx 2rpx 0 0;
	transform: translateX(-50%);
}

/* ===== 历史标签 =====
   圆角矩形（不是胶囊），和设计图一致 */
.words {
	display: flex;
	flex-wrap: wrap;
	gap: 16rpx 14rpx;
}

.word {
	max-width: 330rpx;
	padding: 12rpx 24rpx;
	border-radius: 14rpx;
	background: #f4f6fa;
}

.word-text {
	display: block;
	font-size: 25rpx;
	color: var(--text-2);
}

/* ===== 热搜榜（两列） ===== */
.rank-grid {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	row-gap: 22rpx;
}

.rank-item {
	width: calc(50% - 10rpx);
	display: flex;
	align-items: center;
	gap: 10rpx;
	min-width: 0;
}

/* 序号：斜体粗字，前三名红、其余灰（设计图里没有底色块） */
.rank-no {
	flex: none;
	width: 26rpx;
	font-size: 26rpx;
	font-weight: 900;
	font-style: italic;
	line-height: 1;
	color: #bcc4d0;
	text-align: left;
}

.rank-no.is-top {
	color: var(--price);
}

.rank-word {
	flex: 0 1 auto;
	min-width: 0;
	font-size: 25rpx;
	color: var(--text-1);
}

/* 角标紧跟在词后面，不贴右边缘（设计图里长短词都这样） */
.rank-badge {
	flex: none;
	padding: 2rpx 7rpx;
	border-radius: 5rpx;
	background: #ffe9e9;
	color: var(--price);
	font-size: 17rpx;
	font-weight: 700;
	line-height: 1.25;
}

.rank-badge.is-blue {
	background: #e9f0ff;
	color: #3b6fd4;
}

/* ===== 按类目逛逛 ===== */
.cat-grid {
	display: flex;
	gap: 14rpx;
}

.cat-item {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12rpx;
	padding: 24rpx 6rpx 20rpx;
	border-radius: 18rpx;
	background: #fff;
	border: 2rpx solid #eef1f6;
	box-sizing: border-box;
}

.cat-emoji {
	font-size: 54rpx;
	line-height: 1;
}

.cat-name {
	max-width: 100%;
	font-size: 23rpx;
	color: var(--text-2);
	text-align: center;
}

/* ===== 底部说明 ===== */
.foot {
	display: block;
	padding: 32rpx 0 calc(40rpx + env(safe-area-inset-bottom));
	text-align: center;
	font-size: 21rpx;
	color: #aab3c0;
}
</style>
