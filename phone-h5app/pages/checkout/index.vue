<template>
	<view class="checkout">
		<!-- 顶部栏 -->
		<view class="topbar">
			<view class="topbar-btn" @click="goBack">‹</view>
			<text class="topbar-title">确认订单</text>
			<view class="topbar-btn placeholder"></view>
		</view>

		<!-- 未登录：先登录 -->
		<view v-if="!loggedIn" class="login-box app-card">
			<view class="login-title">登录后结算</view>
			<view class="login-field">
				<text class="login-label">账号</text>
				<input
					class="login-input"
					:value="loginForm.username"
					placeholder="请输入账号"
					@input="loginForm.username = $event.detail.value"
				/>
			</view>
			<view class="login-field">
				<text class="login-label">密码</text>
				<input
					class="login-input"
					password
					:value="loginForm.password"
					placeholder="请输入密码"
					@input="loginForm.password = $event.detail.value"
				/>
			</view>
			<view class="login-submit" :class="{ 'is-disabled': loginLoading }" @click="doLogin">
				{{ loginLoading ? '登录中...' : '登录并继续结算' }}
			</view>
		</view>

		<!-- 已登录：结算内容 -->
		<template v-else>
			<!-- 配送方式：收货地址上方选择门店自取 -->
			<view v-if="payload" class="app-card addr-mode-card">
				<view class="addr-mode">
					<view class="mode-opt" :class="{ 'is-active': delivery === 'express' }" @click="switchDelivery('express')">
						<text class="mode-name">快递配送</text>
					</view>
					<view class="mode-opt" :class="{ 'is-active': delivery === 'pickup' }" @click="switchDelivery('pickup')">
						<text class="mode-name">门店自取</text>
					</view>
				</view>
				<!-- 预计送达 / 备货：按常规时效估算，写明是估算，不替商家做承诺 -->
				<view class="eta-row">
					<text class="eta-label">{{ delivery === 'pickup' ? '预计备货' : '预计送达' }}</text>
					<text class="eta-val">{{ etaText }}</text>
				</view>
			</view>

			<!-- 收货地址 / 商家地址（门店自取时显示商家门店地址） -->
			<view class="app-card addr-card">
				<view class="card-title">{{ delivery === 'pickup' ? '商家地址' : '收货地址' }}</view>
				<block v-if="delivery === 'pickup'">
					<view class="addr-line">
						<view class="addr-avatar">{{ ((shopInfo && shopInfo.name) || '店').charAt(0) }}</view>
						<view class="addr-body">
							<view class="addr-main">
								<text class="addr-name">{{ (shopInfo && shopInfo.name) || '商家门店' }}</text>
								<text class="addr-tag">自提</text>
							</view>
							<text class="addr-full">{{ (shopInfo && shopInfo.storeAddress) || '到店出示订单自提' }}</text>
						</view>
					</view>

					<!-- 门店位置：商家填了经纬度才渲染 —— 没坐标就只显示文字地址，不做假定位 -->
					<view v-if="storePoint" class="addr-map">
						<!-- #ifdef H5 -->
						<view ref="storeMapBox" class="addr-map-canvas"></view>
						<!-- #endif -->
						<!-- #ifndef H5 -->
						<map
							class="addr-map-canvas"
							:latitude="storePoint.lat"
							:longitude="storePoint.lng"
							:scale="15"
							:markers="storeMarkers"
						/>
						<!-- #endif -->
						<view class="addr-map-bar">
							<text class="addr-map-dist">{{ distanceText || '位置见上图，按地图前往' }}</text>
							<view class="addr-map-go" @click="goStore">到这去 ›</view>
						</view>
					</view>
				</block>
				<block v-else>
					<view v-if="addressLoading" class="muted">地址加载中...</view>
					<view v-else-if="selectedAddress" class="addr-line" @click="addressSheet = true">
						<view class="addr-avatar">{{ (selectedAddress.name || '').charAt(0) }}</view>
						<view class="addr-body">
							<view class="addr-main">
								<text class="addr-name">{{ selectedAddress.name }}</text>
								<text class="addr-phone tnum">{{ selectedAddress.phone }}</text>
							</view>
							<text class="addr-full">{{ addrFull(selectedAddress) }}</text>
						</view>
						<text class="addr-arrow">›</text>
					</view>
					<view v-else class="addr-empty" @click="addressSheet = true">＋ 请选择收货地址</view>
				</block>
			</view>

			<!-- 商品清单：购物车多选一起结算时逐条列出 -->
			<view v-if="payload" class="app-card goods-card">
				<view class="card-title">商品清单（{{ totalUnits }} 件）</view>
				<view v-for="g in goodsRows" :key="g.key" class="goods-row">
					<view class="goods-img">
						<image v-if="g.image" class="goods-pic" :src="fullImage(g.image)" mode="aspectFill" />
						<view v-else class="img-fallback">{{ g.productName ? g.productName[0] : '商' }}</view>
					</view>
					<view class="goods-meta">
						<!-- 商品名 + 异常角标同一行（照 UI 图：标签跟在名字后面，不另起一行占高） -->
						<view class="goods-head">
							<text class="goods-name">{{ g.productName || '未命名商品' }}</text>
							<!-- 这一条自己有问题（下架/缺货/改价）就地标出来，别让用户提交了才知道 -->
							<text v-if="g.offShelf" class="goods-tag is-error">已下架</text>
							<text v-else-if="g.shortStock" class="goods-tag is-error">库存不足</text>
							<text v-else-if="g.priceChanged" class="goods-tag is-warn">价格已更新</text>
						</view>
						<text v-if="g.specName" class="goods-spec">{{ g.specName }}</text>
						<view class="goods-sub">
							<text class="goods-price tnum">￥{{ g.unitPriceText }}</text>
							<text class="goods-qty">× {{ g.quantity }}</text>
						</view>
					</view>
				</view>
			</view>

			<!-- 下单前预检提示：价格变动 / 缺货 / 已下架时如实摆在提交按钮上方 -->
			<view v-if="checkNotice" class="app-card notice-card" :class="`is-${checkNotice.tone}`">
				<text class="notice-icon">{{ checkNotice.icon }}</text>
				<text class="notice-text">{{ checkNotice.text }}</text>
			</view>

			<!-- 金额：优惠券可选，应付 = 商品金额 − 抵扣（运费恒 0） -->
			<!-- ⚠ 模板里读 payload.xxx 的卡都要带 v-if="payload"：
			     无待结算商品时 onLoad 会 toast 后返回，但首帧渲染已经发生，直接读会整页崩白屏。 -->
			<view v-if="payload" class="app-card fee-card">
				<view class="fee-row">
					<text>商品金额（{{ totalUnits }} 件）</text>
					<text class="tnum">￥{{ totalText }}</text>
				</view>
				<view class="fee-row">
					<text>运费</text>
					<text class="free">￥{{ shippingFeeText }}</text>
				</view>
				<view v-if="discount > 0" class="fee-row">
					<text>优惠抵扣</text>
					<text class="tnum discount">−￥{{ discount.toFixed(2) }}</text>
				</view>
				<view class="fee-row coupon-row" @click="couponSheet = true">
					<text>优惠券</text>
					<text v-if="selectedCoupon" class="coupon-selected tnum">
						{{ couponView(selectedCoupon).value }}{{ selectedCoupon.type === 'percent' ? '折' : '元' }}
					</text>
					<text v-else-if="coupons.length" class="coupon-choose">{{ coupons.length }} 张可用 ›</text>
					<text v-else class="coupon-choose">无可用 ›</text>
				</view>
				<view class="fee-total">
					<text class="fee-total-label">应付</text>
					<text class="fee-total-amount tnum">￥{{ payTotalText }}</text>
				</view>
			</view>

			<!-- 备注 -->
			<view class="app-card remark-card">
				<view class="card-title">订单备注</view>
				<textarea
					class="remark-input"
					:value="remark"
					auto-height
					placeholder="如对配送时间、发票等有特殊要求，可在此说明"
					@input="remark = $event.detail.value"
				/>
			</view>

			<!-- 悬浮滚动键（照 UI 图底部那个 ↓ 圆钮）：
			     页面长到需要滚动时才出现，向下翻到底后箭头转成 ↑ 一键回顶部 -->
			<view v-if="scrollFabVisible" class="scroll-fab" @click="scrollToggle">
				<text class="scroll-fab-ic">{{ atBottom ? '↑' : '↓' }}</text>
			</view>

			<!-- 底部操作栏 -->
			<view class="actionbar">
				<view class="actionbar-total">
					<text>应付 </text>
					<text class="amount tnum">￥{{ payTotalText }}</text>
				</view>
				<view
					class="submit-btn"
					:class="{ 'is-disabled': submitting || !canSubmit }"
					@click="submitOrder"
				>
					{{ submitText }}
				</view>
			</view>

			<!-- 收银台（假支付）弹层 -->
			<view v-if="paymentSheet" class="sheet-mask" @click="closePayment">
				<view class="sheet pay-sheet" @click.stop>
					<view class="sheet-head sheet-head-simple">
						<text class="sheet-title">收银台</text>
						<view class="sheet-close" @click="closePayment">✕</view>
					</view>
					<view class="pay-box">
						<text class="pay-box-label">应付金额</text>
						<view class="pay-box-amount tnum">
							<text class="pay-box-symbol">￥</text>
							<text>{{ payTotalText }}</text>
						</view>
						<view class="pay-methods">
							<view class="pay-method" :class="{ 'is-active': payment === 'alipay' }" @click="payment = 'alipay'">
								<text class="pm-icon pm-alipay">支</text>
								<text class="pm-name">支付宝支付</text>
								<text v-if="payment === 'alipay'" class="pm-check">✓</text>
							</view>
							<view class="pay-method" :class="{ 'is-active': payment === 'wechat' }" @click="payment = 'wechat'">
								<text class="pm-icon pm-wechat">微</text>
								<text class="pm-name">微信支付</text>
								<text v-if="payment === 'wechat'" class="pm-check">✓</text>
							</view>
							<view class="pay-method" :class="{ 'is-active': payment === 'member' }" @click="payment = 'member'">
								<text class="pm-icon pm-member">会</text>
								<text class="pm-name">会员支付</text>
								<text v-if="payment === 'member'" class="pm-check">✓</text>
							</view>
						</view>
					</view>
					<view class="pay-confirm" :class="{ 'is-loading': paying }" @click="confirmPay">
						<text>{{ paying ? '支付中...' : '确认支付' }}</text>
					</view>
				</view>
			</view>

			<!-- 地址选择弹层 -->
			<view v-if="addressSheet" class="sheet-mask" @click="addressSheet = false">
				<view class="sheet" @click.stop>
					<view class="sheet-head sheet-head-simple">
						<text class="sheet-title">{{ addrFormVisible ? '新增地址' : '选择收货地址' }}</text>
						<view class="sheet-close" @click="addrFormVisible ? (addrFormVisible = false) : (addressSheet = false)">✕</view>
					</view>

					<block v-if="!addrFormVisible">
						<scroll-view scroll-y class="sheet-scroll">
							<view v-if="!addresses.length" class="addr-empty-hint">
								还没有收货地址，点击下方新增
							</view>
							<view
								v-for="a in addresses"
								:key="a.id"
								class="addr-opt"
								:class="{ 'is-active': selectedAddressId === a.id }"
								@click="pickAddress(a)"
							>
								<view class="addr-opt-main">
									<text class="addr-name">{{ a.name }}</text>
									<text class="addr-phone tnum">{{ a.phone }}</text>
								</view>
								<text class="addr-full">{{ addrFull(a) }}</text>
							</view>
						</scroll-view>
						<view class="addr-add-btn" @click="openAddAddr">＋ 新增收货地址</view>
					</block>

					<block v-else>
						<scroll-view scroll-y class="sheet-scroll addr-form-scroll">
							<view class="addr-form">
								<!-- 收货位置：点一下在弹窗里选（地图不再内嵌在表单里） -->
								<view class="loc-pick" @click="openMapPicker">
									<view class="loc-pick-ico">📍</view>
									<view class="loc-pick-main">
										<text class="loc-pick-tip">收货位置</text>
										<text class="loc-pick-val">{{ addrHasCoord ? '已在地图上选点，点此可重选' : '点击选择收货位置' }}</text>
									</view>
									<text class="loc-pick-arrow">›</text>
								</view>

								<view class="addr-field">
									<text class="addr-field-label">收货人</text>
									<input class="addr-input" :value="addrForm.name" placeholder="请输入收货人姓名" @input="addrForm.name = $event.detail.value" />
								</view>
								<view class="addr-field">
									<text class="addr-field-label">手机号</text>
									<input class="addr-input tnum" type="number" :value="addrForm.phone" placeholder="请输入手机号" @input="addrForm.phone = $event.detail.value" />
								</view>
								<view class="addr-field">
									<text class="addr-field-label">所在地区</text>
									<view class="addr-region">
										<input class="addr-input addr-region-input" :value="addrForm.province" placeholder="省" @input="addrForm.province = $event.detail.value" />
										<input class="addr-input addr-region-input" :value="addrForm.city" placeholder="市" @input="addrForm.city = $event.detail.value" />
										<input class="addr-input addr-region-input" :value="addrForm.district" placeholder="区/县" @input="addrForm.district = $event.detail.value" />
									</view>
								</view>
								<view class="addr-field">
									<text class="addr-field-label">详细地址</text>
									<textarea class="addr-textarea" auto-height :value="addrForm.detail" placeholder="街道、门牌号等详细地址" @input="addrForm.detail = $event.detail.value" />
								</view>
							</view>
						</scroll-view>
						<view class="addr-form-actions">
							<view class="addr-action cancel" @click="addrFormVisible = false">取消</view>
							<view class="addr-action save" @click="saveAddress">保存并使用</view>
						</view>
					</block>
				</view>
			</view>

			<!-- 优惠券选择弹层 -->
			<view v-if="couponSheet" class="sheet-mask" @click="couponSheet = false">
				<view class="sheet" @click.stop>
					<view class="sheet-head sheet-head-simple">
						<text class="sheet-title">选择优惠券</text>
						<view class="sheet-close" @click="couponSheet = false">✕</view>
					</view>
					<scroll-view scroll-y class="sheet-scroll">
						<view v-if="!coupons.length" class="addr-empty-hint">暂无可用优惠券</view>
						<view
							v-for="c in coupons"
							:key="c.id"
							class="coupon-opt"
							:class="[
								{ 'is-active': selectedCouponId === c.id },
								{ 'is-off': Number(total) < Number(c.minAmount) },
							]"
							@click="pickCoupon(c)"
						>
							<view class="coupon-opt-left">
								<text v-if="c.type !== 'percent'" class="co-symbol">￥</text>
								<text class="co-value tnum">{{ couponView(c).value }}</text>
								<text v-if="c.type === 'percent'" class="co-symbol">折</text>
							</view>
							<view class="coupon-opt-right">
								<view class="co-head">
									<text class="co-name">{{ c.title }}</text>
									<text class="co-badge">{{ couponView(c).badge }}</text>
								</view>
								<text class="co-meta">{{ couponView(c).threshold }} · {{ couponView(c).scope }}</text>
								<text class="co-meta">{{ couponView(c).valid }}</text>
							</view>
							<text v-if="selectedCouponId === c.id" class="co-check">✓</text>
							<text v-else-if="Number(total) < Number(c.minAmount)" class="co-off">门槛不足</text>
						</view>
					</scroll-view>
					<view v-if="selectedCoupon" class="coupon-clear" @click="pickCoupon(null)">不使用优惠券</view>
				</view>
			</view>
		</template>
	</view>
		<!-- ===== 选择收货位置弹窗（仅 H5：浏览器没有原生选点能力） ===== -->
		<!-- #ifdef H5 -->
		<view v-if="mapVisible" class="map-mask" @click="closeMapPicker">
			<view class="map-sheet" @click.stop>
				<view class="map-sheet-head">
					<text class="map-sheet-title">选择收货位置</text>
					<text class="map-sheet-close" @click="closeMapPicker">✕</text>
				</view>

				<view class="addr-search map-sheet-search">
					<text class="addr-search-icon">🔍</text>
					<input
						class="addr-search-input"
						:value="addrSearchKw"
						placeholder="搜索地址，更快填写"
						confirm-type="search"
						@input="onAddrSearchInput"
						@confirm="doAddrSearchNow"
					/>
					<text v-if="addrSearchKw" class="addr-search-clear" @click="clearAddrSearch">✕</text>
				</view>

				<view class="map-sheet-body">
					<map-inline ref="addrMapInline" :value="addrPickCoord" auto-locate @change="onAddrPickChange" />
				</view>

				<view class="map-sheet-region">
					<text class="map-sheet-region-txt ellipsis">{{ addrPickRegionText || '拖动地图选择位置' }}</text>
				</view>

				<view class="map-sheet-actions">
					<view class="map-btn is-ghost" @click="closeMapPicker">取消</view>
					<view class="map-btn is-primary" @click="confirmAddrPick">使用该位置</view>
				</view>
			</view>
		</view>
		<!-- #endif -->

