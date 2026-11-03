<template>
	<view class="page">
		<!-- ===== 渐变头部 ===== -->
		<view class="hero">
			<view class="hero-blob"></view>
			<view class="hero-top">
				<view class="hero-btn" @click="goBack"><text class="hero-arrow">‹</text></view>
				<text class="hero-title">店铺详情</text>
				<view class="hero-side"></view>
			</view>
			<!-- 副标题：官方认证 + 营业状态（营业时间是商家自己配的，按当前时间实时判断） -->
			<view v-if="isVerified || businessText" class="hero-sub">
				<text v-if="isVerified" class="hero-cert">官方认证</text>
				<text v-if="businessText" class="hero-biz">{{ businessText }}</text>
			</view>
		</view>

		<!-- ===== 加载 / 错误 ===== -->
		<view v-if="loading" class="state">
			<text class="state-txt">正在加载店铺…</text>
		</view>
		<view v-else-if="error" class="state">
			<text class="state-icon">{{ shopGone ? '🏪' : '😵' }}</text>
			<text class="state-txt">{{ error }}</text>
			<!-- 店铺已注销：重试多少次都是 404，只给「返回」，别再骗用户点重新加载 -->
			<view class="state-btn" @click="shopGone ? goBack() : load()">{{ shopGone ? '返回上一页' : '重新加载' }}</view>
		</view>

		<block v-else>
			<!-- ===== 店铺名片 ===== -->
			<view class="card profile">
				<view class="pf-top">
					<image v-if="shopAvatar" class="pf-avatar" :src="shopAvatar" mode="aspectFill" />
					<view v-else class="pf-avatar pf-avatar-text">{{ shopNameChar }}</view>
					<view class="pf-info">
						<text class="pf-name ellipsis">{{ shopName }}</text>
						<!-- bio 为空就整行不显示，不拿兜底文案凑数 -->
						<text v-if="shopBio" class="pf-bio ellipsis">{{ shopBio }}</text>
					</view>
					<view class="pf-follow" :class="{ 'is-on': followed }" @click="onToggleFollow">
						<text class="pf-follow-txt">{{ followed ? '已关注' : '+ 关注' }}</text>
						<text v-if="followers > 0" class="pf-follow-num tnum">{{ followers }}</text>
					</view>
				</view>

				<view class="stats">
					<view class="stat">
						<text class="stat-num tnum">{{ products.length }}</text>
						<text class="stat-label">在售商品</text>
					</view>
					<view class="stat">
						<text class="stat-num tnum">{{ cats.length }}</text>
						<text class="stat-label">商品分类</text>
					</view>
					<view class="stat">
						<text class="stat-num tnum">{{ hotCount }}</text>
						<text class="stat-label">热销上榜</text>
					</view>
				</view>

				<view class="contact" @click="goService">
					<text class="contact-icon">💬</text>
					<text class="contact-txt">联系客服</text>
				</view>
			</view>

			<!-- ===== 地址卡 ===== -->
			<!-- 整块只在这两个条件同时成立时渲染：地址有值、且有真实经纬度。
			     没设过位置（或只填了文字没留坐标）的商家直接不显示这张卡——
			     没有坐标时打开地图只会定位到城市中心，等于骗人，不如不显示。 -->
			<view v-if="shopAddress && hasPoint" class="card addr" @click="goMap">
				<view class="addr-icon-wrap"><text class="addr-icon">📍</text></view>
				<view class="addr-main">
					<text class="addr-text ellipsis-2">{{ shopAddress }}</text>
					<text v-if="addrSub" class="addr-sub ellipsis">{{ addrSub }}</text>
				</view>
				<view class="addr-go">
					<text class="addr-go-txt">查看地址</text>
					<text class="addr-go-arrow">›</text>
				</view>
			</view>

			<!-- ===== 可领优惠券 =====
			     ⚠ 券区如实反映 coupons 表的真实记录：/coupons 返回的是**全站在有效期内**的券
			     （平台券 merchantId 为 null、商家券为店铺 id），线上有几张就显示几张 ——
			     不做「只显示前 2 张」这类截断，否则页面和后端记录对不上。
			     超过 COUPON_MAX 张时收敛展示，另给「全部 N 张」入口到领券中心。 -->
			<view v-if="coupons.length" class="cp-sec">
				<view class="cp-head">
					<text class="cp-head-title">可领优惠券</text>
					<text v-if="coupons.length > COUPON_MAX" class="cp-more" @click="goCouponCenter">
						全部 {{ coupons.length }} 张 ›
					</text>
				</view>
				<view
					v-for="c in showCoupons"
					:key="c.id"
					class="cp-item"
					:class="{ 'is-off': c.soldOut }"
				>
					<view class="cp-left">
						<view class="cp-amount">
							<text v-if="!isPercent(c)" class="cp-sym">¥</text>
							<text class="cp-num tnum">{{ couponValue(c) }}</text>
							<text v-if="isPercent(c)" class="cp-sym">折</text>
						</view>
						<text class="cp-cond">{{ thresholdText(c) }}</text>
					</view>
					<view class="cp-info">
						<view class="cp-line">
							<text class="cp-name ellipsis">{{ c.title }}</text>
							<text class="cp-badge">{{ isPercent(c) ? '折扣券' : '满减券' }}</text>
						</view>
						<text class="cp-scope ellipsis">{{ scopeText(c) }}</text>
					</view>
					<view
						class="cp-btn"
						:class="{ 'is-done': isClaimed(c) || c.soldOut }"
						@click="onClaim(c)"
					>
						<text class="cp-btn-txt">{{ couponBtnText(c) }}</text>
					</view>
				</view>
			</view>

			<!-- ===== 分类筛选 ===== -->
			<scroll-view v-if="cats.length" scroll-x class="cat-scroll" :show-scrollbar="false">
				<view class="cat-row">
					<view class="cat" :class="{ 'is-on': selectedCat === '' }" @click="pickCat('')">
						<text class="cat-txt">全部</text>
					</view>
					<view
						v-for="c in cats"
						:key="c"
						class="cat"
						:class="{ 'is-on': selectedCat === c }"
						@click="pickCat(c)"
					>
						<text class="cat-txt">{{ c }}</text>
					</view>
				</view>
			</scroll-view>

			<!-- ===== 商品网格 ===== -->
			<view v-if="filtered.length" class="grid">
				<view v-for="p in filtered" :key="p.id" class="goods" @click="goDetail(p)">
					<view class="gd-img">
						<image class="gd-photo" :src="img(p)" mode="aspectFit" lazy-load />
						<!-- 热卖角标：按真实成交量，卖过才打标 -->
						<text v-if="soldOf(p) > 0" class="gd-hot">热卖</text>
					</view>
					<text class="gd-name ellipsis-2">{{ p.name }}</text>
					<view class="gd-foot">
						<text class="gd-price tnum">￥{{ price(p.price) }}</text>
						<view class="gd-add" @click.stop="goDetail(p)">
							<text class="gd-add-txt">+</text>
						</view>
					</view>
				</view>
			</view>
			<view v-else class="state">
				<text class="state-icon">🛍</text>
				<text class="state-txt">该分类下暂无在售商品</text>
			</view>
		</block>
	</view>
