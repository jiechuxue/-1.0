<template>
	<view class="detail">
		<!-- 悬浮顶栏：压在图上，不占高度（设计图里图区是通顶的） -->
		<view class="floatbar">
			<view class="fb-btn" @click="goBack"><text class="fb-glyph">‹</text></view>
		</view>

		<view class="body">
			<!-- 加载骨架 -->
			<view v-if="loading" class="skeleton-box">
				<view class="sk-hero"></view>
				<view class="sk-card">
					<view class="sk-line w60"></view>
					<view class="sk-line w30"></view>
					<view class="sk-price"></view>
					<view class="sk-line w90"></view>
				</view>
			</view>

			<!-- 加载失败 -->
			<view v-else-if="error" class="empty">
				<text class="empty-icon">😵</text>
				<text class="empty-text">{{ error }}</text>
				<view class="empty-btn" @click="loadDetail">重新加载</view>
			</view>

			<!-- 商品不存在 -->
			<view v-else-if="!product" class="empty">
				<text class="empty-icon">🔍</text>
				<text class="empty-text">商品不存在</text>
				<view class="empty-btn" @click="goBack">返回</view>
			</view>

			<template v-else>
				<!-- 图册 swiper -->
				<swiper
					class="gallery"
					circular
					indicator-dots
					indicator-color="rgba(255,255,255,0.4)"
					indicator-active-color="#ffffff"
					:current="imageIndex"
					@change="onGalleryChange"
				>
					<swiper-item v-for="img in images" :key="img">
						<image class="gallery-img" :src="img" mode="aspectFill" @click="onTapImage" />
					</swiper-item>
					<view class="gallery-count">{{ imageIndex + 1 }}/{{ images.length }}</view>
				</swiper>

				<!-- 商品信息卡 -->
				<view class="card info-card">
					<view class="tags">
						<text v-if="conditionText" class="tag tag-blue">{{ conditionText }}</text>
						<text v-if="product.brandName" class="tag tag-brand">{{ product.brandName }}</text>
						<text v-if="product.category" class="tag tag-gray">{{ product.category }}</text>
						<text v-if="stockStatus.text" class="tag tag-stock" :class="stockStatus.tone">
							{{ stockStatus.text }}
						</text>
					</view>
					<view class="name">{{ product.name }}</view>
					<view class="price-row">
						<view class="price-left">
							<text class="price-symbol">￥</text>
							<text class="price-num tnum">{{ priceText }}</text>
							<text v-if="activeOriginalPrice" class="price-orig"><text class="del">￥{{ activeOriginalPrice.toFixed(2) }}</text></text>
						</view>
						<!-- 真实成交量，取不到就不显示（不编数字） -->
						<text v-if="soldText" class="sold tnum">{{ soldText }}</text>
					</view>
					<text v-if="product.productId" class="no tnum">编号 {{ product.productId }}</text>

					<!-- 卖点提示：仅当商品确实属于适老类目时出现（不是随手加的营销文案） -->
					<view v-if="elderTip" class="elder-tip">
						<text class="elder-tip-icon">🧡</text>
						<text class="elder-tip-text">{{ elderTip }}</text>
					</view>

					<!-- 服务承诺：横排一行，扫视快 -->
					<view class="service-row">
						<view v-for="s in services" :key="s" class="service-item">
							<text class="s-check">✓</text>
							<text class="s-text">{{ s }}</text>
						</view>
					</view>

					<!-- 配送地址：点它从底部弹出地址选择 -->
					<view class="delivery-row" @click="openAddress">
						<text class="delivery-label">配送至</text>
						<text class="delivery-addr ellipsis">{{ addressText }}</text>
						<text class="delivery-arrow">›</text>
					</view>

					<!-- 参数信息：点它弹出弹窗 -->
					<view class="params-section" @click="paramsVisible = true">
						<text class="params-label">参数信息</text>
						<text class="params-arrow">›</text>
					</view>
				</view>

				<!-- 商品评价 -->
				<view class="card review-card">
					<view class="review-head">
						<text class="review-title">用户评价</text>
						<view class="review-head-right">
							<!-- 好评率 = 好评条数 / 全部条数，后端 tiers 直接给分布，不是编的 -->
							<text v-if="goodRateText" class="review-rate">{{ goodRateText }}</text>
							<text class="review-count tnum">共 {{ reviewTotal }} 条</text>
							<view class="review-write" @click="openReview">
								<image class="review-write-icon" :src="writeIcon()" mode="aspectFit" />
							</view>
						</view>
					</view>

					<!-- 档位筛选 -->
					<view class="review-tabs">
						<view
							v-for="tab in reviewTabs"
							:key="tab.key"
							class="review-tab"
							:class="{ 'is-active': reviewTier === tab.key }"
							@click="switchReviewTier(tab.key)"
						>
							<text>{{ tab.label }}</text>
							<text class="review-tab-count tnum">{{ tab.count }}</text>
						</view>
					</view>

					<!-- 列表 / 加载 / 空 -->
					<view v-if="reviewsLoading" class="review-loading">评价加载中…</view>
					<view v-else-if="!reviews.length" class="review-empty">
						暂无{{ reviewTier === 'all' ? '' : '该档位' }}评价
					</view>
					<view v-else class="review-list">
						<view v-for="r in reviews" :key="r.id" class="review-item">
							<view class="review-item-top">
								<view class="review-user">
									<image
										v-if="avatarUrl(r)"
										class="review-avatar" :src="avatarUrl(r)" mode="aspectFill"
									/>
									<text v-else class="review-avatar review-avatar-text">
										{{ reviewNick(r).charAt(0) }}
									</text>
									<text class="review-nick">
										{{ reviewNick(r) }}
									</text>
								</view>
								<view class="review-meta">
									<text class="review-stars">{{ starText(r.rating) }}</text>
									<text class="review-date tnum">{{ reviewDate(r.createdAt) }}</text>
								</view>
							</view>
							<text v-if="r.content" class="review-content">{{ r.content }}</text>
							<view v-if="reviewImgs(r).length" class="review-imgs">
								<image
									v-for="(img, i) in reviewImgs(r)"
									:key="i"
									class="review-img"
									:src="img"
									mode="aspectFill"
									@click="previewImgs(reviewImgs(r), i)"
								/>
							</view>
						</view>
					</view>

					<!-- 折叠时其余评价收起，点此展开当前档位全部 -->
					<view v-if="showReviewMore" class="review-more" @click="showAllReviews">
						<text class="review-more-txt">查看全部 {{ reviewHiddenCount }} 条评价</text>
						<text class="review-more-arrow">›</text>
					</view>
				</view>

				<!-- 商品介绍 -->
				<view v-if="product.description || descriptionImages.length" class="card desc-card">
					<view class="desc-title">商品介绍</view>
					<text v-if="product.description" class="desc-text">{{ product.description }}</text>
					<view v-for="img in descriptionImages" :key="img" class="desc-img-box">
						<image class="desc-img" :src="img" mode="widthFix" />
					</view>
				</view>

				<!-- 底部留白给操作栏 -->
				<view class="tabbar-holder"></view>
			</template>
		</view>

		<!-- ===== 底部 SKU 弹层：选品种 + 数量 ===== -->
		<view v-if="sheetVisible" class="sheet-mask" @click="closeSheet">
			<view class="sheet" @click.stop>
				<view class="sheet-head">
					<view class="sheet-thumb">
						<image class="sheet-img" :src="sheetImage" mode="aspectFill" />
						<view class="sheet-qty-tag tnum">{{ quantity }} 件</view>
					</view>
					<view class="sheet-info">
						<view class="sheet-price tnum">
							<text class="price-symbol">￥</text>
							<text class="price-num">{{ priceText }}</text>
							<text v-if="activeOriginalPrice" class="price-orig"><text class="del">￥{{ activeOriginalPrice.toFixed(2) }}</text></text>
						</view>
						<text v-if="pickName" class="sheet-pick ellipsis">{{ pickName }}</text>
						<text class="sheet-stock">{{ stockHint || '挑选喜爱的搭配吧' }}</text>
					</view>
					<view class="sheet-close" @click="closeSheet">✕</view>
				</view>

				<scroll-view scroll-y class="sheet-scroll">
					<!-- 收货地址：点它打开地址弹层选择配送目的地 -->
					<view class="sheet-sec sheet-addr" @click="openAddress">
						<view class="sheet-addr-left">
							<text class="sheet-addr-icon">📍</text>
							<text class="sheet-addr-label">配送至</text>
						</view>
						<text class="sheet-addr-text ellipsis" :class="{ 'is-empty': !address }">{{ addressText }}</text>
						<text class="sheet-addr-arrow">›</text>
					</view>

					<!-- 颜色分类 -->
					<view v-if="specs.length" class="sheet-sec">
						<text class="sheet-label">颜色分类</text>
						<view class="spec-list">
							<view
								v-for="s in specs"
								:key="s.name"
								class="spec-opt"
								:class="{ 'is-active': selectedSpec === s, 'is-out': isSpecOut(s) }"
								@click="selectSpec(s)"
							>
								<image v-if="specImg(s)" class="spec-img" :src="specImg(s)" mode="aspectFill" />
								<text class="spec-name">{{ s.name }}</text>
								<text v-if="isSpecOut(s)" class="spec-out">缺货</text>
							</view>
						</view>
					</view>

					<!-- 套餐类型（网格小块：名称一行，件数 + 价格一行，置于分类底部） -->
					<view v-if="bundles.length" class="sheet-sec">
						<text class="sheet-label">套餐类型</text>
						<view class="bundle-list">
							<view
								v-for="b in bundles"
								:key="b.name"
								class="bundle-opt"
								:class="{ 'is-active': selectedBundle === b }"
								@click="selectBundle(b)"
							>
								<text class="bundle-name ellipsis">{{ b.name }}</text>
								<view class="bundle-sub">
									<text class="bundle-count">+{{ bundleCount(b) }} 件</text>
									<text class="bundle-price tnum">￥{{ bundlePrice(b).toFixed(2) }}</text>
								</view>
							</view>
						</view>
					</view>

					<!-- 数量 -->
					<view class="sheet-sec">
						<view class="sheet-label-row">
							<text class="sheet-label">数量</text>
							<text v-if="sheetOk" class="sheet-total tnum">合计 ￥{{ totalPrice }}</text>
								<text v-else-if="stockTip" class="sheet-label-note">{{ stockTip }}</text>
						</view>
						<view v-if="perLimit" class="sheet-label-note sheet-limit-note">每人限购 {{ perLimit }} 件</view>
						<view class="qty-control sheet-qty">
							<view class="qty-btn" :class="{ 'is-disabled': quantity <= 1 }" @click="decQty">−</view>
							<text class="qty-val tnum">{{ quantity }}</text>
							<view class="qty-btn" :class="maxReached ? 'is-disabled' : ''" @click="incQty">＋</view>
						</view>
					</view>
				</scroll-view>

				<view
					class="sheet-confirm"
					:class="{ 'is-disabled': !sheetOk }"
					@click="confirmSheet"
				><text class="sheet-confirm-text">{{ confirmText }}</text>
					<text v-if="sheetOk" class="sheet-confirm-price tnum">￥{{ totalPrice }}</text>
				</view>
			</view>
		</view>

		<!-- ===== 收货地址弹层 ===== -->
		<view v-if="addressSheet" class="sheet-mask" @click="addressSheet = false">
			<!-- addr-sheet：让这个弹层的高度对齐「收货地址页」的新增地址弹层 -->
			<view class="sheet addr-sheet" @click.stop>
				<!-- 拖拽条 + 标题区样式对齐「我的 → 收货地址 → 新增地址」弹层 -->
				<view class="sheet-handle"></view>
				<view class="sheet-head">
					<!-- 表单态才有的返回：参照物那个弹层没有列表可退，这里必须留一条回列表的路 -->
					<view v-if="addrFormVisible" class="sheet-back" @click="addrFormVisible = false">‹</view>
					<view class="sheet-head-txt">
						<text class="sheet-title">{{ addrFormVisible ? (editingAddr ? '编辑地址' : '新增地址') : '选择收货地址' }}</text>
						<text v-if="addrFormVisible" class="sheet-sub">收货信息将用于订单配送</text>
					</view>
					<view class="sheet-close" @click="addressSheet = false">✕</view>
				</view>

				<!-- 列表 -->
				<block v-if="!addrFormVisible">
					<scroll-view scroll-y class="sheet-scroll">
						<view v-if="!addressList.length" class="addr-empty-hint">
							还没有收货地址，点击下方新增
						</view>
						<view v-for="a in addressList" :key="a.id" class="addr-item-row">
							<view
								class="addr-opt"
								:class="{ 'is-active': address && address.id === a.id }"
								@click="pickAddress(a)"
							>
								<view class="addr-avatar">{{ (a.name || '').charAt(0) }}</view>
								<view class="addr-body">
									<view class="addr-main">
										<text class="addr-name">{{ a.name }}</text>
										<text class="addr-phone tnum">{{ a.phone }}</text>
									</view>
									<text class="addr-full">{{ addrFull(a) }}</text>
								</view>
							</view>
							<view class="addr-edit-btn" @click.stop="openEditAddr(a)">✎</view>
						</view>
					</scroll-view>

					<view class="addr-add-btn" @click="openAddAddr">＋ 新增收货地址</view>
				</block>

				<!-- 新增 / 编辑 -->
				<block v-else>
					<scroll-view scroll-y class="sheet-scroll addr-form-scroll">
						<view class="form">
							<!-- 收货位置：点一下在弹窗里选（地图不再内嵌在表单里） -->
							<view class="loc-pick" @click="openMapPicker">
								<view class="loc-pick-ico">📍</view>
								<view class="loc-pick-main">
									<text class="loc-pick-tip">收货位置</text>
									<text class="loc-pick-val">{{ hasCoord ? '已在地图上选点，点此可重选' : '点击选择收货位置' }}</text>
								</view>
								<text class="loc-pick-arrow">›</text>
							</view>

							<!-- 所在地区 + 默认地址开关同一行（对齐设计稿）；开关放在 picker 外面，点它不会连带触发地区选择器 -->
							<view class="region-wrap">
								<view class="field field-region">
									<text class="field-label"><text class="req">*</text> 所在地区</text>
									<!-- 省/市 用本地数据，区县单独输入：uni 的 mode="region" 在 H5 端没有地区数据，弹层是空白的 -->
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
											:value="addrForm.district"
											placeholder="区 / 县"
											placeholder-class="ph"
											maxlength="20"
											@input="onDistrictInput"
										/>
									</view>
								</view>
								<view class="region-default" @click="addrForm.isDefault = !addrForm.isDefault">
									<text class="region-default-txt">默认地址</text>
									<view class="switch sm" :class="{ 'is-on': addrForm.isDefault }">
										<view class="switch-dot"></view>
									</view>
								</view>
							</view>

							<view class="field">
								<view class="field-head">
									<text class="field-label"><text class="req">*</text> 详细地址与门牌号</text>
									<!-- 从地址簿里挑一条复用详细地址（没有历史地址就不显示，避免点了没反应） -->
									<view v-if="addressList.length" class="import-btn" @click="importExisting">导入已有地址</view>
								</view>
								<textarea
									class="field-textarea"
									auto-height
									:value="addrForm.detail"
									placeholder="街道、楼牌号等详细地址"
									@input="onDetailInput"
									@blur="locateByTyped"
									@confirm="locateByTyped"
								/>
							</view>

							<view class="field">
								<text class="field-label"><text class="req">*</text> 收货人名字</text>
								<input class="field-input" :value="addrForm.name" placeholder="请输入姓名" @input="addrForm.name = $event.detail.value" />
							</view>

							<view class="field">
								<text class="field-label"><text class="req">*</text> 手机号</text>
								<view class="phone-row">
									<text class="cc">+86</text>
									<input
										class="field-input tnum"
										type="number"
										maxlength="11"
										:value="addrForm.phone"
										placeholder="请输入手机号"
										@input="addrForm.phone = $event.detail.value"
									/>
								</view>
							</view>
						</view>
					</scroll-view>

					<!-- 底部操作对齐「收货地址页」：整行铺满的主按钮 +（编辑态）淡红删除，不再用「取消 / 保存」并排 -->
					<view class="sheet-actions">
						<view class="sa-btn save-full" @click="saveAddrForm">
							{{ addrSaving ? '保存中…' : editingAddr ? '保存修改' : '保存地址' }}
						</view>
						<view v-if="editingAddr" class="sa-btn del" @click="deleteAddr">删除收货地址</view>
					</view>
				</block>
			</view>
		</view>

		<!-- ===== 参数信息弹窗 ===== -->
		<view v-if="paramsVisible" class="sheet-mask" @click="paramsVisible = false">
			<view class="sheet params-sheet" @click.stop>
				<view class="sheet-head pp-head">
					<view class="pp-head-left">
						<view class="pp-head-bar"></view>
						<text class="sheet-title pp-title">参数信息</text>
						<text class="pp-sub">商品基础参数一览</text>
					</view>
					<view class="sheet-close" @click="paramsVisible = false">✕</view>
				</view>
				<scroll-view scroll-y class="sheet-scroll params-pop">
					<view class="params-group">
						<view
							v-for="(p, i) in params"
							:key="i"
							class="params-row"
							:class="{ 'params-row-alt': i % 2 === 1 }"
						>
							<view class="params-key">
								<text class="params-dot"></text>
								<text class="params-key-txt">{{ p.label }}</text>
							</view>
							<text class="params-val">{{ p.value || '—' }}</text>
						</view>
					</view>
					<view class="params-footnote">以上数据以实际商品为准，仅供参考</view>
				</scroll-view>
			</view>
		</view>

		<!-- ===== 写评价弹层 ===== -->
		<view v-if="reviewVisible" class="sheet-mask" @click="reviewVisible = false">
			<view class="sheet review-sheet" @click.stop>
				<view class="sheet-head pp-head">
					<view class="pp-head-left">
						<view class="pp-head-bar"></view>
						<text class="sheet-title pp-title">写评价</text>
					</view>
					<view class="sheet-close" @click="reviewVisible = false">✕</view>
				</view>

				<scroll-view scroll-y class="sheet-scroll review-form-scroll">
					<view class="review-form">
						<view class="rf-row">
							<text class="rf-label">商品评分</text>
							<view class="rf-stars">
								<text
									v-for="n in 5"
									:key="n"
									class="rf-star"
									:class="{ 'is-on': n <= myRating }"
									@click="setRating(n)"
								>★</text>
								<text class="rf-star-note">{{ myRating }} 星</text>
							</view>
						</view>
						<view class="rf-row">
							<text class="rf-label">评价内容</text>
							<textarea
								class="rf-textarea"
								:value="myContent"
								placeholder="说说使用感受吧（选填）"
								placeholder-class="rf-ph"
								maxlength="500"
								@input="myContent = $event.detail.value"
							/>
							<text class="rf-count tnum">{{ myContent.length }}/500</text>
						</view>
					</view>
				</scroll-view>

				<view
					class="rf-submit"
					:class="{ 'is-disabled': submittingReview }"
					@click="submitReview"
				>{{ submittingReview ? '发布中…' : '发布评价' }}</view>
			</view>
		</view>

		<!-- 底部操作栏 -->
		<view v-if="product" class="actionbar">
			<view class="abtn-icon" @click="goStore">
				<image class="abtn-icon-glyph" :src="storeIcon()" mode="aspectFit" />
				<text class="abtn-icon-txt">店铺</text>
			</view>
			<view class="abtn-icon" @click="goService">
				<image class="abtn-icon-glyph" :src="serviceIcon()" mode="aspectFit" />
				<text class="abtn-icon-txt">客服</text>
			</view>
			<view class="abtn-icon" :class="{ 'is-faved': favorited }" @click="toggleFav">
				<image class="abtn-icon-glyph" :src="favIcon()" mode="aspectFit" />
				<text class="abtn-icon-txt" :class="{ 'is-faved': favorited }">
					{{ favorited ? '已收藏' : '收藏' }}
				</text>
			</view>
			<view class="abtn abtn-cart" @click="addCart">加入购物车</view>
			<view class="abtn abtn-buy" @click="buyNow">立即购买</view>
		</view>
	</view>
		<!-- ===== 选择收货位置弹窗（仅 H5：浏览器没有原生选点能力） ===== -->
		<!-- #ifdef H5 -->
		<view v-if="mapVisible" class="map-mask" @click="closeMapPicker">
			<view class="map-sheet" @click.stop>
				<view class="map-sheet-head">
					<text class="map-sheet-title">选择收货位置</text>
					<text class="map-sheet-close" @click="closeMapPicker">✕</text>
				</view>

				<view class="map-search">
					<view class="ms-box">
						<text class="ms-icon">🔍</text>
						<input
							class="ms-input"
							:value="addrSearchKw"
							placeholder="搜索地址，更快填写"
							confirm-type="search"
							@input="onAddrSearchInput"
							@confirm="doAddrSearchNow"
						/>
						<text v-if="addrSearchKw" class="ms-clear" @click="clearAddrSearch">✕</text>
					</view>
					<view class="ms-paste" @click="smartPaste">
						<text class="ms-paste-icon">📋</text>
						<text class="ms-paste-txt">智能粘贴</text>
					</view>
				</view>

				<view class="map-sheet-body">
					<map-inline ref="mapInline" :value="pickCoord" :auto-locate="!editingAddr" @change="onPickChange" />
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

