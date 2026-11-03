<template>
	<view class="mp-page">
		<!-- ===== 顶部：关闭 + 搜索（普通流式布局，不压在原生地图上） ===== -->
		<view class="mp-top">
			<view class="mp-close" @click="cancel">✕</view>
			<view class="mp-search">
				<text class="mp-search-ico">🔍</text>
				<input
					class="mp-search-input"
					:value="keyword"
					placeholder="搜索小区、大厦、地标"
					placeholder-class="mp-ph"
					confirm-type="search"
					@input="onKeyword"
					@confirm="searchNow"
				/>
				<text v-if="keyword" class="mp-search-clear" @click="clearKeyword">✕</text>
			</view>
		</view>

		<!-- ===== 地图区 =====
		     ⚠ APP 端的 <map> 是**原生组件**，普通 view 压在它上面不保证显示，
		        所以这里一律不用绝对定位覆盖：图钉用 cover-view（它专为覆盖原生组件而生），
		        搜索结果、地址卡都放在正常文档流里，各占一块，互不遮挡。 -->
		<view class="mp-map-wrap">
			<map
				id="mp-native-map"
				class="mp-map"
				:latitude="center.latitude"
				:longitude="center.longitude"
				:scale="16"
				:markers="markers"
				show-location
				@regionchange="onRegionChange"
			/>
			<!-- 中心准星：拖到哪儿，这儿就是收货点 -->
			<cover-view class="mp-pin"></cover-view>
		</view>

		<!-- ===== 搜索结果（有输入时占位在地图下方） ===== -->
		<view v-if="showResults" class="mp-results">
			<scroll-view class="mp-results-scroll" scroll-y>
				<view v-if="searching" class="mp-result-tip">搜索中…</view>
				<view v-else-if="!pois.length" class="mp-result-tip">{{ searchError || '没有找到相关地点，换个关键词试试' }}</view>
				<view v-for="p in pois" :key="p.id" class="mp-result" @click="pickPoi(p)">
					<view class="mp-result-main">
						<text class="mp-result-name">{{ p.name }}</text>
						<text class="mp-result-addr">{{ p.address }}</text>
					</view>
					<text class="mp-result-go">选这里</text>
				</view>
			</scroll-view>
		</view>

		<!-- ===== 底部：当前中心点地址 + 确认 ===== -->
		<view class="mp-bottom">
			<view class="mp-addr-row">
				<text class="mp-addr-ico">📍</text>
				<view class="mp-addr-main">
					<text class="mp-addr-title">{{ addrTitle }}</text>
					<text v-if="addrSub" class="mp-addr-sub">{{ addrSub }}</text>
				</view>
				<view class="mp-relocate" :class="{ 'is-busy': locating }" @click="locateMe">
					<text class="mp-relocate-txt">{{ locating ? '定位中' : '重新定位' }}</text>
				</view>
			</view>
			<!-- 逆地理失败摊出来：用户至少知道系统卡在哪（key/配额/网络），而不是对着空地址猜 -->
			<text v-if="geoError" class="mp-alt mp-geo-err" @click="useSystemPicker">地址识别失败（{{ geoError }}）——改用系统地图 ›</text>
			<view class="mp-btn" @click="confirm">
				<text class="mp-btn-txt">使用该位置</text>
			</view>
			<!-- 没配 Web 服务 key 时地址填不出来，给一条能走得通的路，别让人卡在这儿 -->
			<text v-if="!hasKey" class="mp-alt" @click="useSystemPicker">改用系统地图选点（可搜地址）›</text>
			<text class="mp-foot-tip">{{ footerTip }}</text>
		</view>
	</view>
</template>