</template>

<script>
import {
	fullImage,
	login,
	getAddressList,
	createAddress,
	createOrder,
	getShopInfo,
	getProductDetail,
	getMyCoupons,
	deleteCartItem,
	// ⚠ 支付确认（markPaid）要用它把订单推进到「待发货」。
	// 之前漏了这个导入，运行时直接 ReferenceError 被 catch 吞掉 ——
	// 表现为「点了确认支付、钱付了，订单却一直停在待付款」。
	updateOrder,
} from '@/api/request'
import { loadAMap } from '@/common/amap'
import { haversine, formatDistance } from '@/common/geo'
// 新增地址表单的内嵌地图（H5 高德直渲 / 非 H5 原生 map + 系统选点），与地址簿页共用同一个组件
import MapInline from '@/components/map-inline.vue'
import { pickLocation, splitRegion, normalizePicked } from '@/common/location'

export default {
	components: { MapInline },
	data() {
		return {
			payload: null,
			/*
			 * 每条明细的服务端预检结果，与 goodsList 按 productId 对应：
			 *   { productId, price, stock, offShelf, priceChanged, productNo }
			 * 商品详情补拉到的真实编号也存在这里（旧缓存里没带 productNo 时用它顶上）。
			 */
			itemStates: [],
			// 发票：none 不开发票 / personal 个人 / company 单位
			invoiceType: 'none',
			invoice: { title: '', taxNo: '', email: '' },
			// 点「提交订单」先落下的待付款单 id（支付成功后再推进到待发货；存着避免重复下单）
			createdOrderId: null,
			loggedIn: false,
			loginForm: { username: '', password: '' },
			loginLoading: false,

			/** 悬浮滚动键：页面高度 / 窗口高度 / 当前滚动位置 */
			contentH: 0,
			winH: 0,
			scrollTop: 0,
			scrollFabVisible: false,
			atBottom: false,

			addresses: [],
			addressLoading: false,
			selectedAddressId: null,
			addressSheet: false,

			addrFormVisible: false,
			// latitude/longitude：地图选点定位到的坐标；没选过点为空，保存时不带（免得把已有坐标覆盖成 null）
			addrForm: { name: '', phone: '', province: '', city: '', district: '', detail: '', latitude: null, longitude: null },
			// 地图搜索：打字停手 0.8 秒 / 回车，地图直接跳到该位置
			addrSearchKw: '',
			/** 选位置弹窗显隐 */
			mapVisible: false,
			/** 弹窗里正在选的位置（确认后才写回 addrForm） */
			addrPick: { latitude: null, longitude: null, province: '', city: '', district: '', detail: '' },
			addrSearching: false,
			savingAddr: false,

			remark: '',
			submitting: false,

			// 配送方式：express 快递配送 | pickup 门店自提
			delivery: 'express',
			// 优惠券选择
			coupons: [],
			couponSheet: false,
			selectedCouponId: null,
			// 支付方式：alipay | wechat | member
			payment: 'wechat',
			// 收银台（假支付）弹层
			paymentSheet: false,
			paying: false,
			// 门店自取时的商家门店信息（GET /products/shop/:id，含 storeAddress）
			shopInfo: null,
			shopLoading: false,
			// 门店经纬度（商家在后台填了才有）：自提模式的地图、距离、导航都靠它
			storePoint: null,
			// 我到门店的直线距离（米），定位失败 / 漂移过大时保持 null（不显示，不造假）
			storeDistance: null,

			/* ===== 下单前预检（价格 / 库存 / 在架）=====
			   结算页的价格只是商品页的快照，而**后端是照客户端传的 price 落库的**。
			   商家中途改价/下架/卖完，客户端若还拿旧快照提交，就会悄悄成交一个错价或买不到的商品，
			   所以进门先用服务端最新数据逐条核对一遍，结果放在 itemStates 里如实显示。 */
			checking: false,
			checked: false,
			// 是否已完成支付（用于区分「已生成待付款单」与「已付款」）
			paid: false,
		}
	},
	computed: {
		selectedAddress() {
			return this.addresses.find((a) => a.id === this.selectedAddressId) || null
		},
		/** 表单里是否已有坐标：没选过点就不传坐标，免得把后端已有坐标覆盖成空 */
		hasAddrCoord() {
			const lat = Number(this.addrForm.latitude)
			const lng = Number(this.addrForm.longitude)
			return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)
		},
		/** 传给内嵌地图的当前坐标；没选过点是 null，组件自己去找默认中心 */
		/** 表单里是否已有坐标 */
		addrHasCoord() {
			const lat = Number(this.addrForm.latitude)
			const lng = Number(this.addrForm.longitude)
			return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)
		},
		/** 弹窗地图当前坐标 */
		addrPickCoord() {
			if (this.addrPick.latitude === null || this.addrPick.longitude === null) return null
			return { latitude: Number(this.addrPick.latitude), longitude: Number(this.addrPick.longitude) }
		},
		/** 弹窗里的省市区文字 */
		addrPickRegionText() {
			return [this.addrPick.province, this.addrPick.city, this.addrPick.district].filter(Boolean).join(' ')
		},
		addrCoord() {
			if (!this.hasAddrCoord) return null
			return { latitude: Number(this.addrForm.latitude), longitude: Number(this.addrForm.longitude) }
		},
		/** 小程序原生 <map> 的门店标记（H5 用不到，走高德 JS API） */
		storeMarkers() {
			if (!this.storePoint) return []
			return [
				{
					id: 1,
					latitude: this.storePoint.lat,
					longitude: this.storePoint.lng,
					title: (this.shopInfo && this.shopInfo.name) || '商家门店',
					width: 24,
					height: 32,
				},
			]
		},
		/** 「距您 xxx」文案：定位没拿到就空串，模板里用兜底句代替 */
		distanceText() {
			const t = formatDistance(this.storeDistance)
			return t ? `距您 ${t}` : ''
		},
		/**
		 * 商品清单（购物车多选带来的 items 优先；老缓存 /「立即购买」只有单件字段，包成一条）。
		 * 全部转成同一形状，模板与金额计算都只认这一份数据。
		 */
		goodsList() {
			const p = this.payload
			if (!p) return []
			const raw = Array.isArray(p.items) && p.items.length ? p.items : [p]
			return raw.map((it, i) => ({
				// key 要能区分同商品不同品种的两行，否则 v-for 复用节点会串行
				key: `${it.productId || 'p'}-${it.specName || ''}-${i}`,
				cartId: it.cartId || null,
				productId: Number(it.productId),
				productName: it.productName || '',
				productNo: it.productNo || '',
				specName: it.specName || '',
				price: Number(it.price) || 0,
				quantity: Number(it.quantity) > 0 ? Number(it.quantity) : 1,
				image: it.image || '',
			}))
		},
		/** 清单 + 预检结果：单价取服务端最新价（拿不到才退回快照价），并标出这一条自身的问题 */
		goodsRows() {
			return this.goodsList.map((g) => {
				const st = this.itemStates.find((s) => s.productId === g.productId) || {}
				const serverPrice = Number(st.price)
				const unitPrice =
					Number.isFinite(serverPrice) && serverPrice >= 0 ? serverPrice : g.price
				const stock = Number(st.stock)
				const shortStock =
					Number.isFinite(stock) && (stock <= 0 || g.quantity > stock)
				return {
					...g,
					// 快照里有图就用快照（可能选了不同配色），没有就用预检拿到的服务端主图
					image: g.image || st.image || '',
					unitPrice,
					unitPriceText: unitPrice.toFixed(2),
					offShelf: !!st.offShelf,
					shortStock,
					priceChanged: !!st.priceChanged,
				}
			})
		},
		/** 商品总件数（金额卡与清单标题用） */
		totalUnits() {
			return this.goodsList.reduce((n, g) => n + g.quantity, 0)
		},
		total() {
			return this.goodsRows.reduce((sum, g) => sum + g.unitPrice * g.quantity, 0)
		},
		totalText() {
			return (Number.isFinite(this.total) ? this.total : 0).toFixed(2)
		},
		// 配送/自提均免运费（当前运费恒 0）
		shippingFeeText() {
			return (0).toFixed(2)
		},
		/** 当前选中的券（在可用券里按 id 找） */
		selectedCoupon() {
			return (
				this.coupons.find((c) => c.id === this.selectedCouponId) || null
			)
		},
		/** 优惠抵扣额：选了券且满门槛才按后端同口径折算，否则 0 */
		discount() {
			const c = this.selectedCoupon
			if (!c) return 0
			if (Number(this.total) < Number(c.minAmount)) return 0
			return this.calcCouponDiscount(c, this.total)
		},
		// 应付 = 商品金额 − 优惠抵扣（运费恒 0）。口径与下单请求一致
		payTotal() {
			const base = Number.isFinite(this.total) ? this.total : 0
			return Math.max(0, base - this.discount)
		},
		payTotalText() {
			return this.payTotal.toFixed(2)
		},
		/** 清单里有没有下架的（有一条就整单下不了） */
		anyOffShelf() {
			return this.goodsRows.some((g) => g.offShelf)
		},
		/** 清单里有没有缺货 / 要的数量超过库存的 */
		outOfStockNow() {
			return this.goodsRows.some((g) => g.shortStock)
		},
		/** 清单里有没有价格被商家改过的 */
		anyPriceChanged() {
			return this.goodsRows.some((g) => g.priceChanged)
		},
		/** 预检提示条：只在真的有变化/问题时出现，一切正常就不打扰 */
		checkNotice() {
			if (this.anyOffShelf) {
				const names = this.goodsRows.filter((g) => g.offShelf).map((g) => `「${g.productName}」`).join('')
				return { tone: 'error', icon: '🚫', text: `${names}已下架，无法下单` }
			}
			if (this.outOfStockNow) {
				const names = this.goodsRows.filter((g) => g.shortStock).map((g) => `「${g.productName}」`).join('')
				return { tone: 'error', icon: '📦', text: `${names}库存不足，无法下单（可返回调整数量）` }
			}
			if (this.anyPriceChanged) {
				const changed = this.goodsRows.filter((g) => g.priceChanged)
				const text =
					changed.length === 1
						? `「${changed[0].productName}」价格已更新为 ￥${changed[0].unitPriceText}，将按新价格下单`
						: `有 ${changed.length} 件商品价格已更新，将按最新价格下单`
				return { tone: 'warn', icon: '💡', text }
			}
			return null
		},
		canSubmit() {
			return !!this.payload && this.checked && !this.anyOffShelf && !this.outOfStockNow
		},
		submitText() {
			if (this.submitting) return '提交中...'
			if (this.checking) return '核对中...'
			if (this.anyOffShelf) return '商品已下架'
			if (this.outOfStockNow) return '库存不足'
			return '提交订单'
		},
		/** 店铺名：拿不到店铺资料时如实退回「商家 #id」，不编一个店名 */
		shopNameText() {
			if (this.shopInfo && this.shopInfo.name) return this.shopInfo.name
			const id = this.payload && this.payload.merchantId
			return id ? `商家 #${id}` : '商家'
		},
		/** 店铺完整地址（含省市） */
		shopAddressText() {
			return (this.shopInfo && (this.shopInfo.address || this.shopInfo.storeAddress)) || ''
		},
		shopHoursText() {
			const s = this.shopInfo || {}
			if (!s.openTime && !s.closeTime) return ''
			return `营业时间 ${s.openTime || '--'} - ${s.closeTime || '--'}`
		},
		/**
		 * 预计送达 / 备货时间。
		 * ⚠ 这是**按常规时效的估算**，平台没有真实运力数据，文案里必须写明是估算，
		 *   不能让用户当成商家的承诺（与项目里「不编造时间」的一贯口径一致）。
		 */
		etaText() {
			if (this.delivery === 'pickup') {
				return '约 2 小时内备货完成（以商家通知为准）'
			}
			const end = new Date(Date.now() + 3 * 24 * 3600 * 1000)
			return `${end.getMonth() + 1} 月 ${end.getDate()} 日 前送达（按常规时效估算，以商家实际发货为准）`
		},
		deliveryText() {
			return this.delivery === 'express' ? '配送：快递' : '配送：门店自取'
		},
	},
	methods: {
		/**
		 * 模板里要用 fullImage 拼图片绝对地址，必须挂在 methods 上。
		 * import 进来的只是一个模块变量，options API 的模板取不到 ——
		 * 之前商品快照都没图（走首字占位）所以没触发，一接服务端主图就
		 * 报 `_ctx.fullImage is not a function`、整张清单渲染不出来。
		 */
		fullImage,
		/* ===== 悬浮滚动键 ===== */
		measurePage() {
			try {
				const info = uni.getSystemInfoSync()
				this.winH = Number(info && info.windowHeight) || 0
			} catch (e) {
				this.winH = 0
			}
			uni.createSelectorQuery()
				.in(this)
				.select('.checkout')
				.boundingClientRect((r) => {
					// 内容高度拿不到（首帧还没排完）就当成不可滚动，下次数据变了再量
					this.contentH = r && r.height ? Math.round(r.height) : 0
					this.updateFab()
				})
				.exec()
		},
		/** 内容比视口高出 80px 以上才值得出现按钮，否则纯属挡视线 */
		updateFab() {
			const canScroll = this.contentH - this.winH > 80
			this.scrollFabVisible = canScroll
			this.atBottom = canScroll && this.scrollTop + this.winH >= this.contentH - 40
		},
		/** 未到底 → 翻到底；已到底 → 回顶部 */
		scrollToggle() {
			uni.pageScrollTo({ scrollTop: this.atBottom ? 0 : this.contentH, duration: 260 })
		},
		addrFull(a) {
			return [a && a.province, a && a.city, a && a.district, a && a.detail]
				.filter(Boolean)
				.join('')
		},
		/**
		 * 折扣额计算，与后端 coupons.service.ts 的 calcDiscount 同口径：
		 * percent = 金额 × (1 − value/10)（value 表示几折）；fixed = min(面额, 金额)。
		 * 仅用于页面展示预估，下单仍以后端在事务内重算为准。
		 */
		calcCouponDiscount(coupon, amount) {
			const base = Math.max(0, Number(amount) || 0)
			if (coupon.type === 'percent') {
				const rate = Math.min(10, Math.max(0, Number(coupon.value) || 0)) / 10
				return Math.round(base * (1 - rate) * 100) / 100
			}
			return Math.round(Math.min(base, Number(coupon.value) || 0) * 100) / 100
		},
		/** 把券字段翻译成展示文案（面额/门槛/范围/有效期），模板里不写逻辑 */
		couponView(c) {
			const isPercent = c.type === 'percent'
			const value = Number(c.value) || 0
			const min = Number(c.minAmount) || 0
			const fmt = (d) => {
				if (!d) return ''
				const dt = new Date(d)
				if (Number.isNaN(dt.getTime())) return ''
				const p = (n) => String(n).padStart(2, '0')
				return `${dt.getFullYear()}.${p(dt.getMonth() + 1)}.${p(dt.getDate())}`
			}
			const end = fmt(c.endAt)
			return {
				value: isPercent ? String(value) : value.toFixed(2),
				threshold: min > 0 ? `满 ￥${min.toFixed(0)} 可用` : '无门槛',
				badge: isPercent ? '折扣券' : '满减券',
				scope:
					c.scope === 'category' && c.category
						? `仅限「${c.category}」类目`
						: '全场通用',
				valid: end ? `有效期至 ${end}` : '长期有效',
			}
		},
		async loadCoupons() {
			const userId = uni.getStorageSync('userId')
			if (!userId) return
			try {
				const res = await getMyCoupons(userId, 'usable')
				this.coupons = (res && res.list) || []
				// 之前选的券已失效则重置，避免带着一张用不了的券去下单
				if (
					this.selectedCouponId &&
					!this.coupons.some((c) => c.id === this.selectedCouponId)
				) {
					this.selectedCouponId = null
				}
			} catch (err) {
				this.coupons = []
			}
		},
		pickCoupon(c) {
			if (!c) {
				this.selectedCouponId = null
				this.couponSheet = false
				return
			}
			// 未满门槛的券不可选（类目券无法在客户端判定，交给后端兜底）
			if (Number(this.total) < Number(c.minAmount)) return
			this.selectedCouponId = c.id
			this.couponSheet = false
		},
		/**
		 * 归一化商品编号（下单接口的 productNo 字段）。
		 *
		 * 后端对这个字段的要求是：**非空字符串、≤50 字符**。少传 / 传空 / 传数字
		 * 都会被 class-validator 一次性报三条错（should not be empty、must be a string、
		 * must be shorter than or equal to 50 characters），订单直接 400 下不来。
		 *
		 * 取值优先级：
		 *   1. 商品页带过来的真实编号（Product 实体的 productId，形如 SP2026…）；
		 *   2. 商品详情接口现拉的编号（旧版本存进本地缓存的 payload 里可能没有这一项）；
		 *   3. 最后才退回数字主键 —— 聊胜于无，至少保证字段非空。
		 */
		normalizeProductNo(item) {
			const g = item || this.goodsList[0] || {}
			const st = this.itemStates.find((s) => s.productId === g.productId)
			const raw = g.productNo || (st && st.productNo) || g.productId
			const text = raw == null ? '' : String(raw).trim()
			// 截断是为了不撞 @MaxLength(50)：编号列本身是 varchar(50)，正常不会超
			return text.slice(0, 50)
		},
		/**
		 * 单条明细的服务端口径：从商品详情里算出「这一条该多少钱、还有多少库存、在不在架」。
		 * 口径与商品页（pages/product/index.vue）保持一致：
		 *   单品价 = 所选品种价 ?? 商品价；库存 = 所选品种库存 ?? 商品库存
		 *   套餐价 = 单品价 + Σ(套餐内其它商品 单价 × 数量)（本商品那一项按所选品种价算，不重复计入）
		 * specName 形如「官方标配 · 白色」（套餐名 · 品种名），所以按名字回查匹配。
		 */
		resolveServerItem(data, specName) {
			const parts = String(specName || '')
				.split('·')
				.map((s) => s.trim())
				.filter(Boolean)
			const specList = Array.isArray(data && data.specs) ? data.specs : []
			const bundleList = Array.isArray(data && data.bundles) ? data.bundles : []
			const spec = parts.length ? specList.find((s) => s.name === parts[parts.length - 1]) : null
			const bundle = parts.length > 1 ? bundleList.find((b) => b.name === parts[0]) : null

			const basePrice = Number(data && data.price)
			const activePrice = spec && spec.price != null ? Number(spec.price) : basePrice
			const activeStock =
				spec && spec.stock != null ? Number(spec.stock) : Number(data && data.stock)

			let price = activePrice
			if (bundle) {
				const extra = (Array.isArray(bundle.items) ? bundle.items : [])
					.filter((it) => Number(it && it.productId) !== Number(data && data.id))
					.reduce(
						(sum, it) =>
							sum + Number((it && it.price) || 0) * Math.max(1, Number((it && it.quantity) || 1)),
						0
					)
				price = activePrice + extra
			}

			return {
				price: Number.isFinite(price) ? price : null,
				stock: Number.isFinite(activeStock) ? activeStock : null,
				offShelf: (data && data.status) === 'off',
			}
		},
		/**
		 * 下单前预检：逐条明细拉一次商品详情，核对「在架 / 库存 / 价格」，顺带补商品编号。
		 *
		 * 为什么要做：结算页的单价来自商品页的快照，而**后端下单是照客户端传的 price 落库的**。
		 * 其间商家改价、下架或卖光，客户端还拿旧快照提交，就会悄悄成交一个错价 / 买不到的商品。
		 * 所以进页面先用服务端最新数据重算一遍，价格以服务端为准，并在页面上如实提示。
		 */
		async loadServerProduct() {
			const list = this.goodsList
			if (!list.length) return
			this.checking = true
			try {
				const states = []
				for (const g of list) {
					const st = {
						productId: g.productId,
						// 拿不到服务端价时先按快照价，供 goodsRows 兜底展示
						price: g.price,
						stock: null,
						offShelf: false,
						priceChanged: false,
						productNo: g.productNo || '',
						/** 服务端主图：购物车/「立即购买」的快照常常没带图，靠它把商品图补上 */
						image: '',
					}
					try {
						const data = await getProductDetail(g.productId)
						const resolved = this.resolveServerItem(data, g.specName)
						if (resolved.price != null) st.price = resolved.price
						st.stock = resolved.stock
						st.offShelf = resolved.offShelf
						st.priceChanged =
							resolved.price != null && Math.abs(resolved.price - g.price) > 0.001
						// 主图优先取 image，没有再退回相册第一张
						const img = (data && (data.image || (Array.isArray(data.images) ? data.images[0] : ''))) || ''
						st.image = img
						// 顺带补商品编号：详情接口的 productId 就是「编号」字符串（别再和数字主键搞混）
						const no = data && (data.productNo || data.productId)
						if (no) st.productNo = String(no)
					} catch (e) {
						// 单条查不到（网络/接口异常）不该把用户拦死：放行，仍由后端校验兜底
					}
					states.push(st)
				}
				this.itemStates = states
			} finally {
				this.checked = true
				this.checking = false
			}
		},
		goBack() {
			uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
		},
		async doLogin() {
			const { username, password } = this.loginForm
			if (!username.trim() || !password.trim()) {
				uni.showToast({ title: '请输入账号和密码', icon: 'none' })
				return
			}
			if (this.loginLoading) return
			this.loginLoading = true
			try {
				const res = await login({ username: username.trim(), password })
				const token = res && res.accessToken
				if (!token) throw new Error('登录失败，未获取到令牌')
				uni.setStorageSync('token', token)
				uni.setStorageSync('userId', res.user && res.user.id)
				this.loggedIn = true
				this.loadAddresses()
			} catch (err) {
				uni.showToast({ title: (err && err.message) || '登录失败', icon: 'none' })
			} finally {
				this.loginLoading = false
			}
		},
		async loadAddresses() {
			const userId = uni.getStorageSync('userId')
			if (!userId) return
			this.addressLoading = true
			try {
				const res = await getAddressList({ userId })
				this.addresses = (res && res.list) || []
				const preferred =
					this.addresses.find((a) => a.isDefault) || this.addresses[0]
				this.selectedAddressId = preferred ? preferred.id : null
			} catch (err) {
				uni.showToast({ title: (err && err.message) || '获取地址失败', icon: 'none' })
			} finally {
				this.addressLoading = false
			}
		},
		openAddAddr() {
			this.addrForm = {
				name: '',
				phone: '',
				province: '',
				city: '',
				district: '',
				detail: '',
				latitude: null,
				longitude: null,
			}
			this.resetAddrMapState()
			this.addrFormVisible = true
		},
		/** 打开表单时把地图相关的一次性状态清干净（否则会带着上一次的搜索词/去重缓存进来） */
		resetAddrMapState() {
			this.addrSearchKw = ''
			this.mapVisible = false
			this.addrSearching = false
			clearTimeout(this._addrSearchTimer)
			this._addrLastKw = ''
		},
		/**
		 * 内嵌地图回传（H5 拖动停下自动识别 / 非 H5 系统选点）。
		 * 省市区是逆地理编码的结果，比按字符串拆准，直接用。
		 */
		/**
		 * 点「收货位置」按钮：APP/小程序直接调起系统地图选点界面并回填；
		 * H5 没有原生选点能力，退回页内地图弹窗。
		 */
		async openMapPicker() {
			// #ifndef H5
			try {
				const loc = await pickLocation()
				if (!loc) return
				// ⚠ 必须走 normalizePicked：自绘选点页回的是 formattedAddress，系统选点页回的是 address，
				//   这里原先只读 loc.address，于是「省市区全空、只有详细地址」。
				const picked = normalizePicked(loc)
				if (!picked) return
				if (picked.province) this.addrForm.province = picked.province
				if (picked.city) this.addrForm.city = picked.city
				if (picked.district) this.addrForm.district = picked.district
				if (!String(this.addrForm.detail || '').trim() && picked.detail) {
					this.addrForm.detail = picked.detail
				}
				if (Number.isFinite(picked.latitude) && Number.isFinite(picked.longitude)) {
					this.addrForm.latitude = picked.latitude
					this.addrForm.longitude = picked.longitude
				}
			} catch (e) {
				uni.showToast({ title: (e && e.message) || '选点失败', icon: 'none' })
			}
			return
			// #endif
			// #ifdef H5
			this.addrPick = {
				latitude: this.addrForm.latitude ?? null,
				longitude: this.addrForm.longitude ?? null,
				province: this.addrForm.province || '',
				city: this.addrForm.city || '',
				district: this.addrForm.district || '',
				detail: this.addrForm.detail || '',
			}
			this.mapVisible = true
			// #endif
		},
		closeMapPicker() {
			this.mapVisible = false
		},
		/** 弹窗里拖动/搜索：只写 addrPick，确认才落表单 */
		onAddrPickChange(res) {
			if (!res) return
			if (res.province) this.addrPick.province = res.province
			if (res.city) this.addrPick.city = res.city
			if (res.district) this.addrPick.district = res.district
			if (res.detail) this.addrPick.detail = res.detail
			if (Number.isFinite(Number(res.latitude)) && Number.isFinite(Number(res.longitude))) {
				this.addrPick.latitude = Number(res.latitude)
				this.addrPick.longitude = Number(res.longitude)
			}
		},
		confirmAddrPick() {
			if (!this.addrPick.province && this.addrPick.latitude === null) {
				uni.showToast({ title: '先在地图上选个位置', icon: 'none' })
				return
			}
			if (this.addrPick.province) this.addrForm.province = this.addrPick.province
			if (this.addrPick.city) this.addrForm.city = this.addrPick.city
			if (this.addrPick.district) this.addrForm.district = this.addrPick.district
			if (!String(this.addrForm.detail || '').trim() && this.addrPick.detail) {
				this.addrForm.detail = this.addrPick.detail
			}
			if (this.addrPick.latitude !== null) this.addrForm.latitude = this.addrPick.latitude
			if (this.addrPick.longitude !== null) this.addrForm.longitude = this.addrPick.longitude
			this.mapVisible = false
		},
		/**
		 * 搜索框输入：等用户停手 0.8 秒再去搜。
		 * 不逐字就搜 —— 「深」「深圳」「深圳大」会连发 3 次请求，既费配额又跳来跳去。
		 */
		onAddrSearchInput(e) {
			this.addrSearchKw = e.detail.value
			clearTimeout(this._addrSearchTimer)
			this._addrSearchTimer = setTimeout(() => this.runAddrSearch(), 800)
		},
		/** 回车：立刻搜，不等防抖 */
		doAddrSearchNow() {
			clearTimeout(this._addrSearchTimer)
			this.runAddrSearch(true)
		},
		clearAddrSearch() {
			this.addrSearchKw = ''
			this._addrLastKw = ''
			clearTimeout(this._addrSearchTimer)
		},
		/**
		 * 关键词 → 地图跳过去（搜索面板的能力由内嵌地图组件的 searchByKeyword 提供）。
		 * 回填策略：省市区跟搜索结果走，详细地址只在空着时补。
		 */
		async runAddrSearch(force = false) {
			const kw = this.addrSearchKw.trim()
			if (kw.length < 2) {
				if (force) uni.showToast({ title: '至少输入 2 个字', icon: 'none' })
				return
			}
			if (this.addrSearching) return
			if (!force && kw === this._addrLastKw) return
			if (!this.mapVisible) {
				this.openMapPicker()
				await this.$nextTick()
			}
			const ref = this.$refs.addrMapInline
			if (!ref || typeof ref.searchByKeyword !== 'function') return
			this._addrLastKw = kw
			this.addrSearching = true
			let res = null
			try {
				res = await ref.searchByKeyword(kw)
			} finally {
				this.addrSearching = false
			}
			if (!res) {
				uni.showToast({ title: '没找到「' + kw + '」，换个说法试试', icon: 'none' })
				return
			}
			if (res.province) this.addrPick.province = res.province
			if (res.city) this.addrPick.city = res.city
			if (res.district) this.addrPick.district = res.district
			if (res.detail && !String(this.addrPick.detail || '').trim()) {
				this.addrPick.detail = res.detail
			}
			if (Number.isFinite(Number(res.latitude)) && Number.isFinite(Number(res.longitude))) {
				this.addrPick.latitude = Number(res.latitude)
				this.addrPick.longitude = Number(res.longitude)
			}
		},
		pickAddress(a) {
			this.selectedAddressId = a.id
			this.addressSheet = false
		},
		async saveAddress() {
			const { name, phone, province, city, district, detail } = this.addrForm
			if (!name.trim() || !phone.trim() || !province.trim() || !city.trim() || !district.trim() || !detail.trim()) {
				uni.showToast({ title: '请填写完整信息', icon: 'none' })
				return
			}
			if (this.savingAddr) return
			this.savingAddr = true
			try {
				const data = {
					userId: uni.getStorageSync('userId'),
					name: name.trim(),
					phone: phone.trim(),
					province: province.trim(),
					city: city.trim(),
					district: district.trim(),
					detail: detail.trim(),
					isDefault: this.addresses.length === 0,
				}
				// 地图选过点才带坐标；没选过就不传，免得把坐标写成 null
				if (this.hasAddrCoord) {
					data.latitude = Number(this.addrForm.latitude)
					data.longitude = Number(this.addrForm.longitude)
				}
				const res = await createAddress(data)
				this.addrFormVisible = false
				this.resetAddrMapState()
				this.loadAddresses()
				if (res && res.id) this.selectedAddressId = res.id
				uni.showToast({ title: '已保存并使用', icon: 'none' })
			} catch (err) {
				uni.showToast({ title: (err && err.message) || '保存地址失败', icon: 'none' })
			} finally {
				this.savingAddr = false
			}
		},
		// 切换配送方式：门店自取需先准备好商家门店地址
		switchDelivery(mode) {
			if (this.delivery === mode) return
			this.delivery = mode
			if (mode === 'pickup') this.loadShopInfo()
		},
		// 拉取商家门店信息（公开接口，返回 storeAddress + 经纬度）
		async loadShopInfo() {
			const id = this.payload && this.payload.merchantId
			if (!id || this.shopLoading) return
			this.shopLoading = true
			try {
				const data = await getShopInfo(id)
				this.shopInfo = data || null
				// 商家填了经纬度才有地图 / 距离 / 导航；老店铺没填就只显示文字地址
				const lat = Number(data && data.latitude)
				const lng = Number(data && data.longitude)
				if (data && Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
					this.storePoint = { lat, lng }
					this.$nextTick(() => {
						this.initStoreMap()
						this.computeDistance()
					})
				} else {
					this.storePoint = null
				}
			} catch (e) {
				this.shopInfo = null
			} finally {
				this.shopLoading = false
			}
		},
		/**
		 * 自提模式的门店小地图。
		 * H5 用高德 JS API 直接渲染（只读展示为主，可拖动）；小程序端模板里用的是
		 * uni 原生 <map>，这里什么都不用做。SDK 挂了就静默放弃 —— 文字地址仍在，
		 * 「到这去」也仍能跳系统地图，不能因为地图加载失败把下单卡死。
		 */
		async initStoreMap() {
			// #ifdef H5
			if (!this.storePoint) return
			const box = this.$refs.storeMapBox
			if (!box) return
			const el = box.$el || box
			const center = [this.storePoint.lng, this.storePoint.lat]
			try {
				const AMap = await loadAMap()
				if (!this.$refs.storeMapBox || !this.storePoint) return
				if (el.__amapInstance) {
					el.__amapInstance.setCenter(center)
					return
				}
				// ⚠ 高德只接受真实 <div>：uni 的 <view> 渲染成 <uni-view> 自定义元素，
				// 直接传进去会抛「Map container div not exist」→ 地图一片空白。
				// （map-picker-h5.vue 同款坑，往里垫一层 100% 的 div 就好）
				let holder = el.__amapHolder
				if (!holder || !holder.isConnected) {
					holder = document.createElement('div')
					holder.style.cssText = 'width:100%;height:100%'
					el.appendChild(holder)
					el.__amapHolder = holder
				}
				const map = new AMap.Map(holder, {
					zoom: 15,
					center,
					zoomEnable: false,
					keyboardEnable: false,
				})
				new AMap.Marker({
					position: center,
					map,
					title: (this.shopInfo && this.shopInfo.name) || '商家门店',
				})
				el.__amapInstance = map
			} catch (e) {
				/* 高德没加载出来：文字地址照旧，不打扰下单 */
			}
			// #endif
		},
		/**
		 * 算我到门店的直线距离。定位失败 / 漂移出离谱坐标（>1000km）→ 距离保持 null，
		 * 界面上那句「位置见上图」兜底，绝不显示一个假距离。
		 */
		computeDistance() {
			if (!this.storePoint) return
			const { lat, lng } = this.storePoint
			// #ifdef H5
			if (typeof navigator === 'object' && navigator.geolocation) {
				navigator.geolocation.getCurrentPosition(
					(pos) => {
						const d = haversine(pos.coords.latitude, pos.coords.longitude, lat, lng)
						this.storeDistance = d > 1000000 ? null : d
					},
					() => {
						this.storeDistance = null
					},
					{ timeout: 5000, maximumAge: 300000, enableHighAccuracy: false },
				)
			}
			// #endif
			// #ifndef H5
			uni.getLocation({
				type: 'gcj02',
				success: (res) => {
					this.storeDistance = haversine(res.latitude, res.longitude, lat, lng)
				},
				fail: () => {
					this.storeDistance = null
				},
			})
			// #endif
		},
		/** 「到这去」：小程序直接打开系统地图（uni.openLocation），H5 打开高德 marker 页 */
		goStore() {
			if (!this.storePoint) return
			const { lat, lng } = this.storePoint
			const name = (this.shopInfo && this.shopInfo.name) || '商家门店'
			const address = (this.shopInfo && this.shopInfo.storeAddress) || ''
			// #ifndef H5
			uni.openLocation({
				latitude: lat,
				longitude: lng,
				name,
				address,
				scale: 16,
				fail: () => uni.showToast({ title: '打开地图失败', icon: 'none' }),
			})
			// #endif
			// #ifdef H5
			window.open(
				`https://uri.amap.com/marker?position=${lng},${lat}&name=${encodeURIComponent(name)}&src=checkout&callnative=1`,
				'_blank',
			)
			// #endif
		},
		/**
		 * 提交订单：先把地址/预检这两道关过了，再落一笔「待付款」单，最后开收银台。
		 * （未支付就退出收银台，单子保持「待付款」，与真实电商一致）
		 */
		async submitOrder() {
			if (this.submitting) return
			if (!this.payload) return
			if (this.delivery === 'express' && !this.selectedAddressId) {
				uni.showToast({ title: '请先选择收货地址', icon: 'none' })
				return
			}
			// 已建过待付款单（中途退出收银台又回来）不再重复下单，直接重新打开收银台
			if (this.createdOrderId) {
				this.paymentSheet = true
				return
			}
			// 还没预检过（比如网络慢时用户手快）先补一次，避免拿旧价/缺货商品下单
			if (!this.checked) {
				uni.showLoading({ title: '核对商品中', mask: true })
				await this.loadServerProduct()
				uni.hideLoading()
			}
			if (this.anyOffShelf) {
				uni.showToast({ title: '有商品已下架，无法下单', icon: 'none' })
				return
			}
			if (this.outOfStockNow) {
				uni.showToast({ title: '有商品库存不足，无法下单', icon: 'none' })
				return
			}
			// 发票抬头是随订单存证的信息，不能留空就提交
			if (this.invoiceType !== 'none' && !this.invoice.title.trim()) {
				uni.showToast({ title: this.invoiceType === 'company' ? '请填写单位名称' : '请填写发票抬头', icon: 'none' })
				return
			}
			if (this.invoiceType === 'company' && !this.invoice.taxNo.trim()) {
				uni.showToast({ title: '请填写纳税人识别号', icon: 'none' })
				return
			}
			this.createPendingOrder()
		},
		/**
		 * 门店自取要一起下单的门店快照。
		 * 只传拿得到的字段：店铺资料没拉到时宁可不传，也不编一个门店地址落进订单。
		 */
		storeSnapshot() {
			const s = this.shopInfo || {}
			const lat = Number(s.latitude)
			const lng = Number(s.longitude)
			return {
				...(s.name ? { storeName: String(s.name).slice(0, 100) } : {}),
				...(s.storeAddress ? { storeAddress: String(s.storeAddress).slice(0, 255) } : {}),
				...(Number.isFinite(lat) && lat !== 0 ? { storeLatitude: lat } : {}),
				...(Number.isFinite(lng) && lng !== 0 ? { storeLongitude: lng } : {}),
			}
		},
		async createPendingOrder() {
			this.submitting = true
			try {
				const isPickup = this.delivery === 'pickup'
				const extras = [this.deliveryText]
				if (isPickup) {
					const s = this.shopInfo || {}
					extras.push((`自取门店：${s.name || ''} ${s.storeAddress || ''}`).trim())
				} else {
					const address = this.selectedAddress
					extras.push(address ? `收货：${address.name} ${address.phone} ${this.addrFull(address)}` : '')
				}

				/*
				 * 明细按 goodsRows 组装：用的是预检后的服务端价（拿不到才退回快照价），
				 * 数量与件数也以清单为准 —— 后端按这份 items 扣库存、算金额。
				 * 顶部那几项单件字段取第一条明细，兼容后端订单表的单件列（商家端/统计仍在读）。
				 */
				const items = this.goodsRows.map((g) => ({
					productId: g.productId,
					productName: g.productName,
					productNo: this.normalizeProductNo(g),
					specName: g.specName,
					price: g.unitPrice,
					quantity: g.quantity,
				}))
				const first = items[0]

				const order = await createOrder({
					userId: uni.getStorageSync('userId'),
					merchantId: this.payload.merchantId,
					productId: first.productId,
					productName: first.productName,
					productNo: first.productNo,
					specName: first.specName,
					price: first.price,
					quantity: first.quantity,
					// 多商品明细：后端按它逐条扣库存、算总金额
					items,
					paymentMethod: this.payment,
					// 配送方式与自取门店快照：真正落库，不再只靠备注里的字符串
					deliveryType: this.delivery,
					...(isPickup ? this.storeSnapshot() : {}),
					// 发票：none 就只传类型，等价于不开发票
					invoiceType: this.invoiceType,
					...(this.invoiceType === 'none'
						? {}
						: {
								invoiceTitle: this.invoice.title.trim(),
								...(this.invoiceType === 'company' ? { invoiceTaxNo: this.invoice.taxNo.trim() } : {}),
								...(this.invoice.email.trim() ? { invoiceEmail: this.invoice.email.trim() } : {}),
							}),
					// 选中的优惠券（user_coupons.id）；门槛按整单商品金额算，口径与后端一致
					...(this.selectedCoupon ? { couponId: this.selectedCoupon.id } : {}),
					// 门店自取不传 addressId（后端可选字段）
					...(isPickup ? {} : { addressId: this.selectedAddressId }),
					// 备注里仍保留一份配送/收货说明：老的买家端网页版与商家端
					// 是从 remark 里解析收货信息的（utils/order.js: parseRemark），
					// 结构化字段落库不代表可以断掉这条老通道。
					remark: [this.remark.trim(), ...extras.filter(Boolean)].filter(Boolean).join(' | '),
				})
				if (!order || !order.id) throw new Error('下单失败，请重试')
				this.createdOrderId = order.id
				// 单已生成，缓存不再需要，防止重进重复下单
				uni.removeStorageSync('checkout_buy')
				this.paymentSheet = true
			} catch (err) {
				// 留在本页让用户能改地址/重试；错误文案由 request() 或这里给出
				uni.showToast({ title: (err && err.message) || '下单失败，请重试', icon: 'none' })
			} finally {
				this.submitting = false
			}
		},
		/**
		 * 关闭收银台。
		 * 此时订单已经落库（待付款），只是还没付钱 —— 必须明确告诉用户「单还在」，
		 * 否则他会以为下单失败，再下一次，同一件商品就出现两笔待付款。
		 */
		closePayment() {
			if (this.paying) return
			this.paymentSheet = false
			if (this.createdOrderId && !this.paid) {
				uni.showToast({ title: '订单已生成，可在「我的订单」继续支付', icon: 'none' })
			}
		},
		// 假支付：模拟支付回调延迟，确认成功后才把订单推进到「待发货」
		confirmPay() {
			if (!this.payment || this.paying || this.submitting) return
			if (!this.createdOrderId) {
				uni.showToast({ title: '请先提交订单', icon: 'none' })
				return
			}
			this.paying = true
			setTimeout(async () => {
				this.paying = false
				this.paymentSheet = false
				await this.markPaid(this.createdOrderId)
			}, 1200)
		},
		// 假支付确认成功：把「待付款」置为「待发货」，并记下所选支付方式
		async markPaid(orderId) {
			this.submitting = true
			try {
				await updateOrder(orderId, { status: '待发货', paymentMethod: this.payment })
				this.paid = true
				// 购物车结算：支付确认成功这一刻才把这批商品从购物车删掉 ——
				// 下单后未付款中途退出收银台，商品应留在购物车（订单还只是待付款）；
				// 只有从购物车过来的明细才带 cartId，「立即购买」没有购物车记录，跳过。
				// 多商品一起结算时逐条删（后端只有一个按 id 删的接口）。
				// 单独 try/catch：清车失败不能触发下面的「支付确认失败」，否则钱已付却弹失败。
				const cartIds = this.goodsList.map((g) => g.cartId).filter(Boolean)
				for (const cartId of cartIds) {
					try {
						await deleteCartItem(cartId)
					} catch (e) {
						/* 清车失败不阻塞支付成功，购物车残留可下次再删 */
					}
				}
				// reLaunch 而非 redirectTo：清空栈，让详情页成为独立栈顶，
				// 这样在详情页点返回（navigateBack 失败）会落到兜底的「我的订单」，
				// 而不是回到 checkout 之前的商品页/购物车。
				uni.reLaunch({ url: `/pages/order/detail?id=${orderId}` })
			} catch (err) {
				/* 支付确认没成功：订单已经是「待付款」，把它交给「我的订单」页继续支付
				   （那页的「去支付」会再把状态推到待发货），不能让用户以为白付了。 */
				uni.showToast({ title: (err && err.message) || '支付确认失败', icon: 'none' })
				setTimeout(() => {
					uni.reLaunch({ url: '/pages/order/index' })
				}, 900)
			} finally {
				this.submitting = false
			}
		},
	},
	onLoad() {
		let payload = uni.getStorageSync('checkout_buy')
		// ⚠ 兜底：存储层若返回 JSON 字符串（旧版本写入 / 原生层写入），
		// 直接 { ...payload } 展开会把字符串逐字符摊开成 {"0":"{"} 这种垃圾对象，
		// merchantId/price 全丢，表现为「确认订单页什么都点不动」。先解析成对象。
		if (typeof payload === 'string') {
			try {
				payload = JSON.parse(payload)
			} catch (e) {
				payload = null
			}
		}
		if (!payload || typeof payload !== 'object' || !payload.merchantId) {
			uni.showToast({ title: '没有待结算的商品', icon: 'none' })
			this.goBack()
			return
		}
		// 价格可能在存储里变成字符串，统一转数字
		this.payload = { ...payload, price: Number(payload.price), quantity: Number(payload.quantity) }
		// 预检 + 补商品编号：一次详情请求同时解决「价格/库存/在架核对」和「旧缓存缺 productNo」
		this.loadServerProduct()
		// 预取商家门店信息，用户切到「门店自取」时可直接展示
		if (this.payload && this.payload.merchantId) this.loadShopInfo()
	},
	onShow() {
		const hasToken = !!uni.getStorageSync('token')
		this.loggedIn = hasToken
		if (hasToken) {
			this.loadAddresses()
			this.loadCoupons()
		}
	},
	onReady() {
		// 记录内容高度，用来判断「需不需要悬浮滚动键」以及「是不是已经到底了」
		this.measurePage()
	},
	onPageScroll(e) {
		this.scrollTop = Math.round((e && e.scrollTop) || 0)
		this.updateFab()
	},
}
</script>

