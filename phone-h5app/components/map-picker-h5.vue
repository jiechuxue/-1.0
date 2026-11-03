<template>
	<!-- 页内可视化地图选点（仅 H5 打包，父页面用 #ifdef H5 引用） -->
	<view class="mp-mask" @click="close">
		<view class="mp-sheet" @click.stop>
			<view class="mp-head">
				<text class="mp-title">地图选点</text>
				<view class="mp-close" @click="close">✕</view>
			</view>

			<!-- 搜索 -->
			<view class="mp-search">
				<text class="mp-search-icon">🔍</text>
				<input
					class="mp-search-input"
					:value="keyword"
					placeholder="搜索：小区、大厦、地标"
					confirm-type="search"
					@input="keyword = $event.detail.value"
					@confirm="doSearch"
				/>
				<view class="mp-search-btn" @click="doSearch">搜索</view>
			</view>

			<!-- 搜索结果 -->
			<view v-if="pois.length" class="mp-pois">
				<view v-for="p in pois" :key="p.id" class="mp-poi" @click="pickPoi(p)">
					<view class="mp-poi-main">
						<text class="mp-poi-name ellipsis">{{ p.name }}</text>
						<text class="mp-poi-addr ellipsis">{{ p.pname }}{{ p.cityname }}{{ p.adname }}{{ p.address }}</text>
					</view>
					<text class="mp-poi-go">选这里 ›</text>
				</view>
			</view>

			<!-- 地图 + 中心 pin -->
			<view class="mp-map-wrap">
				<view class="mp-map"></view>
				<view class="mp-pin"><view class="mp-pin-dot"></view></view>
			</view>

			<view class="mp-foot">
				<text class="mp-foot-txt">{{ currentText || '拖动地图，选择收货位置' }}</text>
				<view class="mp-foot-btn" @click="confirm">确认</view>
			</view>
		</view>
	</view>
</template>

<script>
import { splitRegion } from '@/common/location'
import { districtFromAddress } from '@/common/geo'
// key / 默认中心统一从 common/amap.js 来，别在这里再写一份（换 key 只改那一个文件）
import { AMAP_KEY, AMAP_SECURITY, DEFAULT_CENTER } from '@/common/amap'

