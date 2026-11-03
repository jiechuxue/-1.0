<template>
	<view class="page">
		<!-- 顶栏 -->
		<view class="topbar">
			<view class="tb-btn" @click="goBack">‹</view>
			<!-- UI 图顶栏只有返回 + 居中标题：新增入口统一放底部大按钮 -->
			<text class="tb-title">收货地址</text>
		</view>

		<view class="body">
			<!-- 未登录 -->
			<view v-if="!loggedIn" class="empty app-card">
				<text class="empty-icon">🔒</text>
				<text class="empty-text">登录后管理收货地址</text>
				<view class="empty-btn" @click="goLogin">去登录</view>
			</view>

			<view v-else-if="loading" class="tip">加载中…</view>

			<!-- 空态 -->
			<view v-else-if="!list.length" class="empty app-card">
				<text class="empty-icon">📍</text>
				<text class="empty-text">还没有收货地址</text>
				<text class="empty-sub">添加后下单时可直接选用</text>
				<view class="empty-btn" @click="openAdd">新增地址</view>
			</view>

			<block v-else>
				<view
					v-for="a in list"
					:key="a.id"
					class="addr-card"
					:class="{ 'is-default': a.isDefault }"
					@click="setDefault(a)"
				>
					<view class="addr-top">
						<view class="addr-pin" :class="{ 'is-default': a.isDefault }">
							<view class="pin-shape"></view>
						</view>
						<view class="addr-main">
							<view class="addr-line1">
								<text class="addr-name">{{ a.name }}</text>
								<text class="addr-phone tnum">{{ maskPhone(a.phone) }}</text>
								<text v-if="a.isDefault" class="addr-tag">默认</text>
							</view>
							<text class="addr-detail">{{ addrFull(a) }}</text>
						</view>
					</view>

					<view class="addr-foot">
						<view class="addr-act" @click.stop="openEdit(a)">
							<text class="act-glyph">✎</text>
							<text class="act-text">编辑</text>
						</view>
						<view class="addr-act" @click.stop="remove(a)">
							<text class="act-glyph">⊗</text>
							<text class="act-text">删除</text>
						</view>
					</view>
				</view>

				<view class="addr-count">共 {{ list.length }} 个地址</view>
			</block>

			</view>

		<!-- 底部固定新增 -->
		<view v-if="loggedIn" class="addbar">
			<view class="addbar-btn" @click="openAdd">＋ 新增收货地址</view>
		</view>

		<!-- ===== 选择收货位置弹窗（仅 H5：浏览器没有原生选点能力） ===== -->
		<!-- #ifdef H5 -->
		<view v-if="mapVisible" class="map-mask" @click="closeMapPicker">
			<view class="map-sheet" @click.stop>
				<view class="map-sheet-head">
					<text class="map-sheet-title">选择收货位置</text>
					<text class="map-sheet-close" @click="closeMapPicker">✕</text>
				</view>

				<!-- 搜索框：停手 0.8 秒或回车就去搜，直接跳到目标位置 -->
				<view class="map-search">
					<view class="ms-box">
						<text class="ms-icon">🔍</text>
						<input
							class="ms-input"
							:value="searchKw"
							placeholder="搜索地址，更快填写"
							confirm-type="search"
							@input="onSearchInput"
							@confirm="doSearchNow"
						/>
						<text v-if="searchKw" class="ms-clear" @click="clearSearch">✕</text>
					</view>
					<view class="ms-paste" @click="smartPaste">
						<text class="ms-paste-icon">📋</text>
						<text class="ms-paste-txt">智能粘贴</text>
					</view>
				</view>

				<view class="map-sheet-body">
					<map-inline ref="mapInline" :value="pickCoord" :auto-locate="!editing" @change="onPickChange" />
				</view>

				<view class="map-sheet-region">
					<text class="map-sheet-region-txt ellipsis">{{ pickRegionText || '拖动地图选择位置' }}</text>
				</view>

				<view class="map-sheet-actions">
					<view class="map-btn is-ghost" @click="closeMapPicker">取消</view>
					<view class="map-btn is-primary" @click="confirmPick">使用该位置</view>
				</view>
			</view>
		</view>
		<!-- #endif -->

		<!-- ===== 新增 / 编辑弹层 ===== -->
		<view v-if="formVisible" class="sheet-mask" @click="formVisible = false">
			<view class="sheet" @click.stop>
				<view class="sheet-handle"></view>
				<view class="sheet-head">
					<view class="sheet-head-txt">
						<text class="sheet-title">{{ editing ? '编辑地址' : '新增地址' }}</text>
						<text class="sheet-sub">收货信息将用于订单配送</text>
					</view>
					<view class="sheet-close" @click="formVisible = false">✕</view>
				</view>

				<scroll-view scroll-y class="sheet-scroll">
					<view class="form">
						<!-- 收货位置：点一下在弹窗里选（地图不再内嵌在表单里，表单更紧凑） -->
						<view class="loc-pick" @click="openMapPicker">
							<view class="loc-pick-ico">📍</view>
							<view class="loc-pick-main">
								<text class="loc-pick-tip">收货位置</text>
								<!-- 只表达「有没有在地图上选过点」，省市区交给下面的「所在地区」显示，
								     否则两行展示同一串地区，看着像重复字段 -->
								<text class="loc-pick-val">{{ hasCoord ? '已在地图上选点，点此可重选' : '点击选择收货位置' }}</text>
							</view>
							<text class="loc-pick-arrow">›</text>
						</view>

						<!-- 所在地区。
						     ⚠ 不用 uni 的 mode="region"：H5 端 uni-h5 根本没打包地区数据，
						        弹层是**一片空白**（0 列 0 项），用户点开什么也选不了。
						     改成「本地省/市两列 + 区县输入框」：
						        省/市用 common/regions.js（各端一致），
						        区县从地图选点自动带出，也可以手填 —— 少数不设区的地级市本来就没有区。
						     默认地址开关刻意放在 picker 外面，点开关不会连带触发选择器。 -->
						<view class="region-wrap">
							<view class="field field-region">
								<text class="field-label"><text class="req">*</text> 所在地区</text>
								<view class="region-line">
									<picker
										class="region-picker"
										mode="multiSelector"
										:range="regionColumns"
										:value="regionIndexes"
										@columnchange="onRegionColumnChange"
										@change="onRegionPick"
									>
										<view class="picker-row">
											<text class="picker-val" :class="{ 'is-empty': !regionCityText }">
												{{ regionCityText || '请选择省 / 市' }}
											</text>
											<text class="picker-arrow">›</text>
										</view>
									</picker>
									<view class="region-sep"></view>
									<input
										class="region-district"
										:value="form.district"
										placeholder="区 / 县"
										placeholder-class="ph"
										maxlength="20"
										@input="onDistrictInput"
									/>
								</view>
							</view>
							<view class="region-default" @click="form.isDefault = !form.isDefault">
								<text class="region-default-txt">默认地址</text>
								<view class="switch sm" :class="{ 'is-on': form.isDefault }">
									<view class="switch-dot"></view>
								</view>
							</view>
						</view>

						<view class="field">
							<view class="field-head">
								<text class="field-label"><text class="req">*</text> 详细地址与门牌号</text>
								<!-- 从地址簿里挑一条复用详细地址（没有历史地址就不显示，避免点了没反应） -->
								<view v-if="list.length" class="import-btn" @click="importExisting">导入已有地址</view>
							</view>
							<textarea
								class="field-textarea"
								auto-height
								:value="form.detail"
								placeholder="街道、楼牌号等详细地址"
								@input="onDetailInput"
								@blur="locateByTyped"
								@confirm="locateByTyped"
							/>
						</view>

						<view class="field">
							<text class="field-label"><text class="req">*</text> 收货人名字</text>
							<input class="field-input" :value="form.name" placeholder="请输入姓名" @input="form.name = $event.detail.value" />
						</view>

						<view class="field">
							<text class="field-label"><text class="req">*</text> 手机号</text>
							<view class="phone-row">
								<text class="cc">+86</text>
								<input
									class="field-input tnum"
									type="number"
									maxlength="11"
									:value="form.phone"
									placeholder="请输入手机号"
									@input="form.phone = $event.detail.value"
								/>
							</view>
						</view>
					</view>
				</scroll-view>

				<view class="sheet-actions">
					<view class="sa-btn save-full" @click="save">
						{{ saving ? '保存中…' : '保存地址' }}
					</view>
					<view v-if="editing" class="sa-btn del" @click="remove(editing, true)">删除收货地址</view>
				</view>
			</view>
		</view>
	</view>
