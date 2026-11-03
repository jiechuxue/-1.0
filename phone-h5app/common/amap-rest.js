/**
 * 高德「Web 服务」（restapi）封装：逆地理编码 + POI 搜索。
 *
 * 为什么需要它：
 *   选点页在 APP 端用的是 uni 的原生 <map> 组件 —— 它只负责「画地图 + 给坐标」，
 *   把坐标翻译成地址（逆地理）、按关键词搜地点，都得另外走 HTTP 接口。
 *   高德的 JS API 在原生渲染的页面里跑不了（那些页面没有 DOM、也没有 window.AMap），
 *   所以这条路必须走 restapi。
 *
 * ⚠ 这里必须用**「Web 服务」类型**的 key：
 *   - manifest.json / common/amap.js 里那个 093fc2… 是「Android 应用 / JS API」类型，
 *     调 restapi 会直接返回 USERKEY_PLAT_NOMATCH（infocode 10009），实测确认过。
 *   - 申请：高德开放平台 → 应用管理 → 新建应用 → 添加 Key → 服务平台选「Web服务」。
 *     免费额度对毕设完全够（逆地理 5000 次/日、搜索 100 次/日）。
 *
 * 安全说明：Web 服务 key 放客户端理论上会被反编译拿走。
 *   校内 / 毕设场景可以接受；要上线就把这里换成调自己的后端
 *   （后端持 key，前端只调 /api/geo/*），下面函数返回的结构就是给后端直接转发用的。
 */

import { districtFromAddress } from '@/common/geo'

/** ⚠ 把「Web 服务」类型的 key 填在这里 —— 全局只有这一处 */
export const AMAP_WEB_KEY = 'b9c75abd3dd6db3753c43f5b40bd8ba5'

const BASE = 'https://restapi.amap.com/v3'

/** 有没有配可用的 key（没配时页面给明确提示，而不是静默空白） */
export const hasGeoKey = () => !!String(AMAP_WEB_KEY || '').trim()

/** 最近一次失败的原因（info / infocode / path）。供页面把识别失败的根因透出到屏幕，
 * 否则像「key 平台不对(10009)/配额(10003)」这类问题只弹一次 toast，用户看到的就是个谜。 */
let _lastFail = null
export const geoFail = () => _lastFail

/** 统一的 GET。
 * 高德的错误不体现在 HTTP 状态码上（200 里带 status=0 + infocode），
 * 所以必须自己判 status，失败返回 null 并留一条能看懂的日志。
 */
let keyWarned = false
/** key 类错误只弹一次：地址一直识别不出来时，用户至少知道是 key 的问题 */
const notifyKeyProblem = (info, infocode) => {
	if (keyWarned) return
	keyWarned = true
	const code = String(infocode)
	const msg =
		code === '10009'
			? '地图 key 平台类型不对：需要「Web服务」key'
			: code === '10001'
				? '地图 key 无效，请检查 AMAP_WEB_KEY'
				: `地图服务不可用（${info || code}）`
	uni.showToast({ title: msg, icon: 'none', duration: 3000 })
}

const get = (path, params) =>
	new Promise((resolve) => {
		// 每次请求先清掉上一次的失败原因：否则「搜索失败 → 拖动地图」时，
		// 页面会把上一次搜索的错误当成这次逆地理的失败原因摊在屏幕上。
		_lastFail = null
		if (!hasGeoKey()) return resolve(null)
		uni.request({
			url: `${BASE}${path}`,
			method: 'GET',
			timeout: 8000,
			data: { key: AMAP_WEB_KEY, ...params },
			success: (res) => {
				// ⚠ 真机上一个真实的坑：Android 端 uni.request 偶发把 JSON 响应原样当字符串返回
				// （dataType 没兜住），这时 body.status 是 undefined，下面整包会被判成失败。
				// 先 parse 一把，解析失败再按对象走（status 判不出的场景就真当失败，不硬猜）。
				let body = res.data
				if (typeof body === 'string' && body) {
					try {
						body = JSON.parse(body)
					} catch (e) {
						body = null
					}
				}
				body = body || {}
				if (String(body.status) !== '1') {
					const code = String(body.infocode)
					// 记下这次实际发出去的 key：10009 时用它对照「打包的JS到底加载的是哪个key」
					// （HBuilderX 基座偶发不重编 JS，改完 key 可能还在跑旧 bundle → 永远是旧 key 报 10009）
					_lastFail = { info: body.info || '-', infocode: code, path, sentKey: AMAP_WEB_KEY }
					console.warn(
						`[geo] ${path} 失败 info=${body.info || '-'} infocode=${code} key=${AMAP_WEB_KEY}` +
							(code === '10009' ? '（key 类型不对，需要「Web服务」类型的 key）' : '')
					)
					if (code === '10009' || code === '10001') notifyKeyProblem(body.info, body.infocode)
					return resolve(null)
				}
				_lastFail = null
				resolve(body)
			},
			fail: (err) => {
				_lastFail = { info: (err && err.errMsg) || '网络请求失败', infocode: '-', path }
				console.warn('[geo] 请求失败', (err && err.errMsg) || '')
				resolve(null)
			},
		})
	})