</template>

<script>
import { getProductDetail, getProductReviews, getHotProducts, createReview, fullImage, getFavoriteStatus, toggleFavorite, addToCart, getAddressList, createAddress, updateAddress, deleteAddress } from '@/api/request'
import { addFootprint } from '@/common/footprint'
import MapInline from '@/components/map-inline.vue'
import { pickLocation, splitRegion, normalizePicked } from '@/common/location'
import { PROVINCE_OPTIONS, citiesOf } from '@/common/regions'

// 无图时的占位：纯灰底，别让图区塌成空白（与列表卡同一套思路）
const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
	)

// 底部操作栏图标：勾线风格内联 SVG（描边、品牌蓝），做成 data URL 供 <image> 使用
const ico = (inner, viewBox = '0 0 24 24') =>
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none" stroke="#2563eb" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`
	)
const STORE_ICON = ico(
	'<path d="M3 9 5.6 4.4h12.8L21 9"/><path d="M3 9v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9"/><path d="M9.6 20v-4.6h4.8V20"/><rect x="3" y="11" width="18" height="2" rx="1"/>'
)
const SERVICE_ICON = ico(
	'<path d="M4 13a8 8 0 0 1 16 0"/><rect x="3.5" y="13" width="3.5" height="6.5" rx="1.75"/><rect x="17" y="13" width="3.5" height="6.5" rx="1.75"/><path d="M20.5 16.5v1.2a3 3 0 0 1-3 3H15"/>'
)
const WRITE_ICON = ico(
	'<path d="M16.5 3.9a2.6 2.6 0 0 1 3.7 3.7L7 20.8 2.5 21.5l.7-4.5L16.5 3.9z"/><path d="m14.6 5.8 3.6 3.6"/>'
)
// 收藏心形：描边版（未收藏）与实心版（已收藏）。
// 初心形的 svg path 在 /rpx 下边缘过于锋利，加 0.3 的 stroke 让外形更圆润。
const FAV_ICON = ico(
	'<path d="M12 20.5 4.5 13a4.8 4.8 0 0 1 0-6.8 4.8 4.8 0 0 1 6.8 0l.7.7.7-.7a4.8 4.8 0 0 1 6.8 6.8L12 20.5z"/>'
)
const FAV_ICON_FILLED =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#f43f5e"><path d="M12 20.5 4.5 13a4.8 4.8 0 0 1 0-6.8 4.8 4.8 0 0 1 6.8 0l.7.7.7-.7a4.8 4.8 0 0 1 6.8 6.8L12 20.5z"/></svg>'
	)