</template>

<script>
import { getAddressList, createAddress, updateAddress, deleteAddress } from '@/api/request'
import MapInline from '@/components/map-inline.vue'
import { pickLocation, splitRegion } from '@/common/location'
import { PROVINCE_OPTIONS, citiesOf } from '@/common/regions'

const EMPTY_FORM = {
	name: '',
	phone: '',
	province: '',
	city: '',
	district: '',
	detail: '',
	isDefault: false,
	/** 地图选点定位到的坐标；没选过点时为空，地图卡会显示占位而不是假装有定位 */
	latitude: null,
	longitude: null,
}

export default {
	components: {
		MapInline,
	},
	data() {
		return {
			loggedIn: false,
			loading: true,
			list: [],
			formVisible: false,
			editing: null,
			form: { ...EMPTY_FORM },
			/** 省 / 市 两列选择器（本地数据，各端一致；区县单独一个输入框） */
			regionColumns: [PROVINCE_OPTIONS, citiesOf(PROVINCE_OPTIONS[0])],
			regionIndexes: [0, 0],
			saving: false,
			/** 搜索框关键词：打字停手 0.8 秒 / 回车 → 地图直接跳到该位置 */
			searchKw: '',
			/** 搜索进行中（防连点，同时给「搜不到」一个可判断的中间态） */
			searching: false,
			/** 地图卡是否收起 —— 表单字段多，填字时把地图空间让出来 */
			/** 选位置弹窗显隐 */
			mapVisible: false,
			/** 弹窗里正在选的位置（确认后才写回 form，取消不影响已填内容） */
			pick: { latitude: null, longitude: null, province: '', city: '', district: '', detail: '' },
		}
	},
	computed: {
		/** 是否已有坐标：没有就交给地图组件去找默认中心，也不把坐标写进提交数据 */
		hasCoord() {
			const lat = Number(this.form.latitude)
			const lng = Number(this.form.longitude)
			return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)
		},
		/** 传给内嵌地图的当前坐标；没选过点是 null，组件会自己找默认中心 */
		coord() {
			if (!this.hasCoord) return null
			return { latitude: Number(this.form.latitude), longitude: Number(this.form.longitude) }
		},
		/** 表单里「收货位置」那一行显示的省市区 */
		regionText() {
			return [this.form.province, this.form.city, this.form.district].filter(Boolean).join(' ')
		},
		/** 弹窗地图的当前坐标 */
		pickCoord() {
			if (this.pick.latitude === null || this.pick.longitude === null) return null
			return { latitude: Number(this.pick.latitude), longitude: Number(this.pick.longitude) }
		},
		/** 弹窗里的省市区文字 */
		pickRegionText() {
			return [this.pick.province, this.pick.city, this.pick.district].filter(Boolean).join(' ')
		},
		/** 所在地选择器上显示的「省 市」（区县在旁边的输入框里） */
		regionCityText() {
			return [this.form.province, this.form.city].filter(Boolean).join(' ')
		},
	},
	methods: {
		/** 手机号打码：只留前 3 后 4（页面上一律用打码后的，不整串暴露） */
		maskPhone(phone) {
			const s = String(phone || '')
			if (s.length < 7) return s
			return `${s.slice(0, 3)}****${s.slice(-4)}`
		},
		addrFull(a) {
			return [a && a.province, a && a.city, a && a.district, a && a.detail].filter(Boolean).join('')
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/mine/index' })
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index' })
		},

		async load() {
			this.loading = true
			this.loggedIn = !!uni.getStorageSync('token')
			if (!this.loggedIn) {
				this.list = []
				this.loading = false
				return
			}
			try {
				const res = await getAddressList({ userId: uni.getStorageSync('userId') })
				this.list = (res && res.list) || []
			} catch (e) {
				this.list = []
			} finally {
				this.loading = false
			}
		},

		openAdd() {
			if (!this.loggedIn) {
				uni.showToast({ title: '请先登录', icon: 'none' })
				return this.goLogin()
			}
			this.editing = null
			this.form = { ...EMPTY_FORM, isDefault: this.list.length === 0 }
			this.resetMapState()
			this.mapVisible = false
			this.formVisible = true
			this.initRegionPicker()
		},
		openEdit(a) {
			this.editing = a
			this.form = {
				name: a.name || '',
				phone: a.phone || '',
				province: a.province || '',
				city: a.city || '',
				district: a.district || '',
				detail: a.detail || '',
				isDefault: !!a.isDefault,
				// 后端存过坐标就带出来，地图卡能直接显示点位
				latitude: a.latitude != null ? a.latitude : null,
				longitude: a.longitude != null ? a.longitude : null,
			}
			this.resetMapState()
			this.formVisible = true
			this.initRegionPicker()
		},
		/** 打开表单时把地图相关的一次性状态清干净（否则会带着上一条地址的搜索词/去重缓进来） */
		resetMapState() {
			this.searchKw = ''
			this.mapVisible = false
			this.searching = false
			clearTimeout(this._searchTimer)
			clearTimeout(this._locateTimer)
			this._lastGeocodeAddr = ''
			this._lastSearchKw = ''
		},
		/**
		 * 内嵌地图回传（H5 拖动停下自动识别 / 非 H5 系统选点）。
		 * 省市区是逆地理编码的结果，比按字符串拆准，直接用。
		 */
		/**
		 * 点「收货位置」按钮。
		 *
		 * APP / 小程序：**直接调起系统的地图选点界面**（APP 用已配置的高德 SDK，
		 *   小程序用微信内置地图），选完立刻回填，不再先弹自己的地图弹窗再跳一次。
		 * H5：浏览器没有原生选点能力，保留页内的地图弹窗。
		 */
		async openMapPicker() {
			// #ifndef H5
			try {
				const loc = await pickLocation()
				if (!loc) return // 用户取消
				// 调试：看选点页真正回传的 loc 各字段类型，定位 "[object Object]" 从哪来
				try {
					const types = {}
					for (const k in loc) {
						const v = loc[k]
						types[k] =
							v && typeof v === 'object'
								? (Array.isArray(v) ? 'array:' : 'obj:') + JSON.stringify(v)
								: typeof v + ':' + String(v)
					}
					console.warn('[address] openMapPicker loc 字段:', JSON.stringify(types, null, 0))
				} catch (e) {}
				/**
				 * ⚠ 两种选点页返回的字段不一样，必须都认：
				 *   · 自绘选点页（pages/map-picker）→ 直接给 province/city/district/detail；
				 *   · 系统选点页（uni.chooseLocation）→ 只给一整串 address，要自己拆。
				 * 以前只读 loc.address，换了自绘页之后 address 不存在，
				 * 结果省市区全空、只有详细地址填上了 —— 就是「详细地址识别了、区没了」。
				 */
				const structured = !!(loc.province || loc.city || loc.district)
				const region = structured
					? { province: loc.province || '', city: loc.city || '', district: loc.district || '', rest: loc.detail || '' }
					: splitRegion(loc.address)
				if (region.province) this.form.province = region.province
				if (region.city) this.form.city = region.city
				if (region.district) this.form.district = region.district
				if (!String(this.form.detail || '').trim()) {
					this.form.detail = (() => {
					// ⚠ detail 不能盲信 loc.detail：原生 geocode 在部分基座上把它塞成字面
					// "[object Object]"。有干净完整地址时，用「完整地址去掉省市区」重拼。
					const t2 = (v) => (typeof v === 'string' ? v : '')
					const okDetail = t2(loc.detail) && t2(loc.detail) !== '[object Object]'
					let detail = okDetail ? t2(loc.detail) : ''
					if (!detail) {
						const full = t2(loc.formattedAddress || loc.address || '')
						detail = full
							.replace(region.province || '', '')
							.replace(region.city || '', '')
							.replace(region.district || '', '')
							.trim()
					}
					return detail || t2(loc.name)
				})()
				}
				if (Number.isFinite(Number(loc.latitude)) && Number.isFinite(Number(loc.longitude))) {
					this.form.latitude = Number(loc.latitude)
					this.form.longitude = Number(loc.longitude)
				}
				this.initRegionPicker()
			} catch (e) {
				uni.showToast({ title: (e && e.message) || '选点失败', icon: 'none' })
			}
			return
			// #endif
			// #ifdef H5
			this.pick = {
				latitude: this.form.latitude ?? null,
				longitude: this.form.longitude ?? null,
				province: this.form.province || '',
				city: this.form.city || '',
				district: this.form.district || '',
				detail: this.form.detail || '',
			}
			this.mapVisible = true
			// #endif
		},
		closeMapPicker() {
			this.mapVisible = false
		},
		/** 弹窗里拖地图/点选：只更新 pick，点「使用该位置」才写回表单 */
		onPickChange(res) {
			if (!res) return
			if (res.province) this.pick.province = res.province
			if (res.city) this.pick.city = res.city
			if (res.district) this.pick.district = res.district
			if (res.detail) this.pick.detail = res.detail
			if (Number.isFinite(Number(res.latitude)) && Number.isFinite(Number(res.longitude))) {
				this.pick.latitude = Number(res.latitude)
				this.pick.longitude = Number(res.longitude)
			}
		},
		confirmPick() {
			if (!this.pick.province && !this.pick.latitude) {
				uni.showToast({ title: '先在地图上选个位置', icon: 'none' })
				return
			}
			this.form.province = this.pick.province || this.form.province
			this.form.city = this.pick.city || this.form.city
			this.form.district = this.pick.district || this.form.district
			// 详细地址：用户手写的门牌号优先，地图只补空
			if (!String(this.form.detail || '').trim() && this.pick.detail) {
				this.form.detail = this.pick.detail
			}
			if (this.pick.latitude !== null) this.form.latitude = this.pick.latitude
			if (this.pick.longitude !== null) this.form.longitude = this.pick.longitude
			this.mapVisible = false
			// 地图把省/市改了，选择器的列数据要跟着换（否则再点开还是旧省份的市列表）
			this.initRegionPicker()
		},

		/**
		 * 搜索框输入：把值同步进 searchKw，并**等用户停手 0.8 秒**再去搜。
		 * 不用只靠回车 —— 移动端打「深圳大学」击键很快，停下就跳地图比按回车顺手；
		 * 也不逐字就搜，否则「深」「深圳」「深圳大」会连发 4 次请求，既费配额又跳来跳去。
		 */
		onSearchInput(e) {
			this.searchKw = e.detail.value
			clearTimeout(this._searchTimer)
			this._searchTimer = setTimeout(() => this.runSearch(), 800)
		},
		/** 回车 / 点「搜索」图标：立刻搜，不等防抖 */
		doSearchNow() {
			clearTimeout(this._searchTimer)
			this.runSearch(true)
		},
		clearSearch() {
			this.searchKw = ''
			this._lastSearchKw = ''
			clearTimeout(this._searchTimer)
		},
		/**
		 * 搜索关键词 → 地图直接跳过去（对齐设计稿「搜索地址，更快填写」）。
		 *
		 * ⚠ 回填策略：**省市区覆盖、详细地址只补空**。
		 *   搜「深圳大学」的意图就是「我要送到深圳大学」，省市区跟着搜索结果走才对；
		 *   但详细地址是用户可能已经手敲了门牌号的地方，覆盖掉等于把人家写的字删了，所以只在空着时补。
		 *
		 * force=true 用于「智能粘贴 / 回车」这类明确动作 —— 跳过「同一关键词不重复搜」的去重。
		 */
		async runSearch(force = false) {
			const kw = this.searchKw.trim()
			if (kw.length < 2) {
				if (force) uni.showToast({ title: '至少输入 2 个字', icon: 'none' })
				return
			}
			if (this.searching) return
			if (!force && kw === this._lastSearchKw) return
			// 弹窗没开就先打开（搜索结果要让人看见），并等地图重建完再搜
			if (!this.mapVisible) {
				this.openMapPicker()
				await this.$nextTick()
			}
			const ref = this.$refs.mapInline
			if (!ref || typeof ref.searchByKeyword !== 'function') return
			this._lastSearchKw = kw
			this.searching = true
			let res = null
			try {
				res = await ref.searchByKeyword(kw)
			} finally {
				this.searching = false
			}
			if (!res) {
				uni.showToast({ title: '没找到「' + kw + '」，换个说法试试', icon: 'none' })
				return
			}
			// 省市区：搜索结果说了算（写进 pick，点「使用该位置」才落到表单）
			if (res.province) this.pick.province = res.province
			if (res.city) this.pick.city = res.city
			if (res.district) this.pick.district = res.district
			// 详细地址：只在用户还没写的时候补
			if (res.detail && !String(this.pick.detail || '').trim()) {
				this.pick.detail = res.detail
			}
			if (Number.isFinite(Number(res.latitude)) && Number.isFinite(Number(res.longitude))) {
				this.pick.latitude = Number(res.latitude)
				this.pick.longitude = Number(res.longitude)
			}
		},

		/**
		 * 智能粘贴：从剪贴板里把「姓名 手机号 地址」这类整段文本拆开用。
		 * 只解析手机号（11 位、1 开头的规则足够稳），剩下的整段交给搜索 ——
		 * 名字识别太容易误判（2 字的店名/城市名都会被当成人名），宁可不填也不填错。
		 */
		async smartPaste() {
			let text = ''
			try {
				const res = await new Promise((resolve, reject) => {
					uni.getClipboardData({ success: resolve, fail: reject })
				})
				text = String((res && res.data) || '').trim()
			} catch (e) {
				uni.showToast({ title: '读不到剪贴板，请手动粘贴', icon: 'none' })
				return
			}
			if (!text) {
				uni.showToast({ title: '剪贴板是空的', icon: 'none' })
				return
			}
			// 换行/多空格压平，地址串里的换行会让地理编码认不出来
			const flat = text.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
			const phoneM = flat.match(/1[3-9]\d{9}/)
			if (phoneM && !String(this.form.phone || '').trim()) {
				this.form.phone = phoneM[0]
			}
			const rest = this.pickAddressText((phoneM ? flat.replace(phoneM[0], '') : flat).trim())
			if (rest.length < 2) {
				uni.showToast({ title: phoneM ? '已填入手机号' : '没识别出地址', icon: 'none' })
				return
			}
			this.searchKw = rest
			await this.runSearch(true)
		},
		/**
		 * 从整段文本里切出「像地址的那一段」。
		 * 剪贴板里常见的是「订单 张三 138… 广东省深圳市南山区科技园南路88号」这种带着单号/姓名的
		 * 整段文本，前缀噪声词会让 POI 搜索跑偏（实测会搜到隔壁路口而不是门牌所在的大厦）。
		 * 做法：从句首起找第一个以 省/市/区/县/旗 结尾的词，从那个词的开头截；找不到就用原文。
		 */
		pickAddressText(text) {
			const s = String(text || '').trim()
			if (!s) return ''
			const m = s.match(/[^\s]{2,}?(?:省|自治区|特别行政区|市|区|县|旗)/)
			return m ? s.slice(m.index).trim() : s
		},

		/**
		 * 导入已有地址：从地址簿里挑一条，把它的省市区 + 详细地址搬过来。
		 * ⚠ 只搬地址、不搬收货人/手机号 —— 这按钮在「详细地址与门牌号」那一行，
		 *   用户的预期是「地址复用」，顺带把收件人也换掉会很突兀。
		 */
		importExisting() {
			const list = (this.list || []).slice(0, 6)
			if (!list.length) return
			uni.showActionSheet({
				itemList: list.map((a) => `${a.name || '收货人'} · ${this.addrFull(a)}`.slice(0, 40)),
				success: (res) => {
					const a = list[res.tapIndex]
					if (!a) return
					this.form.province = a.province || this.form.province
					this.form.city = a.city || this.form.city
					this.form.district = a.district || this.form.district
					this.form.detail = a.detail || this.form.detail
					if (a.latitude != null && a.longitude != null) {
						this.form.latitude = a.latitude
						this.form.longitude = a.longitude
					}
					uni.showToast({ title: '已导入地址', icon: 'none' })
				},
				fail: () => {},
			})
		},

		async save() {
			const f = this.form
			if (!f.name.trim() || !f.phone.trim() || !f.province.trim() || !f.city.trim() || !f.district.trim() || !f.detail.trim()) {
				uni.showToast({ title: '请填写完整信息', icon: 'none' })
				return
			}
			if (this.saving) return
			this.saving = true
			const payload = {
				userId: uni.getStorageSync('userId'),
				name: f.name.trim(),
				phone: f.phone.trim(),
				province: f.province.trim(),
				city: f.city.trim(),
				district: f.district.trim(),
				detail: f.detail.trim(),
				isDefault: !!f.isDefault,
			}
			// 选过点才带坐标；没选过就不传，免得把已有坐标覆盖成 null
			if (this.hasCoord) {
				payload.latitude = Number(f.latitude)
				payload.longitude = Number(f.longitude)
			}
			try {
				if (this.editing) {
					await updateAddress(this.editing.id, payload)
				} else {
					await createAddress(payload)
				}
				uni.showToast({ title: '已保存', icon: 'success' })
				this.formVisible = false
				await this.load()
			} catch (e) {
				/* request() 已统一弹错 */
			} finally {
				this.saving = false
			}
		},

		/** 点卡片设为默认（后端只有 isDefault 这一个「选中」语义，就用它） */
		async setDefault(a) {
			if (a.isDefault) return
			try {
				await updateAddress(a.id, { isDefault: true })
				await this.load()
			} catch (e) {
				/* 同上 */
			}
		},

		/** closeAfter：从编辑弹层里点删除时传 true，删完把弹层也关掉 */
		remove(a, closeAfter = false) {
			uni.showModal({
				title: '删除地址',
				content: `确定删除「${a.name} ${this.maskPhone(a.phone)}」这条地址吗？`,
				success: async (res) => {
					if (!res.confirm) return
					try {
						await deleteAddress(a.id)
						uni.showToast({ title: '已删除', icon: 'none' })
						await this.load()
						if (closeAfter) {
							this.formVisible = false
							this.editing = null
						}
					} catch (e) {
						/* 同上 */
					}
				},
			})
		},
		/** 省/市选择器：左列（省）一变，右列必须换成新省份的市，否则第二列还是旧数据 */
		onRegionColumnChange(e) {
			const d = (e && e.detail) || {}
			if (d.column === 0) {
				this.regionColumns = [PROVINCE_OPTIONS, citiesOf(PROVINCE_OPTIONS[d.value])]
				this.regionIndexes = [d.value, 0]
			} else {
				this.regionIndexes = [this.regionIndexes[0], d.value]
			}
		},
		/** 确认选择：detail.value 是两列的**下标**，不是文字 */
		onRegionPick(e) {
			const v = (e && e.detail && e.detail.value) || []
			const province = PROVINCE_OPTIONS[v[0] || 0] || ''
			const city = citiesOf(province)[v[1] || 0] || ''
			const provinceChanged = this.form.province !== province
			this.form.province = province
			this.form.city = city
			this.regionIndexes = [v[0] || 0, v[1] || 0]
			// 换了省/市，原来那个区县就不可信了（「南山区」不可能属于吉林市），清掉让用户重填/重新选点
			if (provinceChanged && this.form.district) this.form.district = ''
			// 选完地区让地图跟过去（有填详细地址的话会一起带上）
			this.$nextTick(() => this.locateByTyped())
		},
		/** 区县手填：不设区的地级市（东莞/中山/嘉峪关）留空也能保存 */
		onDistrictInput(e) {
			this.form.district = (e && e.detail && e.detail.value) || ''
		},
		/** 打开表单时把选择器回显到已有省市上（编辑老地址 / 地图回填之后） */
		initRegionPicker() {
			const pi = Math.max(0, PROVINCE_OPTIONS.indexOf(this.form.province))
			const cities = citiesOf(PROVINCE_OPTIONS[pi])
			const ci = Math.max(0, cities.indexOf(this.form.city))
			this.regionColumns = [PROVINCE_OPTIONS, cities]
			this.regionIndexes = [pi, ci]
		},
		/**
		 * 详细地址输入：把值同步进 form，并**等用户停手 1.2 秒**再去定位。
		 * 不用只靠 blur —— 小程序/H5 对输入框失焦的处理不一致，打字停下就定位更稳也更及时。
		 */
		onDetailInput(e) {
			this.form.detail = e.detail.value
			clearTimeout(this._locateTimer)
			this._locateTimer = setTimeout(() => this.locateByTyped(), 1200)
		},
		/**
		 * 人工填/选了地址后，让地图定位到那个位置。
		 * ⚠ 只移动地图，**不回填表单** —— 地址是用户自己输的，不能被识别结果改写。
		 */
		locateByTyped() {
			const f = this.form
			const detail = String(f.detail || '').trim()
			// 用户自己写了省/市/区就不用再拼了 —— 否则「自带的深圳市福田区」和「他手输的广州市天河区」
			// 会被拼成一条矛盾地址，地理编码按哪半段算全看运气。
			const typedFullAddress = /省|市|区|县|旗|自治区|特别行政区/.test(detail)
			const addr = typedFullAddress
				? detail
				: [f.province, f.city, f.district, detail].filter(Boolean).join('')
			// 太短的串地理编码基本搜不到，别白跑一趟
			if (addr.length < 4) return
			// 同一串地址不用反复查
			if (addr === this._lastGeocodeAddr) return
			this._lastGeocodeAddr = addr
			const ref = this.$refs.mapInline
			if (ref && typeof ref.locateByAddress === 'function') ref.locateByAddress(addr)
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
	padding-bottom: calc(160rpx + env(safe-area-inset-bottom));
}

/* ===== 顶栏 ===== */
.topbar {
	/* 标题绝对居中：返回键在左、右侧可能有微信胶囊，flex 居中会被挤偏 */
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
	position: absolute;
	left: 50%;
	top: 50%;
	transform: translate(-50%, -50%);
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
	white-space: nowrap;
}

/* ===== 列表 ===== */
.body {
	padding: 20rpx 24rpx 0;
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.tip {
	padding: 120rpx 40rpx;
	text-align: center;
	font-size: 26rpx;
	color: var(--text-3);
}

.addr-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	padding: 26rpx 26rpx 18rpx;
	border: 2rpx solid transparent;
	box-shadow: var(--shadow-card);
	transition: border-color 0.2s, background 0.2s;
}

/* 默认地址：品牌色描边 + 很淡的品牌底，一眼看出当前用的是哪条 */
.addr-card.is-default {
	/* UI 图里默认地址与普通卡片同底色，只有「默认」徽标不同 —— 不再加深色边框，
	   否则整卡像被选中，显得每一张都在"待操作"状态 */
	border-color: transparent;
}

.addr-top {
	display: flex;
	gap: 18rpx;
}

.addr-pin {
	flex: none;
	width: 72rpx;
	height: 72rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 16rpx;
	/* UI 图取色：浅紫底 + 紫色定位图标 */
	background: #eeefff;
}

.addr-pin.is-default {
	background: #e3ecff;
}

/* 纯 CSS 图钉：水滴形（三角圆角）+ 中心白点，任何端都渲染一致 */
.pin-shape {
	width: 24rpx;
	height: 24rpx;
	border-radius: 50% 50% 50% 0;
	transform: rotate(-45deg);
	background: #6c7bf5;
	position: relative;
}

.pin-shape::after {
	content: '';
	position: absolute;
	left: 50%;
	top: 50%;
	width: 8rpx;
	height: 8rpx;
	margin: -4rpx 0 0 -4rpx;
	border-radius: 50%;
	background: #fff;
}

.addr-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 10rpx;
}

