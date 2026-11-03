<template>
	<!-- 更新弹层：只在 APP 端会真正出现，H5 / 小程序里这个组件永远保持隐藏 -->
	<view v-if="visible" class="upd-mask">
		<view class="upd-card" @click.stop>
			<!-- 标题区 -->
			<view class="upd-head">
				<view class="upd-badge">
					<text class="upd-badge-txt">{{ force ? '重要更新' : '新版本' }}</text>
				</view>
				<text class="upd-title">{{ phase === 'error' ? '更新失败' : `发现新版本 v${info.versionName}` }}</text>
				<text class="upd-sub">
					<text class="upd-sub-cur">当前 v{{ local.versionName || '-' }}</text>
					<text v-if="phase !== 'error' && sizeText"> · {{ sizeText }}</text>
				</text>
			</view>

			<!-- 更新内容 -->
			<scroll-view v-if="phase !== 'error'" class="upd-log" scroll-y>
				<view v-for="(line, i) in changelog" :key="i" class="upd-log-row">
					<view class="upd-dot"></view>
					<text class="upd-log-txt">{{ line }}</text>
				</view>
				<view v-if="!changelog.length" class="upd-log-row">
					<view class="upd-dot"></view>
					<text class="upd-log-txt">修复已知问题，提升使用体验</text>
				</view>
			</scroll-view>

			<!-- 错误态 -->
			<view v-else class="upd-error">
				<text class="upd-error-txt">{{ error }}</text>
			</view>

			<!-- 下载进度 -->
			<view v-if="phase === 'downloading' || phase === 'installing'" class="upd-progress">
				<view class="upd-bar">
					<view class="upd-bar-fill" :style="{ width: barPercent + '%' }"></view>
				</view>
				<view class="upd-progress-row">
					<text class="upd-progress-txt">
						{{ phase === 'installing' ? '正在打开安装器…' : `正在下载 ${progress}%` }}
					</text>
					<text v-if="byteText" class="upd-progress-byte tnum">{{ byteText }}</text>
				</view>
			</view>

			<!-- 操作 -->
			<view class="upd-actions">
				<!-- 强制更新时不给「稍后再说」：原来只是让 onSecondary 直接 return，
				     按钮照旧显示，用户点了毫无反应，比没有按钮更像卡死 -->
				<view
					v-if="phase === 'downloading' || (phase === 'prompt' && !force)"
					class="upd-btn is-ghost"
					@click="onSecondary"
				>
					<text class="upd-btn-txt">{{ phase === 'downloading' ? '取消下载' : '稍后再说' }}</text>
				</view>
				<view v-if="phase === 'error'" class="upd-btn is-ghost" @click="close">
					<text class="upd-btn-txt">关闭</text>
				</view>
				<view
					class="upd-btn is-main"
					:class="{ 'is-disabled': busy }"
					@click="onPrimary"
				>
					<text class="upd-btn-txt is-main">{{ primaryText }}</text>
				</view>
			</view>

			<!-- 强制更新时不给「稍后」，但要说清为什么 -->
			<text v-if="force && phase === 'prompt'" class="upd-tip">当前版本已停止服务，需更新后继续使用</text>
		</view>
	</view>
</template>

<script>
import {
	isApp,
	getPlatform,
	getLocalVersion,
	fetchLatestVersion,
	isNewerVersion,
	isForceUpdate,
	downloadApk,
	installApk,
	canInstallPackages,
	openInstallPermissionSetting,
	formatSize,
} from '@/common/app-update'