</template>

<script>
import {
	getShopInfo,
	getProductList,
	getHotProducts,
	getSoldMap,
	getAvailableCoupons,
	getMyCoupons,
	claimCoupon,
	getShopFollowStatus,
	followShop,
	unfollowShop,
	fullImage,
} from '@/api/request'
import { visibleProducts } from '@/common/product'

/** 兜底图：纯色 data URI，图片挂了就显示这个 */
const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="100%" height="100%" fill="#f4f6fb"/></svg>'
	)

export default {
	data() {
		return {
			/** 券区最多平铺几张，超出收敛到「全部 N 张」入口（N 仍是真实总数） */
			COUPON_MAX: 3,
			id: '',
			shop: null,
			products: [],
			/** 该店有多少件商品真的卖出去过 */
			hotCount: 0,
			/** { 商品编号: 已售数 } */
			soldMap: {},
			/** coupons 表里当前真实有效的券（带 soldOut / remaining / type / scope） */
			coupons: [],
			myCouponIds: [],
			followed: false,
			followers: 0,
			following: false,
			/** 我到门店的距离（米），拿不到定位就是 null */
			distance: null,
			selectedCat: '',
			loading: false,
			error: '',
			/** 店铺已被注销 / id 不存在 —— 重试没意义，错误态只给「返回」 */
			shopGone: false,
		}
	},
	computed: {
		/** 登录用户 id：券的「我的券」接口要它才能查 */
		uid() {
			return Number(uni.getStorageSync('userId')) || 0
		},
		shopName() {
			return (this.shop && this.shop.name) || '优选好店'
		},
		shopNameChar() {
			return (this.shopName || '店').charAt(0)
		},
		shopAvatar() {
			return fullImage(this.shop && this.shop.avatar) || ''
		},
		/** 后端没填就返回空串、模板里 v-if 掉 —— 不用「诚信经营，正品保障」那种编出来的兜底 */
		shopBio() {
			return (this.shop && this.shop.bio) || ''
		},
		/** 完整地址：后端已经把省+市+详细拼好了 */
		shopAddress() {
			return (this.shop && this.shop.address) || ''
		},
		isVerified() {
			return !!(this.shop && this.shop.isVerified)
		},
		/** 门店类型，后端没填就是空串 */
		storeType() {
			return (this.shop && this.shop.storeType) || ''
		},
		/** 门店有真实经纬度（两个都在且不是 0 才有意义）*/
		hasPoint() {
			const s = this.shop
			if (!s) return false
			const lat = Number(s.latitude)
			const lng = Number(s.longitude)
			return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)
		},
		/**
		 * 距离文案（米 → km，超过 1km 保留一位小数）。
		 * ⚠ 必须是 **computed 不是 method** —— 之前放在 methods 里，
		 * addrSub 里写 `this.distanceText`（不调）就把整个函数源码拼进页面了。
		 */
		distanceText() {
			if (this.distance == null) return ''
			const m = this.distance
			if (m < 1000) return `距离 ${Math.round(m)}m`
			return `距离 ${(m / 1000).toFixed(1)}km`
		},
		/**
		 * 地址卡副标题：店名（门店类型 · 距离）
		 * 距离是**按真实坐标现算的** —— 拿不到定位就整段不显示，
		 * 绝不写个「3.2km」糊弄过去。
		 */
		addrSub() {
			const parts = [this.storeType]
			if (this.distanceText) parts.push(this.distanceText)
			return parts.length ? `${this.shopName}（${parts.join(' · ')}）` : this.shopName
		},
		/**
		 * 营业状态文案：按商家配的 openTime/closeTime **实时判断**，不是写死的「营业中」。
		 * 支持跨夜营业（22:00-02:00 这种 open > close 的）。
		 */
		businessText() {
			const open = this.shop && this.shop.openTime
			const close = this.shop && this.shop.closeTime
			if (!open || !close) return ''
			const mins = (hhmm) => {
				const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim())
				return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
			}
			const o = mins(open)
			const c = mins(close)
			if (Number.isNaN(o) || Number.isNaN(c)) return ''
			const now = new Date()
			const cur = now.getHours() * 60 + now.getMinutes()
			const isOpen = o <= c ? cur >= o && cur < c : cur >= o || cur < c
			return `${isOpen ? '营业中' : '休息中'} · ${open}-${close}`
		},
		/** 券区实际平铺的券：真实记录里的前 COUPON_MAX 张，不虚构、不补齐 */
		showCoupons() {
			return this.coupons.slice(0, this.COUPON_MAX)
		},
		cats() {
			const seen = new Set()
			this.products.forEach((p) => {
				const list = Array.isArray(p.categories) && p.categories.length ? p.categories : [p.category]
				list.forEach((c) => {
					const name = String(c || '').trim()
					if (name) seen.add(name)
				})
			})
			return [...seen]
		},
		filtered() {
			if (!this.selectedCat) return this.products
			return this.products.filter((p) => {
				const list = Array.isArray(p.categories) && p.categories.length ? p.categories : [p.category]
				return list.some((c) => String(c || '').trim() === this.selectedCat)
			})
		},
	},
	onLoad(query) {
		this.id = String((query && query.id) || '')
		this.load()
	},
	methods: {
		async load() {
			const id = Number(this.id)
			if (!id || id <= 0) {
				this.error = '缺少店铺ID'
				return
			}
			this.loading = true
			this.error = ''
			this.shopGone = false
			try {
				// 店铺资料 / 商品 / 热销榜 / 券 —— 互不依赖，并行拉；某一项挂了不该拖垮整页
				const [info, listData, hot, sold, coupons] = await Promise.allSettled([
					getShopInfo(id),
					getProductList({ merchantId: id, status: 'on', pageSize: 100 }),
					getHotProducts(50),
					getSoldMap(),
					getAvailableCoupons(this.uid),
				])

				/**
				 * 店铺资料拿不到就别装成一家"空店铺"了。
				 * 以前走 allSettled，404 被吞掉，页面会顶着兜底店名「优选好店」渲染一个
				 * 0 商品 0 券的空壳，用户只看到一闪而过的 toast，完全不知道发生了什么。
				 */
				if (info.status === 'rejected') {
					const msg = (info.reason && info.reason.message) || ''
					this.shopGone = /店铺不存在|不存在|下线/.test(msg)
					this.error = this.shopGone ? '该店铺已下线或不存在' : msg || '获取店铺失败'
					this.shop = null
					this.products = []
					return
				}

				this.shop = info.value || null
				const raw = listData.status === 'fulfilled' ? listData.value : null
				const arr = raw && Array.isArray(raw.list) ? raw.list : []
				this.products = visibleProducts(arr)

				this.soldMap = sold.status === 'fulfilled' && sold.value ? sold.value : {}

				// 热销上榜数：该店商品出现在后端热销榜里的件数
				const hotList = hot.status === 'fulfilled' && Array.isArray(hot.value) ? hot.value : []
				const hotIds = new Set(hotList.map((p) => p && p.id))
				this.hotCount = this.products.filter((p) => hotIds.has(p.id)).length

				// ⚠ /coupons 回的是 { list, remaining... }，不是数组 —— 漏判 Array.isArray 就会变成空券区。
				// 这里**不再截断**：后端给几张有效券就存几张（平台券 + 各商家券），
				// 页面展示的收敛交给 showCoupons，避免「页面少了记录」这种对不上账的情况。
				const cp = coupons.status === 'fulfilled' ? coupons.value : null
				const cpList = Array.isArray(cp) ? cp : cp && Array.isArray(cp.list) ? cp.list : []
				this.coupons = cpList.filter((c) => c && c.status === 'on')

				// 我的券只用来判断按钮是「领取」还是「已领取」（该接口必须带 userId）
				if (this.uid) {
					const mine = await getMyCoupons(this.uid).catch(() => null)
					const list = Array.isArray(mine) ? mine : mine && Array.isArray(mine.list) ? mine.list : []
					this.myCouponIds = list.map((c) => (c.couponId != null ? c.couponId : c.id))

					// 关注状态同样要登录才能查；查不到就保持「未关注」的样子，不假装有关注数
					const st = await getShopFollowStatus(id).catch(() => null)
					if (st) {
						this.followed = !!st.followed
						this.followers = Number(st.followers) || 0
					}
				}
			} catch (e) {
				this.error = (e && e.message) || '获取店铺失败'
				this.shop = null
				this.products = []
			} finally {
				this.loading = false
				// 门店有真实坐标才去算距离；算不出来就不显示，不编
				if (this.shop) this.loadDistance()
			}
		},
		soldOf(p) {
			const map = this.soldMap || {}
			const v = map[p.productId] != null ? map[p.productId] : map[p.id]
			return Number(v) || 0
		},
		isClaimed(c) {
			return this.myCouponIds.indexOf(c.id) >= 0
		},
		/** 折扣券（percent，value 存 8.5 表示 8.5 折）/ 满减券 */
		isPercent(c) {
			return c && c.type === 'percent'
		},
		/** 券面额：满减取整显示（90 而不是 90.00），折扣原样（8.5） */
		couponValue(c) {
			const n = Number(c && c.value)
			if (!Number.isFinite(n)) return '--'
			return this.isPercent(c) ? String(n) : n.toFixed(0)
		},
		/** 使用门槛，0 就是无门槛 —— 不写「满 0 可用」 */
		thresholdText(c) {
			const min = Number(c && c.minAmount) || 0
			return min > 0 ? `满 ${min.toFixed(0)} 可用` : '无门槛'
		},
		scopeText(c) {
			return c && c.scope === 'category' && c.category
				? `仅限「${c.category}」类目`
				: '全场通用'
		},
		/** 按钮文案完全由真实状态推导：已领完 > 已领取 > 立即领取 */
		couponBtnText(c) {
			if (c && c.soldOut) return '已领完'
			return this.isClaimed(c) ? '已领取' : '领取'
		},
		async onClaim(c) {
			if (c && c.soldOut) {
				uni.showToast({ title: '该券已被领完', icon: 'none' })
				return
			}
			if (this.isClaimed(c)) return
			if (!uni.getStorageSync('token') || !this.uid) {
				uni.showToast({ title: '请先登录', icon: 'none' })
				setTimeout(() => uni.navigateTo({ url: '/pages/login/index' }), 600)
				return
			}
			try {
				// ⚠ ClaimCouponDto.userId 是必填（@IsNumber @IsPositive）——
				// 不带 userId 直接 400「userId must be a positive number」，领取静默失败。
				await claimCoupon(c.id, { userId: this.uid })
				this.myCouponIds = this.myCouponIds.concat([c.id])
				uni.showToast({ title: '领取成功', icon: 'success' })
			} catch (e) {
				/* request() 已统一弹错（每人限领 / 已领完 都会带原因） */
			}
		},
		/** 关注 / 取消关注 —— 调真实接口，成功后用后端返回的关注数覆盖，不自己 +1 */
		async onToggleFollow() {
			if (this.following) return
			if (!uni.getStorageSync('token')) {
				uni.showToast({ title: '登录后才能关注店铺', icon: 'none' })
				setTimeout(() => uni.navigateTo({ url: '/pages/login/index' }), 600)
				return
			}
			const mid = Number(this.id)
			if (!mid) return
			this.following = true
			try {
				const res = this.followed ? await unfollowShop(mid) : await followShop(mid)
				const d = res || {}
				this.followed = !!d.followed
				this.followers = Number(d.followers) || 0
				uni.showToast({ title: this.followed ? '关注成功' : '已取消关注', icon: 'none' })
			} catch (e) {
				/* request() 已统一弹错 */
			} finally {
				this.following = false
			}
		},
		/**
		 * 算我到门店的距离（Haversine，地球半径均值）。
		 * 拿不到定位 / 门店没坐标 → 返回 null，页面不显示距离。
		 */
		async loadDistance() {
			if (!this.hasPoint) return
			// #ifdef H5
			if (typeof navigator !== 'object' || !navigator.geolocation) return
			const s = this.shop
			navigator.geolocation.getCurrentPosition(
				(pos) => {
					const d = this.haversine(
						pos.coords.latitude,
						pos.coords.longitude,
						Number(s.latitude),
						Number(s.longitude),
					)
					// 定位漂移保护：同城的直线距离不可能超过 1000km。
					// 实测踩过 —— 浏览器给了个离谱坐标，页面直接显示「距离 7659.0km」。
					// 这种宁可不给距离，也不能给个看着很真但是错的数。
					this.distance = d > 1000000 ? null : d
				},
				() => {
					// 用户拒绝授权 / 定位失败：安静地不显示距离
					this.distance = null
				},
				{ timeout: 5000, maximumAge: 300000, enableHighAccuracy: false },
			)
			// #endif
		},
		haversine(lat1, lng1, lat2, lng2) {
			const R = 6371000
			const toRad = (d) => (d * Math.PI) / 180
			const dLat = toRad(lat2 - lat1)
			const dLng = toRad(lng2 - lng1)
			const a =
				Math.sin(dLat / 2) ** 2 +
				Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
			return Math.round(2 * R * Math.asin(Math.sqrt(a)))
		},
		/**
		 * 查看地址：**一步到位**直接开高德地图，不再跳应用内的「店铺位置」中间页。
		 *   · H5      → window.open 高德 marker URI，手机上直接在浏览器打开高德 H5 地图标点；
		 *   · 小程序  → uni.openLocation 直接唤起微信内置地图（本来就一步到位）。
		 * ⚠ 没有真实坐标就只弹 toast 显示文字地址，不跳地图（跳了也只能落到城市中心，等于骗人）。
		 */
		goMap() {
			if (!this.hasPoint) {
				uni.showToast({ title: this.shopAddress || '暂无门店地址', icon: 'none' })
				return
			}
			const s = this.shop
			// #ifdef H5
			// callnative=0：不强行唤起高德 App，直接在浏览器里打开高德网页地图（标点）
			window.open(
				'https://uri.amap.com/marker?position=' +
					`${s.longitude},${s.latitude}` +
					'&name=' +
					encodeURIComponent(this.shopName) +
					'&src=youpinshop&coordinate=gaode&callnative=0',
			)
			// #endif
			// #ifndef H5
			uni.openLocation({
				latitude: Number(s.latitude),
				longitude: Number(s.longitude),
				name: this.shopName,
				address: this.shopAddress,
			})
			// #endif
		},
		pickCat(c) {
			this.selectedCat = c
		},
		img(p) {
			return fullImage(p && p.image) || FALLBACK_IMG
		},
		/** 商品价保留两位，取不到显示 -- （别显示 ￥NaN）*/
		price(v) {
			const n = Number(v)
			return Number.isFinite(n) ? n.toFixed(2) : '--'
		},
		goDetail(item) {
			uni.navigateTo({ url: `/pages/product/index?id=${item.id}` })
		},
		goService() {
			const mid = Number(this.id)
			if (!mid) {
				uni.showToast({ title: '暂无客服信息', icon: 'none' })
				return
			}
			uni.navigateTo({
				url: `/pages/service/index?merchantId=${mid}&name=${encodeURIComponent(this.shopName)}`,
			})
		},
		/** 券超过 COUPON_MAX 时的「全部 N 张」入口 —— 领券中心能看到完整列表 */
		goCouponCenter() {
			uni.navigateTo({ url: '/pages/coupon-center/index' })
		},
		goBack() {
			uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
		},
	},
}
</script>

