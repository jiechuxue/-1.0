<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="page">
		<!-- 顶栏 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<text class="tb-title">浏览足迹{{ total ? ` (${total})` : '' }}</text>
			<view v-if="total" class="tb-action" @click="manage = !manage">{{ manage ? '完成' : '管理' }}</view>
			<view v-else class="tb-action is-ghost"></view>
		</view>

		<view class="body">
			<!-- 空态 -->
			<view v-if="!total" class="empty app-card">
				<text class="empty-icon">👣</text>
				<text class="empty-text">还没有浏览记录</text>
				<text class="empty-sub">逛过的商品会出现在这里，方便回看</text>
				<view class="empty-btn" @click="goHome">去逛逛</view>
			</view>

			<block v-else>
				<view v-for="g in groups" :key="g.label" class="group">
					<view class="group-head">
						<text class="group-label">{{ g.label }}</text>
						<text class="group-count">{{ g.items.length }} 条记录</text>
					</view>

					<view class="list">
						<view v-for="it in g.items" :key="it.productId" class="item">
							<view class="thumb" @click="goProduct(it)">
								<image v-if="imgOf(it)" class="thumb-pic" :src="imgOf(it)" mode="aspectFill" />
								<text v-else class="thumb-ph">🛍️</text>
							</view>

							<view class="info">
								<text class="name ellipsis-2" @click="goProduct(it)">{{ it.name || '商品' }}</text>
								<text v-if="it.specName" class="spec ellipsis">{{ it.specName }}</text>
								<view class="bottom">
									<text class="price tnum">￥{{ yuan(it.price) }}</text>
									<text class="time tnum">{{ timeLabel(it.viewedAt) }}</text>
								</view>
							</view>

							<!-- 管理模式：把「再去看看」换成删除，避免误点 -->
							<view v-if="manage" class="del-btn" @click="remove(it)">删除</view>
							<view v-else class="go-btn" @click="goProduct(it)">再去看看</view>
						</view>
					</view>
				</view>

				<view class="foot">
					— 仅展示最近 30 天的浏览记录 —
					<text class="foot-note">记录保存在本机，换设备不同步</text>
				</view>

				<view v-if="manage" class="clear-wrap">
					<view class="clear-btn" @click="clearAll">清空全部足迹</view>
				</view>
			</block>
		</view>
	</view>
</template>

<script>
import { fullImage } from '@/api/request'
import { listFootprints, removeFootprint, clearFootprints, groupFootprints } from '@/common/footprint'

const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
	)

