/**
 * 地图选点（高德）
 *
 * 走哪个界面：
 *   · H5 / APP → **自绘的全屏选点页**（pages/map-picker）：地图铺满、搜索是有结果的浮层，
 *     样式与产品其它页面一致。早先这里直接调 uni.chooseLocation，那是运行时内置页，
 *     布局写死（地图固定高度 + 搜索框 + 结果列表，没结果就一片白），
 *     搜索失败也只会在控制台打一行，用户看到的就是「搜了没反应」。
 *   · 微信小程序 → 仍用 uni.chooseLocation（微信内置地图，审核也认这个）。
 *     自绘页在小程序端要另接一套地图 SDK，收益不大。
 *   · 兜底 → 自绘页的地图 SDK 起不来时，页面里会退到 uni.chooseLocation，功能不至于丢。
 *
 * 各端密钥情况：
 *   · 微信小程序 → 开箱即用，不需要高德 key，
 *                  但要在 manifest.json 的 mp-weixin.requiredPrivateInfos 里声明 chooseLocation。
 *   · H5         → **需要高德 key**，配在 manifest.json 的 h5.sdkConfigs.maps.amap
 *                  （key + securityJsCode 都要，2021 年后的新 key 强制要安全密钥）。
 *   · App        → 需要 app-plus 里开 Maps 模块并填高德 appkey。
 *
 * ⚠ 高德 key 目前有**两处**，改 key 时别漏：
 *   ① manifest.json → h5.sdkConfigs.maps.amap（uni 的 <map> 组件和内置选点用）
 *   ② common/amap.js 顶部的 AMAP_KEY / AMAP_SECURITY（自绘地图与选点页用）
 *
 * 没配 key 时不会崩：自绘页展示「地图加载失败 + 用系统地图选择」，
 * 系统页也失败就退回手动填写。
 */

/** 把 uni.chooseLocation 的失败信息翻成人话（区分「没配 key」和「用户取消」） */
const failMessage = (err) => {
  const msg = String((err && (err.errMsg || err.message)) || '')
  if (/cancel/i.test(msg)) return '' // 用户自己取消的，不打扰
  if (/key|未配置|not configured/i.test(msg)) {
    return '地图选点尚未配置高德 Key，请手动填写地址'
  }
  if (/auth|deny|permission/i.test(msg)) {
    return '未获得定位权限，请在系统设置里允许后重试'
  }
  return '地图选点打开失败，请手动填写地址'
}

/**
 * 打开地图选点。
 * 返回 { name, address, latitude, longitude }；用户取消时 resolve(null)（不当成错误）。
 * 真出错时 reject(Error{ message }) —— message 是可以直接 toast 的人话。
 */
export const pickLocation = () => {
	// 微信小程序只能用微信内置地图（uni.chooseLocation），自绘页的小程序端地图能力对不上
	// #ifdef MP
	return pickWithUni()
	// #endif
	// #ifndef MP
	return openMapPage()
	// #endif
}

/* ===== 自绘选点页的 Promise 桥 =====
 *
 * 选点页是 navigateTo 打开的独立页面，返回值没有天然的通道
 * （URL 参数只能传过去、传不回来；eventChannel 在部分端上不稳）。
 * 这里用一个模块级 pending 兜住 resolve：
 *   调用方 → await pickLocation()
 *   选点页 → resolvePick(payload) / cancelPick()
 * 页面被系统的返回键关掉时，onUnload 会调 abortPick()，保证 Promise 一定有着落 ——
 * 否则调用方会永远停在「正在打开地图…」。
 */
let pending = null

const settle = (payload) => {
	const p = pending
	pending = null
	if (p) p.resolve(payload)
}

/** 选点页确认后调用 */
export const resolvePick = (payload) => {
	settle(payload)
	uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
}

/** 选点页取消后调用 */
export const cancelPick = () => {
	settle(null)
	uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
}

/** 选点页被返回键关掉（没有走确认/取消）：只结算 Promise，不再 navigateBack */
export const abortPick = () => settle(null)

const openMapPage = () =>
	new Promise((resolve, reject) => {
		pending = { resolve, reject }
		uni.navigateTo({
			url: '/pages/map-picker/index',
			fail: () => {
				pending = null
				reject(new Error('打开地图失败，请手动填写地址'))
			},
		})
	})