<style lang="scss" scoped>
.page {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: 40rpx;
}

/* ===== 渐变头部 ===== */
.hero {
	position: relative;
	padding: calc(20rpx + var(--nav-top)) 28rpx 80rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	overflow: hidden;
}

.hero-blob {
	position: absolute;
	right: -70rpx;
	top: -90rpx;
	width: 300rpx;
	height: 300rpx;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.13);
}

.hero-top {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.hero-btn {
	width: 60rpx;
	height: 60rpx;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.2);
	display: flex;
	align-items: center;
	justify-content: center;
}

.hero-arrow {
	font-size: 38rpx;
	line-height: 1;
	color: #fff;
}

/* 右上角留个等宽空位，让「店铺详情」严格居中（跟左侧返回钮对称） */
.hero-side {
	width: 60rpx;
}

.hero-title {
	font-size: 36rpx;
	font-weight: 700;
	color: #fff;
	letter-spacing: 2rpx;
}

/* ===== 状态 ===== */
.state {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 16rpx;
	padding: 140rpx 0;
}

.state-icon {
	font-size: 64rpx;
}

.state-txt {
	font-size: 26rpx;
	color: var(--text-3);
}

.state-btn {
	padding: 16rpx 40rpx;
	border-radius: 999rpx;
	background: var(--brand-grad);
	font-size: 26rpx;
	color: #fff;
}