.addr-line1 {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 10rpx;
}

.addr-name {
	font-size: 29rpx;
	font-weight: 700;
	color: var(--text-1);
}

.addr-phone {
	font-size: 25rpx;
	letter-spacing: 0.5rpx;
	color: var(--text-2);
}

.addr-tag {
	padding: 2rpx 12rpx;
	border-radius: 6rpx;
	background: var(--brand-1);
	color: #fff;
	font-size: 19rpx;
	font-weight: 600;
	line-height: 1.7;
}

.addr-detail {
	font-size: 25rpx;
	line-height: 1.55;
	color: var(--text-2);
	word-break: break-all;
}

.addr-foot {
	display: flex;
	justify-content: flex-end;
	gap: 36rpx;
	margin-top: 16rpx;
	padding-top: 14rpx;
	border-top: 1rpx solid var(--border-soft);
}

.addr-act {
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.act-glyph {
	font-size: 26rpx;
	line-height: 1;
	color: var(--text-2);
}

.act-text {
	font-size: 24rpx;
	color: var(--text-2);
}

.addr-count {
	padding: 6rpx 0 0;
	text-align: center;
	font-size: 22rpx;
	color: var(--text-3);
}

/* ===== 底部固定新增 ===== */
.addbar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 30;
	/* UI 图是「浮在页面上的胶囊」，不是整条白底工具条 */
	padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
	background: linear-gradient(180deg, rgba(245, 247, 251, 0) 0%, rgba(245, 247, 251, 0.9) 40%, #f5f7fb 100%);
}

.addbar-btn {
	height: 96rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 29rpx;
	font-weight: 700;
	box-shadow: 0 10rpx 24rpx rgba(106, 90, 238, 0.28);
}

/* ===== 弹层 ===== */
.sheet-mask {
	position: fixed;
	/* inset 是 CSS 简写，小程序端部分 WebView 不识别；
	   一旦被忽略，fixed 遮罩 / 绝对定位层没有尺寸，会塌成 0 或退化成内容尺寸，
	   所以显式写四个方向。 */
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	z-index: 100;
	background: rgba(15, 23, 42, 0.45);
	display: flex;
	align-items: flex-end;
}

.sheet {
	width: 100%;
	max-height: 82vh;
	background: var(--bg-card);
	border-radius: 32rpx 32rpx 0 0;
	display: flex;
	flex-direction: column;
	padding-bottom: env(safe-area-inset-bottom);
}

.sheet-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 24rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

/* 顶部拖拽条 */
.sheet-handle {
	width: 72rpx;
	height: 8rpx;
	margin: 16rpx auto 4rpx;
	border-radius: 999rpx;
	background: #e3e7ef;
}

.sheet-head-txt {
	flex: 1;
	min-width: 0;
}

.sheet-sub {
	display: block;
	margin-top: 8rpx;
	font-size: 22rpx;
	color: var(--text-3);
}

.sheet-title {
	font-size: 30rpx;
	font-weight: 700;
	color: var(--text-1);
}

.sheet-close {
	width: 52rpx;
	height: 52rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #f1f5f9;
	color: var(--text-2);
	font-size: 24rpx;
}

.sheet-scroll {
	max-height: 56vh;
}

.form {
	padding: 12rpx 32rpx 20rpx;
}

.field {
	padding: 20rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

/* ===== 内嵌地图卡 ===== */
.map-card {
	position: relative;
	height: 340rpx;
	margin: 8rpx 0 24rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: #eef2f7;
}

/* 左下角省市区胶囊 */
.map-region {
	position: absolute;
	left: 16rpx;
	bottom: 52rpx;
	max-width: 62%;
	padding: 10rpx 22rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.92);
	box-shadow: 0 4rpx 12rpx rgba(31, 49, 104, 0.12);
}

.map-region-txt {
	display: block;
	font-size: 22rpx;
	font-weight: 600;
	color: var(--text-1);
}

/* 右上角「收起地图」：表单字段多，填字时把地图让出去（对齐设计稿的提示条） */
.map-collapse {
	position: absolute;
	right: 16rpx;
	top: 16rpx;
	display: flex;
	align-items: center;
	gap: 10rpx;
	padding: 8rpx 18rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.94);
	box-shadow: 0 4rpx 12rpx rgba(31, 49, 104, 0.14);
	z-index: 3;
}