export default {
	name: 'AppUpdate',
	props: {
		/** 挂载后自动静默检查一次（首页用；设置页手动点，不自动） */
		auto: { type: Boolean, default: false },
	},
	data() {
		return {
			visible: false,
			/** prompt 待确认 / downloading 下载中 / installing 拉起安装器 / error 失败 */
			phase: 'prompt',
			info: {},
			local: {},
			force: false,
			/** 0-100 */
			progress: 0,
			received: 0,
			total: 0,
			error: '',
			checking: false,
		}
	},
	computed: {
		changelog() {
			return Array.isArray(this.info.changelog) ? this.info.changelog : []
		},
		sizeText() {
			return formatSize(this.info.size)
		},
		busy() {
			return this.phase === 'downloading' || this.phase === 'installing'
		},
		barPercent() {
			// 拉起安装器之后把进度条走满，别停在 99% 让人以为卡住了
			return this.phase === 'installing' ? 100 : this.progress
		},
		byteText() {
			if (this.phase === 'installing') return ''
			const r = formatSize(this.received)
			const t = formatSize(this.total || this.info.size)
			if (!r) return ''
			return t ? `${r} / ${t}` : r
		},
		primaryText() {
			if (this.phase === 'downloading') return '下载中…'
			if (this.phase === 'installing') return '安装中…'
			if (this.phase === 'error') return '重试'
			return '立即更新'
		},
	},
	mounted() {
		if (this.auto) this.check(true)
	},
	methods: {
		/**
		 * 检查更新。
		 * @param {boolean} silent 静默模式：没有新版本 / 检查失败都不打扰用户
		 */
		async check(silent = true) {
			if (this.checking || this.busy) return
			if (!isApp()) {
				if (!silent) uni.showToast({ title: '应用内更新仅在 APP 端可用', icon: 'none' })
				return
			}
			// iOS 不允许应用自己装包，只能走 App Store / TestFlight —— 别给假入口
			if (getPlatform() === 'iOS') {
				if (!silent) uni.showToast({ title: 'iOS 版本请前往 App Store 更新', icon: 'none' })
				return
			}
			this.checking = true
			try {
				this.local = await getLocalVersion()
				const remote = await fetchLatestVersion()
				if (!remote) {
					if (!silent) uni.showToast({ title: '检查更新失败，请稍后再试', icon: 'none' })
					return
				}
				if (!isNewerVersion(this.local, remote)) {
					if (!silent) uni.showToast({ title: '已是最新版本', icon: 'success' })
					return
				}
				this.info = remote
				this.force = isForceUpdate(this.local, remote)
				this.progress = 0
				this.received = 0
				this.total = 0
				this.error = ''
				this.phase = 'prompt'
				this.visible = true
			} finally {
				this.checking = false
			}
		},
		async onPrimary() {
			if (this.busy) return
			if (this.phase === 'error') {
				this.phase = 'prompt'
				return
			}
			await this.startUpdate()
		},
		onSecondary() {
			// 下载中 → 取消；待确认 → 稍后再说
			if (this.phase === 'downloading') return this.abortDownload()
			if (this.force) return
			this.close()
		},
		close() {
			this.abortDownload()
			this.visible = false
		},
		abortDownload() {
			if (this.dl && this.dl.abort) {
				try {
					this.dl.abort()
				} catch (e) {}
			}
			this.dl = null
		},
		/** 「安装未知应用」权限 → 下载 → 拉起安装器 */
		async startUpdate() {
			if (!this.info.apkUrl) {
				this.error = '版本清单里没有配置安装包地址'
				this.phase = 'error'
				return
			}
			if (!canInstallPackages()) {
				openInstallPermissionSetting()
				uni.showModal({
					title: '需要安装权限',
					content: '请在本应用的信息页打开「安装未知应用」权限，返回后再次点击「立即更新」。',
					showCancel: false,
					confirmText: '知道了',
				})
				return
			}

			this.phase = 'downloading'
			this.progress = 0
			this.received = 0
			this.total = 0
			this.dl = downloadApk(this.info.apkUrl, (p) => {
				this.progress = p.percent
				this.received = p.received
				this.total = p.total
			})

			let path = ''
			try {
				path = await this.dl.promise
			} catch (e) {
				const cancelled = /取消/.test((e && e.message) || '')
				this.dl = null
				if (cancelled) {
					this.phase = 'prompt'
					this.progress = 0
					return
				}
				this.error = (e && e.message) || '下载失败'
				this.phase = 'error'
				return
			}

			this.phase = 'installing'
			try {
				await installApk(path)
				/*
				 * 这里 resolve 只代表「系统安装器被拉起」，用户还没点安装。
				 * 所以不能 plus.runtime.restart()（会把正在安装的界面打断），
				 * 只提示一句，装完用户自己回到桌面再进就是新版本。
				 */
				this.visible = false
				uni.showToast({ title: '请在系统弹窗中完成安装', icon: 'none', duration: 2500 })
			} catch (e) {
				this.error = (e && e.message) || '安装失败'
				// 安装失败多半是权限被拒，直接把用户送到设置页
				this.phase = 'error'
			} finally {
				this.dl = null
			}
		},
	},
	// 组件卸载时把下载任务掐掉，避免后台继续跑、还回调已销毁的实例
	unmounted() {
		this.abortDownload()
	},
}
</script>

