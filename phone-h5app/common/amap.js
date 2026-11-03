/**
 * 高德地图公共能力（H5 专用）
 *
 * 为什么单独抽出来：地图加载器和逆地理编码原先写死在 components/map-picker-h5.vue 里，
 * 现在地址表单里的**内嵌地图**也要用同一套，抽出来两边共用，
 * 高德 key 也就不会再冒出第三、第四份副本。
 *
 * ⚠ 高德 key 仍然是**两处**，换 key 别漏：
 *   ① manifest.json → h5.sdkConfigs.maps.amap（uni 的 <map> 组件用）
 *   ② 本文件下面的 AMAP_KEY / AMAP_SECURITY（页内自己加载 JS SDK 用）
 *
 * 加载器挂在 window 上做单例：同一个页面里内嵌地图和搜索面板同时存在时，
 * 只会注入一次 <script>。
 */

import { districtFromAddress } from '@/common/geo'

/** 与 manifest.json 里 h5.sdkConfigs.maps.amap 保持一致 */
export const AMAP_KEY = '093fc2c86ef10d0ef53ef93b0f96ad6e'
export const AMAP_SECURITY = '6a110aa124b56ac4ff9b3a17c0588598'

/** 定位失败 / 无初始坐标时的默认中心（深圳市民中心附近，和本项目商品仓库同城） */
export const DEFAULT_CENTER = [114.0579, 22.5431]

/**
 * 加载高德 JS API 2.0（单例）。
 * 加载失败时会把 window 上的缓存清掉，允许下次重试。
 * ⚠ 只在 H5 下调；其他端 uni 有原生地图能力，不需要高德 SDK。
 */