.map-collapse-txt {
	font-size: 20rpx;
	color: var(--text-2);
}

.map-collapse-x {
	font-size: 20rpx;
	font-weight: 700;
	color: var(--text-3);
}

/* 地图收起后的占位：点一下再展开，别让地图凭空消失 */
.map-expand {
	display: flex;
	align-items: center;
	justify-content: center;
	height: 96rpx;
	margin: 8rpx 0 24rpx;
	border: 1.5rpx dashed var(--border-strong);
	border-radius: var(--radius-md);
	background: #f8fafc;
}

.map-expand-txt {
	font-size: 25rpx;
	font-weight: 600;
	color: var(--brand-1);
}

/* ===== 搜索行：输入 → 地图直接跳过去 ===== */
.map-search {
	display: flex;
	align-items: center;
	gap: 18rpx;
	margin: 0 0 8rpx;
}

.ms-box {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 12rpx;
	height: 88rpx;
	padding: 0 26rpx;
	border-radius: 999rpx;
	background: #f4f6fa;
	box-sizing: border-box;
}

.ms-icon {
	flex: none;
	font-size: 26rpx;
	line-height: 1;
}

.ms-input {
	flex: 1;
	min-width: 0;
	height: 88rpx;
	font-size: 26rpx;
	color: var(--text-1);
}

