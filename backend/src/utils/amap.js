/**
 * 高德地图公共能力（管理后台专用）
 * ---------------------------------------------------------------------------
 * key 与手机端 `phone/common/amap.js`、`phone/manifest.json` 用的是**同一个**
 * 高德 Web 端（JS API）key —— 换 key 三处一起换。
 *
 * 这里只做两件事，都很薄：
 *   ① loadAMap()  单例加载 JS API 2.0（挂在 window 上，同一页面只注入一次 script）
 *   ② geocode()  正向地理编码：地址串 → 坐标
 *
 * ⚠ 为什么后台需要「正向地理编码」：店铺坐标（users.latitude/longitude）是选填列，
 *   老店铺往往只填了文字地址。管理员看商家详情时照样要能在地图上找到店，
 *   所以「只有地址、没有坐标」时拿地址去高德查一次坐标再标点 ——
 *   这是**查出来的**，不是伪造的定位，界面上要标明（见 ShopLocationMap 的定位方式标签）。
 */

/** 与手机端 phone/common/amap.js、phone/manifest.json 保持一致 */
export const AMAP_KEY = '093fc2c86ef10d0ef53ef93b0f96ad6e'
export const AMAP_SECURITY = '6a110aa124b56ac4ff9b3a17c0588598'

/**
 * 加载高德 JS API 2.0（单例）。
 * 失败时清掉 window 上的缓存，允许下次重试（管理员可能只是网断了）。
 */
export const loadAMap = () => {
  if (typeof window === 'undefined') return Promise.reject(new Error('非浏览器环境'))
  if (window.__amapLoader) return window.__amapLoader
  window._AMapSecurityConfig = { securityJsCode: AMAP_SECURITY }
  window.__amapLoader = new Promise((resolve, reject) => {
    if (window.AMap && window.AMap.Map) return resolve(window.AMap)
    const s = document.createElement('script')
    s.src = `https://webapi.amap.com/maps?v=2.0&key=${AMAP_KEY}&plugin=AMap.Geocoder`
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
 * 正向地理编码：地址串 → 坐标。
 * 返回 { longitude, latitude, formattedAddress, level }；查不到 resolve(null)，不抛错。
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
    // 兜底：高德不回调时不能让 Promise 一直挂着（调用方会卡在「定位中」）
    setTimeout(() => resolve(null), 8000)
    try {
      geocoder.getLocation(text, (status, result) => {
        // ⚠ 只看有没有 geocodes —— JS API 2.0 回的 status 是**数字** 1
        //   （1.4 时代是字符串 '1'），写成 !== '1' 会把成功结果全判成失败。
        if (status !== 'complete' || !result || !(result.geocodes || []).length) {
          console.warn(
            '[amap] 地址查不到坐标: ' + text + ' status=' + status +
              ' info=' + ((result && result.info) || '-') +
              ' infocode=' + ((result && result.infocode) || '-')
          )
          return resolve(null)
        }
        const first = (result.geocodes || [])[0]
        if (!first || !first.location) return resolve(null)
        resolve({
          longitude: first.location.lng,
          latitude: first.location.lat,
          formattedAddress: first.formattedAddress || text,
          level: first.level || ''
        })
      })
    } catch (e) {
      console.warn('[amap] 地理编码调用异常:', e && e.message)
      resolve(null)
    }
  })

/**
 * 在高德 App / 网页版打开某个点。
 * 用官方 uri 协议，省得自己再引一套导航参数。
 */
export const amapMarkerUrl = (lng, lat, name) =>
  `https://uri.amap.com/marker?position=${lng},${lat}&name=${encodeURIComponent(name || '')}&src=up-admin&coordinate=gaode&callnative=0`