export default {
	components: {
		MapInline,
	},
	data() {
		return {
			id: '',
			product: null,
			// 真实成交量：商品详情接口不返回 sold，得从热销榜按 id 取（取不到就显示为空）
			sold: null,
			loading: false,
			error: '',
			imageIndex: 0,
			/* ===== 评价 ===== */
			reviews: [],
			reviewStats: null, // { totalCount, avgRating, tiers, tier }
			reviewsLoading: false,
			reviewTier: 'all', // 当前筛选档位：all | good | mid | bad
			reviewLimit: 6, // 默认只展示前 6 条，其余折叠
			reviewAll: false, // 点「查看全部」后展开整档
			/* ===== 写评价 ===== */
			reviewVisible: false, // 写评价弹层
			myRating: 5,
			myContent: '',
			submittingReview: false,
			quantity: 1,
			selectedSpec: null, // 需用户主动点选，不做默认
			selectedBundle: null, // 套餐需主动点选，未选不可买
			sheetVisible: false,
			pendingAction: '', // 弹层确认后执行的动作：'cart' | 'buy'
			addingCart: false, // 加购请求进行中，防连点
			favorited: false, // 当前商品是否已被收藏
			favLoading: false, // 收藏请求进行中，防连点
			services: ['正品保障', '极速发货', '七天退换', '售后无忧'],
			address: null,
			/** 真实收货地址：来自 GET /addresses（原先是写死的假地址，已改掉） */
			addressList: [],
			addrLoading: false,
			addressSheet: false,
			addrSaving: false,
			/** 搜索框关键词：打字停手 0.8 秒 / 回车 → 地图直接跳到该位置 */
			addrSearchKw: '',
			/** 搜索进行中（防连点） */
			addrSearching: false,
			/** 地图卡是否收起 —— 表单字段多，填字时把地图空间让出来 */
			/** 选位置弹窗显隐 */
			mapVisible: false,
			/** 弹窗里正在选的位置（确认后才写回 addrForm） */
			pick: { latitude: null, longitude: null, province: '', city: '', district: '', detail: '' },
			paramsVisible: false,
			addrFormVisible: false,
			editingAddr: null,
			/** 省/市 两列选择器（本地数据；区县单独输入） */
			regionColumns: [PROVINCE_OPTIONS, citiesOf(PROVINCE_OPTIONS[0])],
			regionIndexes: [0, 0],
			addrForm: {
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
			},
		}
	},
	computed: {
		/* 图册：多图去重，主图兜底 */
		images() {
			const seen = new Set()
			const list = (list) => {
				;(Array.isArray(list) ? list : []).forEach((url) => {
					if (url && typeof url === 'string') seen.add(url)
				})
			}
			list(this.product?.images)
			list([this.product?.image, this.product?.imageUrl])
			const urls = [...seen].map(fullImage)
			if (!urls.length) urls.push(FALLBACK_IMG)
			return urls
		},
		descriptionImages() {
			return (Array.isArray(this.product?.descriptionImages) ? this.product.descriptionImages : [])
				.map((url) => (url && typeof url === 'string' ? fullImage(url) : ''))
				.filter((url) => !!url)
		},
		specs() {
			return Array.isArray(this.product?.specs) ? this.product.specs : []
		},
		bundles() {
			return Array.isArray(this.product?.bundles) ? this.product.bundles : []
		},
		active() {
			return this.specs.length && this.selectedSpec ? this.selectedSpec : null
		},
		activePrice() {
			return this.active?.price ?? this.product?.price
		},
		/* 划线价：选中规格取规格原价，否则取商品级；仅当原价 > 现价才展示删除线（平台规则） */
		activeOriginalPrice() {
			const orig = Number(this.active?.originalPrice ?? this.product?.originalPrice)
			const cur = Number(this.displayPrice)
			return orig > 0 && cur > 0 && orig > cur ? orig : 0
		},
		/* 每人限购件数：perLimit>0 才生效，0/空=不限购 */
		perLimit() {
			const n = Number(this.product?.perLimit)
			return Number.isFinite(n) && n > 0 ? n : 0
		},
		activeStock() {
			return this.active?.stock ?? this.product?.stock
		},
		activeBundle() {
			return this.bundles.length && this.selectedBundle ? this.selectedBundle : null
		},
		/* 套餐里除本机外的件数 */
		/* ⚠ 带参数、需要被「调用」的逻辑必须放 methods，不能放 computed —
		 * computed 在 Vue 里是**值**，模板里 `bundleCount(b)` 会变成「把值当函数调用」，
		 * 直接抛 `$options.bundleCount is not a function`，整页渲染中断 → 白屏
		 * （表现就是「立即购买 / 加入购物车点不动」）。 */
		/* 已选套餐 / 品种的摘要文案 */
		pickName() {
			const parts = []
			if (this.activeBundle) parts.push(this.activeBundle.name)
			if (this.active) parts.push(this.active.name)
			return parts.join(' · ')
		},
		/* 当前展示价：选中套餐用套餐价，否则单品价 */
		displayPrice() {
			return this.activeBundle ? this.bundlePrice(this.activeBundle) : this.activePrice
		},
		priceText() {
			const value = Number(this.displayPrice)
			return Number.isFinite(value) ? value.toFixed(2) : '--'
		},
		totalPrice() {
			const value = Number(this.displayPrice) * this.quantity
			return Number.isFinite(value) ? value.toFixed(2) : '--'
		},
		/* 购买上限 = min(库存, 限购)；无库存时视为 0（不可购），缺 stock 时视为不设上限 */
		qtyCap() {
			const stock = Number(this.activeStock)
			if (!Number.isFinite(stock) || stock <= 0) return 0
			const perLimit = Number(this.product?.perLimit)
			if (Number.isFinite(perLimit) && perLimit > 0) return Math.min(stock, perLimit)
			return stock
		},
		maxReached() {
			const cap = Number(this.qtyCap)
			return Number.isFinite(cap) && (cap <= 0 || this.quantity >= cap)
		},
		isOut() {
			const stock = Number(this.activeStock)
			return Number.isFinite(stock) && stock <= 0
		},
		/* 库存只给状态、不给数字（业务约定，见网页端注释） */
		stockStatus() {
			const stock = Number(this.activeStock)
			if (!Number.isFinite(stock)) return { text: '', tone: 'ok' }
			if (stock <= 0) return { text: '缺货', tone: 'out' }
			if (stock <= 10) return { text: '库存紧张', tone: 'low' }
			return { text: '有货', tone: 'ok' }
		},
		conditionText() {
			const c = this.product?.condition
			if (!c) return ''
			const map = { new: '全新', used: '二手', refurbished: '翻新' }
			return map[c] || c
		},
		/* 成交量文案：取不到或为 0 就整块不显示，但也绝不填一个好看的数字 */
		soldText() {
			const n = Number(this.sold)
			if (!Number.isFinite(n) || n <= 0) return ''
			return `已售 ${n} 件`
		},
		/* 适老卖点：类目或商品名里确实带适老词才出现（当前类目体系里还没有「适老」，
		   所以主要靠商品名命中，比如「电子血压计」「护膝」这类） */
		elderTip() {
			const p = this.product
			if (!p) return ''
			const cats = []
			if (Array.isArray(p.categories)) cats.push(...p.categories)
			if (p.category) cats.push(p.category)
			const hay = [...cats, p.name || ''].join(' ')
			return /适老|老人|长辈|老年|血压计|护膝|拐杖|护理垫|助行/.test(hay)
				? '适老优选 · 给爸妈的放心礼物'
				: ''
		},
		/* 好评率 = 好评条数 / 全部条数（后端 tiers 直接给分布，算出多少就显示多少） */
		goodRateText() {
			const t = (this.reviewStats && this.reviewStats.tiers) || {}
			const all = Number(t.all)
			const good = Number(t.good)
			if (!Number.isFinite(all) || all <= 0 || !Number.isFinite(good)) return ''
			return `好评率 ${Math.round((good / all) * 100)}%`
		},
		/* ===== 参数信息：由商品既有字段拼出，无独立参数表（见网页端 fieldDocs 说明）===== */
		params() {
			const specNames = (Array.isArray(this.product?.specs) ? this.product.specs : [])
				.map((s) => s.name)
				.filter(Boolean)
				.join('、')
			const bundleNames = (Array.isArray(this.product?.bundles) ? this.product.bundles : [])
				.map((b) => b.name)
				.filter(Boolean)
				.join('、')
			const list = [
				{ label: '商品名称', value: this.product?.name },
				{ label: '商品编号', value: this.product?.productId },
				{ label: '成色状态', value: this.conditionText },
				{ label: '库存状态', value: this.stockStatus.text },
			]
			if (specNames) list.push({ label: '规格品种', value: specNames })
			if (bundleNames) list.push({ label: '组合套餐', value: bundleNames })
			return list
		},
		/* ===== SKU 弹层 ===== */
		sheetImage() {
			return fullImage((this.active && (this.active.images?.[0] || this.active.image)) || '') ||
				this.images[0] ||
				FALLBACK_IMG
		},
		stockHint() {
			if (!this.stockStatus.text) return ''
			return '库存：' + this.stockStatus.text
		},
		stockTip() {
			if (this.isOut) return '该规格暂时缺货'
			return `已选 ${this.quantity} 件`
		},
		addressText() {
			if (!this.address) return '请选择收货地址'
			return `${this.address.name} ${this.address.phone}  ${this.addrFull(this.address)}`
		},
		/* ===== 地址表单：内嵌地图 / 地区选择 ===== */
		hasCoord() {
			const lat = Number(this.addrForm.latitude)
			const lng = Number(this.addrForm.longitude)
			return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)
		},
		/** 传给内嵌地图的当前坐标；没选过点是 null，组件会自己找默认中心 */
		coord() {
			if (!this.hasCoord) return null
			return { latitude: Number(this.addrForm.latitude), longitude: Number(this.addrForm.longitude) }
		},
		/** 地图卡左下角那行省市区 */
		/** 弹窗地图当前坐标 */
		pickCoord() {
			if (this.pick.latitude === null || this.pick.longitude === null) return null
			return { latitude: Number(this.pick.latitude), longitude: Number(this.pick.longitude) }
		},
		/** 弹窗里的省市区文字 */
		pickRegionText() {
			return [this.pick.province, this.pick.city, this.pick.district].filter(Boolean).join(' ')
		},
		regionText() {
			return [this.addrForm.province, this.addrForm.city, this.addrForm.district].filter(Boolean).join(' ')
		},
		/** 地区选择器上只显示省/市，区县在旁边输入框里 */
		regionCityText() {
			return [this.addrForm.province, this.addrForm.city].filter(Boolean).join(' ')
		},
		/* 弹层内是否可确定：有品种必须已选，且不能是缺货 */
		sheetOk() {
			if (this.bundles.length && !this.activeBundle) return false
			if (this.specs.length && !this.active) return false
			return !this.isOut
		},
		sheetHint() {
			if (this.bundles.length && !this.activeBundle) return '请先选择套餐'
			if (this.specs.length && !this.active) return '请先选择颜色分类'
			if (this.isOut) return '暂时缺货'
			return this.pendingAction === 'cart' ? '加入购物车' : '购买'
		},
		confirmText() {
			if (!this.sheetOk) return this.sheetHint
			return this.pendingAction === 'cart' ? '加入购物车' : '立即购买'
		},
		/* ===== 评价 ===== */
		reviewAvg() {
			const v = Number(this.reviewStats?.avgRating)
			return Number.isFinite(v) ? v.toFixed(1) : '--'
		},
		reviewTotal() {
			return Number(this.reviewStats?.totalCount) || 0
		},
		/* 当前档位的总条数（后端 total 是档位口径） */
		reviewTierTotal() {
			return Number(this.reviewStats?.total) || 0
		},
		/* 折叠后剩下未展示的条数 */
		reviewHiddenCount() {
			return Math.max(0, this.reviewTierTotal - this.reviewLimit)
		},
		/* 是否显示「查看全部」入口 */
		showReviewMore() {
			return !this.reviewAll && this.reviewHiddenCount > 0
		},
		reviewTabs() {
			const t = (this.reviewStats && this.reviewStats.tiers) || {}
			const map = { all: '全部', good: '好评', mid: '中评', bad: '差评' }
			return ['all', 'good', 'mid', 'bad'].map((k) => ({
				key: k,
				label: map[k],
				count: Number(t[k]) || 0,
			}))
		},
	},
	methods: {
		/* ===== 套餐价格相关（带参数，必须放 methods 而非 computed） ===== */
		/** 套餐里除本机外的件数 */
		bundleCount(b) {
			return Array.isArray(b && b.items)
				? b.items.filter((it) => Number(it?.productId) !== Number(this.product?.id)).length
				: 0
		},
		/** 组合套装加价：只累加「非本商品」的条目，本商品价格随所选品种走 */
		calcBundleItemsTotal(b) {
			return (Array.isArray(b && b.items) ? b.items : [])
				.filter((it) => Number(it?.productId) !== Number(this.product?.id))
				.reduce(
					(sum, it) =>
						sum + Number(it?.price || 0) * Math.max(1, Number(it?.quantity || 1)),
					0
				)
		},
		/** 套餐总价 = 当前单品价（含品种价差） + 套餐内其它商品价 */
		bundlePrice(b) {
			return Number(this.activePrice) + this.calcBundleItemsTotal(b)
		},
		async loadDetail() {
			if (!this.id) {
				this.error = '缺少商品ID'
				return
			}
			this.loading = true
			this.error = ''
			try {
				const data = await getProductDetail(this.id)
				this.product = (data && data.product) || data
				// 详情就绪后再拉评价（公开接口，无需等登录）
				if (this.product && this.product.id) this.switchReviewTier('all')
				// 成交量：详情接口不给，单独从热销榜按 id 取
				this.loadSold()
				// 收藏状态：登录用户才查（未登录保持默认未收藏）
				this.loadFavStatus()
				// 记一条浏览足迹（后端没有足迹表，存本机）
				this.recordFootprint()
			} catch (err) {
				this.error = (err && err.message) || '获取商品详情失败'
				this.product = null
			} finally {
				this.loading = false
			}
		},
		/**
		 * 真实成交量。
		 * 商品详情接口没有 sold 字段，只有热销榜（/products/hot）带 ——
		 * 榜单按成交量排序、只含在架有货商品，所以拉足够大的一页按 id 匹配；
		 * 匹配不到就让 sold 保持空，页面不显示「已售」，绝不用别的数字凑。
		 */
		async loadSold() {
			const pid = Number(this.product && this.product.id)
			if (!Number.isFinite(pid)) return
			try {
				const list = await getHotProducts(200)
				const hit = (Array.isArray(list) ? list : []).find((p) => Number(p.id) === pid)
				if (hit) this.sold = Number(hit.sold) || null
			} catch (e) {
				/* 拿不到就不显示，不影响主流程 */
			}
		},
		/**
		 * 记一条浏览足迹。
		 * 后端没有足迹表，所以写在本机（common/footprint.js）：
		 * 同一商品重复浏览只更新时间并置顶，不重复堆记录。
		 * 选了规格/套餐后再记一次，足迹里就能显示当时看的那个规格。
		 */
		recordFootprint() {
			const p = this.product
			if (!p || !p.id) return
			addFootprint({
				productId: p.id,
				name: p.name,
				specName: this.pickName || (this.specs[0] && this.specs[0].name) || '',
				price: Number(this.displayPrice) || Number(p.price) || 0,
				image:
					(this.active && (this.active.images?.[0] || this.active.image)) ||
					p.image ||
					p.imageUrl ||
					'',
			})
		},
		// 切档位（或首次加载）拉评价：回折叠态，只取前 reviewLimit 条
		async switchReviewTier(tier) {
			this.reviewTier = tier
			this.reviewAll = false
			await this.loadReviews()
		},
		async loadReviews() {
			if (!this.product || !this.product.id) return
			this.reviewsLoading = true
			try {
				// 默认折叠：只取前 6 条；点「查看全部」后把整档都取回来
				const size = this.reviewAll ? Math.max(500, this.reviewTierTotal) : this.reviewLimit
				const data = await getProductReviews(this.product.id, { tier: this.reviewTier, pageSize: size })
				this.reviews = Array.isArray(data && data.list) ? data.list : []
				this.reviewStats = data || null
			} catch (e) {
				this.reviews = []
			} finally {
				this.reviewsLoading = false
			}
		},
		// 展开「查看全部」：拉满当前档位并停止折叠
		async showAllReviews() {
			if (this.reviewAll) return
			this.reviewAll = true
			await this.loadReviews()
		},
		// 打开「写评价」：未登录先去登录（带 redirect，成功自动返回本页）
		openReview() {
			if (!uni.getStorageSync('token')) {
				uni.showModal({
					title: '写评价需要登录',
					content: '是否前往登录？登录后可发布评价。',
					confirmText: '去登录',
					success: (res) => {
						if (res.confirm) {
							uni.navigateTo({ url: '/pages/login/index?redirect=product' })
						}
					},
				})
				return
			}
			this.myRating = 5
			this.myContent = ''
			this.reviewVisible = true
		},
		setRating(n) {
			this.myRating = n
		},
		async submitReview() {
			const p = this.product
			if (!p || !p.id) return
			if (this.submittingReview) return
			if (!this.myRating) {
				uni.showToast({ title: '请先点选星级', icon: 'none' })
				return
			}
			const content = this.myContent.trim()
			this.submittingReview = true
			try {
				await createReview({
					productId: Number(p.id),
					merchantId: p.merchantId ? Number(p.merchantId) : undefined,
					rating: Number(this.myRating),
					content,
				})
				uni.showToast({ title: '评价成功', icon: 'success' })
				this.reviewVisible = false
				// 回到折叠态刷新，新评价会在顶部出现
				this.reviewTier = 'all'
				this.reviewAll = false
				this.loadReviews()
			} catch (err) {
				uni.showToast({ title: (err && err.message) || '发布失败', icon: 'none' })
			} finally {
				this.submittingReview = false
			}
		},
		// 评价时间：YYYY-MM-DD
		reviewDate(t) {
			const d = new Date(t)
			if (Number.isNaN(d.getTime())) return ''
			const pad = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
		},
		// 星级：1-5 实星 + 半星（用 ★☆ 组合近似），返回 ★★★☆☆ 样式文本
		starText(rating) {
			const r = Math.max(0, Math.min(5, Number(rating) || 0))
			return '★'.repeat(Math.floor(r)) + '☆'.repeat(5 - Math.floor(r))
		},
		// 评价者的昵称（模板里不能直接用 import 的函数/变量，收进方法）
		reviewNick(r) {
			const u = r && r.user
			return (u && (u.nickname || u.username)) || '匿名买家'
		},
		avatarUrl(r) {
			const u = r && r.user
			return fullImage(u && u.avatar) || ''
		},
		// 评价图：拼绝对地址，去空
		reviewImgs(r) {
			return (Array.isArray(r && r.images) ? r.images : [])
				.map((url) => (url && typeof url === 'string' ? fullImage(url) : ''))
				.filter((url) => !!url)
		},
		// 点评价图全屏预览
		previewImgs(urls, index = 0) {
			if (Array.isArray(urls) && urls.length) {
				uni.previewImage({ urls, current: urls[Number(index) || 0] })
			}
		},
		isSpecOut(s) {
			const stock = Number(s?.stock)
			return Number.isFinite(stock) && stock <= 0
		},
		specImg(s) {
			return fullImage(s?.images?.[0] || s?.image || '')
		},
		selectSpec(s) {
			if (this.isSpecOut(s)) return
			this.selectedSpec = s
			this.quantity = 1
		},
		selectBundle(b) {
			if (this.selectedBundle === b) {
				this.selectedBundle = null
				return
			}
			this.selectedBundle = b
			this.quantity = 1
		},
		onGalleryChange(e) {
			this.imageIndex = (e && e.detail && e.detail.current) || 0
		},
		openSheet(action = '') {
			this.pendingAction = action
			this.sheetVisible = true
		},
		buyNow() {
			this.openSheet('buy')
		},
		addCart() {
			this.openSheet('cart')
		},
		// 收藏图标：已收藏用实心红心，否则描边品牌蓝（同店铺/客服/购物车一致的图标体系）
		favIcon() {
			return this.favorited ? FAV_ICON_FILLED : FAV_ICON
		},
		/* 拉取当前商品的收藏状态（进详情页时与评价一起初始化） */
		async loadFavStatus() {
			const userId = Number(uni.getStorageSync('userId'))
			const p = this.product
			if (!uni.getStorageSync('token') || !Number.isFinite(userId) || !p || !p.id) return
			try {
				const res = await getFavoriteStatus(userId, p.id)
				this.favorited = !!(res && res.favorited)
			} catch (e) {
				this.favorited = false
			}
		},
		/**
		 * 收藏 / 取消收藏（真实接口，服务端 toggle）。
		 * 未登录先去登录；收藏的是商品本身，含当前所选品种名作摘要。
		 */
		async toggleFav() {
			if (!uni.getStorageSync('token')) {
				uni.showModal({
					title: '收藏需要登录',
					content: '是否前往登录？登录后收藏会同步保存。',
					confirmText: '去登录',
					success: (res) => {
						if (res.confirm) {
							uni.navigateTo({ url: '/pages/login/index?redirect=product' })
						}
					},
				})
				return
			}
			const p = this.product
			if (!p || !p.id || this.favLoading) return
			this.favLoading = true
			try {
				const res = await toggleFavorite({
					userId: Number(uni.getStorageSync('userId')),
					productId: Number(p.id),
					merchantId: Number(p.merchantId),
					productName: p.name,
					productNo: String(p.productNo || p.productId || ''),
					specName: this.pickName || '',
					price: Number(this.displayPrice) || 0,
					image:
						(this.active && (this.active.images?.[0] || this.active.image)) ||
						p.image ||
						p.imageUrl ||
						'',
				})
				this.favorited = !!(res && res.favorited)
				uni.showToast({ title: this.favorited ? '已收藏' : '已取消收藏', icon: 'none' })
			} catch (e) {
				/* 错误提示由 request() 统一弹 */
			} finally {
				this.favLoading = false
			}
		},
		// 进入店铺：跳到该商品所属商家的店铺页
		goStore() {
			const id = this.product && this.product.merchantId
			if (!id) {
				uni.showToast({ title: '暂无店铺信息', icon: 'none' })
				return
			}
			uni.navigateTo({ url: `/pages/shop/index?id=${id}` })
		},
		// 客服聊天：跳到与当前商家的会话，带商家名方便聊天页标题
		goService() {
			const p = this.product
			const id = p && p.merchantId
			if (!id) {
				uni.showToast({ title: '暂无客服信息', icon: 'none' })
				return
			}
			const name = encodeURIComponent(p.merchantName || p.shopName || '')
			uni.navigateTo({ url: `/pages/service/index?merchantId=${id}&name=${name}` })
		},
		// 图标资源：模板里不能直接用顶层常量，收进方法
		storeIcon() {
			return STORE_ICON
		},
		serviceIcon() {
			return SERVICE_ICON
		},
		writeIcon() {
			return WRITE_ICON
		},
		openAddress() {
			this.addrFormVisible = false
			if (!uni.getStorageSync('token')) {
				uni.showToast({ title: '登录后可选择收货地址', icon: 'none' })
				uni.navigateTo({ url: '/pages/login/index?redirect=product' })
				return
			}
			this.addressSheet = true
			if (!this.addressList.length) this.loadAddresses()
		},
		/**
		 * 拉真实收货地址。
		 * 进了页面就把默认地址带出来（跟结算页体验一致），没有默认就用第一条；
		 * 未登录或拉取失败时保持空列表，页面上显示「请选择收货地址」，不拿假地址凑。
		 */
		async loadAddresses() {
			if (!uni.getStorageSync('token')) {
				this.addressList = []
				this.address = null
				return
			}
			if (this.addrLoading) return
			this.addrLoading = true
			try {
				const res = await getAddressList({ userId: uni.getStorageSync('userId') })
				this.addressList = (res && res.list) || []
				const keep = this.address && this.addressList.find((a) => a.id === this.address.id)
				this.address = keep || this.addressList.find((a) => a.isDefault) || this.addressList[0] || null
			} catch (e) {
				this.addressList = []
				this.address = null
			} finally {
				this.addrLoading = false
			}
		},
		addrFull(a) {
			return [a && a.province, a && a.city, a && a.district, a && a.detail]
				.filter(Boolean)
				.join('')
		},
		pickAddress(a) {
			this.address = a
			this.addressSheet = false
		},
		openAddAddr() {
			this.editingAddr = null
			this.addrForm = {
				name: '',
				phone: '',
				province: '',
				city: '',
				district: '',
				detail: '',
				isDefault: this.addressList.length === 0,
				latitude: null,
				longitude: null,
			}
			this.resetAddrMapState()
			this.addrFormVisible = true
			this.initRegionPicker()
		},
		/** 打开表单时把地图相关的一次性状态清干净（否则会带着上一条地址的搜索词/去重缓存进来） */
		resetAddrMapState() {
			this.addrSearchKw = ''
			this.mapVisible = false
			this.addrSearching = false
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
			this.pick = {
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
		/** 弹窗里拖动/搜索：只写 pick，确认才落表单 */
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
			if (!this.pick.province && this.pick.latitude === null) {
				uni.showToast({ title: '先在地图上选个位置', icon: 'none' })
				return
			}
			if (this.pick.province) this.addrForm.province = this.pick.province
			if (this.pick.city) this.addrForm.city = this.pick.city
			if (this.pick.district) this.addrForm.district = this.pick.district
			if (!String(this.addrForm.detail || '').trim() && this.pick.detail) {
				this.addrForm.detail = this.pick.detail
			}
			if (this.pick.latitude !== null) this.addrForm.latitude = this.pick.latitude
			if (this.pick.longitude !== null) this.addrForm.longitude = this.pick.longitude
			this.mapVisible = false
			// 省/市 变了，选择器的列数据要跟着换
			this.initRegionPicker()
		},

		/**
		 * 搜索框输入：同步关键词，**停手 0.8 秒**再去搜。
		 * 不逐字搜 —— 「深」「深圳」「深圳大」会连发 4 次请求，既费配额又让地图跳来跳去。
		 */
		onAddrSearchInput(e) {
			this.addrSearchKw = e.detail.value
			clearTimeout(this._searchTimer)
			this._searchTimer = setTimeout(() => this.runAddrSearch(), 800)
		},
		/** 回车：立刻搜，不等防抖 */
		doAddrSearchNow() {
			clearTimeout(this._searchTimer)
			this.runAddrSearch(true)
		},
		clearAddrSearch() {
			this.addrSearchKw = ''
			this._lastSearchKw = ''
			clearTimeout(this._searchTimer)
		},
		/**
		 * 搜索关键词 → 地图直接跳过去（对齐设计稿「搜索地址，更快填写」）。
		 *
		 * ⚠ 回填策略：**省市区覆盖、详细地址只补空**。
		 *   搜「深圳大学」的意图就是「我要送到深圳大学」，省市区跟着搜索结果走才对；
		 *   但详细地址可能是用户已经敲好的门牌号，覆盖掉等于把人家写的字删了，所以只在空着时补。
		 */
		async runAddrSearch(force = false) {
			const kw = this.addrSearchKw.trim()
			if (kw.length < 2) {
				if (force) uni.showToast({ title: '至少输入 2 个字', icon: 'none' })
				return
			}
			if (this.addrSearching) return
			if (!force && kw === this._lastSearchKw) return
			// 弹窗没开就先打开（搜索结果得让人看见），并等地图重建完再搜
			if (!this.mapVisible) {
				this.openMapPicker()
				await this.$nextTick()
			}
			const ref = this.$refs.mapInline
			if (!ref || typeof ref.searchByKeyword !== 'function') return
			this._lastSearchKw = kw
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
			// 省市区：搜索结果说了算（写进 pick，点「使用该位置」才落表单）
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
		 * 智能粘贴：把剪贴板里的「姓名 手机号 地址」整段文本拆开用。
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
			// 换行/多空格压平：地址串里的换行会让地理编码认不出来
			const flat = text.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
			const phoneM = flat.match(/1[3-9]\d{9}/)
			if (phoneM && !String(this.addrForm.phone || '').trim()) {
				this.addrForm.phone = phoneM[0]
			}
			const rest = this.pickAddressText((phoneM ? flat.replace(phoneM[0], '') : flat).trim())
			if (rest.length < 2) {
				uni.showToast({ title: phoneM ? '已填入手机号' : '没识别出地址', icon: 'none' })
				return
			}
			this.addrSearchKw = rest
			await this.runAddrSearch(true)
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
		 * ⚠ 只搬地址、不搬收货人/手机号 —— 按钮在「详细地址与门牌号」那一行，
		 *   用户的预期是「地址复用」，顺带把收件人也换掉会很突兀。
		 */
		importExisting() {
			const list = (this.addressList || []).slice(0, 6)
			if (!list.length) return
			uni.showActionSheet({
				itemList: list.map((a) => `${a.name || '收货人'} · ${this.addrFull(a)}`.slice(0, 40)),
				success: (res) => {
					const a = list[res.tapIndex]
					if (!a) return
					this.addrForm.province = a.province || this.addrForm.province
					this.addrForm.city = a.city || this.addrForm.city
					this.addrForm.district = a.district || this.addrForm.district
					this.addrForm.detail = a.detail || this.addrForm.detail
					if (a.latitude != null && a.longitude != null) {
						this.addrForm.latitude = a.latitude
						this.addrForm.longitude = a.longitude
					}
					uni.showToast({ title: '已导入地址', icon: 'none' })
				},
				fail: () => {},
			})
		},
		openEditAddr(a) {
			this.editingAddr = a
			this.addrForm = {
				name: a.name,
				phone: a.phone,
				province: a.province,
				city: a.city,
				district: a.district,
				detail: a.detail,
				isDefault: !!a.isDefault,
				// 后端存过坐标就带出来，地图卡能直接显示点位
				latitude: a.latitude != null ? a.latitude : null,
				longitude: a.longitude != null ? a.longitude : null,
			}
			this.resetAddrMapState()
			this.addrFormVisible = true
			this.initRegionPicker()
		},
		/** 省/市选择器：省一变，市列要跟着换 */
		onRegionColumnChange(e) {
			const d = (e && e.detail) || {}
			if (d.column === 0) {
				this.regionColumns = [PROVINCE_OPTIONS, citiesOf(PROVINCE_OPTIONS[d.value])]
				this.regionIndexes = [d.value, 0]
			} else {
				this.regionIndexes = [this.regionIndexes[0], d.value]
			}
		},
		/** 确认选择：value 是两列下标 */
		onRegionPick(e) {
			const v = (e && e.detail && e.detail.value) || []
			const province = PROVINCE_OPTIONS[v[0] || 0] || ''
			const city = citiesOf(province)[v[1] || 0] || ''
			const changed = this.addrForm.province !== province
			this.addrForm.province = province
			this.addrForm.city = city
			this.regionIndexes = [v[0] || 0, v[1] || 0]
			// 换省/市后原区县不可信，清掉
			if (changed && this.addrForm.district) this.addrForm.district = ''
			this.$nextTick(() => this.locateByTyped())
		},
		onDistrictInput(e) {
			this.addrForm.district = (e && e.detail && e.detail.value) || ''
		},
		/** 打开表单 / 地图回填后，把选择器回显到已有省市 */
		initRegionPicker() {
			const pi = Math.max(0, PROVINCE_OPTIONS.indexOf(this.addrForm.province))
			const cities = citiesOf(PROVINCE_OPTIONS[pi])
			const ci = Math.max(0, cities.indexOf(this.addrForm.city))
			this.regionColumns = [PROVINCE_OPTIONS, cities]
			this.regionIndexes = [pi, ci]
		},
		/**
		 * 详细地址输入：把值同步进 form，并**等用户停手 1.2 秒**再去定位。
		 * 不用只靠 blur —— 小程序/H5 对输入框失焦的处理不一致，打字停下就定位更稳也更及时。
		 */
		onDetailInput(e) {
			this.addrForm.detail = e.detail.value
			clearTimeout(this._locateTimer)
			this._locateTimer = setTimeout(() => this.locateByTyped(), 1200)
		},
		/**
		 * 人工填/选了地址后，让地图定位到那个位置。
		 * ⚠ 只移动地图，**不回填表单** —— 地址是用户自己输的，不能被识别结果改写。
		 */
		locateByTyped() {
			const f = this.addrForm
			const detail = String(f.detail || '').trim()
			const typedFullAddress = /省|市|区|县|旗|自治区|特别行政区/.test(detail)
			const addr = typedFullAddress
				? detail
				: [f.province, f.city, f.district, detail].filter(Boolean).join('')
			if (addr.length < 4) return
			if (addr === this._lastGeocodeAddr) return
			this._lastGeocodeAddr = addr
			const ref = this.$refs.mapInline
			if (ref && typeof ref.locateByAddress === 'function') ref.locateByAddress(addr)
		},
		deleteAddr() {
			if (!this.editingAddr) return
			uni.showModal({
				title: '删除地址',
				content: `确定删除「${this.editingAddr.name}」的收货地址吗？`,
				confirmText: '删除',
				confirmColor: '#ef4444',
				success: async (res) => {
					if (!res.confirm) return
					const id = this.editingAddr.id
					try {
						await deleteAddress(id)
					} catch (e) {
						// request() 已统一弹错，保持列表不动
						return
					}
					this.editingAddr = null
					this.addrFormVisible = false
					if (this.address && this.address.id === id) this.address = null
					await this.loadAddresses()
					// 删掉的正好是当前选中项，loadAddresses 会重新选默认/第一条；都没有就清空
					if (!this.addressList.length) this.address = null
					uni.showToast({ title: '已删除', icon: 'none' })
				},
			})
		},
		async saveAddrForm() {
			const { name, phone, province, city, district, detail } = this.addrForm
			if (
				!name.trim() ||
				!phone.trim() ||
				!province.trim() ||
				!city.trim() ||
				!district.trim() ||
				!detail.trim()
			) {
				uni.showToast({ title: '请填写完整信息', icon: 'none' })
				return
			}
			if (this.addrSaving) return
			this.addrSaving = true
			const payload = {
				userId: uni.getStorageSync('userId'),
				name: name.trim(),
				phone: phone.trim(),
				province: province.trim(),
				city: city.trim(),
				district: district.trim(),
				detail: detail.trim(),
				// 「设为默认」由表单开关直接决定（新增第一条默认开，编辑回显原标记）
				isDefault: !!this.addrForm.isDefault,
			}
			// 选过点才带坐标；没选过就不传，免得把已有坐标覆盖成 null
			if (this.hasCoord) {
				payload.latitude = Number(this.addrForm.latitude)
				payload.longitude = Number(this.addrForm.longitude)
			}
			try {
				if (this.editingAddr) {
					await updateAddress(this.editingAddr.id, payload)
				} else {
					await createAddress(payload)
				}
				uni.showToast({ title: '已保存', icon: 'success' })
				this.addrFormVisible = false
				this.editingAddr = null
				await this.loadAddresses()
				// 新增/编辑完直接选中它（列表里同名同电话那条就是刚保存的）
				const saved = this.addressList.find((a) => a.name === payload.name && a.phone === payload.phone)
				if (saved) this.address = saved
				this.addressSheet = false
			} catch (e) {
				/* request() 已统一弹错 */
			} finally {
				this.addrSaving = false
			}
		},
		closeSheet() {
			this.sheetVisible = false
			this.pendingAction = ''
		},
		confirmSheet() {
			if (!this.sheetOk) return
			const action = this.pendingAction
			this.sheetVisible = false
			this.pendingAction = ''
			if (action === 'cart') {
				this.addToCart()
				return
			}
			// 立即购买：把已选商品快照传给结算页，结算页再调真实后端下单
			const p = this.product
			const payload = {
				productId: p && p.id,
				// 商品「编号」在 Product 实体里叫 productId（SP 开头的商家编号）。
				// 结算页会用 productNo 落订单快照，这里优先取真实编号，缺了再兜底数字主键。
				productNo: (p && (p.productNo || p.productId)) || '',
				merchantId: p && p.merchantId,
				productName: p && p.name,
				specName: this.pickName,
				price: Number(this.displayPrice),
				quantity: this.quantity,
				image: (this.active && (this.active.images?.[0] || this.active.image)) || (p && (p.image || p.imageUrl)) || '',
			}
			uni.setStorageSync('checkout_buy', payload)
			uni.navigateTo({ url: '/pages/checkout/index' })
		},
		/**
		 * 加入购物车（真实接口）。
		 * 后端同商品同规格会自动累加数量，所以这里不需要先查再判断。
		 * ⚠ productNo 是「商品编号」（SP 开头那串），不是数字主键 —— 它是必填，
		 *   传空会被 @IsString + @IsNotEmpty + @MaxLength(50) 一次性报三条错。
		 */
		async addToCart() {
			if (!uni.getStorageSync('token')) {
				uni.showModal({
					title: '加入购物车需要登录',
					content: '是否前往登录？登录后购物车会同步保存。',
					confirmText: '去登录',
					success: (res) => {
						if (res.confirm) uni.navigateTo({ url: '/pages/login/index?redirect=product' })
					},
				})
				return
			}
			const p = this.product
			if (!p || !p.id || this.addingCart) return
			this.addingCart = true
			try {
				await addToCart({
					userId: Number(uni.getStorageSync('userId')),
					productId: Number(p.id),
					merchantId: Number(p.merchantId),
					productName: p.name,
					productNo: String(p.productNo || p.productId || ''),
					specName: this.pickName || '',
					price: Number(this.displayPrice),
					quantity: Number(this.quantity),
					image:
						(this.active && (this.active.images?.[0] || this.active.image)) ||
						p.image ||
						p.imageUrl ||
						'',
					stock: Number(this.activeStock) || 0,
				})
				uni.showToast({ title: '已加入购物车', icon: 'success' })
			} catch (e) {
				/* 错误提示由 request() 统一弹 */
			} finally {
				this.addingCart = false
			}
		},
		decQty() {
			if (this.quantity > 1) this.quantity--
		},
		incQty() {
			if (this.maxReached) return
			this.quantity++
		},
		goBack() {
			uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
		},
		onTapImage() {
			// 点主图可全屏预览（多图时左右滑动），与网页端大图预览同角色
			uni.previewImage({ urls: this.images, current: this.images[this.imageIndex] })
		},
	},
	onLoad(query) {
		this.id = String((query && query.id) || '')
		this.loadDetail()
	},
	onShow() {
		// onShow 必然跟在 onLoad 之后，所以地址只在这里拉：
		// 从登录页返回后也能立刻把真实地址带出来
		this.loadAddresses()
	},
}
</script>

<style lang="scss" scoped>
.detail {
	min-height: 100vh;
	background: var(--bg-page);
}

/* ===== 悬浮顶栏（压在图上，不占高度） ===== */
.floatbar {
	position: fixed;
	left: 0;
	right: 0;
	top: 0;
	z-index: 20;
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: calc(var(--nav-top) + 20rpx) 28rpx 0;
	/* 外层不吃事件，只有按钮本身可点，免得挡住图的滑动 */
	pointer-events: none;
}

.fb-btn {
	pointer-events: auto;
	width: 68rpx;
	height: 68rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(17, 24, 39, 0.42);
	box-shadow: 0 4rpx 14rpx rgba(15, 23, 42, 0.18);
}

.fb-glyph {
	font-size: 44rpx;
	line-height: 1;
	color: #fff;
}


.body {
	padding: 0 24rpx;
}

/* ===== 图册 ===== */
.gallery {
	position: relative;
	width: 100%;
	height: 560rpx;
	border-radius: var(--radius-lg);
	overflow: hidden;
	box-shadow: var(--shadow-card);
	background: #eef2f7;
}

.gallery-img {
	width: 100%;
	height: 100%;
}

.gallery-count {
	position: absolute;
	right: 20rpx;
	bottom: 18rpx;
	z-index: 2;
	padding: 4rpx 16rpx;
	border-radius: 999rpx;
	background: rgba(4, 10, 25, 0.45);
	color: #fff;
	font-size: 20rpx;
	font-weight: 600;
	text-align: center;
	line-height: 1.6;
}

.gallery ::v-deep .swiper-pagination-dots-horizontal,
.gallery ::v-deep .uni-swiper-dots-horizontal {
	display: none;
}

/* ===== 通用卡片 ===== */
.card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
	padding: 24rpx;
	margin-top: 20rpx;
	overflow: hidden;
}