.ms-clear {
	flex: none;
	padding: 0 4rpx;
	font-size: 24rpx;
	color: var(--text-3);
}

/* 智能粘贴：图标在上、文字在下（对齐设计稿右侧那个方形按钮） */
.ms-paste {
	flex: none;
	width: 104rpx;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 2rpx;
}

.ms-paste-icon {
	font-size: 34rpx;
	line-height: 1.1;
}

.ms-paste-txt {
	font-size: 19rpx;
	color: var(--text-3);
}

/* ===== 所在地区 + 默认地址（同一行，对齐设计稿） ===== */
.region-wrap {
	position: relative;
}

/* 右侧要放「默认地址 + 开关」，给标签行让出空间（只让标签行，值行仍是整行宽） */
.region-wrap .field-label {
	padding-right: 210rpx;
}

.region-default {
	position: absolute;
	right: 0;
	top: 20rpx;
	display: flex;
	align-items: center;
	gap: 12rpx;
	z-index: 2;
}

.region-default-txt {
	font-size: 24rpx;
	color: var(--text-2);
}

/* 地区行右侧的小号开关 */
.switch.sm {
	width: 68rpx;
	height: 38rpx;
}

.switch.sm .switch-dot {
	width: 30rpx;
	height: 30rpx;
}

.switch.sm.is-on .switch-dot {
	transform: translateX(30rpx);
}