export default {
	name: 'MapPickerH5',
	props: {
		// 可选初始中心：{ latitude, longitude }
		initial: { type: Object, default: null },
	},
	data() {
		return {
			keyword: '',
			pois: [],
			current: null, // { name, formattedAddress, province, city, district, detail, latitude, longitude }
		}
	},
	computed: {
		currentText() {
			const r = this.current
			if (!r) return ''
			return [r.province, r.city, r.district, r.detail].filter(Boolean).join('')
		},
	},
	mounted() {
		this.init()
	},
	beforeUnmount() {
		this.teardown()
	},
	methods: {
		/**
		 * 单例加载高德 JS API 2.0（带安全密钥；同一次会话只注入一次，遇错可重试）。
		 */
		ensureAMap() {
			// #ifdef H5
			if (window.__amapLoader) return window.__amapLoader
			window._AMapSecurityConfig = { securityJsCode: AMAP_SECURITY }
			window.__amapLoader = new Promise((resolve, reject) => {
				if (window.AMap && window.AMap.Map) return resolve(window.AMap)
				const s = document.createElement('script')
				s.src = `https://webapi.amap.com/maps?v=2.0&key=${AMAP_KEY}&plugin=AMap.Geocoder,AMap.PlaceSearch,AMap.ToolBar`
				s.onload = () => resolve(window.AMap)
				s.onerror = () => {
					window.__amapLoader = null // 允许下次重试
					reject(new Error('地图 SDK 加载失败，请检查网络'))
				}
				document.head.appendChild(s)
			})
			return window.__amapLoader
			// #endif
		},
		async init() {
			let AMap
			try {
				AMap = await this.ensureAMap()
			} catch (e) {
				return this.failTip(e)
			}
			this.$nextTick(() => {
				const box = this.$el && this.$el.querySelector('.mp-map')
				if (!box) return
				// ⚠ 高德只接受真实 <div>：uni 的 <view> 渲染成 <uni-view> 自定义元素，
				// 直接传进去会抛「Map container div not exist」→ 地图一片空白。
				const holder = document.createElement('div')
				holder.style.width = '100%'
				holder.style.height = '100%'
				box.appendChild(holder)
				this.map = new AMap.Map(holder, { zoom: 16, viewMode: '2D' })
				this.map.addControl(new AMap.ToolBar({ position: 'RB' }))
				this.map.on('moveend', () => {
					const c = this.map.getCenter()
					this.reverse(c.lng, c.lat)
				})
				this.locate(AMap)
			})
		},
		/** 初始中心：有传 initial 用它；否则尝试浏览器定位，都不行落到默认城市 */
		locate(AMap) {
			const doCenter = (lng, lat) => {
				this.map.setCenter([lng, lat])
				this.reverse(lng, lat)
			}
			if (this.initial) {
				return doCenter(this.initial.longitude, this.initial.latitude)
			}
			if (typeof navigator === 'object' && navigator.geolocation) {
				navigator.geolocation.getCurrentPosition(
					(pos) => doCenter(pos.coords.longitude, pos.coords.latitude),
					() => doCenter(DEFAULT_CENTER[0], DEFAULT_CENTER[1]),
					{ timeout: 5000, maximumAge: 60000 }
				)
			} else {
				doCenter(DEFAULT_CENTER[0], DEFAULT_CENTER[1])
			}
		},
		/** 逆地理编码：中心坐标 → 结构化省市区 + 详细地址（比按字符串拆准） */
		reverse(lng, lat) {
			// #ifdef H5
			if (!window.AMap || !this.map) return
			const geocoder = new AMap.Geocoder({ city: '全国' })
			geocoder.getAddress([lng, lat], (status, result) => {
				// ⚠ 只看 regeocode：JS API 2.0 的 result.status 是**数字** 1，
				// 写成 !== '1' 会把成功结果全判成失败（省市区永远填不上）
				if (status !== 'complete' || !result || !result.regeocode) return
				const r = result.regeocode
				const ac = r.addressComponent || {}
				// ⚠ 2.0 是驼峰 formattedAddress，1.4 才是 formatted_address；streetNumber 在 2.0 里是对象
				const formatted = r.formattedAddress || r.formatted_address || ''
				const sn = ac.streetNumber
				const street =
					sn && typeof sn === 'object'
						? `${sn.street || ''}${sn.number || ''}`
						: `${ac.street || ''}${sn || ''}`
				const rest = splitRegion(formatted).rest
				// 详细地址：有门牌号用门牌号，否则退回「地址串去掉省市区」的正文
				const detail = (street && street.trim()) || rest || ''
				const name =
					(r.pois && r.pois[0] && r.pois[0].name) || formatted || ''
				const province = ac.province || ''
				const city = ac.city || province
				// 不设区的地级市 / 开发区：district 会是空数组 []（truthy），先转字符串再兜底
				let district = Array.isArray(ac.district) ? ac.district.join('') : ac.district || ''
				if (!district) district = districtFromAddress(formatted, province, city)
				this.current = {
					name,
					formattedAddress: formatted,
					province,
					city,
					district,
					detail,
					latitude: lat,
					longitude: lng,
				}
			})
			// #endif
		},
		async doSearch() {
			const kw = this.keyword.trim()
			if (!kw) return
			let AMap
			try {
				AMap = await this.ensureAMap()
			} catch (e) {
				return this.failTip(e)
			}
			if (!this.placeSearch) this.placeSearch = new AMap.PlaceSearch({ pageSize: 8 })
			this.placeSearch.search(kw, (status, result) => {
				if (status !== 'complete' || !result || !result.poiList || !result.poiList.pois) {
					this.pois = []
					return
				}
				this.pois = result.poiList.pois
			})
		},
		pickPoi(p) {
			if (p.location) {
				this.map.setCenter([p.location.lng, p.location.lat])
				this.map.setZoom(17)
				this.reverse(p.location.lng, p.location.lat)
			}
			this.keyword = p.name || this.keyword
			if (this.current) this.current = { ...this.current, name: p.name || this.current.name }
			this.pois = []
		},
		confirm() {
			if (!this.current) {
				uni.showToast({ title: '请先选择位置', icon: 'none' })
				return
			}
			const r = this.current
			this.$emit('confirm', {
				name: r.name,
				formattedAddress: r.formattedAddress,
				province: r.province,
				city: r.city,
				district: r.district,
				detail: r.detail,
				latitude: r.latitude,
				longitude: r.longitude,
			})
			this.close()
		},
		close() {
			this.$emit('close')
		},
		teardown() {
			if (this.map) {
				this.map.destroy()
				this.map = null
			}
			this.pois = []
			this.current = null
			this.keyword = ''
		},
		failTip(e) {
			uni.showToast({ title: (e && e.message) || '地图选点打开失败', icon: 'none' })
			this.$emit('close')
		},
	},
}
</script>