<style lang="scss" scoped>
.checkout {
	min-height: 100vh;
	background: var(--bg-page);
	padding-bottom: 160rpx;
}

/* ===== 顶部栏 ===== */
.topbar {
	position: sticky;
	top: 0;
	z-index: 20;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	padding: calc(16rpx + var(--nav-top)) 20rpx 16rpx;
	background: rgba(255, 255, 255, 0.96);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-bottom: 1rpx solid var(--border-soft);
}

.topbar-btn {
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #f1f5f9;
	color: var(--text-1);
	font-size: 40rpx;
}

.topbar-btn.placeholder {
	background: transparent;
}

.topbar-title {
	font-size: 32rpx;
	font-weight: 700;
	color: var(--text-1);
}

.app-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	margin: 20rpx 24rpx;
	padding: 24rpx;
	box-shadow: var(--shadow-card);
}

.card-title {
	font-size: 28rpx;
	font-weight: 700;
	color: var(--text-1);
	margin-bottom: 16rpx;
}

.muted {
	font-size: 24rpx;
	color: var(--text-3);
}

/* ===== 登录 ===== */
.login-box {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.login-title {
	font-size: 34rpx;
	font-weight: 800;
	color: var(--text-1);
	margin-bottom: 8rpx;
}

.login-field {
	display: flex;
	align-items: center;
	gap: 20rpx;
	height: 96rpx;
	padding: 0 24rpx;
	border-radius: 16rpx;
	background: #f5f7fa;
	border: 2rpx solid transparent;
	transition: border-color 0.2s ease, background 0.2s ease;
}

.login-label {
	flex: none;
	width: 72rpx;
	text-align: center;
	font-size: 24rpx;
	color: var(--text-2);
}

.login-input {
	flex: 1;
	height: 100%;
	font-size: 28rpx;
	color: var(--text-1);
}

.login-submit {
	margin-top: 16rpx;
	padding: 24rpx 0;
	text-align: center;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand), var(--brand-hover));
	color: #fff;
	font-size: 28rpx;
	font-weight: 600;
	box-shadow: 0 8rpx 20rpx rgba(37, 99, 235, 0.22);
}