<script>
/**
 * 全屏地图选点（APP / 小程序）。
 *
 * ⚠ 为什么不用网页版地图（高德 JS API）：
 *   这个页面在部分打包环境里跑在**没有 DOM** 的渲染层（实测 document 为 undefined），
 *   AMap.Map 需要真实 <div> 容器，在那里根本起不来。
 *   所以统一改用 uni 的原生 <map>：只负责显示与给坐标，各端行为一致，
 *   不依赖 DOM、不依赖 script 注入。
 *
 * 地址从哪来：
 *   <map> 只会给坐标，坐标 → 地址必须另调高德「Web 服务」接口（common/amap-rest.js）。
 *   ⚠ 那个 key 必须是「Web服务」类型，现有的 093fc2… 是 Android/JS 类型，用不了。
 *   没配 key 时页面照常能拖能选，只是地址栏提示手填 —— 不假装成功。
 *
 * 回传：走 common/location.js 的 Promise 桥（resolvePick / cancelPick / abortPick）。
 */
import { regeo, searchPlace, hasGeoKey, geoFail } from '@/common/amap-rest'
import { resolvePick, cancelPick, abortPick } from '@/common/location'
import { fixMojibake } from '@/common/geo'

/** 默认中心：深圳市民中心（与项目其它地图一致） */
const DEFAULT_CENTER = { latitude: 22.5431, longitude: 114.0579 }