<style lang="scss" scoped>
.upd-mask {
	position: fixed;
	left: 0;
	right: 0;
	top: 0;
	bottom: 0;
	z-index: 999;
	background: rgba(15, 23, 42, 0.45);
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 48rpx;
}

.upd-card {
	width: 100%;
	max-width: 600rpx;
	background: #fff;
	border-radius: 28rpx;
	padding: 40rpx 36rpx 32rpx;
	box-shadow: 0 24rpx 60rpx rgba(15, 23, 42, 0.22);
	box-sizing: border-box;
}

.upd-head {
	display: flex;
	flex-direction: column;
	align-items: center;
}

.upd-badge {
	height: 44rpx;
	padding: 0 20rpx;
	border-radius: 999rpx;
	background: #e6ecfd;
	display: flex;
	align-items: center;
}

.upd-badge-txt {
	font-size: 22rpx;
	color: #4a6ff5;
	font-weight: 600;
}

.upd-title {
	margin-top: 20rpx;
	font-size: 36rpx;
	font-weight: 700;
	color: var(--text-1);
}

.upd-sub {
	margin-top: 10rpx;
	font-size: 24rpx;
	color: var(--text-3);
}

.upd-sub-cur {
	color: var(--text-3);
}

.upd-log {
	max-height: 360rpx;
	margin-top: 28rpx;
	background: var(--bg-card-strong);
	border-radius: 16rpx;
	padding: 24rpx 24rpx 8rpx;
	box-sizing: border-box;
}

.upd-log-row {
	display: flex;
	align-items: flex-start;
	gap: 14rpx;
	margin-bottom: 16rpx;
}

.upd-dot {
	width: 10rpx;
	height: 10rpx;
	border-radius: 50%;
	background: #7d8bb5;
	margin-top: 14rpx;
	flex: none;
}

.upd-log-txt {
	flex: 1;
	font-size: 26rpx;
	line-height: 1.55;
	color: var(--text-2);
}

.upd-error {
	margin-top: 28rpx;
	padding: 28rpx 24rpx;
	border-radius: 16rpx;
	background: #fff5f5;
}

.upd-error-txt {
	font-size: 26rpx;
	line-height: 1.6;
	color: #d93a2b;
}

.upd-progress {
	margin-top: 28rpx;
}

.upd-bar {
	height: 12rpx;
	border-radius: 999rpx;
	background: #e6ebf5;
	overflow: hidden;
}

.upd-bar-fill {
	height: 100%;
	border-radius: 999rpx;
	background: linear-gradient(90deg, #4a6ff5, #7d5bee);
	transition: width 0.2s linear;
}

.upd-progress-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-top: 12rpx;
}

.upd-progress-txt {
	font-size: 24rpx;
	color: var(--text-3);
}

.upd-progress-byte {
	font-size: 24rpx;
	color: var(--text-3);
}

.upd-actions {
	display: flex;
	gap: 20rpx;
	margin-top: 36rpx;
}

.upd-btn {
	flex: 1;
	height: 92rpx;
	border-radius: 46rpx;
	display: flex;
	align-items: center;
	justify-content: center;
}

.upd-btn.is-ghost {
	background: #f3f5fa;
}

.upd-btn.is-main {
	background: linear-gradient(135deg, #4a6ff5, #7d5bee);
	box-shadow: 0 12rpx 28rpx rgba(74, 111, 245, 0.28);
}

.upd-btn.is-disabled {
	opacity: 0.7;
}

.upd-btn-txt {
	font-size: 30rpx;
	color: var(--text-2);
}

.upd-btn-txt.is-main {
	color: #fff;
	font-weight: 600;
}

.upd-tip {
	display: block;
	margin-top: 20rpx;
	text-align: center;
	font-size: 22rpx;
	color: var(--text-3);
}
</style>