.login-submit.is-disabled {
	opacity: 0.6;
}

/* ===== 收货地址 ===== */
.addr-line {
	display: flex;
	align-items: center;
	gap: 20rpx;
}

.addr-avatar {
	flex: none;
	width: 76rpx;
	height: 76rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: linear-gradient(135deg, var(--brand-soft), var(--brand));
	color: #fff;
	font-size: 32rpx;
	font-weight: 700;
}

.addr-body {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.addr-main {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8rpx 14rpx;
}

.addr-name {
	font-size: 29rpx;
	font-weight: 700;
	color: var(--text-1);
}

.addr-phone {
	font-size: 24rpx;
	letter-spacing: 1rpx;
	font-variant-numeric: tabular-nums;
	color: var(--text-2);
}

.addr-full {
	font-size: 24rpx;
	line-height: 1.6;
	color: var(--text-2);
	word-break: break-all;
}

/* ===== 自提门店地图（高德 / 原生 map） ===== */
.addr-map {
	margin-top: 20rpx;
	border-radius: 16rpx;
	overflow: hidden;
	border: 1rpx solid var(--border-soft);
}

/* canvas 必须有确定高度，和退款进度弹窗同一个坑：没有高度就是 0，什么都看不见 */
.addr-map-canvas {
	width: 100%;
	height: 300rpx;
	display: block;
}

.addr-map-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding: 14rpx 20rpx;
	background: var(--bg-card);
}