export default {
	data() {
		return {
			center: { ...DEFAULT_CENTER },
			/** 不用 markers 画图钉（图标要本地图片资源），改用 cover-view 准星 */
			markers: [],
			locating: false,
			resolving: false,
			/** 用户是否真的选过一次（定位成功 / 拖动过 / 搜过）—— 决定「使用该位置」能不能点 */
			touched: false,
			/** 程序自己挪地图时置位，跳过随之而来的 regionchange */
			silent: false,
			keyword: '',
			pois: [],
			searching: false,
			searchError: '',
			/** 当前中心点解析出来的地址 */
			current: {},
			/** 逆地理失败时的真实原因（infocode + info），识别不出地址就摊在屏幕上，别让用户对着空白猜 */
			geoError: '',
			hasKey: hasGeoKey(),
		}
	},
	computed: {
		showResults() {
			return !!this.keyword && (this.searching || this.pois.length > 0 || !!this.searchError)
		},
		addrTitle() {
			if (this.resolving && !this.current.formattedAddress) return '正在识别地址…'
			return this.current.name || this.current.formattedAddress || '拖动地图选择位置'
		},
		addrSub() {
			const c = this.current
			if (c.formattedAddress && c.formattedAddress !== c.name) return c.formattedAddress
			if (c.detail && c.detail !== c.name) return c.detail
			return ''
		},
		/** 没配 key 时说清后果，别让人以为地址「马上会出来」 */
		footerTip() {
			if (!this.hasKey) {
				return '未配置地址服务 key：只有「重新定位」能识别地址，拖动地图不会更新'
			}
			if (this.resolving) return '正在识别当前位置的地址…'
			return '拖动地图，对准的位置就是收货点'
		},
	},
	onReady() {
		this.mapCtx = uni.createMapContext('mp-native-map', this)
		// 进来先定位一次：用户选收货地址，八成就是当前位置
		this.locateMe()
	},
	onUnload() {
		// 返回键关页时调用方的 Promise 必须有着落，否则会一直挂在 await 上
		abortPick()
	},
	methods: {
		/** 点「重新定位」/ 首屏自动定位 */
		locateMe() {
			if (this.locating) return
			this.locating = true
			uni.getLocation({
				type: 'gcj02',
				// geocode: true —— 让系统顺带返回当前位置的省市区街道。
				// 没配「Web 服务」key 时这就是唯一能自动识别地址的路子（只对当前位置有效）
				geocode: true,
				success: (res) => {
					this.locating = false
					this.touched = true
					this.moveTo(Number(res.longitude), Number(res.latitude))
					// 系统自带的地址先填上；随后逆地理如果成功，会覆盖成更完整的版本
					// （逆地理失败时它就是唯一来源，所以不设「必须有 key」的门槛）
					if (res && res.address) this.applySystemAddress(res)
				},
				fail: () => {
					this.locating = false
					// 没授权就按当前中心解析一次，至少让用户看到这里的地址
					this.resolveCenter(this.center.longitude, this.center.latitude)
				},
			})
		},
		/**
		 * 用系统定位返回的地址兜底（无需任何地图 key）。
		 * 仅在「当前位置」场景成立 —— 拖动地图拿不到，所以不能替代逆地理。
		 */
		applySystemAddress(res) {
			const a = res.address || {}
			// 调试：看原生 geocode 到底返回了什么形状（res / address 各字段的类型），跑一次贴回即可
			try {
				const shape = {}
				shape['res.name'] = { t: typeof res.name, v: res.name }
				shape['res.address.type'] = Array.isArray(a) ? 'array' : typeof a
				for (const k of ['province', 'city', 'district', 'street', 'streetNum', 'poiName', 'township']) {
					const v = a[k]
					shape['address.' + k] = { t: Array.isArray(v) ? 'array' : typeof v, v }
				}
				console.warn('[map] geocode 返回结构:', JSON.stringify(shape, null, 0))
			} catch (e) {}
			// ⚠ 原生 geocode 在部分 Android 基座上返回的地址是按拉丁解码的乱码
			//（"é«ç¦" 那种），统一入口处还原成中文，别再让乱码一路带进表单。
			const pick = (v) => {
				const s = Array.isArray(v) ? v.join('') : v && typeof v === 'object' ? '' : v || ''
				return fixMojibake(String(s || '').trim())
			}
			const province = pick(a.province)
			const city = pick(a.city) || province
			const district = pick(a.district)
			// ⚠ uni.getLocation 的 address 里门牌字段叫 streetNum（不是 streetNumber），
			//   写错名字的结果就是门牌号永远为空 —— 详细地址只剩「某某路」。
			const street = `${pick(a.street)}${pick(a.streetNum)}`.trim()
			const detail = street || pick(a.township) || ''
			// res.name 在 App 端并不存在（那是 chooseLocation 的字段），POI 名在 address.poiName
			const name = fixMojibake(res.name) || pick(a.poiName) || detail || `${province}${city}${district}`
			this.current = {
				name,
				formattedAddress: `${province}${city}${district}${detail}`,
				province,
				city,
				district,
				detail,
				longitude: Number(res.longitude),
				latitude: Number(res.latitude),
			}
		},
		/** 程序挪地图：改 center 会触发 regionchange，置 silent 跳过它。
		 *  opts.resolve=false 时不回写地址 —— 搜索选点自带结构化地址，别让逆地理再盖一遍 */
		moveTo(lng, lat, opts) {
			if (!Number.isFinite(lng) || !Number.isFinite(lat)) return
			this.center = { latitude: lat, longitude: lng }
			this.silent = true
			// 兜底复位：坐标没变化时不会触发 regionchange，silent 会一直挂住，
			// 那样用户下一次手动拖动就会被误吞。
			// ⚠ 必须清掉上一个定时器，否则连续两次程序挪图后，旧定时器会提前把 silent 放下，
			//   第二次挪图产生的 regionchange 就漏进来了。
			clearTimeout(this._silentTimer)
			this._silentTimer = setTimeout(() => {
				this.silent = false
			}, 600)
			if (!opts || opts.resolve !== false) this.resolveCenter(lng, lat)
		},
		/** 用户拖动地图结束 */
		onRegionChange(e) {
			const d = (e && e.detail) || {}
			// 各端事件结构不一致：有的只给 type，有的顺带 centerLocation
			if (d.type && d.type !== 'end') return
			// silent 只挡「程序自己挪图」的回声。用户真手拖时（causedBy=drag）照常识别 ——
			// 否则程序刚定位完的 600ms 内用户拖动一次，那一下会被静默吞掉，地址停在上一处。
			if (this.silent && d.causedBy !== 'drag') return
			this.touched = true
			// 优先用事件里带的中心点，省一次异步查询。
			// ⚠ 结构各端不一：小程序把坐标塞在 detail.detail.centerLocation，App/H5 可能直接给 centerLocation
			const c =
				d.centerLocation ||
				d.center ||
				(d.detail && (d.detail.centerLocation || d.detail.center)) ||
				null
			if (c) {
				const lng = Number(c.longitude !== undefined ? c.longitude : c.lng)
				const lat = Number(c.latitude !== undefined ? c.latitude : c.lat)
				if (Number.isFinite(lng) && Number.isFinite(lat)) {
					this.resolveCenter(lng, lat)
					return
				}
			}
			this.syncCenter()
		},
		/** 地图上下文拿中心点（事件里没带坐标时的兜底） */
		syncCenter() {
			if (!this.mapCtx) return
			this.mapCtx.getCenterLocation({
				success: (res) => {
					this.resolveCenter(Number(res.longitude), Number(res.latitude))
				},
				fail: (err) => {
					console.warn('[map] getCenterLocation 失败', (err && err.errMsg) || '')
				},
			})
		},
		/** 坐标 → 地址 */
		async resolveCenter(lng, lat) {
			if (!Number.isFinite(lng) || !Number.isFinite(lat)) return
			// ⚠ 拖动一次可能连发多个逆地理请求，响应回来的顺序不保证。
			//   不做序号校验的话，先发的慢响应会盖掉后发的 —— 地图停在 B 点、地址却是 A 点的。
			const seq = (this._geoSeq = (this._geoSeq || 0) + 1)
			this.resolving = true
			const r = await regeo(lng, lat)
			if (seq !== this._geoSeq) return // 已经有更新的请求，这次结果作废
			this.resolving = false
			if (!r) {
				// 逆地理不可用也要能用：坐标记住，地址留空，让用户手填（但把真实原因摊出来）
				const f = geoFail()
				if (f && f.info) {
					// 把实际发出去的 key 一起打出来：对照到底是新 key 还是旧 bundle 的旧 key
					console.warn('[map] 逆地理失败：', JSON.stringify(f))
					this.geoError = `${f.info}（${f.infocode}）`
				} else {
					this.geoError = ''
				}
				this.current = { ...this.current, latitude: lat, longitude: lng }
				return
			}
			this.geoError = ''
			this.current = r
		},
		onKeyword(e) {
			this.keyword = (e && e.detail && e.detail.value) || ''
			clearTimeout(this._searchTimer)
			if (!this.keyword.trim()) {
				this.pois = []
				this.searchError = ''
				this.searching = false
				return
			}
			// 输入即搜，但别每敲一个字就打一次接口
			this._searchTimer = setTimeout(() => this.searchNow(), 350)
		},
		clearKeyword() {
			this.keyword = ''
			this.pois = []
			this.searchError = ''
			this.searching = false
		},
		async searchNow() {
			const kw = String(this.keyword || '').trim()
			if (!kw) return
			if (!this.hasKey) {
				this.searching = false
				this.pois = []
				this.searchError = '未配置高德「Web 服务」key，暂时无法搜索，可直接拖动地图选点'
				return
			}
			this.searching = true
			this.searchError = ''
			// 同上：连打几次搜索时，只认最后一次的结果，别让慢响应用旧关键词的结果盖掉新的
			const seq = (this._searchSeq = (this._searchSeq || 0) + 1)
			const list = await searchPlace(kw, this.center)
			if (seq !== this._searchSeq) return
			this.searching = false
			this.pois = list
			if (!list.length) this.searchError = '没有找到相关地点，换个关键词试试'
		},
		pickPoi(p) {
			// ⚠ 顺序很重要：先让在途的逆地理作废（否则它晚一步回来，会把下面这组更准的 POI 字段覆盖掉），
			//   再挪图且不触发逆地理。以前这里注释写的是「随后会被它覆盖」，实际是反的 —— 被覆盖的是 POI。
			this._geoSeq = (this._geoSeq || 0) + 1
			this.moveTo(Number(p.longitude), Number(p.latitude), { resolve: false })
			this.touched = true
			// POI 自带结构化地址，比逆地理更准，直接用
			this.current = {
				name: p.name,
				formattedAddress: p.address,
				province: p.province,
				city: p.city,
				district: p.district,
				detail: p.detail || p.name,
				longitude: Number(p.longitude),
				latitude: Number(p.latitude),
			}
			this.clearKeyword()
		},
		/**
		 * 读地图当前真实中心。
		 * ⚠ App（app-vue）上 @regionchange 不一定回调 —— 只靠事件里的坐标，用户拖完地图
		 *   会拿到「拖动前」那个点。所以确认时一律以地图上下文返回的中心为准。
		 */
		readCenter() {
			return new Promise((resolve) => {
				if (!this.mapCtx) return resolve(null)
				this.mapCtx.getCenterLocation({
					success: (res) => {
						const lng = Number(res.longitude)
						const lat = Number(res.latitude)
						if (Number.isFinite(lng) && Number.isFinite(lat)) resolve({ longitude: lng, latitude: lat })
						else resolve(null)
					},
					fail: () => resolve(null),
				})
			})
		},
		async confirm() {
			if (this._confirming) return
			this._confirming = true
			try {
				// 以地图真实中心为准：事件没回调也不会拿错点
				const center = await this.readCenter()
				const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.0001 // ≈11 米
				const moved =
					center && (!near(center.latitude, DEFAULT_CENTER.latitude) || !near(center.longitude, DEFAULT_CENTER.longitude))
				// 既没定位成功、也没把地图挪离默认点 → 用户其实没选，别给一个自己没选过的地址
				if (!this.touched && !moved) {
					uni.showToast({ title: '请先拖动地图或点「重新定位」', icon: 'none' })
					return
				}

				let cur = this.current || {}
				let lng = center ? center.longitude : Number(cur.longitude || this.center.longitude)
				let lat = center ? center.latitude : Number(cur.latitude || this.center.latitude)
				if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
					uni.showToast({ title: '没有取到坐标，请重新定位', icon: 'none' })
					return
				}

				// 中心点动过（且和已识别的那处不一致）就重新识别，避免「旧地址配新坐标」
				if (!near(lng, cur.longitude) || !near(lat, cur.latitude)) {
					uni.showLoading({ title: '识别地址…', mask: true })
					const r = await regeo(lng, lat)
					uni.hideLoading()
					if (r) {
						cur = r
					} else {
						// 识别不出来就只给坐标，并清掉上一处的地址，不拿旧地址糊弄
						cur = { name: '', formattedAddress: '', province: '', city: '', district: '', detail: '' }
					}
				}

				// 没识别出地址时明确说一句，别让用户回到表单才发现省市区是空的
				if (!cur.formattedAddress && !cur.province) {
					uni.showToast({ title: '已填入坐标，地址请手动补全', icon: 'none', duration: 2200 })
				}
				resolvePick({
					name: toText(cur.name),
					formattedAddress: toText(cur.formattedAddress),
					province: toText(cur.province),
					city: toText(cur.city),
					district: toText(cur.district),
					detail: toText(cur.detail),
					latitude: lat,
					longitude: lng,
				})
			} finally {
				this._confirming = false
			}
		},
		cancel() {
			cancelPick()
		},
		/**
		 * 兜底：没配 Web 服务 key（拿不到地址）时，改用系统内置选点页。
		 * 它样式朴素、搜索还经常静默失败 —— 所以只作为退路，不作为主路径。
		 */
		useSystemPicker() {
			uni.chooseLocation({
				success: (res) => {
					// 系统选点可能返回对象字段，统一压成可读文本，杜绝 "[object Object]"
					const name = toText(res.name)
					const address = toText(res.address)
					const region = splitSimple(address)
					resolvePick({
						name: name,
						formattedAddress: address,
						province: region.province,
						city: region.city,
						district: region.district,
						detail: region.detail || name,
						latitude: res.latitude,
						longitude: res.longitude,
					})
				},
				// 用户在系统地图里点了返回 = 他不想用这条路，不该把当前这页也一起关掉
				fail: (err) => {
					const msg = String((err && (err.errMsg || err.message)) || '')
					if (/cancel/i.test(msg)) return
					cancelPick()
				},
			})
		},
	},
}