/* ===== 店铺名片 ===== */
.card {
	background: var(--bg-card);
	border-radius: 28rpx;
	box-shadow: var(--shadow-card);
}

.profile {
	/* 负 margin 让卡片压在渐变头上，但上内边距要留够，
	   否则店名（大字）顶部会被卡片边缘切掉一截 */
	margin: -56rpx 24rpx 0;
	padding: 44rpx 24rpx 24rpx;
}

.pf-top {
	display: flex;
	align-items: center;
	gap: 22rpx;
}

.pf-avatar {
	flex: none;
	width: 104rpx;
	height: 104rpx;
	border-radius: 26rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	border: 4rpx solid #fff;
	box-shadow: 0 6rpx 16rpx rgba(74, 111, 245, 0.24);
}

.pf-avatar-text {
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 44rpx;
	font-weight: 700;
	color: #fff;
}

.pf-info {
	flex: 1;
	min-width: 0;
}

.pf-name {
	display: block;
	font-size: 34rpx;
	font-weight: 700;
	color: var(--text-1);
}

.pf-bio {
	display: block;
	margin-top: 10rpx;
	font-size: 24rpx;
	color: var(--text-3);
}

/* 三格统计 */
.stats {
	display: flex;
	margin-top: 28rpx;
	padding-top: 24rpx;
	border-top: 1rpx solid var(--border-soft);
}

