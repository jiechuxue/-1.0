<template>
	<!-- 内嵌地图：直接铺在表单里就能看能拖，不用先点按钮再进面板 -->
	<view class="mi-wrap">
		<!-- #ifdef H5 -->
		<!-- 高德 JS API 渲染的容器，交互（拖动/缩放）由 AMap 自己管 -->
		<view ref="mapBox" class="mi-map"></view>
		<!-- #endif -->

		<!-- #ifndef H5 -->
		<!--
			非 H5 用 uni 原生地图。拖动本身不影响取点，所以点一下地图就调起系统选点界面，
			拿回来的省市区是系统给的，比只拿一个坐标有意义。
		-->
		<map
			class="mi-map"
			:latitude="marker.latitude"
			:longitude="marker.longitude"
			:scale="16"
			:markers="markerList"
			show-location
			@tap="chooseNative"
		/>
		<!-- #endif -->

		<!-- 状态条：告诉用户现在能不能用、拖了会不会自动识别 -->
		<view class="mi-bar">
			<text class="mi-bar-txt">{{ statusText }}</text>
		</view>

		<!-- 右下角：一键定位到当前位置并自动回填省市区（对齐设计稿的「调整位置」胶囊） -->
		<view class="mi-locate" :class="{ 'is-busy': locating }" @click="locateMe">
			<text class="mi-locate-txt">{{ locating ? '定位中…' : '调整位置' }}</text>
		</view>
	</view>
</template>

<script>
/**
 * 内嵌地图选点。
 *
 * 各端拿位置的方式不一样，这里做了区分：
 *   · H5      → 高德 JS API 直接渲染，**拖动停下就自动逆地理编码**，省市区实时回填，不需要确认按钮
 *   · 非 H5   → uni 原生 <map> 只负责展示；点地图调起系统选点（uni.chooseLocation）拿完整地址
 *
 * 对外只有一个事件：
 *   change → { name, formattedAddress, province, city, district, detail, latitude, longitude }
 */
import { loadAMap, reverseGeocode, geocode, DEFAULT_CENTER } from '@/common/amap'
import { pickLocation, splitRegion, normalizePicked } from '@/common/location'

/**
 * 定位点图标（红色水滴针，对齐 UI 设计稿的地图定位钉）。
 * 用 data URI 内联，不引图片资源 —— 高德 AMap.Marker 的 icon 接受任意 URL，data URI 直接可用。
 */
const PIN_ICON =
	'data:image/svg+xml;charset=utf-8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="34" height="46" viewBox="0 0 34 46">' +
			'<path d="M17 1C8.2 1 1 8.2 1 17c0 11.6 16 28 16 28s16-16.4 16-28C33 8.2 25.8 1 17 1z" fill="#ef4444"/>' +
			'<circle cx="17" cy="17" r="6" fill="#ffffff"/></svg>'
	)