/** 把任意值压成「安全的展示文本」：null/undefined→''，数组→join，对象→JSON（不丢内容），其余→String。
 * 防止某个字段是对象时，界面出现 "fffe object Object" 之类的假内容。 */
const toText = (v) => {
	if (v === null || v === undefined) return ''
	if (typeof v === 'string') return v
	if (Array.isArray(v)) return v.map(toText).join('')
	if (typeof v === 'object') {
		try {
			return JSON.stringify(v)
		} catch (e) {
			return ''
		}
	}
	return String(v)
}

/** 仅兜底路径用：把系统返回的整串地址拆成省 / 市 / 区 / 详细 */
function splitSimple(address) {
	const text = String(address || '')
	const m = text.match(/^(.+?(?:省|自治区|特别行政区)|北京市|上海市|天津市|重庆市)?(.+?(?:市|自治州|地区|盟))?(.+?(?:区|县|旗|市))?/)
	if (!m) return { province: '', city: '', district: '', detail: text }
	return {
		province: m[1] || '',
		city: m[2] || m[1] || '',
		district: m[3] || '',
		detail: text.slice(m[0].length),
	}
}
</script>

<style lang="scss" scoped>
/* 整页纵向三段式：顶栏 / 地图（吃掉剩余高度）/ 底部卡片。
   全部走正常文档流 —— 原生地图不支持被普通 view 覆盖。 */