.stat {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8rpx;
}

.stat:not(:last-child) {
	border-right: 1rpx solid var(--border-soft);
}

.stat-num {
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
}

.stat-label {
	font-size: 22rpx;
	color: var(--text-3);
}

/* 联系客服 */
.contact {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 12rpx;
	margin-top: 26rpx;
	padding: 22rpx 0;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
}

.contact-icon {
	font-size: 26rpx;
}

.contact-txt {
	font-size: 30rpx;
	font-weight: 700;
	color: #fff;
}

/* ===== 头部副标题（认证 + 营业时间）===== */
.hero-sub {
	position: relative;
	display: flex;
	align-items: center;
	gap: 16rpx;
	margin-top: 16rpx;
}

.hero-cert {
	padding: 6rpx 20rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.22);
	font-size: 21rpx;
	color: #fff;
}

.hero-biz {
	font-size: 23rpx;
	color: rgba(255, 255, 255, 0.86);
}

/* ===== 关注按钮 ===== */
.pf-follow {
	flex: none;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	min-width: 120rpx;
	padding: 12rpx 24rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
}

.pf-follow.is-on {
	background: var(--bg-page);
	border: 1rpx solid var(--border);
}

.pf-follow-txt {
	font-size: 26rpx;
	font-weight: 700;
	color: #fff;
}