/* ===== 带右侧小按钮的字段（详细地址 → 导入已有地址） ===== */
.field-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 10rpx;
}

/* 标签挪进 field-head 后，行距交给 field-head，别叠成双倍 */
.field-head .field-label {
	flex: 1;
	min-width: 0;
	margin-bottom: 0;
}

.import-btn {
	flex: none;
	padding: 6rpx 20rpx;
	border-radius: 999rpx;
	background: #f0edff;
	font-size: 21rpx;
	font-weight: 600;
	color: var(--brand-1);
}

/* ===== 手机号（+86 前缀，对齐设计稿） ===== */
.phone-row {
	display: flex;
	align-items: center;
	gap: 16rpx;
}

.cc {
	flex: none;
	font-size: 28rpx;
	font-weight: 600;
	color: var(--text-1);
}

.phone-row .field-input {
	flex: 1;
	min-width: 0;
}

/* 必填星号 */
.req {
	color: #ef4444;
}

/* ===== 地区选择行 ===== */
/* 省/市 选择器 + 区县输入框并排；右侧「默认地址」占了 210rpx，所以给整行留出右边距 */
.region-line {
	display: flex;
	align-items: center;
	gap: 12rpx;
	margin-top: 12rpx;
	max-width: calc(100% - 210rpx);
}