.mp-page {
	position: fixed;
	left: 0;
	right: 0;
	top: 0;
	bottom: 0;
	display: flex;
	flex-direction: column;
	background: var(--bg-page);
	overflow: hidden;
}

/* ===== 顶部搜索 ===== */
.mp-top {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: calc(20rpx + var(--nav-top)) 24rpx 20rpx;
	flex: none;
}

.mp-close {
	width: 68rpx;
	height: 68rpx;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 6rpx 18rpx rgba(15, 23, 42, 0.1);
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 30rpx;
	color: #475569;
	flex: none;
}

.mp-search {
	flex: 1;
	min-width: 0;
	height: 76rpx;
	border-radius: 38rpx;
	background: #fff;
	box-shadow: 0 6rpx 18rpx rgba(15, 23, 42, 0.1);
	display: flex;
	align-items: center;
	padding: 0 26rpx;
	gap: 12rpx;
}

.mp-search-ico {
	font-size: 26rpx;
}

.mp-search-input {
	flex: 1;
	min-width: 0;
	height: 100%;
	font-size: 28rpx;
	color: var(--text-1);
}

.mp-ph {
	color: #b6bccd;
	font-size: 28rpx;
}

.mp-search-clear {
	font-size: 24rpx;
	color: #b6bccd;
	padding: 6rpx;
}