.row-label {
	font-size: 26rpx;
	font-weight: 700;
	color: var(--text-1);
}

/* ===== 信息卡 ===== */
.info-card {
	padding-top: 20rpx;
}

.tags {
	display: flex;
	flex-wrap: wrap;
	gap: 10rpx;
	margin-bottom: 12rpx;
}

.tag {
	display: inline-flex;
	align-items: center;
	padding: 4rpx 16rpx;
	border-radius: 999rpx;
	font-size: 21rpx;
}

.tag-blue {
	color: var(--brand);
	background: var(--brand-weak);
	border: 1rpx solid rgba(37, 99, 235, 0.22);
}

/* 品牌标签：与其它 tag 同高，金色系区分「品牌」身份 */
.tag-brand {
	color: #9a6b00;
	background: #fff7e6;
	border: 1rpx solid rgba(180, 130, 30, 0.3);
}

.tag-gray {
	color: var(--text-2);
	background: #f1f5f9;
	border: 1rpx solid var(--border);
}

.tag-stock.ok {
	color: var(--success);
	background: rgba(16, 185, 129, 0.1);
	border: 1rpx solid rgba(16, 185, 129, 0.26);
}

.tag-stock.low {
	color: var(--warning);
	background: rgba(245, 158, 11, 0.12);
	border: 1rpx solid rgba(245, 158, 11, 0.28);
}