.region-picker {
	flex: 1;
	min-width: 0;
}

.region-sep {
	width: 1rpx;
	height: 28rpx;
	background: var(--border-strong);
	flex: none;
}

.region-district {
	width: 150rpx;
	flex: none;
	font-size: 28rpx;
	color: var(--text-1);
	text-align: left;
}

.picker-row {
	display: flex;
	align-items: center;
	gap: 10rpx;
}

.picker-val {
	flex: 1;
	min-width: 0;
	font-size: 28rpx;
	color: var(--text-1);
}

.picker-val.is-empty {
	color: #b8c0cf;
}

.picker-arrow {
	flex: none;
	font-size: 30rpx;
	line-height: 1;
	color: var(--text-3);
}

.field:last-child {
	border-bottom: none;
}

.field-label {
	display: block;
	margin-bottom: 10rpx;
	font-size: 24rpx;
	font-weight: 600;
	color: var(--text-2);
}

.field-input {
	height: 56rpx;
	font-size: 28rpx;
	color: var(--text-1);
}

.region {
	display: flex;
	gap: 16rpx;
}

.region-input {
	flex: 1;
	min-width: 0;
	padding: 0 16rpx;
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-sm);
	box-sizing: border-box;
}

.region-input:first-child {
	padding-left: 0;
	border: none;
}

.field-textarea {
	width: 100%;
	box-sizing: border-box;
	min-height: 84rpx;
	font-size: 28rpx;
	line-height: 1.6;
	color: var(--text-1);
}

.switch {
	flex: none;
	width: 84rpx;
	height: 48rpx;
	border-radius: 999rpx;
	background: #dfe5ee;
	padding: 4rpx;
	box-sizing: border-box;
	transition: background 0.2s;
}

.switch.is-on {
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
}

.switch-dot {
	width: 40rpx;
	height: 40rpx;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 2rpx 6rpx rgba(15, 23, 42, 0.2);
	transition: transform 0.2s;
}

.switch.is-on .switch-dot {
	transform: translateX(36rpx);
}

.sheet-actions {
	display: flex;
	flex-direction: column;
	gap: 18rpx;
	padding: 16rpx 32rpx calc(20rpx + env(safe-area-inset-bottom));
}

.sa-btn {
	flex: 1;
	padding: 22rpx 0;
	text-align: center;
	border-radius: 999rpx;
	font-size: 28rpx;
	font-weight: 600;
}