.pf-follow.is-on .pf-follow-txt {
	color: var(--text-2);
}

.pf-follow-num {
	margin-top: 2rpx;
	font-size: 20rpx;
	color: rgba(255, 255, 255, 0.86);
}

.pf-follow.is-on .pf-follow-num {
	color: var(--text-3);
}

/* ===== 地址卡 ===== */
.addr {
	display: flex;
	align-items: center;
	gap: 20rpx;
	margin: 24rpx 24rpx 0;
	padding: 24rpx 24rpx;
}

.addr-icon-wrap {
	flex: none;
	width: 72rpx;
	height: 72rpx;
	border-radius: 22rpx;
	background: rgba(74, 111, 245, 0.1);
	display: flex;
	align-items: center;
	justify-content: center;
}

.addr-icon {
	font-size: 34rpx;
	line-height: 1;
}

.addr-main {
	flex: 1;
	min-width: 0;
}

.addr-text {
	display: block;
	font-size: 28rpx;
	font-weight: 700;
	color: var(--text-1);
	line-height: 1.4;
}

.addr-sub {
	display: block;
	margin-top: 8rpx;
	font-size: 22rpx;
	color: var(--text-3);
}

.addr-go {
	flex: none;
	display: flex;
	align-items: center;
	gap: 4rpx;
	padding: 12rpx 24rpx;
	border-radius: 999rpx;
	background: rgba(74, 111, 245, 0.1);
}