.tag-stock.out {
	color: var(--price);
	background: rgba(239, 68, 68, 0.1);
	border: 1rpx solid rgba(239, 68, 68, 0.26);
}

.name {
	font-size: 32rpx;
	font-weight: 700;
	line-height: 1.4;
	color: var(--text-1);
	margin-bottom: 16rpx;
}

.price-row {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 12rpx;
	padding-bottom: 10rpx;
	border-bottom: 1rpx solid var(--border);
}

.price-left {
	display: flex;
	align-items: baseline;
	gap: 4rpx;
	min-width: 0;
}

.price-symbol {
	font-size: 28rpx;
	font-weight: 700;
	color: var(--price);
}

.price-num {
	font-size: 56rpx;
	font-weight: 800;
	line-height: 1.1;
	letter-spacing: -0.5rpx;
	color: var(--price);
}

/* 划线原价：仅当原价 > 现价才渲染（模板已判好），删除线展示 */
.price-orig {
	flex: none;
	margin-left: 10rpx;
	font-size: 26rpx;
	font-weight: 400;
	color: var(--text-3);
}

.price-orig .del {
	text-decoration: line-through;
}

/* 已售：真实成交量，取不到就整块不渲染 */
.sold {
	flex: none;
	font-size: 23rpx;
	color: var(--text-3);
}

