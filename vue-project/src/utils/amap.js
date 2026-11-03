/**
 * 高德地图 JS API 2.0 加载器（收货地址「地图选点」用）
 * ---------------------------------------------------------------------------
 * ⚠ 合规要求（重要）：
 *   1. 地图服务商必须用白名单内的（高德 / 腾讯 / 百度 / 天地图）。本项目用**高德**，
 *      与「收货地址」的行政区划数据（省/市/区）一致，且坐标本身就是 GCJ-02（火星坐标）。
 *   2. **绝不把可用的 Key 写进代码或提交到仓库**。前端明文 Key 可被抓包嗅探，
 *      正式商用必须由后端代理签名。这里只从环境变量读取，缺 Key 时功能优雅降级
 *      （地址表单仍可手填，不会因为没配地图就录不了地址）。
 *   3. 坐标一律 GCJ-02，不要混入 WGS-84（GPS 原始坐标）数据，否则地图上会偏几百米。
 *
 * Key 申请入口：https://console.amap.com/dev/key/app
 *   申请「Web 端 (JS API)」类型的 Key，并在控制台配置 Referer 白名单
 *   （本地开发填 localhost，线上填自己的域名）。
 * 自 2021-12 起 JS API 2.0 还需要「安全密钥」（securityJsCode），与 Key 成对使用。
 *
 * 配置方式（在项目根目录 .env.local 里写，该文件已在 .gitignore 中）：
 *   VITE_AMAP_KEY=你的Key
 *   VITE_AMAP_SECURITY_CODE=你的安全密钥
 *   VITE_AMAP_DEFAULT_CENTER=114.0579,22.5431   # 选填：默认视野（lng,lat），不写就用深圳市民中心
 */

/** 未配置时显示的占位串（不要替换成真实 Key） */
export const AMAP_KEY_PLACEHOLDER =
  'Please apply for your own key at the 高德开放平台 and replace this placeholder'

const rawKey = String(import.meta.env.VITE_AMAP_KEY || '').trim()
const securityCode = String(import.meta.env.VITE_AMAP_SECURITY_CODE || '').trim()

/** 是否已配置可用的 Key（占位符 / 空值都算没配） */
export const isAmapConfigured = () =>
  Boolean(rawKey) && rawKey !== AMAP_KEY_PLACEHOLDER && rawKey.length >= 16

/**
 * AMap JS API 2.0 需要的插件。
 * AutoComplete 在 2.0 里已并入，这里只用 PlaceSearch（搜索）+ Geocoder（逆地理编码）+
 * Geolocation（「定位当前位置」）+ Scale / ToolBar（比例尺、缩放工具，纯 UI，不额外请求数据）。
 */
const PLUGINS = ['AMap.PlaceSearch', 'AMap.Geocoder', 'AMap.Geolocation', 'AMap.Scale', 'AMap.ToolBar']

/**
 * 地图**默认视野**：既没有已保存坐标、也没定位过时落在哪。
 * 优先读 `VITE_AMAP_DEFAULT_CENTER`（格式 `lng,lat`），否则落在深圳市民中心 ——
 * 与商家端 `my-vue-app/src/config/amap.js` 的 DEFAULT_CENTER 保持一致，
 * 免得买家端 / 商家端默认城市不是同一个、两边看到的默认地图对不上。
 * 运行时还会优先用「用户上次定位的位置」（见 AddressMapField 的 readLocated）。
 */
const parseCenter = (raw) => {
  const [lng, lat] = String(raw || '')
    .split(',')
    .map((n) => Number(n.trim()))
  return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90
    ? [lng, lat]
    : null
}

export const DEFAULT_CENTER = parseCenter(import.meta.env.VITE_AMAP_DEFAULT_CENTER) || [114.0579, 22.5431]

let loading = null

/**
 * 按需加载 SDK（全站只加载一次）。
 * @returns {Promise<any>} 解析为 window.AMap
 */
export const loadAMap = () => {
  if (window.AMap) return Promise.resolve(window.AMap)
  if (loading) return loading

  if (!isAmapConfigured()) {
    return Promise.reject(new Error('AMAP_NOT_CONFIGURED'))
  }

  /* ⚠ _AMapSecurityConfig 必须在 SDK <script> 之前设置，否则 2.0 的接口会返回 INVALID_USER_SCODE。
     它只能设一次，重复赋值会覆盖（无害），但一定要早于脚本执行。 */
  if (securityCode) {
    window._AMapSecurityConfig = { securityJsCode: securityCode }
  }

  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.async = true
    script.src =
      `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(rawKey)}` +
      `&plugin=${PLUGINS.join(',')}`
    script.onload = () => {
      if (window.AMap) resolve(window.AMap)
      else reject(new Error('高德地图 SDK 加载后不可用'))
    }
    script.onerror = () => {
      // 失败要把缓存的 Promise 清掉，否则重试永远拿到同一个 rejected 结果
      loading = null
      reject(new Error('高德地图脚本加载失败，请检查网络或 Key 是否有效'))
    }
    document.head.appendChild(script)
  })

  return loading
}

/** 把高德的 LngLat / [lng,lat] / {lng,lat} 统一成 { longitude, latitude } */
export const toLngLat = (position) => {
  if (!position) return null
  if (typeof position.getLng === 'function') {
    return { longitude: Number(position.getLng()), latitude: Number(position.getLat()) }
  }
  if (Array.isArray(position) && position.length >= 2) {
    return { longitude: Number(position[0]), latitude: Number(position[1]) }
  }
  if (typeof position === 'object' && 'lng' in position && 'lat' in position) {
    return { longitude: Number(position.lng), latitude: Number(position.lat) }
  }
  return null
}

/** 经纬度是否可用于定位（排除 null / 0 / 非数字） */
export const isValidLngLat = (lng, lat) => {
  const x = Number(lng)
  const y = Number(lat)
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90 && !(x === 0 && y === 0)
}