.addr-map-dist {
	font-size: 23rpx;
	color: var(--text-2);
}

.addr-map-go {
	flex: none;
	padding: 8rpx 22rpx;
	border-radius: 999rpx;
	/* ⚠ 背景 --brand-soft(#3b82f6) 与原来的文字色 --brand-1(#4a6ff5) 几乎同色，
	   两个字叠在一起等于不可见（按钮看着就是一块空的蓝条）。深底必须配白字。 */
	background: var(--brand-soft);
	color: #fff;
	font-size: 23rpx;
	font-weight: 600;
	line-height: 1.4;
	white-space: nowrap; /* 「到这去 ›」整体一行，避免窄条里箭头被裁掉 */
}

.addr-arrow {
	flex: none;
	font-size: 32rpx;
	color: var(--text-3);
}

.addr-empty {
	padding: 12rpx 0;
	font-size: 27rpx;
	color: var(--brand);
}

/* ===== 配送方式（收货地址上方，快递 / 门店自取切换） ===== */
.addr-mode {
	display: flex;
	gap: 20rpx;
}

.mode-opt {
	flex: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	padding: 18rpx 0;
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-md);
	transition: border-color 0.2s, background 0.2s, color 0.2s;
}

.mode-opt.is-active {
	border-color: var(--brand);
	background: var(--brand-weak);
}