<style lang="scss" scoped>
.mp-mask {
	position: fixed;
	top: 0;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 110; /* 压过表单弹层(100) */
	background: rgba(15, 23, 42, 0.45);
	display: flex;
	align-items: flex-end;
}

.mp-sheet {
	width: 100%;
	max-height: 88vh;
	background: var(--bg-card);
	border-radius: 32rpx 32rpx 0 0;
	display: flex;
	flex-direction: column;
	padding-bottom: calc(12rpx + env(safe-area-inset-bottom));
	overflow: hidden;
}

.mp-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 24rpx 24rpx 16rpx;
}

.mp-title {
	font-size: 30rpx;
	font-weight: 700;
	color: var(--text-1);
}

.mp-close {
	width: 52rpx;
	height: 52rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #f1f5f9;
	font-size: 28rpx;
	color: var(--text-2);
}

/* ===== 搜索 ===== */
.mp-search {
	display: flex;
	align-items: center;
	gap: 12rpx;
	margin: 0 24rpx 14rpx;
	padding: 8rpx 10rpx 8rpx 20rpx;
	border: 1.5rpx solid var(--border-soft);
	border-radius: 999rpx;
	background: #f8fafc;
}

.mp-search-icon {
	font-size: 26rpx;
	line-height: 1;
}

.mp-search-input {
	flex: 1;
	min-width: 0;
	height: 44rpx;
	font-size: 26rpx;
	color: var(--text-1);
}

.mp-search-btn {
	flex: none;
	padding: 10rpx 26rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 24rpx;
	font-weight: 600;
}

/* ===== 搜索结果 ===== */
.mp-pois {
	max-height: 320rpx;
	overflow-y: auto;
	margin: 0 24rpx;
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-md);
	background: #fff;
	box-shadow: var(--shadow-card);
	z-index: 1;
}

.mp-poi {
	display: flex;
	align-items: center;
	gap: 12rpx;
	padding: 16rpx 18rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

.mp-poi:last-child {
	border-bottom: none;
}

.mp-poi-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4rpx;
}

.mp-poi-name {
	font-size: 25rpx;
	font-weight: 600;
	color: var(--text-1);
}

.mp-poi-addr {
	font-size: 21rpx;
	color: var(--text-3);
}

.mp-poi-go {
	flex: none;
	font-size: 23rpx;
	font-weight: 600;
	color: var(--brand-1);
}

/* ===== 地图 ===== */
.mp-map-wrap {
	position: relative;
	margin: 0 24rpx;
	border-radius: var(--radius-lg);
	overflow: hidden;
	box-shadow: var(--shadow-card);
}

.mp-map {
	width: 100%;
	height: 480rpx;
	background: #e8edf3;
	/* 高德渲染的 canvas/tile 需真实像素尺寸 */
}

.mp-pin {
	position: absolute;
	left: 50%;
	top: 50%;
	width: 40rpx;
	height: 40rpx;
	transform: translate(-50%, -50%);
	display: flex;
	align-items: center;
	justify-content: center;
	pointer-events: none;
	z-index: 1;
}

.mp-pin-dot {
	width: 26rpx;
	height: 26rpx;
	border-radius: 50% 50% 50% 0;
	transform: rotate(-45deg);
	background: var(--price);
	border: 5rpx solid #fff;
	box-shadow: 0 4rpx 12rpx rgba(15, 23, 42, 0.3);
}

/* ===== 底部 ===== */
.mp-foot {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 20rpx 24rpx 6rpx;
}

.mp-foot-txt {
	flex: 1;
	min-width: 0;
	font-size: 24rpx;
	line-height: 1.5;
	color: var(--text-2);
	overflow: hidden;
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
}

.mp-foot-btn {
	flex: none;
	min-width: 200rpx;
	padding: 22rpx 0;
	text-align: center;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 29rpx;
	font-weight: 700;
	box-shadow: 0 8rpx 20rpx rgba(106, 90, 238, 0.28);
}

.ellipsis {
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}
</style>