/* ===== 地图 ===== */
.mp-map-wrap {
	position: relative;
	flex: 1;
	/* ⚠ 不能写 min-height:0：底部地址卡很长时（地址串两行），地图会被压到 0 高度，
	   App 端原生地图一旦量到 0 就不会再重新布局，表现为「地图没了」。留个下限。 */
	min-height: 360rpx;
	margin: 0 24rpx;
	border-radius: 24rpx;
	overflow: hidden;
	background: #dfe6f2;
	/* #ifdef APP-PLUS */
	/* ⚠ App 端 <map> 是原生层，圆角/overflow 裁不到它 —— 留着只会让卡片看起来「圆角是假的」，
	   干脆一起改成直角，和真机上的实际渲染对齐。 */
	border-radius: 0;
	/* #endif */
}

.mp-map {
	width: 100%;
	height: 100%;
}

/* 中心准星：cover-view 才能盖在原生地图上 */
.mp-pin {
	position: absolute;
	left: 50%;
	top: 50%;
	width: 26rpx;
	height: 26rpx;
	margin-left: -13rpx;
	margin-top: -13rpx;
	border-radius: 50%;
	background-color: #ef4444;
	border: 6rpx solid #ffffff;
	box-shadow: 0 2rpx 10rpx rgba(15, 23, 42, 0.35);
}

