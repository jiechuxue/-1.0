import { REGION_DATA, citiesOf } from '@/config/regions'

/**
 * 店铺 / 发货地址的结构化拼装与还原。
 * ---------------------------------------------------------------------------
 * 后端的地址口径是：**完整地址 = province + city + detail**（见后端
 * `UsersService#buildShopLocation`，买家端店铺页那格地址就是这么拼的），
 * 数据库里 `users.storeAddress` / `addresses.detail` 存的都是**不含省市**的部分。
 *
 * ⚠ 这里必须跟后端用同一套拼接方式，否则设置页存一份、店铺页显示另一份。
 * ⚠ 规则：省市都取自 `config/regions.js` 的固定字典 —— 只有**完全匹配**
 *   字典里的省 / 市才会被当成行政区划前缀剥掉，其余一律留在「详细地址」里。
 *   历史数据里手填的完整地址（如「广东省深圳市南山区科技园南路 88 号」）能被
 *   正确拆成 省+市+详细；认不出来的自由文本则整段当作详细地址，不会丢字。
 */

const pickFromList = (list, value) => {
  const v = (value || '').trim()
  if (!v) return ''
  if (list.includes(v)) return v
  // 高德偶尔多带后缀（如「广西壮族自治区」vs「广西省」口径不同），双向前缀匹配兜一下
  return list.find((x) => x.startsWith(v) || v.startsWith(x)) || ''
}

/**
 * 把高德返回的行政区划收敛到本工程的字典值。
 *
 * ⚠ 字典里没有的一律不认（返回空串让用户手选）—— 宁可留空，也不能把
 *   字典外的名字写进 users.province / users.city：那样详情页的分类式选择器
 *   下次打开就选不中它，看上去像「地址没保存」。
 */
export function matchRegion({ province, city } = {}) {
  const p = pickFromList(provinceOptions(), province)
  const c = p ? pickFromList(cityOptions(p), city) : ''
  return { province: p, city: c }
}

/** 所有省级选项（顺序 = 字典顺序） */
export const provinceOptions = () => Object.keys(REGION_DATA)

/** 某省下的市；省没选时返回 [] */
export const cityOptions = (province) => citiesOf(province)

/** 直辖市判断：字典里市一级与省同名且只有一项（北京 / 天津 / 上海 / 重庆） */
const isMunicipality = (province) => {
  const cities = cityOptions(province)
  return cities.length === 1 && cities[0] === province
}

/**
 * 完整地址串 → { province, city, detail }。
 *
 * 匹配顺序：先省后市（市必须属于已剥出的那个省，避免「河北省」+「郑州市」这种
 * 错配被拆出来）。省都没命中时，再试一次「只看城市」—— 处理用户手填时漏了省、
 * 只写了「深圳市南山区…」的情况，此时市对应的省会被反推回来。
 */
export function splitAddress(text) {
  const raw = (text || '').trim()
  if (!raw) return { province: '', city: '', detail: '' }

  // 1) 先认省
  const province = provinceOptions().find((p) => raw.startsWith(p))
  if (province) {
    let rest = raw.slice(province.length).trim()
    let city = cityOptions(province).find((c) => rest.startsWith(c))
    if (city) {
      rest = rest.slice(city.length).trim()
    } else if (isMunicipality(province)) {
      // 直辖市的地名习惯写成「北京市朝阳区…」而不是「北京市北京市朝阳区…」——
      // 城市那一级被省略了。字典里直辖市的市一级与省同名，这里补回去，
      // 免得出现「省选了、市空着」这种残缺状态。
      city = province
    }
    return { province, city: city || '', detail: rest }
  }

  // 2) 省没认出来：试一次「城市打头」（字典里市名基本不重名）
  for (const p of provinceOptions()) {
    const city = cityOptions(p).find((c) => raw.startsWith(c))
    if (city) {
      return { province: p, city, detail: raw.slice(city.length).trim() }
    }
  }

  // 3) 完全认不出：整段留给详细地址，省市由用户自己补
  return { province: '', city: '', detail: raw }
}

/**
 * { province, city, detail } → 完整地址串（对外展示 / 保存给后端的那一串）。
 * 空 / 空白的段自动跳过，不会出现「广东省undefined科技园」。
 */
export function composeAddress({ province, city, detail } = {}) {
  return [province, city, detail]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join('')
}

/**
 * 结构化地址 + 详细地址 → 拆好的三件套（给选择器回填用）。
 * 比 splitAddress 多一步：已经结构化存下来的地址，省市以结构化值为准。
 */
export function toAddressParts({ province, city, detail } = {}) {
  const p = (province || '').trim()
  const c = (city || '').trim()
  const d = (detail || '').trim()

  if (!p && !c) return splitAddress(d)

  // ⚠ 详细地址里**可能已经自带省市**：历史数据（本页以前把整条地址都存在一列里）
  //   回填时就会出现「省=广东省、市=深圳市、详细=深圳市南山区…」的重复。
  //   所以先试着从详细地址里剥一次：剥得动说明它是自带省市的整串，用剥剩下的那段；
  //   剥不动说明它本来就是纯详细地址，结构化值直接就是省市。
  const parsed = splitAddress(d)
  if (parsed.detail === d) return { province: p, city: c, detail: d }
  return {
    province: p || parsed.province,
    city: c || parsed.city,
    detail: parsed.detail
  }
}

/**
 * 用 `GET /auth/profile` 的回包回填店铺地址三件套（province / city / storeAddress）。
 *
 * ⚠ 这里有一段**历史数据的迁移逻辑**：本页以前的「店铺地址」写的是 users.address
 *   （那是用户的**收货**地址列）—— 店主改收货地址会把店铺展示地址一起改掉，所以后端
 *   已经把店铺地址拆到 `storeAddress` 这一列。为了让「以前存过的那次保存」不凭空消失，
 *   storeAddress 为空时就用旧的 address 回填（用户一点保存即落到正确的新列）。
 */
export function resolveShopAddressParts(profile) {
  const stored = (profile?.storeAddress || '').trim()
  const legacy = (profile?.address || '').trim()
  if (!stored && !legacy) return { province: '', city: '', detail: '' }
  return toAddressParts({
    province: profile?.province || '',
    city: profile?.city || '',
    detail: stored || legacy,
  })
}
