import { AMAP_KEY, AMAP_SECURITY } from '@/config/amap'

/**
 * 高德 JS API 2.0 的加载器与地理编码。
 * ---------------------------------------------------------------------------
 * 商家端（纯 Web）可以直接用高德 Web 端的 JS SDK，不需要像 uni-app 那样
 * 区分 H5 / 小程序两套管路。
 *
 * ⚠ 两条从 uni-app 端搬过来、踩过的规矩：
 *   1. 加载器挂 window 做**单例**：同一页面多个组件同时要用地图时只注入一次 script；
 *      失败要把单例缓存清掉，不然下次点「地图上选点」永远都是失败。
 *   2. 逆 / 正向地理编码的回调可能**永远不触发**（key 无效、配额没了、网络断了），
 *      必须给 Promise 加超时兜底，否则界面会一直卡在「识别中」。
 */

/** 加载高德 JS API 2.0（单例）。失败会清理缓存，允许下次重试 */
export const loadAMap = () => {
  if (typeof window === 'undefined') return Promise.reject(new Error('非浏览器环境'))
  if (window.__amapLoader) return window.__amapLoader

  window._AMapSecurityConfig = { securityJsCode: AMAP_SECURITY }
  window.__amapLoader = new Promise((resolve, reject) => {
    if (window.AMap && window.AMap.Map) return resolve(window.AMap)
    const s = document.createElement('script')
    s.src = `https://webapi.amap.com/maps?v=2.0&key=${AMAP_KEY}&plugin=AMap.Geocoder,AMap.PlaceSearch,AMap.ToolBar,AMap.AutoComplete`
    s.onload = () => {
      if (window.AMap && window.AMap.Map) resolve(window.AMap)
      else {
        window.__amapLoader = null
        reject(new Error('地图 SDK 初始化失败'))
      }
    }
    s.onerror = () => {
      window.__amapLoader = null // 允许下次重试
      reject(new Error('地图 SDK 加载失败，请检查网络'))
    }
    document.head.appendChild(s)
  })
  return window.__amapLoader
}

/**
 * 逆地理编码：坐标 → 结构化地址。
 *
 * ⚠ 只认 `status === 'complete'` 且有没有 regeocode —— **不要**再判断 result.status：
 *   JS API 2.0 回的是数字 1（1.4 时代是字符串 '1'），写成 !== '1' 会把成功结果全判成失败。
 * 拿不到就 resolve(null)，调用方保持原值不动（宁可不填，也不猜）。
 */
export const reverseGeocode = (AMap, lng, lat) =>
  new Promise((resolve) => {
    if (!AMap || !AMap.Geocoder) return resolve(null)
    let geocoder
    try {
      geocoder = new AMap.Geocoder({ city: '全国' })
    } catch (e) {
      console.warn('[amap] 逆地理编码构造失败:', e && e.message)
      return resolve(null)
    }
    if (typeof geocoder.getAddress !== 'function') return resolve(null)

    let settled = false
    const done = (v) => {
      if (settled) return
      settled = true
      resolve(v)
    }
    setTimeout(() => done(null), 8000)

    try {
      geocoder.getAddress([lng, lat], (status, result) => {
        if (status !== 'complete' || !result || !result.regeocode) {
          console.warn(
            '[amap] 逆地理编码无结果 status=' +
              status +
              ' info=' +
              ((result && result.info) || '-') +
              ' infocode=' +
              ((result && result.infocode) || '-')
          )
          return done(null)
        }
        const r = result.regeocode
        const ac = r.addressComponent || {}
        const pois = r.pois || []
        done({
          formattedAddress: r.formatted_address || '',
          name: (pois[0] && pois[0].name) || '',
          // 行政区划用高德的权威值，不靠字符串反推
          province: ac.province || '',
          city: ac.city || ac.province || '', // 直辖市返回的 city 常常是空串
          district: ac.district || '',
          detail: (pois[0] && pois[0].name) || '',
        })
      })
    } catch (e) {
      console.warn('[amap] 逆地理编码调用异常:', e && e.message)
      done(null)
    }
  })

/**
 * 正向地理编码：地址串 → 坐标。用在「用户手动填了地址，让地图跟着定位过去」。
 * 查不到 resolve(null)。
 */
export const geocode = (AMap, address) =>
  new Promise((resolve) => {
    const text = String(address || '').trim()
    if (!AMap || !AMap.Geocoder || !text) return resolve(null)
    let geocoder
    try {
      geocoder = new AMap.Geocoder({ city: '全国' })
    } catch (e) {
      return resolve(null)
    }
    if (typeof geocoder.getLocation !== 'function') return resolve(null)

    let settled = false
    const done = (v) => {
      if (settled) return
      settled = true
      resolve(v)
    }
    setTimeout(() => done(null), 8000)

    try {
      geocoder.getLocation(text, (status, result) => {
        const list = (result && result.geocodes) || []
        if (status !== 'complete' || !list.length) {
          console.warn(
            '[amap] 地址查不到坐标: ' +
              text +
              ' status=' +
              status +
              ' info=' +
              ((result && result.info) || '-')
          )
          return done(null)
        }
        const first = list[0]
        if (!first || !first.location) return done(null)
        done({
          longitude: first.location.lng,
          latitude: first.location.lat,
          formattedAddress: first.formattedAddress || text,
        })
      })
    } catch (e) {
      console.warn('[amap] 地理编码调用异常:', e && e.message)
      done(null)
    }
  })