.addr-go-txt {
	font-size: 24rpx;
	font-weight: 600;
	color: var(--brand-1);
}

.addr-go-arrow {
	font-size: 26rpx;
	color: var(--brand-1);
}

/* ===== 可领优惠券 =====
   纵向列表：后端有几张有效券就排几张，不再是「固定两张、第二张换蓝色」的假布局。 */
.cp-sec {
	margin: 24rpx 24rpx 0;
}

.cp-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 16rpx;
}

.cp-head-title {
	font-size: 28rpx;
	font-weight: 700;
	color: var(--text-1);
}

.cp-more {
	font-size: 23rpx;
	color: var(--brand-1);
}

.cp-item {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 18rpx 20rpx;
	border-radius: 20rpx;
	background: linear-gradient(135deg, #fff1f2, #ffe4e6);
	border: 1rpx solid #fecdd3;
}

.cp-item + .cp-item {
	margin-top: 16rpx;
}

/* 已领完：整条灰掉，跟「可领」区分开 */
.cp-item.is-off {
	background: var(--bg-page);
	border-color: var(--border);
}

.cp-left {
	flex: none;
	min-width: 128rpx;
	display: flex;
	flex-direction: column;
	align-items: center;
}

.cp-amount {
	display: flex;
	align-items: baseline;
	gap: 2rpx;
}

.cp-sym {
	font-size: 24rpx;
	font-weight: 700;
	color: #ef4444;
}

.cp-num {
	font-size: 44rpx;
	font-weight: 800;
	line-height: 1;
	color: #ef4444;
}

.cp-item.is-off .cp-sym,
.cp-item.is-off .cp-num {
	color: var(--text-3);
}

.cp-cond {
	margin-top: 6rpx;
	font-size: 19rpx;
	color: var(--text-3);
}

.cp-info {
	flex: 1;
	min-width: 0;
}

.cp-line {
	display: flex;
	align-items: center;
	gap: 10rpx;
}

.cp-name {
	font-size: 26rpx;
	font-weight: 700;
	color: var(--text-1);
}

.cp-badge {
	flex: none;
	padding: 2rpx 12rpx;
	border-radius: 6rpx;
	background: rgba(239, 68, 68, 0.12);
	font-size: 19rpx;
	color: #ef4444;
}

.cp-scope {
	display: block;
	margin-top: 8rpx;
	font-size: 21rpx;
	color: var(--text-3);
}

.cp-btn {
	flex: none;
	padding: 12rpx 26rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
}

.cp-btn.is-done {
	background: #e6eaf2;
}

.cp-btn-txt {
	font-size: 23rpx;
	font-weight: 700;
	color: #fff;
}

.cp-btn.is-done .cp-btn-txt {
	color: var(--text-3);
}

/* ===== 分类 ===== */
.cat-scroll {
	white-space: nowrap;
	margin-top: 24rpx;
}

.cat-row {
	display: inline-flex;
	gap: 16rpx;
	padding: 8rpx 24rpx 4rpx;
}

.cat {
	flex: none;
	padding: 14rpx 30rpx;
	border-radius: 999rpx;
	background: #fff;
	border: 1rpx solid var(--border);
}

.cat.is-on {
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	border-color: transparent;
}

.cat-txt {
	font-size: 26rpx;
	color: var(--text-2);
}

.cat.is-on .cat-txt {
	color: #fff;
	font-weight: 600;
}

/* ===== 商品网格 ===== */
.grid {
	display: flex;
	flex-wrap: wrap;
	gap: 20rpx;
	padding: 20rpx 24rpx 0;
}

.goods {
	width: calc((100% - 20rpx) / 2);
	box-sizing: border-box;
	padding: 16rpx 16rpx 20rpx;
	border-radius: 24rpx;
	background: var(--bg-card);
	box-shadow: var(--shadow-card);
}

.gd-img {
	position: relative;
	width: 100%;
	height: 280rpx;
	border-radius: 16rpx;
	background: #f4f6fb;
	display: flex;
	align-items: center;
	justify-content: center;
	overflow: hidden;
}

.gd-photo {
	width: 86%;
	height: 86%;
}

/* 热卖角标 */
.gd-hot {
	position: absolute;
	left: 0;
	top: 0;
	padding: 6rpx 16rpx;
	border-bottom-right-radius: 16rpx;
	background: #ef4444;
	font-size: 20rpx;
	color: #fff;
}

.gd-name {
	display: block;
	margin-top: 16rpx;
	font-size: 26rpx;
	line-height: 1.4;
	color: var(--text-1);
}

.gd-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-top: 14rpx;
}

.gd-price {
	font-size: 32rpx;
	font-weight: 800;
	color: var(--price);
}

.gd-add {
	width: 52rpx;
	height: 52rpx;
	border-radius: 50%;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	display: flex;
	align-items: center;
	justify-content: center;
}

.gd-add-txt {
	font-size: 34rpx;
	line-height: 1;
	color: #fff;
}
</style>