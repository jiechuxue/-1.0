<template>
	<view class="page">
		<view class="layout">
			<scroll-view class="main" scroll-y>
				<!-- 分类信息：未选具体分类（即「全部」）时，只展示分类宫格，不铺商品列表 -->
				<view v-if="!currentName" class="cat-main">
					<view v-for="c in categories" :key="c.name" class="cat-tile" @click="pick(c.name)">
						<view class="cat-tile-icon">{{ c.icon }}</view>
						<text class="cat-tile-name ellipsis">{{ c.short }}</text>
						<text class="cat-tile-label ellipsis">{{ c.label }}</text>
					</view>
				</view>

				<template v-else>
					<view class="main-head">
						<text class="main-back" @click="pick('')">‹ 全部</text>
						<text class="main-title">{{ currentLabel }}</text>
						<text class="main-count">{{ products.length }} 件商品</text>
					</view>

					<view v-if="loading" class="tip">加载中…</view>
					<view v-else-if="!products.length" class="tip">
						「{{ currentLabel }}」下暂时没有在售商品
					</view>

					<view v-else class="list">
						<product-card
							v-for="item in products"
							:key="item.id"
							class="grid-card"
							:item="item"
							@select="goDetail"
						/>
					</view>
				</template>
			</scroll-view>
		</view>
	</view>
</template>

<script>
import { CATEGORIES, findCategory } from '@/common/categories'
import { visibleProducts, listByCategory } from '@/common/product'
import { getProductList } from '@/api/request'
import ProductCard from '@/components/product-card.vue'

export default {
	components: { ProductCard },
	data() {
		return {
			categories: CATEGORIES,
			currentName: '',
			allProducts: [],
			loading: false,
		}
	},
	computed: {
		currentLabel() {
			const found = findCategory(this.currentName)
			return found ? found.label : '全部商品'
		},
		products() {
			if (!this.currentName) return visibleProducts(this.allProducts)
			return listByCategory(this.allProducts, this.currentName)
		},
	},
	onLoad(query) {
		// 从首页宫格跳进来会带 name；不带则默认「全部」
		this.currentName = (query && query.name) || ''
		this.load()
	},
	methods: {
		async load() {
			this.loading = true
			try {
				const data = await getProductList()
				this.allProducts = Array.isArray(data && data.list) ? data.list : []
			} catch (e) {
				this.allProducts = []
			} finally {
				this.loading = false
			}
		},
		pick(name) {
			this.currentName = name
		},
		goDetail(item) {
			uni.navigateTo({ url: `/pages/product/index?id=${item.id}` })
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	height: 100vh;
	overflow: hidden;
	background: var(--bg-page);
}

.layout {
	display: flex;
	height: 100%;
}

.main {
	flex: 1;
	min-width: 0;
	padding: 24rpx;
	box-sizing: border-box;
}

/* ===== 分类信息宫格（「全部」时的主区） ===== */
.cat-main {
	display: flex;
	flex-wrap: wrap;
	gap: 20rpx;
}

.cat-tile {
	flex: 1 1 45%;
	max-width: calc(50% - 10rpx);
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10rpx;
	padding: 28rpx 20rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.cat-tile-icon {
	width: 88rpx;
	height: 88rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 26rpx;
	background: linear-gradient(160deg, #f2f5fa 0%, #e9edf5 100%);
	font-size: 42rpx;
}

.cat-tile-name {
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
}

.cat-tile-label {
	width: 100%;
	text-align: center;
	font-size: 22rpx;
	color: var(--text-3);
}

.main-head {
	display: flex;
	align-items: center;
	gap: 16rpx;
	margin-bottom: 20rpx;
}

/* 返回全部：胶囊按钮，替代被移除的侧边栏 */
.main-back {
	flex: none;
	font-size: 24rpx;
	color: var(--brand);
	font-weight: 600;
	padding: 6rpx 20rpx;
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-pill);
	background: var(--bg-card);
}

.main-title {
	flex: 1;
	min-width: 0;
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
}

.main-count {
	flex: none;
	font-size: 23rpx;
	color: var(--text-3);
}

.tip {
	padding: 80rpx 20rpx;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

/* 商品列表：两列网格卡片（图片在上、信息在下） */
.list {
	display: flex;
	flex-wrap: wrap;
	gap: 20rpx;
}

/* 两列网格：宽度沿用原来 .row 的比例，gap 由 .list 承担 */
.grid-card {
	width: calc(50% - 10rpx);
	box-sizing: border-box;
}
</style>