export const loadAMap = () => {
  if (typeof window === 'undefined') return Promise.reject(new Error('非浏览器环境'))
  if (window.__amapLoader) return window.__amapLoader
  window._AMapSecurityConfig = { securityJsCode: AMAP_SECURITY }
  window.__amapLoader = new Promise((resolve, reject) => {
    if (window.AMap && window.AMap.Map) return resolve(window.AMap)
    const s = document.createElement('script')
    s.src = `https://webapi.amap.com/maps?v=2.0&key=${AMAP_KEY}&plugin=AMap.Geocoder,AMap.PlaceSearch,AMap.ToolBar`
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
 * 返回 { formattedAddress, name, province, city, district, detail }；
 * 取不到就 resolve(null)，调用方保持原值不动。
 * 这比按字符串拆地址准，能用就用它。
 */
export const reverseGeocode = (AMap, lng, lat) =>
  new Promise((resolve) => {
    if (!AMap || !AMap.Geocoder) {
      console.warn('[amap] Geocoder 插件不可用，跳过逆地理编码')
      return resolve(null)
    }
    let geocoder
    try {
      geocoder = new AMap.Geocoder({ city: '全国' })
    } catch (e) {
      console.warn('[amap] 逆地理编码构造失败:', e && e.message)
      return resolve(null)
    }
    if (typeof geocoder.getAddress !== 'function') {
      console.warn('[amap] geocoder.getAddress 不存在')
      return resolve(null)
    }
    // ⚠ 回调不触发时不能让 Promise 一直挂着（调用方会卡在「识别中」），加个兜底
    const done = (v) => resolve(v)
    setTimeout(() => done(null), 8000)
    try {
      geocoder.getAddress([lng, lat], (status, result) => {
        // ⚠ 只认 regeocode 有没有 —— 别再判断 result.status：
        // JS API 2.0 回的是**数字** 1（1.4 时代是字符串 '1'），写成 !== '1' 会把成功结果全判成失败。
        if (status !== 'complete' || !result || !result.regeocode) {
          // 把高德给的原始原因打出来：常见 INVALID_USER_SCODE（安全密钥不对）、
          // USERKEY_PLAT_NOMATCH（key 的平台类型不匹配）、DAILY_QUERY_OVER_LIMIT（配额）
          console.warn(
            '[amap] 逆地理编码无结果 status=' + status +
              ' info=' + ((result && result.info) || '-') +
              ' infocode=' + ((result && result.infocode) || '-')
          )
          return done(null)
        }
        const r = result.regeocode
        const ac = r.addressComponent || {}
        /**
         * ⚠ addressComponent 里的空值可能是**空数组 `[]`**（JS API 2.0 就这德行），
         *   而 `[]` 是 truthy —— 直接 `ac.district || 兜底` 会保留那个空数组，
         *   界面上就表现为「省、市有，区没了」。所以先统一转成字符串再判空。
         */
        const text = (v) => (Array.isArray(v) ? v.join('') : v == null ? '' : String(v)).trim()
        /**
         * ⚠ streetNumber 在不同版本里形状不一样：2.0 给的是**对象**
         *   { street, number }（和 restapi 一致），老版本给字符串。
         *   直接 String() 对象会得到字面 "[object Object]"，
         *   再被当成「详细地址」一路填进收货地址表单 —— 必须显式拆。
         */
        const sn = ac.streetNumber
        const street =
          sn && typeof sn === 'object'
            ? `${text(sn.street)}${text(sn.number)}`
            : `${text(ac.street)}${text(sn)}`
        /**
         * ⚠ 字段名坑：JS API **2.0** 返回的是驼峰 `formattedAddress`，
         *   1.4 时代才是下划线的 `formatted_address`。
         *   只读后者的话，这里永远拿到空串 —— 省市区还是对的（addressComponent 没变），
         *   但「完整地址」那一栏一直是空的，看起来像逆地理没成功。
         *   两个都兜一下，老版本 SDK 也就不会挂。
         */
        const formatted = r.formattedAddress || r.formatted_address || ''
        const rest = splitRest(formatted)
        const province = text(ac.province)
        const city = text(ac.city) || province
        let district = text(ac.district)
        // 兜底：不设区的地级市 / 开发区 / 字段缺失时，从完整地址串里补
        if (!district) district = districtFromAddress(formatted, province, city)
        /**
         * 标题：Geocoder 默认 extensions=base，**不返回 pois 数组**，
         *   只靠 r.pois 的话名字永远是那一长串完整地址。按「建筑物 → 社区 → 街道」兜。
         */
        const name =
          (r.pois && r.pois[0] && r.pois[0].name) ||
          text((ac.building || {}).name) ||
          text((ac.neighborhood || {}).name) ||
          text(ac.township) ||
          formatted ||
          ''
        done({
          formattedAddress: formatted,
          name,
          // ac.province/city/district 就是权威值，直接用，不做字符串猜测
          province,
          // 直辖市返回的 city 可能是空串，用 province 兜一下
          city,
          district,
          // 详细地址：有门牌号用门牌号，否则退回「地址串去掉省市区」的正文
          detail: (street && street.trim()) || rest || '',
        })
      })
    } catch (e) {
      console.warn('[amap] 逆地理编码调用异常:', e && e.message)
      done(null)
    }
  })

/** 地址串去掉省市区前缀，剩下的部分（内部用，避免循环依赖 common/location） */
const splitRest = (address) => {
  const RE = /^(?:.+?(?:省|自治区|特别行政区)|北京市|上海市|天津市|重庆市)?(?:.+?(?:市|自治州|地区|盟))?(?:.+?(?:区|县|旗|市))?/
  const m = String(address || '').match(RE)
  return m ? String(address).slice(m[0].length).trim() : String(address || '').trim()
}

/**
 * 正向地理编码：地址串 → 坐标。
 * 用在「用户手动填了地址，让地图跟着定位过去」这一步。
 * 返回 { longitude, latitude, formattedAddress, level }；查不到 resolve(null)。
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
    // 同样加兜底：查不到也要给个了断，别让调用方一直等
    setTimeout(() => resolve(null), 8000)
    try {
      geocoder.getLocation(text, (status, result) => {
        // 同上：别看 result.status（2.0 是数字 1），只看有没有结果
        if (status !== 'complete' || !result || !(result.geocodes || []).length) {
          console.warn(
            '[amap] 地址查不到坐标: ' + text + ' status=' + status +
              ' info=' + ((result && result.info) || '-') +
              ' infocode=' + ((result && result.infocode) || '-')
          )
          return resolve(null)
        }
        const list = result.geocodes || []
        const first = list[0]
        if (!first || !first.location) return resolve(null)
        resolve({
          longitude: first.location.lng,
          latitude: first.location.lat,
          formattedAddress: first.formattedAddress || text,
          level: first.level || '',
        })
      })
    } catch (e) {
      console.warn('[amap] 地理编码调用异常:', e && e.message)
      resolve(null)
    }
  })