/* ===== 搜索结果（地图下方，正常流式） ===== */
.mp-results {
	flex: none;
	max-height: 40vh;
	margin: 16rpx 24rpx 0;
	background: #fff;
	border-radius: 20rpx;
	box-shadow: var(--shadow-card);
	overflow: hidden;
}

.mp-results-scroll {
	max-height: 40vh;
}

.mp-result-tip {
	padding: 32rpx 24rpx;
	font-size: 26rpx;
	color: var(--text-3);
	text-align: center;
}

.mp-result {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 22rpx 24rpx;
	border-bottom: 1rpx solid var(--border);
}

.mp-result:last-child {
	border-bottom: none;
}

.mp-result-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.mp-result-name {
	display: block;
	width: 100%;
	font-size: 28rpx;
	font-weight: 600;
	color: var(--text-1);
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.mp-result-addr {
	display: block;
	width: 100%;
	font-size: 22rpx;
	color: var(--text-3);
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.mp-result-go {
	font-size: 22rpx;
	color: #4a6ff5;
	flex: none;
}

/* ===== 底部卡片 ===== */
.mp-bottom {
	flex: none;
	margin: 20rpx 24rpx calc(24rpx + env(safe-area-inset-bottom));
	background: #fff;
	border-radius: 24rpx;
	box-shadow: 0 12rpx 36rpx rgba(15, 23, 42, 0.12);
	padding: 26rpx;
}

.mp-addr-row {
	display: flex;
	align-items: center;
	gap: 16rpx;
}

.mp-addr-ico {
	font-size: 30rpx;
	flex: none;
}

.mp-addr-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.mp-addr-title {
	display: block;
	width: 100%;
	font-size: 30rpx;
	font-weight: 600;
	color: var(--text-1);
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.mp-addr-sub {
	display: block;
	width: 100%;
	font-size: 22rpx;
	color: var(--text-3);
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.mp-relocate {
	height: 56rpx;
	padding: 0 20rpx;
	border-radius: 28rpx;
	background: #eef3ff;
	display: flex;
	align-items: center;
	flex: none;
}

.mp-relocate.is-busy {
	opacity: 0.6;
}

.mp-relocate-txt {
	font-size: 22rpx;
	color: #4a6ff5;
}

.mp-btn {
	margin-top: 22rpx;
	height: 92rpx;
	border-radius: 46rpx;
	background: linear-gradient(135deg, #4a6ff5, #7d5bee);
	box-shadow: 0 12rpx 28rpx rgba(74, 111, 245, 0.28);
	display: flex;
	align-items: center;
	justify-content: center;
}

.mp-btn-txt {
	font-size: 30rpx;
	font-weight: 600;
	color: #fff;
}

.mp-foot-tip {
	display: block;
	margin-top: 16rpx;
	text-align: center;
	font-size: 22rpx;
	color: var(--text-3);
}

.mp-alt {
	display: block;
	margin-top: 18rpx;
	text-align: center;
	font-size: 24rpx;
	color: #4a6ff5;
}

.mp-alt.mp-geo-err {
	color: #ef4444;
}
</style>
