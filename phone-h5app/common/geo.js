/**
 * 纯计算地理工具（无任何 SDK 依赖，各端可用）。
 *
 * 放这么薄一层是因为「算两点距离 + 排版距离文案」这套逻辑在
 * 店铺页（pages/shop）和确认订单页（pages/checkout）都会用 ——
 * 各写一份迟早算出两个不一样的数。
 */

/**
 * 两点球面距离（米），Haversine 公式 + 地球半径均值。
 * 入参统一「纬度在前、经度在后」，和高德/uni 的 (latitude, longitude) 口径一致，
 * 别传反 —— 传反了不报错，只是距离差出十万八千里。
 */
export const haversine = (lat1, lng1, lat2, lng2) => {
	const R = 6371000
	const toRad = (d) => (d * Math.PI) / 180
	const dLat = toRad(lat2 - lat1)
	const dLng = toRad(lng2 - lng1)
	const a =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
	return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * 从完整地址串里补出「区 / 县」。
 *
 * 为什么需要：逆地理返回的 addressComponent 里 district 有时是空的 ——
 *   · 东莞、中山、嘉峪关这类**不设区**的地级市，本来就没有区；
 *   · 部分开发区 / 新区（如「某某高新区」）高德也只给到市级；
 *   · uni.getLocation({geocode:true}) 在个别机型上 district 直接缺失。
 * 这时用户的观感就是「详细地址识别出来了，所在区没了」。
 *
 * 兜底做法：从完整地址串里，剥掉省和市之后取第一个「区/县/旗/市」。
 * 拿不到就返回空串 —— 宁可不填，也不能瞎填一个区。
 *
 * @param {string} address 完整地址（如「广东省深圳市福田区莲花街道…」）
 * @param {string} province 省（用于剥离，可为空）
 * @param {string} city 市（用于剥离，可为空）
 */
export const districtFromAddress = (address, province, city) => {
	let rest = String(address || '').trim()
	if (!rest) return ''
	if (province) rest = rest.replace(province, '')
	if (city && city !== province) rest = rest.replace(city, '')
	// 必须先剥省市再匹配，否则「深圳市」自己就会被 //(?:市)/ 抓走
	const m = rest.match(/^(.+?(?:区|县|旗|县级市|新区))/)
	return m ? m[1] : ''
}

/**
 * 距离文案：1 公里以内显示「xxx 米」，往上显示一位小数的公里。
 * null / 非法值返回空串 —— 调用方对空串不渲染，宁可不给距离也不能给假距离。
 */
/**
 * 修复「UTF-8 字节被当拉丁(ISO-8859-1)解码」造成的乱码。
 *
 * 症状：原生定位/系统地图的地址字段在部分 Android 基座上会变成
 *   "é«ç¦…" 这种一堆拉丁字母+符号的杂码 —— 本质是那串 UTF-8 字节被
 *   WebView/桥接层按单字节读了一次，每一个中文字碎成了 3 个乱码字符。
 *
 * 识别：纯中文地址里**不可能**出现 [À-ÿ]（拉丁补充区）的字符，
 *   出现即说明是这号乱码，才动手；否则原样返回，绝不误伤正常文本。
 */
export const fixMojibake = (s) => {
	if (typeof s !== 'string' || !s) return s
	if (!/[À-ÿ]/.test(s)) return s
	const bytes = []
	for (const ch of s) {
		const cp = ch.charCodeAt(0)
		if (cp >= 0x100) return s // 混着真 Unicode（≥3 字节），不是纯拉丁乱码，别动
		bytes.push(cp)
	}
	let out = ''
	let i = 0
	const n = bytes.length
	while (i < n) {
		const b = bytes[i]
		if (b < 0x80) {
			out += String.fromCharCode(b)
			i++
			continue
		}
		let len = 0
		let val = 0
		if ((b & 0xe0) === 0xc0) {
			len = 1
			val = b & 0x1f
		} else if ((b & 0xf0) === 0xe0) {
			len = 2
			val = b & 0x0f
		} else if ((b & 0xf8) === 0xf0) {
			len = 3
			val = b & 0x07
		} else {
			out += '�'
			i++
			continue
		}
		if (i + len >= n) {
			out += '�'
			break
		}
		let ok = true
		for (let k = 1; k <= len; k++) {
			if ((bytes[i + k] & 0xc0) !== 0x80) {
				ok = false
				break
			}
			val = (val << 6) | (bytes[i + k] & 0x3f)
		}
		out += ok ? String.fromCodePoint(val) : '�'
		i += len + 1
	}
	return out
}

export const formatDistance = (m) => {
	// ⚠ 必须显式挡掉 null / undefined / 空串：`Number(null) === 0`，
	// 不挡的话「定位失败」会被算成 0 米，界面显示「距您 0 米」——
	// 一个凭空捏造的距离，比不显示更糟。
	if (m === null || m === undefined || m === '') return ''
	const n = Number(m)
	if (!Number.isFinite(n) || n < 0) return ''
	if (n >= 1000) return `${(n / 1000).toFixed(1)} km`
	return `${Math.round(n)} 米`
}