.no {
	display: block;
	padding: 12rpx 0 4rpx;
	font-size: 21rpx;
	color: var(--text-3);
}

/* ===== 适老卖点条（仅适老类目出现） ===== */
.elder-tip {
	display: flex;
	align-items: center;
	gap: 10rpx;
	margin-top: 16rpx;
	padding: 14rpx 20rpx;
	border-radius: var(--radius-md);
	background: linear-gradient(135deg, #fff3e2, #ffe8cc);
}

.elder-tip-icon {
	font-size: 26rpx;
	line-height: 1;
}

.elder-tip-text {
	font-size: 23rpx;
	font-weight: 600;
	color: #b45309;
}

/* ===== 服务承诺横排 ===== */
.service-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10rpx 26rpx;
	padding: 22rpx 0 4rpx;
}

.service-row .service-item {
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.service-row .s-check {
	font-size: 22rpx;
	font-weight: 800;
	color: var(--brand);
}

.service-row .s-text {
	font-size: 23rpx;
	color: var(--text-2);
}

/* ===== 配送地址行 ===== */
.delivery-row {
	display: flex;
	align-items: center;
	gap: 14rpx;
	padding: 20rpx 0 6rpx;
}

.delivery-label {
	flex: none;
	font-size: 25rpx;
	color: var(--text-2);
}

.delivery-addr {
	flex: 1;
	min-width: 0;
	font-size: 25rpx;
	color: var(--text-1);
}

.delivery-arrow {
	flex: none;
	font-size: 30rpx;
	color: var(--text-3);
}

/* ===== 地址弹层 =====
   外观对齐「我的 → 收货地址 → 新增地址」弹层：拖拽条 + 标题/副标题 + 底部整行主按钮。
   只作用于地址弹层自己的类，不动 .sheet / .sheet-head 的公共样式（SKU 弹层也在用）。 */
/* ⚠ 必须写成复合选择器 `.sheet.addr-sheet`：`.sheet` 的 max-height:78vh 在本文件后面才定义，
   单类选择器同优先级会被它盖掉（位置靠后的赢）。 */
.sheet.addr-sheet {
	max-height: 82vh;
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

/* 副标题 */
.sheet-sub {
	display: block;
	margin-top: 8rpx;
	font-size: 22rpx;
	color: var(--text-3);
}

/* 表单态左侧「返回列表」：与右侧关闭钮同款圆形，左右对称 */
.sheet-back {
	flex: none;
	width: 52rpx;
	height: 52rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: #f1f5f9;
	color: var(--text-2);
	font-size: 34rpx;
	line-height: 1;
}

.sheet-title {
	font-size: 30rpx;
	font-weight: 700;
	color: var(--text-1);
}

.addr-item-row {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 0 24rpx;
	margin-bottom: 16rpx;
}

.addr-opt {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 22rpx 20rpx;
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-md);
	background: var(--bg-card-strong);
	transition: border-color 0.2s, background 0.2s, box-shadow 0.2s;
}

.addr-opt.is-active {
	border-color: var(--brand);
	background: var(--brand-weak);
	box-shadow: 0 4rpx 14rpx rgba(22, 119, 255, 0.10);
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
	box-shadow: 0 2rpx 8rpx rgba(22, 119, 255, 0.22);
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
	margin-top: 2rpx;
	font-size: 24rpx;
	line-height: 1.6;
	color: var(--text-2);
	word-break: break-all;
}

.addr-edit-btn {
	flex: none;
	width: 72rpx;
	height: 72rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	margin-left: auto;
	border-radius: 50%;
	background: #eff3f8;
	color: var(--text-2);
	font-size: 32rpx;
	transition: background 0.2s, color 0.2s;
}

.addr-edit-btn:active {
	background: var(--brand-weak);
	color: var(--brand);
}

.addr-empty-hint {
	padding: 70rpx 24rpx 60rpx;
	text-align: center;
	font-size: 24rpx;
	color: var(--text-3);
}

.addr-empty-hint::before {
	content: '📍';
	display: block;
	margin-bottom: 16rpx;
	font-size: 64rpx;
	opacity: 0.55;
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
	transition: opacity 0.2s, transform 0.2s;
}

.addr-add-btn:active {
	opacity: 0.9;
	transform: scale(0.99);
}

/* ===== 地址表单 =====
   滚动高度 / 内边距与「收货地址页」的新增地址弹层一致 */
/* ⚠ 复合选择器：`.sheet-scroll`（46vh，SKU 弹层用）定义在本文件更后面，
   单类会被它盖掉 —— 必须提高一级优先级才能生效。 */
.sheet-scroll.addr-form-scroll {
	max-height: 56vh;
}

.form {
	padding: 12rpx 32rpx 20rpx;
}

/* ===== 表单字段 ===== */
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
/* 省/市 选择器 + 区县输入框并排；右侧「默认地址」占 210rpx，整行让出右边距 */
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

/* ===== 弹层底部操作 =====
   与「收货地址页」一致：纵向排列，主按钮整行铺满，删除为淡红底（在保存下面） */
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

.sheet-foot-hint {
	padding: 8rpx 24rpx calc(20rpx + env(safe-area-inset-bottom));
	text-align: center;
	font-size: 22rpx;
	color: var(--text-3);
}

/* ===== 品种选择 ===== */
.spec-list {
	display: flex;
	flex-wrap: wrap;
	gap: 14rpx;
}

.spec-opt {
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
	padding: 8rpx 18rpx 8rpx 8rpx;
	border: 1rpx solid var(--border);
	border-radius: 999rpx;
	font-size: 24rpx;
	color: var(--text-1);
	transition: border-color 0.2s, background 0.2s;
}

.spec-opt.is-active {
	border-color: var(--brand);
	background: var(--brand-weak);
	box-shadow: 0 0 0 3rpx var(--brand-weak);
}

.spec-opt.is-out {
	opacity: 0.55;
}

.spec-img {
	flex: none;
	width: 40rpx;
	height: 40rpx;
	border-radius: 50%;
	background: #eef2f7;
}

.spec-name {
	font-weight: 600;
}

.spec-out {
	padding: 2rpx 10rpx;
	border-radius: 999rpx;
	background: rgba(239, 68, 68, 0.12);
	color: var(--price);
	font-size: 19rpx;
	line-height: 1.5;
}

/* ===== 套餐选择（网格小块，紧凑版） ===== */
.bundle-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.bundle-opt {
	box-sizing: border-box;
	width: calc(50% - 6rpx);
	display: flex;
	flex-direction: column;
	gap: 6rpx;
	padding: 12rpx 14rpx;
	border: 1rpx solid var(--border);
	border-radius: var(--radius-sm);
	background: var(--bg-card);
	transition: border-color 0.2s, background 0.2s;
}

.bundle-opt.is-active {
	border-color: var(--brand);
	background: var(--brand-weak);
}

.bundle-name {
	min-width: 0;
	font-size: 23rpx;
	font-weight: 600;
	color: var(--text-1);
}

.bundle-sub {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 8rpx;
}

.bundle-count {
	flex: none;
	font-size: 18rpx;
	color: var(--text-3);
}

.bundle-price {
	flex: none;
	font-size: 24rpx;
	font-weight: 800;
	color: var(--price);
}

/* ===== 数量（弹层内使用） ===== */
.qty-control {
	display: inline-flex;
	align-items: center;
	overflow: hidden;
	border: 1rpx solid var(--border);
	border-radius: 12rpx;
}

.qty-btn {
	width: 60rpx;
	height: 56rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 30rpx;
	color: var(--text-2);
}

.qty-btn.is-disabled {
	color: var(--border);
}

.qty-val {
	width: 72rpx;
	height: 56rpx;
	border-left: 1rpx solid var(--border);
	border-right: 1rpx solid var(--border);
	text-align: center;
	line-height: 56rpx;
	font-size: 27rpx;
	font-weight: 600;
	color: var(--text-1);
}

/* ===== 底部 SKU 弹层 ===== */
.sheet-mask {
	position: fixed;
	top: 0;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 50;
	background: rgba(4, 10, 25, 0.5);
	display: flex;
	align-items: flex-end;
	animation: mask-in 0.2s ease both;
}

.sheet {
	width: 100%;
	max-height: 78vh;
	background: var(--bg-card);
	border-radius: 32rpx 32rpx 0 0;
	display: flex;
	flex-direction: column;
	/* 不用 both：回填会保留 translateY(0)，让 .sheet 成为固定定位后代的包含块，
	   弹层里的 position:fixed 覆盖层（H5 地图选点）会被圈在弹层里而不是全屏 */
	animation: sheet-up 0.28s cubic-bezier(0.2, 0.8, 0.2, 1) backwards;
	padding-bottom: env(safe-area-inset-bottom);
}

.sheet-head {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 24rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

.sheet-thumb {
	position: relative;
	flex: none;
	width: 168rpx;
	height: 168rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
	box-shadow: var(--shadow-card);
}

.sheet-img {
	width: 100%;
	height: 100%;
}

.sheet-qty-tag {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	padding: 4rpx 0;
	background: rgba(4, 10, 25, 0.55);
	color: #fff;
	font-size: 20rpx;
	font-weight: 700;
	text-align: center;
	line-height: 1.5;
}

.sheet-info {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 10rpx;
}

.sheet-price .price-num {
	font-size: 40rpx;
}

.sheet-price .price-orig {
	font-size: 22rpx;
	line-height: 1.4;
	margin-left: 8rpx;
}

.sheet-pick {
	font-size: 24rpx;
	font-weight: 600;
	color: var(--text-2);
}

.sheet-stock {
	font-size: 22rpx;
	color: var(--text-3);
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

.sheet-sec {
	padding: 24rpx;
	border-bottom: 1rpx solid var(--border-soft);
}

.sheet-sec:last-child {
	border-bottom: 0;
}

/* ===== SKU 弹层顶部：收货地址选择 ===== */
.sheet-addr {
	display: flex;
	align-items: center;
	gap: 14rpx;
}

.sheet-addr-left {
	flex: none;
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.sheet-addr-icon {
	font-size: 26rpx;
}

.sheet-addr-label {
	font-size: 25rpx;
	color: var(--text-2);
}

.sheet-addr-text {
	flex: 1;
	min-width: 0;
	font-size: 24rpx;
	color: var(--text-1);
	font-weight: 600;
}

.sheet-addr-text.is-empty {
	color: var(--brand);
	font-weight: 500;
}

.sheet-addr-arrow {
	flex: none;
	font-size: 28rpx;
	color: var(--text-3);
}

.sheet-label-row {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 12rpx;
	margin-bottom: 16rpx;
}

.sheet-label {
	font-size: 27rpx;
	font-weight: 700;
	color: var(--text-1);
}

.sheet-label-note {
	font-size: 22rpx;
	color: var(--text-3);
}

/* 限购提示：放在数量标签行之下、步进器之上，自成一行不挤进 flex 容器 */
.sheet-limit-note {
	margin-top: 16rpx;
	color: #d97706;
	font-weight: 600;
}

.sheet-total {
	font-size: 26rpx;
	font-weight: 800;
	color: var(--price);
}

.sheet-qty {
	margin-top: 8rpx;
}

.sheet-confirm {
	height: 88rpx;
	margin: 16rpx 24rpx 20rpx;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding: 0 40rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--price), #ff6b5d);
	color: #fff;
	font-size: 30rpx;
	font-weight: 700;
	box-shadow: 0 6rpx 18rpx rgba(239, 68, 68, 0.32);
	transition: opacity 0.2s;
}

.sheet-confirm-price {
	font-size: 32rpx;
	font-weight: 800;
	letter-spacing: 0.5rpx;
}

.sheet-confirm.is-disabled {
	justify-content: center;
	background: #f1f5f9;
	color: var(--text-3);
	box-shadow: none;
}

@keyframes mask-in {
	from {
		opacity: 0;
	}
	to {
		opacity: 1;
	}
}

@keyframes sheet-up {
	from {
		transform: translateY(100%);
	}
	to {
		transform: translateY(0);
	}
}

/* ===== 参数信息（收货地址卡片底部一行，点击弹出弹窗） ===== */
.params-section {
	display: flex;
	align-items: center;
	gap: 10rpx;
	margin-top: 16rpx;
	padding-top: 16rpx;
	border-top: 1rpx solid #f2f3f5;
}

.params-label {
	font-size: 22rpx;
	color: var(--text-3);
}

.params-arrow {
	margin-left: auto;
	font-size: 26rpx;
	color: var(--text-3);
}

/* ===== 参数信息弹窗 ===== */
.params-sheet {
	border-radius: 28rpx 28rpx 0 0;
}

.pp-head {
	align-items: center;
	justify-content: space-between;
}

.pp-head-left {
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.pp-head-bar {
	flex: none;
	width: 6rpx;
	height: 28rpx;
	border-radius: 4rpx;
	background: linear-gradient(180deg, var(--brand-soft), var(--brand));
}

.pp-sub {
	font-size: 22rpx;
	font-weight: 400;
	color: var(--text-3);
}

.params-pop {
	padding: 20rpx 24rpx 24rpx;
}

.params-group {
	background: var(--bg-card-strong);
	border-radius: 20rpx;
	overflow: hidden;
}

.params-row {
	display: flex;
	align-items: flex-start;
	gap: 24rpx;
	padding: 22rpx 24rpx;
}

.params-row-alt {
	background: #f7f9fc;
}

.params-key {
	flex: none;
	width: 200rpx;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.params-dot {
	flex: none;
	width: 10rpx;
	height: 10rpx;
	border-radius: 50%;
	background: var(--brand);
	opacity: 0.5;
}

.params-key-txt {
	min-width: 0;
	font-size: 24rpx;
	color: var(--text-3);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	line-height: 1.4;
}

.params-val {
	flex: 1;
	min-width: 0;
	text-align: left;
	font-size: 25rpx;
	font-weight: 600;
	color: var(--text-1);
	word-break: break-all;
	line-height: 1.4;
}

.params-footnote {
	margin-top: 16rpx;
	text-align: center;
	font-size: 21rpx;
	color: var(--text-3);
}

/* ===== 写评价弹层 ===== */
.review-sheet {
	border-radius: 28rpx 28rpx 0 0;
}

.review-form-scroll {
	max-height: 52vh;
}

.review-form {
	padding: 12rpx 32rpx 24rpx;
}

.rf-row {
	padding: 18rpx 0;
	border-bottom: 1rpx solid var(--border-soft);
}

.rf-row:last-child {
	border-bottom: none;
}

.rf-label {
	display: block;
	margin-bottom: 14rpx;
	font-size: 24rpx;
	font-weight: 600;
	color: var(--text-2);
}

.rf-stars {
	display: flex;
	align-items: center;
	gap: 16rpx;
}

.rf-star {
	font-size: 56rpx;
	line-height: 1;
	color: #e5e9f0;
	transition: color 0.15s, transform 0.15s;
}

.rf-star.is-on {
	color: #f5a623;
}

.rf-star:active {
	transform: scale(0.9);
}

.rf-star-note {
	margin-left: 8rpx;
	font-size: 24rpx;
	font-weight: 700;
	color: #f5a623;
	font-variant-numeric: tabular-nums;
}

.rf-textarea {
	width: 100%;
	box-sizing: border-box;
	min-height: 160rpx;
	padding: 16rpx 20rpx;
	background: var(--bg-card-strong);
	border: 1rpx solid var(--border-soft);
	border-radius: var(--radius-md);
	font-size: 27rpx;
	line-height: 1.6;
	color: var(--text-1);
}

.rf-ph {
	color: var(--text-3);
}

.rf-count {
	display: block;
	margin-top: 8rpx;
	text-align: right;
	font-size: 21rpx;
	color: var(--text-3);
}

.rf-submit {
	height: 88rpx;
	margin: 16rpx 24rpx 20rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand), var(--brand-hover));
	color: #fff;
	font-size: 29rpx;
	font-weight: 700;
	letter-spacing: 1rpx;
	box-shadow: 0 6rpx 18rpx rgba(22, 119, 255, 0.3);
	transition: opacity 0.2s;
}

.rf-submit.is-disabled {
	opacity: 0.6;
}

/* ===== 商品评价 ===== */
.review-card {
	padding-bottom: 32rpx;
}

.review-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	margin-bottom: 16rpx;
}

.review-title {
	display: flex;
	align-items: center;
	gap: 8rpx;
	font-size: 28rpx;
	font-weight: 700;
	color: var(--text-1);
}

.review-title::before {
	content: '';
	width: 6rpx;
	height: 28rpx;
	border-radius: 3rpx;
	background: linear-gradient(180deg, var(--brand-soft), var(--brand));
}

/* 好评率：由真实好评条数算出，不是写死的 */
.review-rate {
	font-size: 24rpx;
	font-weight: 700;
	color: var(--price);
}

.review-count {
	font-size: 22rpx;
	color: var(--text-3);
}

.review-head-right {
	display: flex;
	align-items: center;
	gap: 18rpx;
}

/* 写评价入口：纯图标，不占按钮位 */
.review-write {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 56rpx;
	height: 56rpx;
	border-radius: 50%;
	color: var(--brand);
	transition: background 0.2s, transform 0.2s;
}

.review-write:active {
	background: var(--brand-weak);
	transform: scale(0.94);
}

.review-write-icon {
	width: 34rpx;
	height: 34rpx;
}

/* 档位筛选 */
.review-tabs {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-bottom: 16rpx;
}

.review-tab {
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
	padding: 8rpx 20rpx;
	border-radius: 999rpx;
	border: 1rpx solid var(--border);
	background: var(--bg-card-strong);
	font-size: 24rpx;
	color: var(--text-2);
	transition: border-color 0.2s, background 0.2s, color 0.2s;
}

.review-tab-count {
	font-size: 20rpx;
	color: var(--text-3);
}

.review-tab.is-active {
	border-color: var(--brand);
	background: var(--brand-weak);
	color: var(--brand);
	font-weight: 600;
}

.review-tab.is-active .review-tab-count {
	color: var(--brand);
}

/* 加载 / 空态 */
.review-loading {
	padding: 40rpx 0;
	text-align: center;
	font-size: 24rpx;
	color: var(--text-3);
}

.review-empty {
	padding: 36rpx 0 16rpx;
	text-align: center;
	font-size: 24rpx;
	color: var(--text-3);
}

/* 列表 */
.review-list {
	display: flex;
	flex-direction: column;
}

.review-item {
	padding: 20rpx 0;
	border-top: 1rpx solid var(--border-soft);
}

.review-item:first-child {
	border-top: none;
	padding-top: 8rpx;
}

.review-item-top {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 16rpx;
}

.review-user {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 14rpx;
}

.review-avatar {
	flex: none;
	width: 72rpx;
	height: 72rpx;
	border-radius: 50%;
	background: #eef2f7;
	overflow: hidden;
}

.review-avatar-text {
	display: flex;
	align-items: center;
	justify-content: center;
	background: linear-gradient(135deg, var(--brand-soft), var(--brand));
	color: #fff;
	font-size: 30rpx;
	font-weight: 700;
}

.review-nick {
	flex: 1;
	min-width: 0;
	font-size: 26rpx;
	font-weight: 600;
	color: var(--text-1);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.review-meta {
	flex: none;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 6rpx;
}

.review-stars {
	font-size: 24rpx;
	letter-spacing: 2rpx;
	color: #f5a623;
}

.review-date {
	font-size: 20rpx;
	color: var(--text-3);
}

.review-content {
	display: block;
	margin-top: 12rpx;
	font-size: 25rpx;
	line-height: 1.7;
	color: var(--text-2);
	word-break: break-all;
}

.review-imgs {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-top: 14rpx;
}

.review-img {
	width: 148rpx;
	height: 148rpx;
	border-radius: var(--radius-sm);
	background: #eef2f7;
	overflow: hidden;
}

/* 「查看全部」展开入口 */
.review-more {
	margin-top: 20rpx;
	padding: 22rpx 0 6rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	border-top: 1rpx solid var(--border-soft);
	font-size: 25rpx;
	font-weight: 600;
	color: var(--brand);
	transition: opacity 0.2s, background 0.2s;
}

.review-more-txt {
	font-weight: 600;
}

.review-more-arrow {
	font-size: 30rpx;
	line-height: 1;
	transform: translateY(-1rpx);
}

.review-more:active {
	opacity: 0.85;
	background: var(--brand-weak);
}

/* ===== 商品介绍 ===== */
.desc-title {
	display: flex;
	align-items: center;
	gap: 8rpx;
	margin-bottom: 16rpx;
	font-size: 28rpx;
	font-weight: 700;
	color: var(--text-1);
}

.desc-title::before {
	content: '';
	width: 6rpx;
	height: 28rpx;
	border-radius: 3rpx;
	background: linear-gradient(180deg, var(--brand-soft), var(--brand));
}

.desc-text {
	font-size: 25rpx;
	line-height: 1.8;
	color: var(--text-2);
	white-space: pre-wrap;
}

.desc-img-box {
	margin-top: 16rpx;
	border-radius: var(--radius-md);
	overflow: hidden;
}

.desc-img {
	width: 100%;
	display: block;
}

/* ===== 空 / 骨架 ===== */
.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 18rpx;
	padding: 120rpx 40rpx;
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	box-shadow: var(--shadow-card);
}

.empty-icon {
	font-size: 72rpx;
}

.empty-text {
	font-size: 27rpx;
	color: var(--text-3);
}

.empty-btn {
	margin-top: 10rpx;
	padding: 14rpx 40rpx;
	border-radius: 999rpx;
	background: var(--brand);
	color: #fff;
	font-size: 26rpx;
	font-weight: 600;
}

.skeleton-box {
	padding-top: 20rpx;
}

.sk-hero {
	width: 100%;
	height: 560rpx;
	border-radius: var(--radius-lg);
	background: #eef2f7;
}

.sk-card {
	background: var(--bg-card);
	border-radius: var(--radius-lg);
	padding: 24rpx;
	margin-top: 20rpx;
}

.sk-line {
	height: 26rpx;
	border-radius: 8rpx;
	background: #eef2f7;
	margin-bottom: 16rpx;
}

.sk-line.w60 {
	width: 60%;
}

.sk-line.w30 {
	width: 30%;
}

.sk-line.w90 {
	width: 90%;
}

.sk-price {
	height: 64rpx;
	border-radius: 10rpx;
	background: #eef2f7;
	margin-bottom: 16rpx;
}

/* ===== 底部操作栏 ===== */
.actionbar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 30;
	display: flex;
	gap: 16rpx;
	padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
	background: rgba(255, 255, 255, 0.97);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-top: 1rpx solid var(--border-soft);
	box-shadow: 0 -6rpx 24rpx rgba(15, 23, 42, 0.06);
}

.tabbar-holder {
	height: 160rpx;
}

.abtn {
	flex: 1;
	height: 88rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	border-radius: 999rpx;
	font-size: 30rpx;
	font-weight: 700;
	letter-spacing: 0.5rpx;
}

/* 加入购物车：暖色渐变，和「立即购买」的品牌色拉开，一眼分清主次 */
.abtn-cart {
	background: linear-gradient(135deg, #ffc247, #ff8a1f);
	color: #fff;
	box-shadow: 0 8rpx 20rpx rgba(255, 138, 31, 0.3);
}

/* 立即购买：品牌蓝→紫，最重的一颗 */
.abtn-buy {
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	box-shadow: 0 8rpx 20rpx rgba(106, 90, 238, 0.3);
}

/* 操作栏左侧图标按钮：进入店铺 / 客服 / 收藏 */
.abtn-icon {
	flex: none;
	width: 104rpx;
	height: 88rpx;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 6rpx;
	border-radius: 16rpx;
	transition: background 0.2s, transform 0.2s;
}

.abtn-icon:active {
	background: #f5f7fa;
	transform: scale(0.96);
}

/* 已收藏：图标已换实心红心，文字同步染玫红提示状态 */
.abtn-icon.is-faved .abtn-icon-txt.is-faved {
	color: #f43f5e;
	font-weight: 600;
}

.abtn-icon-glyph {
	width: 40rpx;
	height: 40rpx;
}

.abtn-icon-txt {
	font-size: 20rpx;
	font-weight: 500;
	color: var(--text-2);
}

.abtn.is-disabled {
	opacity: 0.5;
}

/* ===== 收货位置按钮 ===== */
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