export default {
	data() {
		return {
			manage: false,
			groups: [],
			rows: [],
		}
	},
	computed: {
		total() {
			return this.rows.length
		},
	},
	methods: {
		yuan(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},
		imgOf(it) {
			return fullImage(it && it.image) || FALLBACK_IMG
		},
		/** 今天只显示时分，更早显示「昨天 20:45」这种，和设计图一致 */
		timeLabel(ts) {
			const d = new Date(Number(ts))
			if (Number.isNaN(d.getTime())) return ''
			const pad = (n) => String(n).padStart(2, '0')
			const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
			const now = new Date()
			const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
			if (Number(ts) >= startToday) return hm
			if (Number(ts) >= startToday - 24 * 3600 * 1000) return `昨天 ${hm}`
			return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`
		},
		load() {
			this.rows = listFootprints()
			this.groups = groupFootprints()
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/mine/index' })
		},
		goHome() {
			uni.reLaunch({ url: '/pages/index/index' })
		},
		goProduct(it) {
			if (this.manage) return
			uni.navigateTo({
				url: `/pages/product/index?id=${it.productId}`,
				fail: () => uni.showToast({ title: '打开商品失败', icon: 'none' }),
			})
		},
		remove(it) {
			removeFootprint(it.productId)
			this.load()
			uni.showToast({ title: '已删除', icon: 'none' })
		},
		clearAll() {
			uni.showModal({
				title: '清空浏览足迹',
				content: '清空后这些记录将无法恢复，确定吗？',
				success: (res) => {
					if (!res.confirm) return
					clearFootprints()
					this.manage = false
					this.load()
					uni.showToast({ title: '已清空', icon: 'none' })
				},
			})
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
	padding-bottom: calc(60rpx + env(safe-area-inset-bottom));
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
	min-width: 72rpx;
	text-align: right;
	font-size: 26rpx;
	color: var(--text-2);
}

.tb-action.is-ghost {
	visibility: hidden;
}

/* ===== 内容 ===== */
.body {
	padding: 8rpx 24rpx 0;
}

.group {
	margin-top: 24rpx;
}

.group-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	padding: 8rpx 8rpx 16rpx;
}

.group-label {
	font-size: 28rpx;
	font-weight: 800;
	color: var(--text-1);
}

.group-count {
	font-size: 22rpx;
	color: var(--text-3);
}

.list {
	display: flex;
	flex-direction: column;
	gap: 18rpx;
}

.item {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 20rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.thumb {
	flex: none;
	width: 140rpx;
	height: 140rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: linear-gradient(135deg, #f7f9fc, #eef2f7);
	display: flex;
	align-items: center;
	justify-content: center;
}

.thumb-pic {
	width: 100%;
	height: 100%;
}

.thumb-ph {
	font-size: 52rpx;
}

.info {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.name {
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
	line-height: 1.45;
}

.spec {
	font-size: 22rpx;
	color: var(--text-3);
}

.bottom {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 12rpx;
	margin-top: 6rpx;
}

.price {
	font-size: 32rpx;
	font-weight: 800;
	color: var(--price);
}

.time {
	font-size: 21rpx;
	color: var(--text-3);
}

/* 按钮：设计图是淡色底胶囊（非描边），竖排在右侧 */
.go-btn {
	flex: none;
	padding: 14rpx 26rpx;
	border-radius: 999rpx;
	background: #eef2ff;
	color: var(--brand-1);
	font-size: 23rpx;
	font-weight: 600;
}

.del-btn {
	flex: none;
	padding: 14rpx 26rpx;
	border-radius: 999rpx;
	background: #fdeef0;
	color: var(--price);
	font-size: 23rpx;
	font-weight: 600;
}

.foot {
	margin-top: 40rpx;
	text-align: center;
	font-size: 22rpx;
	color: var(--text-3);
	line-height: 1.8;
}

.foot-note {
	display: block;
	font-size: 20rpx;
	color: #b6bfcc;
}

.clear-wrap {
	margin-top: 28rpx;
	padding: 0 8rpx;
}

.clear-btn {
	padding: 26rpx 0;
	text-align: center;
	border-radius: 999rpx;
	background: var(--bg-card);
	color: var(--price);
	font-size: 28rpx;
	font-weight: 700;
	box-shadow: var(--shadow-card);
}

/* ===== 空态 ===== */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 16rpx;
	padding: 130rpx 40rpx;
	margin-top: 24rpx;
}

.empty-icon {
	font-size: 84rpx;
	opacity: 0.9;
}

.empty-text {
	font-size: 30rpx;
	font-weight: 700;
	color: var(--text-1);
}

.empty-sub {
	font-size: 24rpx;
	color: var(--text-3);
}

.empty-btn {
	margin-top: 20rpx;
	padding: 20rpx 76rpx;
	border-radius: var(--radius-pill);
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 28rpx;
	font-weight: 600;
	box-shadow: 0 10rpx 22rpx rgba(106, 90, 238, 0.24);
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
/* 只在按钮真正显示时才让位 —— 列表为空时这里是隐藏占位（.is-ghost），
 * 让它也让位会把标题挤得偏离屏幕中心。 */
.tb-action:not(.is-ghost) {
	margin-right: 100px;
}
</style>