.mode-name {
	font-size: 26rpx;
	font-weight: 700;
	color: var(--text-1);
}

.mode-opt.is-active .mode-name {
	color: var(--brand);
}

/* 商家地址卡片里的「自提」角标 */
.addr-tag {
	flex: none;
	padding: 2rpx 12rpx;
	border-radius: 999rpx;
	background: var(--brand-weak);
	color: var(--brand);
	font-size: 20rpx;
	line-height: 1.6;
}

/* ===== 下单前预检提示条 =====
   只在下单前真的出问题时出现：变价（warn）/ 缺货 · 已下架（error） */
.notice-card {
	display: flex;
	align-items: flex-start;
	gap: 14rpx;
	padding: 20rpx 24rpx;
	border: 1rpx solid transparent;
}

.notice-card.is-warn {
	background: #fffaf1;
	border-color: #fcd9a1;
}

.notice-card.is-error {
	background: #fef2f2;
	border-color: #fbc9c9;
}

.notice-icon {
	flex: none;
	font-size: 28rpx;
	line-height: 1.5;
}

.notice-text {
	flex: 1;
	min-width: 0;
	font-size: 25rpx;
	line-height: 1.5;
	color: var(--text-1);
}

.notice-card.is-error .notice-text {
	color: var(--price);
}