export default {
	name: 'MapInline',
	props: {
		/** 当前坐标 { latitude, longitude }，可为 null（新地址还没有选过点） */
		value: { type: Object, default: null },
		/** 是否禁止拖动（保存中等场景）；不影响，留个位 */
		disabled: { type: Boolean, default: false },
		/**
		 * 没有坐标时，是否自动定位到当前位置并回填。
		 * ⚠ 只在「新增地址」时开：编辑已有地址时若也自动定位，
		 *   用户原来填的省市区会被当前位置覆盖掉（保存下去就是错的地址）。
		 */
		autoLocate: { type: Boolean, default: false },
	},
	emits: ['change'],
	data() {
		return {
			/** H5：地图实例 */
			map: null,
			/** H5：SDK 是否就绪 / 是否正在识别 */
			ready: false,
			locating: false,
			/** 程序自己挪地图时置位，跳过随之而来的 moveend，避免和用户拖动打架 */
			silent: false,
			/** 初始化失败原因（无 WebGL / SDK 加载失败等），非空时状态条如实显示 */
			loadError: '',
			/** 临时提示（比如「已定位到当前位置」），几秒后自动让位给常规提示 */
			hint: '',
			/** 非 H5 的展示中心：没坐标时给个默认点，避免地图空白 */
			fallback: { latitude: DEFAULT_CENTER[1], longitude: DEFAULT_CENTER[0] },
		}
	},
	computed: {
		/** 地图展示用的中心点 */
		marker() {
			const v = this.value
			const lat = Number(v && v.latitude)
			const lng = Number(v && v.longitude)
			if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
				return { latitude: lat, longitude: lng }
			}
			return this.fallback
		},
		markerList() {
			// #ifndef H5
			if (!this.value) return []
			return [
				{
					id: 1,
					latitude: Number(this.value.latitude),
					longitude: Number(this.value.longitude),
					width: 28,
					height: 34,
				},
			]
			// #endif
			// #ifdef H5
			return []
			// #endif
		},
		statusText() {
			if (this.loadError) return this.loadError
			if (this.locating) return '正在识别位置…'
			if (this.hint) return this.hint
			// #ifdef H5
			if (!this.ready) return '地图加载中…'
			// 刻意写短：地图卡右上角还有一条「收起地图」，长文案两条会挤在一起
			return '拖动地图选点'
			// #endif
			// #ifndef H5
			return '点击地图选择收货位置'
			// #endif
		},
	},
	watch: {
		/** 外部坐标变了（比如选了别的地址）就把地图中心跟过去 */
		value(v) {
			// #ifdef H5
			if (!this.map || !v) return
			const lat = Number(v.latitude)
			const lng = Number(v.longitude)
			if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
			const c = this.map.getCenter()
			// 已经在附近就别动，免得和用户刚拖动的位置打架
			if (Math.abs(c.lng - lng) < 0.0002 && Math.abs(c.lat - lat) < 0.0002) return
			this.silent = true
			this.map.setCenter([lng, lat])
			// ⚠ 必须兜底释放：地图本来就在目标点附近时 setCenter 不产生位移、moveend 不触发，
			//   silent 会一直挂着，用户下一次拖动就会被白白吞掉一次识别。
			this.releaseSilent()
			// #endif
		},
	},
	mounted() {
		// #ifdef H5
		this.initH5()
		// #endif
	},
	beforeUnmount() {
		// #ifdef H5
		if (this.map) {
			// 先摘掉图钉再 destroy，否则 Marker 会跟着容器一起被清掉、偶尔报 remove 报错
			if (this.pinMarker) {
				this.map.remove(this.pinMarker)
				this.pinMarker = null
			}
			this.map.destroy()
			this.map = null
		}
		// #endif
	},
	methods: {
		// #ifdef H5
		async initH5() {
			// 等这一次渲染落盘再取容器，避免拿不到节点
			await this.$nextTick()
			const box = this.mapBoxEl()
			if (!box) {
				this.loadError = '地图容器未就绪'
				return
			}
			let AMap
			try {
				AMap = await loadAMap()
			} catch (e) {
				this.loadError = (e && e.message) || '地图加载失败'
				return
			}
			const start = this.marker
			// ⚠ 高德只接受真实的 <div> 容器：uni-app H5 里 <view> 渲染出来是 <uni-view>
			// 自定义元素，直接丢给 AMap 会抛「Map container div not exist」，地图一片空白。
			// 所以这里自己造一个 div 塞进占位元素里。
			const holder = document.createElement('div')
			holder.style.width = '100%'
			holder.style.height = '100%'
			box.appendChild(holder)
			try {
				this.map = new AMap.Map(holder, {
					zoom: 16,
					viewMode: '2D',
					center: [start.longitude, start.latitude],
				})
			} catch (e) {
				// 少数环境（无 WebGL / 被 CSP 拦）建不出来，别让页面卡在「加载中」
				console.error('[map-inline] AMap.Map 初始化失败:', e)
				this.loadError = '当前浏览器无法渲染地图，可点右上「搜索」选位置'
				return
			}
			// 不加 AMap 自带的缩放控件：移动端双指缩放更自然，右下角留给「定位」按钮
			// 定位点：H5 端不像小程序那样靠 <map :markers>，得自己 add 到地图上，
			// 否则地图上只有一个中心点、没有「我选的位置在这儿」的图钉。
			this.pinMarker = new AMap.Marker({
				position: [start.longitude, start.latitude],
				icon: PIN_ICON,
				offset: new AMap.Pixel(-9, -44), // 让图钉**尖端**对准坐标点，而不是钉头中心
				zIndex: 120,
				cursor: 'default',
			})
			this.map.add(this.pinMarker)
			this.ready = true			// 拖动/缩放停下就开始逆地理编码（这就是「不用点按钮」的关键）
			this.map.on('moveend', () => {
				if (this.silent) {
					this.silent = false
					return
				}
				const c = this.map.getCenter()
				this.resolve(c.lng, c.lat, AMap)
			})
			// 首次进来：
			//   · 已有坐标 → 地图已经以它为中心，**什么都不做**（绝不回填，免得覆盖用户已填的地址）
			//   · 没有坐标且是新增态 → 自动定位当前位置并回填，省用户一步
			if (!this.value && this.autoLocate) {
				this.locateOnce(AMap)
			}
		},
		/**
		 * 取地图容器 DOM。
		 * uni-app H5 下 ref 可能给到元素本身、也可能给到带 $el 的包装，两种都兜一下 ——
		 * 之前用 this.$el.querySelector 取不到节点，地图就永远停在「加载中」。
		 */
		mapBoxEl() {
			const r = this.$refs && this.$refs.mapBox
			const el = (r && (r.$el || r)) || null
			// 拿到的可能是自定义元素 uni-view，也可能需要往下找一层
			if (el && el.nodeType === 1 && el.classList && el.classList.contains('mi-map')) return el
			// ⚠ 找不到 .mi-map 时绝不能退回组件根节点（.mi-wrap）—— 把地图 div 塞进去，
			//   高德会铺满整块区域、盖住状态条和「调整位置」按钮。
			if (el && el.classList && el.classList.contains('mi-wrap')) {
				return (el.querySelector && el.querySelector('.mi-map')) || null
			}
			if (el && el.querySelector) return el.querySelector('.mi-map') || el
			return null
		},
		locateOnce(AMap) {
			if (typeof navigator !== 'object' || !navigator.geolocation) return
			this.locating = true
			navigator.geolocation.getCurrentPosition(
				(pos) => {
					this.locating = false
					this.map.setCenter([pos.coords.longitude, pos.coords.latitude])
					this.resolve(pos.coords.longitude, pos.coords.latitude, AMap)
				},
				() => {
					this.locating = false
				},
				{ timeout: 5000, maximumAge: 60000 }
			)
		},
		/** 坐标 → 结构化地址 → 抛给父页面 */
		async resolve(lng, lat, AMap) {
			this.locating = true
			// 图钉跟着选点走：拖动停下、点「定位」都会走到这里
			if (this.pinMarker) this.pinMarker.setPosition([lng, lat])
			// 连拖几下时逆地理的响应顺序不保证，只认最后一次，别让旧地址盖掉新位置
			const seq = (this._geoSeq = (this._geoSeq || 0) + 1)
			const r = await reverseGeocode(AMap || window.AMap, lng, lat)
			if (seq !== this._geoSeq) return
			this.locating = false
			if (!r) return
			this.$emit('change', { ...r, latitude: lat, longitude: lng })
		},
		// #endif

		/** 非 H5：点地图调系统选点（省市区由系统给，比只拿坐标有用） */
		async chooseNative() {			// #ifndef H5
			try {
				const loc = await pickLocation()
				if (!loc) return // 用户取消
				// 自绘选点页回 formattedAddress、系统选点页回 address，统一压平后再用
				const picked = normalizePicked(loc)
				if (!picked) return
				this.$emit('change', {
					name: loc.name,
					formattedAddress: loc.formattedAddress || loc.address,
					province: picked.province,
					city: picked.city,
					district: picked.district,
					detail: picked.detail || loc.name,
					latitude: picked.latitude,
					longitude: picked.longitude,
				})
			} catch (e) {
				uni.showToast({ title: (e && e.message) || '选点失败', icon: 'none' })
			}
			// #endif
		},

		/** 临时提示：几秒后自动退回常规提示 */
		showHint(text) {
			this.hint = text
			clearTimeout(this._hintTimer)
			this._hintTimer = setTimeout(() => {
				this.hint = ''
			}, 4000)
		},

		/**
		 * 「定位」按钮：定位到当前位置，并把省市区 / 详细地址自动回填（通过 change 事件给父页面）。
		 *   · H5    → 浏览器定位拿坐标，再逆地理编码拿到结构化地址，一并回填
		 *   · 非 H5 → 调系统选点（它打开时就落在当前位置），省市区由系统给
		 */
		async locateMe() {
			if (this.locating) return

			// #ifdef H5
			if (!this.map || !this.ready) {
				uni.showToast({ title: '地图还没加载好，稍后再试', icon: 'none' })
				return
			}
			if (typeof navigator !== 'object' || !navigator.geolocation) {
				uni.showToast({ title: '当前浏览器不支持定位', icon: 'none' })
				return
			}
			this.locating = true
			navigator.geolocation.getCurrentPosition(
				async (pos) => {
					const lng = pos.coords.longitude
					const lat = pos.coords.latitude
					// 我们就是想让这一步触发识别回填，所以不置 silent
					this.map.setCenter([lng, lat])
					this.map.setZoom(17)
					// 有些浏览器 setCenter 不触发 moveend，这里直接识别一次更稳
					await this.resolve(lng, lat)
					this.showHint('已定位到当前位置')
				},
				() => {
					this.locating = false
					uni.showToast({ title: '定位失败，请允许浏览器获取位置权限', icon: 'none' })
				},
				{ timeout: 8000, enableHighAccuracy: true }
			)
			// #endif

			// #ifndef H5
			// 小程序里 uni.getLocation 只能拿到坐标，拿不到省市区（逆地理编码要额外服务 key），
			// 所以走系统选点界面 —— 它打开时就已经定位在当前位置，用户确认后地址是完整的。
			this.chooseNative()
			// #endif
		},

		/**
		 * 按人工输入的地址把地图定位过去（父页面在「详细地址」输入框停手/失焦时调用）。
		 * ⚠ 只移动地图、放不提表单值 —— 地址是用户自己敲的，不能反过来被识别结果改写。
		 * 返回是否定位成功，父页面可以据此给提示。
		 */
		async locateByAddress(address) {
			// #ifdef H5
			const text = String(address || '').trim()
			if (!this.map || !this.ready || !text) return false
			const r = await geocode(window.AMap, text)
			if (!r) return false
			// 置 silent：这次挪地图不需要再逆地理编码回填，否则会把用户输入冲掉
			this.silent = true
			this.map.setCenter([r.longitude, r.latitude])
			this.map.setZoom(16)
			this.releaseSilent()
			this.showHint('已定位到：' + r.formattedAddress)
			return true
			// #endif
			// #ifndef H5
			return false
			// #endif
		},

		/**
		 * 搜索关键词 → 地图直接跳过去（对齐 UI 设计稿的「搜索地址，更快填写」）。
		 *
		 * 走两道兜底，因为两类输入都得认：
		 *   ① POI 搜索（AMap.PlaceSearch）—— 认「深圳大学」「创维大厦」这类**名字**，
		 *      这是正向地理编码最容易翻车的场景；
		 *   ② 正向地理编码（geocode）—— 认「广东省深圳市南山区科技园南路88号」这类**完整门牌地址**。
		 *
		 * ⚠ 本方法只负责「把地图挪过去 + 返回结构化结果」，**填不填表单由父页面决定**：
		 *   同一个组件同时被「详细地址输入」（不能回填，会冲掉用户敲的字）和「搜索框」（要回填）复用，
		 *   回填策略不一样，不能写死在这里。
		 *
		 * 成功返回 { province, city, district, detail, formattedAddress, name, latitude, longitude }，
		 * 搜不到返回 null（父页面据此给「没找到」提示）。
		 */
		async searchByKeyword(keyword) {
			// #ifdef H5
			const text = String(keyword || '').trim()
			if (text.length < 2) return null
			// 地图可能是「收起后再展开」刚重建的，等它就绪再搜
			const ok = await this.waitReady()
			if (!ok) return null
			const AMap = window.AMap
			let lng = null
			let lat = null
			let hitName = ''
			/**
			 * 按关键词形态分流，两类输入各走对的那条路：
			 *   · 「广东省深圳市南山区科技园南路88号创维大厦501室」这类**完整门牌地址**（带省/市/区后缀且够长）
			 *     → 正向地理编码。拿它去搜 POI 会把整串当名字，返回一个泛化结果（实测偏到隔壁路口）。
			 *   · 「深圳大学」「创维大厦」这类**名字** → POI 搜索。正向地理编码对纯名字最不擅长。
			 * 另一条路留作兜底，首选搜不到就换过去。
			 */
			const asAddress = text.length >= 8 && /[省市区县旗]/.test(text)
			const ways = asAddress ? ['addr', 'poi'] : ['poi', 'addr']
			for (let i = 0; i < ways.length && !Number.isFinite(lng); i++) {
				if (ways[i] === 'poi') {
					const poi = await this.searchPoi(AMap, text)
					if (poi) {
						lng = poi.longitude
						lat = poi.latitude
						hitName = poi.name || ''
					}
				} else {
					const g = await geocode(AMap, text)
					if (g) {
						lng = g.longitude
						lat = g.latitude
					}
				}
			}
			if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null

			this.locating = true
			// silent：跳过 moveend 触发的自动识别，下面自己识别一次拿结构化地址
			// （不然「识别出的地址」和「搜索结果」会打架，而且白跑两次请求）
			this.silent = true
			this.map.setCenter([lng, lat])
			this.map.setZoom(17)
			if (this.pinMarker) this.pinMarker.setPosition([lng, lat])
			this.releaseSilent()
			const r = await reverseGeocode(AMap, lng, lat)
			this.locating = false

			// 逆地理编码失败也不能算「搜不到」—— 坐标已经拿到了，地图该跳还是要跳
			if (!r) {
				this.showHint('已定位到：' + (hitName || text))
				return {
					name: hitName || text,
					formattedAddress: hitName || text,
					province: '',
					city: '',
					district: '',
					detail: '',
					latitude: lat,
					longitude: lng,
				}
			}
			// POI 名比逆地理编码给的门牌更贴近用户搜的东西，优先用它当展示名
			const result = { ...r, latitude: lat, longitude: lng }
			if (hitName) result.name = hitName
			this.showHint('已定位到：' + (result.formattedAddress || hitName || text))
			return result
			// #endif
			// #ifndef H5
			return null
			// #endif
		},

		/**
		 * POI 关键词搜索（内部用）：命中返回第一个结果，搜不到 / 超时 resolve(null)。
		 * 之所以要超时兜底：高德回调偶发不触发，不兜住的话搜索框会一直卡在「搜索中」。
		 */
		searchPoi(AMap, keyword) {
			return new Promise((resolve) => {
				if (!AMap || !AMap.PlaceSearch) return resolve(null)
				let ps
				try {
					ps = new AMap.PlaceSearch({ pageSize: 1, city: '全国', citylimit: false })
				} catch (e) {
					return resolve(null)
				}
				let done = false
				const fin = (v) => {
					if (done) return
					done = true
					resolve(v)
				}
				setTimeout(() => fin(null), 8000)
				try {
					ps.search(keyword, (status, result) => {
						const list = result && result.poiList && result.poiList.pois
						if (status !== 'complete' || !list || !list.length) return fin(null)
						const p = list[0]
						if (!p || !p.location) return fin(null)
						fin({ longitude: p.location.lng, latitude: p.location.lat, name: p.name || '' })
					})
				} catch (e) {
					fin(null)
				}
			})
		},

		/**
		 * 等地图就绪（弹层刚打开、或地图「收起 → 展开」重建时，this.map 还没建好）。
		 * 就绪返回 true，超时返回 false —— 调用方据此决定是不是放弃这次操作。
		 */
		waitReady(timeout = 4000) {
			// #ifdef H5
			if (this.map && this.ready) return Promise.resolve(true)
			return new Promise((resolve) => {
				const t0 = Date.now()
				const tick = () => {
					if (this.map && this.ready) return resolve(true)
					if (Date.now() - t0 > timeout) return resolve(false)
					setTimeout(tick, 100)
				}
				tick()
			})
			// #endif
			// #ifndef H5
			return Promise.resolve(true)
			// #endif
		},

		/**
		 * silent 兜底释放。
		 * silent 是靠 moveend 消费掉的，但「地图本来就在目标点附近」时 setCenter 不产生位移、
		 * moveend 不触发，silent 会一直挂着 —— 下一次用户手动拖动就会被白白吞掉一次识别。
		 */
		releaseSilent() {
			clearTimeout(this._silentTimer)
			this._silentTimer = setTimeout(() => {
				this.silent = false
			}, 800)
		},
	},
}
</script>

<style lang="scss" scoped>
.mi-wrap {
	position: relative;
	width: 100%;
	height: 100%;
}

.mi-map {
	width: 100%;
	height: 100%;
}

/* 状态条：放左上角小胶囊 —— 底部左边是高德水印、右边是缩放控件，压在那儿会打架 */
.mi-bar {
	position: absolute;
	left: 16rpx;
	top: 16rpx;
	max-width: 60%;
	padding: 8rpx 18rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.92);
	box-shadow: 0 4rpx 12rpx rgba(31, 49, 104, 0.14);
}

.mi-bar-txt {
	font-size: 20rpx;
	color: var(--text-2);
}

/* 右下角「调整位置」：白底胶囊 + 品牌蓝字（对齐设计稿） */
.mi-locate {
	position: absolute;
	right: 16rpx;
	bottom: 16rpx;
	padding: 12rpx 26rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.95);
	box-shadow: 0 4rpx 14rpx rgba(31, 49, 104, 0.2);
}

.mi-locate.is-busy {
	opacity: 0.7;
}

.mi-locate-txt {
	font-size: 22rpx;
	font-weight: 700;
	color: var(--brand-1);
}
</style>