/** 高德有些字段空值是 []（不是空串），统一转字符串 */
const str = (v) => (Array.isArray(v) ? v.join('') : v == null ? '' : String(v))

/**
 * 逆地理：坐标 → 结构化地址。
 * 返回 { name, formattedAddress, province, city, district, detail, longitude, latitude }
 * 取不到返回 null —— 调用方保留坐标，地址留空让用户自己填，不编造。
 */
export const regeo = async (longitude, latitude) => {
	const lng = Number(longitude)
	const lat = Number(latitude)
	if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null
	const body = await get('/geocode/regeo', {
		location: `${lng.toFixed(6)},${lat.toFixed(6)}`,
		extensions: 'base',
		radius: 500,
	})
	const r = body && body.regeocode
	if (!r) return null
	const ac = r.addressComponent || {}
	// 商圈 / 门牌是「用户能认出来」的那部分，优先用 POI 名当标题。
	// ⚠ extensions=base 时接口**不返回 pois 数组**（只有 extensions=all 才有），
	//   所以 r.pois 基本恒为空 —— 必须从 building / neighborhood / township 里兜，
	//   否则标题永远是那一长串 formatted_address。
	const poi =
		(r.pois && r.pois[0] && r.pois[0].name) ||
		str((ac.building || {}).name) ||
		str((ac.neighborhood || {}).name) ||
		str(ac.township) ||
		''
	const formatted = str(r.formatted_address)
	const province = str(ac.province)
	const city = str(ac.city) || province
	// district 偶尔为空（不设区的地级市 / 开发区），从完整地址串里补一刀
	const district = str(ac.district) || districtFromAddress(formatted, province, city)
	// ⚠ streetNumber 在 base 返回里是**对象**（{ street, number, direction, distance }），不是字符串。
	//   直接 String() 会得到字面 "[object Object]"，并被当成详细地址一路填进收货地址表单。
	//   （地址页那句「原生 geocode 塞了 [object Object]」的防御，根因其实在这里。）
	const sn = ac.streetNumber
	const street =
		sn && typeof sn === 'object'
			? `${str(sn.street)}${str(sn.number)}`.trim()
			: `${str(ac.street)}${str(sn)}`.trim()
	return {
		name: poi || formatted,
		formattedAddress: formatted,
		province,
		city,
		district,
		// 详细地址：有「街道+门牌」就用它，否则从完整地址里剥掉省市区
		detail: street || formatted.replace(province, '').replace(city, '').replace(district, '').trim(),
		longitude: lng,
		latitude: lat,
	}
}

/**
 * 关键词搜地点。
 * 先按「当前中心 5km 周边」搜（命中率高），没结果再全国搜。
 * 返回 [{ id, name, address, province, city, district, detail, longitude, latitude }]
 */
export const searchPlace = async (keyword, { longitude, latitude } = {}) => {
	const kw = String(keyword || '').trim()
	if (!kw) return []
	const base = { keywords: kw, offset: 10, page: 1, extensions: 'base' }
	const lng = Number(longitude)
	const lat = Number(latitude)
	if (Number.isFinite(lng) && Number.isFinite(lat)) {
		const body = await get('/place/around', {
			...base,
			location: `${lng.toFixed(6)},${lat.toFixed(6)}`,
			radius: 5000,
		})
		const list = normalizePois(body)
		if (list.length) return list
	}
	const body = await get('/place/text', { ...base, city: '全国', citylimit: 'false' })
	return normalizePois(body)
}

const normalizePois = (body) => {
	const pois = (body && body.pois) || []
	return pois
		.map((p, i) => {
			// location 是 "lng,lat" 字符串，顺序别搞反
			const loc = String(p.location || '').split(',')
			const lng = Number(loc[0])
			const lat = Number(loc[1])
			if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null
			const province = str(p.pname)
			const city = str(p.cityname)
			const district = str(p.adname)
			return {
				id: p.id || `poi-${i}`,
				name: str(p.name),
				address: `${province}${city}${district}${str(p.address)}`,
				province,
				city: city || province,
				district,
				detail: str(p.address) || str(p.name),
				longitude: lng,
				latitude: lat,
			}
		})
		.filter(Boolean)
}