/* ===== 收银台（假支付） ===== */
.pay-sheet {
	border-radius: 28rpx 28rpx 0 0;
}

.pay-box {
	padding: 32rpx 40rpx 28rpx;
}

.pay-box-label {
	display: block;
	text-align: center;
	font-size: 24rpx;
	color: var(--text-2);
}

.pay-box-amount {
	display: flex;
	align-items: baseline;
	justify-content: center;
	gap: 6rpx;
	margin-top: 10rpx;
	font-size: 64rpx;
	font-weight: 800;
	color: var(--text-1);
}

.pay-box-symbol {
	font-size: 36rpx;
	font-weight: 700;
}

.pay-methods {
	display: flex;
	flex-direction: column;
	gap: 16rpx;
	margin-top: 28rpx;
}

.pay-method {
	display: flex;
	align-items: center;
	gap: 18rpx;
	padding: 22rpx 24rpx;
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-md);
	transition: border-color 0.2s, background 0.2s;
}

.pay-method.is-active {
	border-color: var(--brand);
	background: var(--brand-weak);
}

.pm-icon {
	flex: none;
	width: 52rpx;
	height: 52rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 14rpx;
	color: #fff;
	font-size: 28rpx;
	font-weight: 700;
}

.pm-alipay {
	background: linear-gradient(135deg, #3d8dff, #1677ff);
}

.pm-wechat {
	background: linear-gradient(135deg, #07c160, #06ad56);
}

.pm-member {
	background: linear-gradient(135deg, #f59e0b, #d97706);
}

.pm-name {
	flex: 1;
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
}

.pm-check {
	flex: none;
	font-size: 30rpx;
	color: var(--brand);
}

.pay-confirm {
	/* ⚠ 不用固定 height 撑按钮：H5 上 fixed height + flex 居中的 <text>
	   行框比字形高，中文上缘高、下缘深，底部字会被裁掉（「确认支付」下面一截没了）。
	   改用内边距 + line-height:1 让按钮按内容天然撑高，字形永远装得下。 */
	margin: 8rpx 24rpx 20rpx;
	padding: 27rpx 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand), var(--brand-hover));
	color: #fff;
	font-size: 30rpx;
	font-weight: 700;
	line-height: 1;
	box-shadow: 0 6rpx 18rpx rgba(22, 119, 255, 0.3);
	transition: opacity 0.2s;
}

.pay-confirm.is-loading {
	opacity: 0.65;
}

/* ===== 悬浮滚动键（照 UI 图底部的 ↓ 圆钮） =====
 * 固定在下单栏上方居中，白底 + 轻阴影；页面不够长时直接不渲染。 */
.scroll-fab {
	position: fixed;
	left: 50%;
	bottom: calc(150rpx + env(safe-area-inset-bottom));
	z-index: 30;
	width: 76rpx;
	height: 76rpx;
	margin-left: -38rpx;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.16);
	display: flex;
	align-items: center;
	justify-content: center;
}

.scroll-fab-ic {
	font-size: 30rpx;
	line-height: 1;
	color: var(--text-2);
}

/* ===== 商品清单 ===== */
.goods-row {
	display: flex;
	gap: 20rpx;
}

.goods-img {
	flex: none;
	width: 120rpx;
	height: 120rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: #eef2f7;
	display: flex;
	align-items: center;
	justify-content: center;
}

.goods-pic {
	width: 100%;
	height: 100%;
}

.img-fallback {
	font-size: 36rpx;
	color: #b6bfcc;
}

