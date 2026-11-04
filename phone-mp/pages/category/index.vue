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
						<view
							v-for="item in products"
							:key="item.id"
							class="row"
							@click="goDetail(item)"
						>
							<image class="row-img" :src="imageOf(item)" mode="aspectFill" lazy-load />
							<view class="row-body">
								<text class="row-name ellipsis-2">{{ item.name || '未命名商品' }}</text>
								<view class="row-price tnum">
									<text class="symbol">￥</text>{{ priceOf(item) }}
								</view>
							</view>
						</view>
					</view>
				</template>
			</scroll-view>
		</view>
	</view>
</template>

<script>
import { CATEGORIES, findCategory } from '@/common/categories'
import { visibleProducts, listByCategory } from '@/common/product'
import { getProductList, fullImage } from '@/api/request'

export default {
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
		imageOf(item) {
			// 无图时用纯色 data URI 兜底，不引在线占位图服务（无网 / 域名校验时那种图本身就加载不出来）
			return (
				fullImage(item.image) ||
				'data:image/svg+xml;utf8,' +
					encodeURIComponent(
						'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
					)
			)
		},
		priceOf(item) {
			const value = Number(item.price)
			return Number.isFinite(value) ? value.toFixed(2) : '--'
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

.row {
	width: calc(50% - 10rpx);
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	overflow: hidden;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.row-img {
	width: 100%;
	height: 320rpx;
	flex: none;
	border-radius: 0;
	background: #eef2f7;
}

.row-body {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 12rpx;
	padding: 18rpx 20rpx 22rpx;
}

.row-name {
	font-size: 26rpx;
	color: var(--text-1);
	line-height: 1.4;
	/* 名称最多两行，超出省略；卡片高度一致由 flex 撑开 */
	min-height: 73rpx;
}

.row-price {
	font-size: 32rpx;
	font-weight: 700;
	color: var(--price);
}

.symbol {
	font-size: 23rpx;
	font-weight: 600;
	margin-right: 2rpx;
}
</style>
