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
 * 距离文案：1 公里以内显示「xxx 米」，往上显示一位小数的公里。
 * null / 非法值返回空串 —— 调用方对空串不渲染，宁可不给距离也不能给假距离。
 */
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