/** 系统内置选点（小程序用；H5/APP 只在自绘页加载失败时兜底） */
const pickWithUni = () =>
	new Promise((resolve, reject) => {
		if (typeof uni === 'undefined' || typeof uni.chooseLocation !== 'function') {
			reject(new Error('当前环境不支持地图选点，请手动填写地址'))
			return
		}
		uni.chooseLocation({
			success: (res) => {
				const address = String((res && res.address) || '')
				const name = String((res && res.name) || '')
				if (!address && !name) {
					// 选了点却没拿到可用文字，等于没选
					reject(new Error('没有取到地点信息，请换个位置试试'))
					return
				}
				resolve({
					name,
					address,
					latitude: res && res.latitude,
					longitude: res && res.longitude,
				})
			},
			fail: (err) => {
				const text = failMessage(err)
				if (!text) resolve(null) // 用户取消
				else reject(new Error(text))
			},
		})
	})

/** 直辖市：这些地方的「市」就是省级，地址串里不会再出现第二次「市」 */
const MUNICIPALITIES = ['北京市', '上海市', '天津市', '重庆市']

/** 省级：省 / 自治区 / 特别行政区 / 直辖市 */
const PROVINCE_RE = /^(.+?(?:省|自治区|特别行政区)|北京市|上海市|天津市|重庆市)/
/** 市级：市 / 自治州 / 地区 / 盟 */
const CITY_RE = /^(.+?(?:市|自治州|地区|盟))/
/** 区县级：区 / 县 / 旗 / 县级市 */
const DISTRICT_RE = /^(.+?(?:区|县|旗|市))/

/**
 * 从完整地址串里拆出省 / 市 / 区。
 *
 * 例：「广东省深圳市南山区科苑路 8 号」→ 省=广东省 市=深圳市 区=南山区 剩余=科苑路 8 号
 * 直辖市「北京市朝阳区望京街道」→ 省=北京市 市=北京市（补全）区=朝阳区 剩余=望京街道
 *
 * ⚠ 只靠字符串规则，不是逆地理编码，遇到「某某高新区」这类非常规命名可能拆不准。
 *   所以页面上拆完会让用户过一眼、能手动改 —— 不假装百分之百准确。
 */
export const splitRegion = (address) => {
  let rest = String(address || '').trim()
  const out = { province: '', city: '', district: '', rest: '' }
  if (!rest) return out

  const pm = rest.match(PROVINCE_RE)
  if (pm) {
    out.province = pm[1]
    rest = rest.slice(pm[1].length)
  }

  const cm = rest.match(CITY_RE)
  if (cm) {
    out.city = cm[1]
    rest = rest.slice(cm[1].length)
  } else if (MUNICIPALITIES.indexOf(out.province) > -1) {
    // 直辖市地址串里只有一个「市」，市级补成和省一样（表单里两个框都填上更符合习惯）
    out.city = out.province
  }

  const dm = rest.match(DISTRICT_RE)
  if (dm) {
    out.district = dm[1]
    rest = rest.slice(dm[1].length)
  }

  out.rest = rest.trim()
  return out
}

/**
 * 把「选点页返回值」压成表单能直接用的形状。
 *
 * ⚠ 为什么必须有这一层：选点有两个来源，字段名**不一样** ——
 *   · 自绘选点页（pages/map-picker）→ { name, formattedAddress, province, city, district, detail, lat, lng }
 *   · 系统选点页（uni.chooseLocation）→ { name, address, latitude, longitude }
 *   只读 loc.address 的调用方（确认订单页 / 商品详情页曾如此）拿到的永远是 undefined，
 *   结果就是「详细地址填上了、省市区全空」。
 *
 * 统一返回 { province, city, district, detail, latitude, longitude }；
 * detail 会过滤掉 "[object Object]" 这类脏值，并回退到「完整地址去掉省市区」。
 */
export const normalizePicked = (loc) => {
  if (!loc) return null
  const text = (v) => (typeof v === 'string' ? v.trim() : '')
  const full = text(loc.formattedAddress) || text(loc.address)
  const structured = !!(loc.province || loc.city || loc.district)
  const region = structured
    ? {
        province: text(loc.province),
        city: text(loc.city),
        district: text(loc.district),
        rest: text(loc.detail),
      }
    : splitRegion(full)

  let detail = text(loc.detail)
  if (!detail || detail === '[object Object]') detail = ''
  if (!detail) {
    detail = full
      .replace(region.province || '', '')
      .replace(region.city || '', '')
      .replace(region.district || '', '')
      .trim()
  }
  if (!detail) detail = text(loc.name)

  return {
    province: region.province,
    city: region.city,
    district: region.district,
    detail,
    latitude: Number(loc.latitude),
    longitude: Number(loc.longitude),
  }
}
