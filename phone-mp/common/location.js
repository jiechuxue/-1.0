/**
 * 地图选点（高德）
 *
 * 用 uni 自带的 `uni.chooseLocation()`：它本身就是高德的地图选点界面，
 * 自带搜索框、拖动选点，返回 { name 地点名, address 详细地址, latitude, longitude }。
 *
 * 各端情况不一样，这点必须知道：
 *   · 微信小程序 → **开箱即用**，用的是微信内置地图，不需要高德 key。
 *                  但要在 manifest.json 的 mp-weixin.requiredPrivateInfos 里声明 chooseLocation。
 *   · H5         → **需要高德 key**，配在 manifest.json 的 h5.sdkConfigs.maps.amap
 *                  （key + securityJsCode 都要，2021 年后的新 key 强制要安全密钥）。
 *   · App        → 需要 app-plus 里开 Maps 模块并填高德 appkey。
 *
 * ⚠ 高德 key 目前有**两处**，改 key 时别漏：
 *   ① manifest.json → h5.sdkConfigs.maps.amap（uni 的 <map> 组件和内置选点用）
 *   ② components/map-picker-h5.vue 顶部的 AMAP_KEY / AMAP_SECURITY（页内选点面板自己加载 JS SDK 用）
 *
 * 没配 key 时不会崩：chooseLocation 会走 fail，这里转成一句人话提示，表单手动填写照旧可用。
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
export const pickLocation = () =>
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