.goods-meta {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

/* 名字 + 角标同行：名字吃掉剩余宽度并单行省略，角标永远可见 */
.goods-head {
	display: flex;
	align-items: center;
	gap: 10rpx;
	min-width: 0;
}

.goods-name {
	flex: 1;
	min-width: 0;
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
	line-height: 1.4;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.goods-spec {
	font-size: 23rpx;
	color: var(--brand);
}

.goods-sub {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	margin-top: auto;
}

.goods-price {
	font-size: 30rpx;
	font-weight: 800;
	color: var(--price);
}

.goods-qty {
	font-size: 24rpx;
	color: var(--text-3);
}

/* 多商品：第二条起用分隔线隔开，不用每个商品各自一张卡 */
.goods-row + .goods-row {
	margin-top: 24rpx;
	padding-top: 24rpx;
	border-top: 1rpx solid var(--border-soft);
}

/* 单条商品的异常角标（下架 / 缺货 / 价格变了）—— 跟随名字同行，小圆角贴片 */
.goods-tag {
	flex: none;
	padding: 2rpx 12rpx;
	border-radius: 6rpx;
	font-size: 19rpx;
	font-weight: 600;
	line-height: 1.7;
	white-space: nowrap;
}

.goods-tag.is-error {
	background: #fef2f2;
	color: var(--price);
}

.goods-tag.is-warn {
	background: #fff5e6;
	color: #d9821b;
}

/* ===== 预计送达 / 备货 ===== */
.eta-row {
	display: flex;
	align-items: flex-start;
	gap: 14rpx;
	margin-top: 18rpx;
	padding-top: 18rpx;
	border-top: 1rpx solid var(--border-soft);
}

.eta-label {
	flex: none;
	font-size: 24rpx;
	color: var(--text-2);
}

.eta-val {
	flex: 1;
	font-size: 24rpx;
	line-height: 1.5;
	color: var(--text-1);
}

/* ===== 备注 ===== */
.remark-input {
	width: 100%;
	box-sizing: border-box;
	min-height: 72rpx;
	font-size: 26rpx;
	line-height: 1.6;
	color: var(--text-1);
}

/* ===== 金额 ===== */
.fee-card {
	display: flex;
	flex-direction: column;
	gap: 14rpx;
}

.fee-row {
	display: flex;
	justify-content: space-between;
	font-size: 26rpx;
	color: var(--text-1);
}

.fee-row .free {
	color: var(--success);
}

.fee-row .discount {
	color: var(--price);
}

.fee-row.coupon-row {
	align-items: center;
}

.coupon-choose {
	color: var(--brand);
	font-weight: 600;
}

.coupon-selected {
	color: var(--price);
	font-weight: 700;
}

.fee-total {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	padding-top: 14rpx;
	border-top: 1rpx solid var(--border-soft);
}

.fee-total-label {
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
}

.fee-total-amount {
	font-size: 36rpx;
	font-weight: 800;
	color: var(--price);
}

/* ===== 底部操作栏 ===== */
.actionbar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 20;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 20rpx;
	padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
	background: rgba(255, 255, 255, 0.96);
	backdrop-filter: saturate(180%) blur(12rpx);
	box-shadow: 0 -4rpx 20rpx rgba(15, 23, 42, 0.06);
}

.actionbar-total {
	font-size: 24rpx;
	color: var(--text-2);
}

.actionbar-total .amount {
	font-size: 40rpx;
	font-weight: 800;
	color: var(--price);
}

.submit-btn {
	padding: 22rpx 56rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, #ff4d4f, #ff7875);
	color: #fff;
	font-size: 30rpx;
	font-weight: 700;
	box-shadow: 0 6rpx 18rpx rgba(255, 77, 79, 0.3);
}

.submit-btn.is-disabled {
	opacity: 0.65;
}

/* ===== 地址弹层 ===== */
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
	max-height: 78vh;
	background: var(--bg-card);
	border-radius: 32rpx 32rpx 0 0;
	display: flex;
	flex-direction: column;
	padding-bottom: env(safe-area-inset-bottom);
}

.sheet-head {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 24rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

.sheet-head-simple {
	justify-content: space-between;
}

.sheet-title {
	font-size: 30rpx;
	font-weight: 700;
	color: var(--text-1);
}

.sheet-close {
	flex: none;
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
	max-height: 46vh;
}

.addr-opt {
	margin: 0 24rpx;
	padding: 22rpx 20rpx;
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-md);
	margin-bottom: 16rpx;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
	transition: border-color 0.2s, background 0.2s;
}

.addr-opt.is-active {
	border-color: var(--brand);
	background: var(--brand-weak);
}

.addr-opt-main {
	display: flex;
	align-items: baseline;
	gap: 14rpx;
}

/* ===== 优惠券选择 ===== */
.coupon-opt {
	display: flex;
	align-items: center;
	gap: 18rpx;
	margin: 0 24rpx;
	padding: 20rpx;
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-md);
	margin-bottom: 16rpx;
	transition: border-color 0.2s, background 0.2s, opacity 0.2s;
}

.coupon-opt.is-active {
	border-color: var(--brand);
	background: var(--brand-weak);
}

.coupon-opt.is-off {
	opacity: 0.5;
}

.coupon-opt-left {
	flex: none;
	width: 168rpx;
	padding: 18rpx 10rpx;
	display: flex;
	align-items: baseline;
	justify-content: center;
	gap: 2rpx;
	border-radius: var(--radius-md);
	background: linear-gradient(135deg, #7b6cf6, #5b6ff5);
	color: #fff;
}

.co-symbol {
	font-size: 24rpx;
	font-weight: 700;
}

.co-value {
	font-size: 44rpx;
	font-weight: 800;
	line-height: 1;
}

.coupon-opt.is-off .coupon-opt-left {
	background: linear-gradient(135deg, #b9c1d0, #9aa3b5);
}

.coupon-opt-right {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.co-head {
	display: flex;
	align-items: center;
	gap: 10rpx;
}

.co-name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
}

.co-badge {
	flex: none;
	padding: 2rpx 10rpx;
	border-radius: 6rpx;
	background: linear-gradient(135deg, #ffc247, #ff8a1f);
	color: #fff;
	font-size: 18rpx;
	font-weight: 600;
}

.co-meta {
	font-size: 21rpx;
	color: var(--text-3);
}

.co-check {
	flex: none;
	font-size: 30rpx;
	color: var(--brand);
}

.co-off {
	flex: none;
	font-size: 20rpx;
	color: var(--text-3);
}

.coupon-clear {
	margin: 8rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
	padding: 22rpx 0;
	text-align: center;
	border-radius: 999rpx;
	border: 1.5rpx solid var(--border-strong);
	color: var(--text-2);
	font-size: 26rpx;
	font-weight: 600;
}

.addr-empty-hint {
	padding: 60rpx 24rpx;
	text-align: center;
	font-size: 24rpx;
	color: var(--text-3);
}

.addr-add-btn {
	margin: 8rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
	padding: 24rpx 0;
	text-align: center;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand), var(--brand-hover));
	color: #fff;
	font-size: 27rpx;
	font-weight: 600;
	box-shadow: 0 4rpx 16rpx rgba(22, 119, 255, 0.24);
}

/* ===== 地址表单 ===== */
.addr-form-scroll {
	max-height: 52vh;
}

.addr-form {
	padding: 12rpx 32rpx 24rpx;
}

/* 内嵌地图：H5 高德直渲、非 H5 原生 map。
   ⚠ 必须有确定高度 —— 没有高度就是 0，地图一片空白（同退款进度弹窗那个坑） */
.addr-map-card {
	height: 300rpx;
	margin-bottom: 20rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: #eef2f7;
}

/* 搜索行：输入 → 地图直接跳过去（省市区随后由地图回填） */
.addr-search {
	display: flex;
	align-items: center;
	gap: 14rpx;
	height: 80rpx;
	padding: 0 24rpx;
	margin-bottom: 8rpx;
	border-radius: 999rpx;
	background: #f4f6fa;
	box-sizing: border-box;
}

.addr-search-icon {
	flex: none;
	font-size: 24rpx;
	line-height: 1;
}

.addr-search-input {
	flex: 1;
	min-width: 0;
	height: 80rpx;
	font-size: 26rpx;
	color: var(--text-1);
}

.addr-search-clear {
	flex: none;
	padding: 0 4rpx;
	font-size: 24rpx;
	color: var(--text-3);
}

.addr-field {
	padding: 18rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.addr-field:last-child {
	border-bottom: none;
}

.addr-field-label {
	display: block;
	margin-bottom: 10rpx;
	font-size: 24rpx;
	font-weight: 600;
	color: var(--text-2);
}

.addr-input {
	height: 56rpx;
	font-size: 28rpx;
	color: var(--text-1);
}

.addr-region {
	display: flex;
	gap: 16rpx;
}

.addr-region-input {
	flex: 1;
	min-width: 0;
	padding: 0 16rpx;
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-sm);
	box-sizing: border-box;
}

.addr-region-input:first-child {
	padding-left: 0;
	border: none;
}

.addr-textarea {
	width: 100%;
	box-sizing: border-box;
	min-height: 84rpx;
	font-size: 28rpx;
	line-height: 1.6;
	color: var(--text-1);
}

.addr-form-actions {
	display: flex;
	gap: 20rpx;
	padding: 16rpx 32rpx calc(20rpx + env(safe-area-inset-bottom));
}

.addr-action {
	flex: 1;
	padding: 22rpx 0;
	text-align: center;
	border-radius: 999rpx;
	font-size: 28rpx;
	font-weight: 600;
}

.addr-action.cancel {
	border: 1.5rpx solid var(--border-strong);
	color: var(--text-2);
}

.addr-action.save {
	background: linear-gradient(135deg, var(--brand), var(--brand-hover));
	color: #fff;
}
/* ===== 收货位置按钮 ===== */
.loc-pick {
	display: flex;
	align-items: center;
	gap: 16rpx;
	margin: 8rpx 0 20rpx;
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

/* ===== 选择收货位置弹窗 ===== */
.map-mask {
	position: fixed;
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	z-index: 300;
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

.map-sheet-search {
	margin-bottom: 12rpx;
}

.map-sheet-body {
	position: relative;
	height: 420rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: #eef2f7;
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
/* ===== 收货位置按钮 ===== */
.loc-pick {
	display: flex;
	align-items: center;
	gap: 16rpx;
	margin: 8rpx 0 20rpx;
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

/* ===== 选择收货位置弹窗 ===== */
.map-mask {
	position: fixed;
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	z-index: 300;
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

.map-sheet-search {
	margin-bottom: 12rpx;
}

.map-sheet-body {
	position: relative;
	height: 420rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	background: #eef2f7;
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