/* 主按钮：整行铺满 */
.sa-btn.save-full {
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	box-shadow: 0 8rpx 20rpx rgba(90, 110, 220, 0.26);
}

/* 删除：淡红底 + 红字，放在保存下面 */
.sa-btn.del {
	background: #fdeced;
	color: #ef4444;
}

/* ===== 空态 ===== */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 16rpx;
	padding: 120rpx 40rpx;
}

.empty-icon {
	font-size: 80rpx;
	opacity: 0.9;
}

.empty-text {
	font-size: 29rpx;
	font-weight: 700;
	color: var(--text-1);
}

.empty-sub {
	font-size: 24rpx;
	color: var(--text-3);
}

.empty-btn {
	margin-top: 16rpx;
	padding: 18rpx 72rpx;
	border-radius: var(--radius-pill);
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 27rpx;
	font-weight: 600;
}

/* ===== 收货位置按钮（表单里那一行） ===== */
.loc-pick {
	display: flex;
	align-items: center;
	gap: 16rpx;
	margin: 8rpx 0 24rpx;
	padding: 22rpx 24rpx;
	border-radius: var(--radius-md);
	background: #f5f7fb;
	border: 2rpx solid #e9eef7;
}

.loc-pick:active {
	background: #eef2fa;
}

.loc-pick-ico {
	flex: none;
	width: 56rpx;
	height: 56rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 14rpx;
	background: #eeefff;
	font-size: 28rpx;
}

.loc-pick-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4rpx;
}

.loc-pick-tip {
	font-size: 24rpx;
	color: var(--text-2);
}

.loc-pick-val {
	font-size: 25rpx;
	font-weight: 600;
	color: var(--text-1);
}

.loc-pick-arrow {
	flex: none;
	font-size: 32rpx;
	color: var(--text-3);
	line-height: 1;
}

/* ===== 选择位置弹窗 ===== */
.map-mask {
	position: fixed;
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	/* 要盖在「新增/编辑地址」弹层（z-index:100）之上 */
	z-index: 200;
	background: rgba(15, 23, 42, 0.45);
	display: flex;
	align-items: flex-end;
}

.map-sheet {
	width: 100%;
	background: #fff;
	border-radius: 32rpx 32rpx 0 0;
	padding: 24rpx 28rpx calc(24rpx + env(safe-area-inset-bottom));
	box-sizing: border-box;
}

.map-sheet-head {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 8rpx 0 20rpx;
}

.map-sheet-title {
	font-size: 31rpx;
	font-weight: 700;
	color: var(--text-1);
}

.map-sheet-close {
	position: absolute;
	right: 0;
	top: 0;
	width: 56rpx;
	height: 56rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 28rpx;
	color: var(--text-3);
}

.map-sheet-body {
	position: relative;
	height: 420rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: #eef2f7;
	margin-top: 8rpx;
}

.map-sheet-region {
	margin-top: 16rpx;
	padding: 0 4rpx;
}

.map-sheet-region-txt {
	display: block;
	font-size: 24rpx;
	color: var(--text-2);
}

.map-sheet-actions {
	display: flex;
	gap: 20rpx;
	margin-top: 22rpx;
}

.map-btn {
	flex: 1;
	height: 84rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	font-size: 28rpx;
	font-weight: 700;
}

.map-btn.is-ghost {
	background: #f2f4f8;
	color: var(--text-2);
}

.map-btn.is-primary {
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	box-shadow: 0 10rpx 22rpx rgba(106, 90, 238, 0.26);
}
/* ===== 收货位置按钮（表单里那一行） ===== */
.loc-pick {
	display: flex;
	align-items: center;
	gap: 16rpx;
	margin: 8rpx 0 24rpx;
	padding: 22rpx 24rpx;
	border-radius: var(--radius-md);
	background: #f5f7fb;
	border: 2rpx solid #e9eef7;
}

.loc-pick:active {
	background: #eef2fa;
}

.loc-pick-ico {
	flex: none;
	width: 56rpx;
	height: 56rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 14rpx;
	background: #eeefff;
	font-size: 28rpx;
}

.loc-pick-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4rpx;
}

.loc-pick-tip {
	font-size: 24rpx;
	color: var(--text-2);
}

.loc-pick-val {
	font-size: 25rpx;
	font-weight: 600;
	color: var(--text-1);
}

.loc-pick-arrow {
	flex: none;
	font-size: 32rpx;
	color: var(--text-3);
	line-height: 1;
}

/* ===== 选择位置弹窗 ===== */
.map-mask {
	position: fixed;
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	/* 要盖在「新增/编辑地址」弹层（z-index:100）之上 */
	z-index: 200;
	background: rgba(15, 23, 42, 0.45);
	display: flex;
	align-items: flex-end;
}

.map-sheet {
	width: 100%;
	background: #fff;
	border-radius: 32rpx 32rpx 0 0;
	padding: 24rpx 28rpx calc(24rpx + env(safe-area-inset-bottom));
	box-sizing: border-box;
}

.map-sheet-head {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 8rpx 0 20rpx;
}

.map-sheet-title {
	font-size: 31rpx;
	font-weight: 700;
	color: var(--text-1);
}

.map-sheet-close {
	position: absolute;
	right: 0;
	top: 0;
	width: 56rpx;
	height: 56rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 28rpx;
	color: var(--text-3);
}

.map-sheet-body {
	position: relative;
	height: 420rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: #eef2f7;
	margin-top: 8rpx;
}

.map-sheet-region {
	margin-top: 16rpx;
	padding: 0 4rpx;
}

.map-sheet-region-txt {
	display: block;
	font-size: 24rpx;
	color: var(--text-2);
}

.map-sheet-actions {
	display: flex;
	gap: 20rpx;
	margin-top: 22rpx;
}

.map-btn {
	flex: 1;
	height: 84rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	font-size: 28rpx;
	font-weight: 700;
}

.map-btn.is-ghost {
	background: #f2f4f8;
	color: var(--text-2);
}

.map-btn.is-primary {
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	box-shadow: 0 10rpx 22rpx rgba(106, 90, 238, 0.26);
}
</style>
