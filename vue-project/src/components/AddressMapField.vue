<script setup>
/**
 * 收货地址「地图定位」—— **内嵌式**（高德地图 JS API 2.0）
 * ---------------------------------------------------------------------------
 * 直接铺在「新增 / 编辑地址」表单里，**不再是嵌套弹窗**：
 *   1. 少一层弹窗，省掉「弹窗里再弹窗」的层级、遮罩、焦点问题；
 *   2. 选点结果和上面的省/市/区/详细地址同一屏可见，填歪了当场就能看出来。
 *
 * 交互：搜索地点 → 点结果；或直接点地图 / 拖标记（走逆地理编码）。选中即时回填。
 *
 * 设计取舍（别改回去）：
 * 1. **搜索联想不用 AMap.AutoComplete**，改用 PlaceSearch + 自绘结果列表：
 *    AutoComplete 把下拉框挂到 body 上、有自己的 z-index，嵌在 el-dialog 里经常被遮住一半，
 *    而且拿不到 pname/cityname/adname。PlaceSearch 返回的 POI 直接带省市区三级。
 * 2. **没配 Key 不报错、不白屏**：显示配置引导，地址表单照常手填。录地址是主线功能。
 * 3. 容器必须给**固定高度**（这里 300px）：flex 布局下高度塌成 0，地图就是一片空白。
 * 4. ⚠ PlaceSearch 必须 `extensions: 'all'`：`'base'` 的 POI 只有 id/name/address/location/tel，
 *    **没有 pname/cityname/adname** → 省/市/区全空 → 地址表单必填校验会把保存拦下来。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { ElMessage } from 'element-plus'
import { Aim, Search, Location } from '@element-plus/icons-vue'
import {
  AMAP_KEY_PLACEHOLDER,
  DEFAULT_CENTER,
  isAmapConfigured,
  isValidLngLat,
  loadAMap,
  toLngLat,
} from '@/utils/amap'

const props = defineProps({
  /** 打开时的初始位置（编辑已有地址时带上，没有就落在默认城市） */
  initial: {
    type: Object,
    default: () => ({}),
  },
})

const emit = defineEmits(['pick', 'clear'])

/**
 * 「上次定位到的位置」= 用户自己的**默认定位**。
 * 存 localStorage 而不是跟账号走：地址是本地实用功能，换设备重新定位一次就够，
 * 为它加一个后端字段（还得同步 DTO/实体/库表）不划算。
 */
const LOCATED_STORAGE_KEY = 'upmall:amap:last-located-center'

const readLocated = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCATED_STORAGE_KEY) || 'null')
    return isValidLngLat(raw?.longitude, raw?.latitude) ? [Number(raw.longitude), Number(raw.latitude)] : null
  } catch {
    return null
  }
}

const saveLocated = (longitude, latitude) => {
  try {
    localStorage.setItem(LOCATED_STORAGE_KEY, JSON.stringify({ longitude, latitude }))
  } catch {
    /* 隐私模式下 localStorage 会抛错，忽略即可 —— 默认视野退回配置值 */
  }
}

/** 默认视野：上次定位的位置 > 配置的默认中心（见 utils/amap.js 的 DEFAULT_CENTER） */
const defaultCenter = () => readLocated() || DEFAULT_CENTER

const configured = isAmapConfigured()

const mapEl = ref(null)
const map = shallowRef(null)
const marker = shallowRef(null)
const geocoder = shallowRef(null)
const placeSearch = shallowRef(null)
const geolocation = shallowRef(null)

const loadingSdk = ref(false)
const sdkError = ref('')
const searching = ref(false)
const locating = ref(false)
const keyword = ref('')
const results = ref([])

/** 当前选中位置（省/市/区/详细地址/经纬度） */
const picked = ref({
  province: props.initial?.province || '',
  city: props.initial?.city || '',
  district: props.initial?.district || '',
  detail: props.initial?.detail || '',
  longitude: Number.isFinite(Number(props.initial?.longitude)) ? Number(props.initial.longitude) : null,
  latitude: Number.isFinite(Number(props.initial?.latitude)) ? Number(props.initial.latitude) : null,
})

const pickedText = computed(() => {
  const { province, city, district, detail } = picked.value
  return [province, city, district, detail].filter(Boolean).join(' ')
})

const hasPicked = computed(() => isValidLngLat(picked.value.longitude, picked.value.latitude))

/* ========== SDK 加载与地图初始化 ========== */
/**
 * 等容器拿到真实尺寸再建地图。
 * 内嵌在 el-dialog 里，内容是在打开动画**之前**挂载的，这时候 clientHeight 还是 0，
 * 直接 new AMap.Map 会拿到错误视口（表现为地图糊成一团或者干脆空白）。
 */
const waitForSize = async (el, tries = 30) => {
  for (let i = 0; i < tries; i++) {
    if (el && el.clientWidth > 0 && el.clientHeight > 0) return true
    await new Promise((r) => setTimeout(r, 50))
  }
  return false
}

let resizeObserver = null

const initSdk = async () => {
  if (!configured) return
  loadingSdk.value = true
  sdkError.value = ''
  try {
    const AMap = await loadAMap()
    await nextTick()
    if (!(await waitForSize(mapEl.value))) throw new Error('地图容器尺寸为 0，无法初始化')

    // 有已保存坐标就落在坐标上；否则落在「默认定位」（上次定位位置 > 配置的默认中心）
    const center = hasPicked.value
      ? [picked.value.longitude, picked.value.latitude]
      : defaultCenter()

    map.value?.destroy()
    map.value = new AMap.Map(mapEl.value, {
      zoom: hasPicked.value ? 16 : 11,
      center,
      viewMode: '2D',
      resizeEnable: true,
    })

    map.value.addControl?.(new AMap.Scale())
    map.value.addControl?.(new AMap.ToolBar({ position: 'RB' }))

    marker.value = new AMap.Marker({
      position: center,
      draggable: true,
      cursor: 'move',
      // 还没有选点时不要挂一个「假标记」上去
      map: hasPicked.value ? map.value : null,
    })
    marker.value.on('dragend', (e) => {
      reverseGeocode(toLngLat(e.lnglat))
    })

    // 点地图 = 选这个位置
    map.value.on('click', (e) => {
      reverseGeocode(toLngLat(e.lnglat))
    })

    geocoder.value = new AMap.Geocoder({ radius: 1000, extensions: 'base' })
    placeSearch.value = new AMap.PlaceSearch({ pageSize: 10, pageIndex: 1, extensions: 'all', citylimit: false })

    /* 定位用高德自己的 Geolocation（而不是裸 navigator.geolocation）：
       它会把 WGS-84 转成 GCJ-02（地图要的就是这套坐标，不转会偏几百米），
       高精度拿不到时还能退回 IP 定位。按钮/标记都由我们自己画，所以全关掉。 */
    geolocation.value = new AMap.Geolocation({
      enableHighAccuracy: true,
      timeout: 10000,
      needAddress: true,
      showButton: false,
      showMarker: false,
      showCircle: false,
      panToLocation: false,
      noIpLocate: 0,
    })

    // 弹窗宽度变化（窗口缩放、抽屉动画）时让地图跟着重算视口
    if (window.ResizeObserver && mapEl.value) {
      resizeObserver?.disconnect()
      resizeObserver = new ResizeObserver(() => map.value?.resize?.())
      resizeObserver.observe(mapEl.value)
    }
  } catch (err) {
    sdkError.value = err?.message === 'AMAP_NOT_CONFIGURED' ? 'AMAP_NOT_CONFIGURED' : err?.message || '地图加载失败'
  } finally {
    loadingSdk.value = false
  }
}

onMounted(initSdk)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  map.value?.destroy()
  map.value = null
})

/* ========== 地图操作 ========== */
const placeMarker = (lnglat) => {
  if (!map.value || !marker.value) return
  marker.value.setPosition(lnglat)
  if (!marker.value.getMap()) map.value.add(marker.value)
  map.value.setCenter(lnglat)
}

/** 高德的省/市/区在某些行政区（直辖市、省直辖县）会返回空数组，统一兜住 */
const textOf = (value) => {
  if (Array.isArray(value)) return value.length ? String(value[0]) : ''
  return value ? String(value) : ''
}

/**
 * 从完整地址里剥掉「省市区」前缀，剩下的才放进「详细地址」。
 * 不剥的话详情里会出现「广东省深圳市南山区广东省深圳市南山区科技园南路」这种重复。
 */
const stripRegion = (formatted, parts) => {
  let rest = String(formatted || '').trim()
  const names = parts.filter(Boolean).sort((a, b) => b.length - a.length)
  for (const name of names) {
    if (rest.startsWith(name)) rest = rest.slice(name.length)
  }
  return rest.replace(/^[\s,，、·\-]+/, '').trim()
}

/** 选好之后就通知父组件回填（内嵌式没有「确认」按钮，边选边生效） */
const commit = () => {
  emit('pick', { ...picked.value })
}

/** 逆地理编码：点地图 / 拖标记后回填省市区 */
const reverseGeocode = (coords) => {
  if (!coords || !geocoder.value) return
  const { longitude, latitude } = coords
  placeMarker([longitude, latitude])
  geocoder.value.getAddress([longitude, latitude], (status, result) => {
    if (status !== 'complete' || !result?.regeocode) return
    const ac = result.regeocode.addressComponent || {}
    const province = textOf(ac.province) || textOf(ac.city)
    const city = textOf(ac.city) || province
    const district = textOf(ac.district)
    const formatted = result.regeocode.formattedAddress || ''
    picked.value = {
      province,
      city,
      district,
      detail: stripRegion(formatted, [province, city, district]) || formatted,
      longitude,
      latitude,
    }
    commit()
  })
}

/* ========== 定位当前位置 ========== */
/**
 * 定位成功后**同时把位置记成默认定位**（localStorage）：
 * 下次打开地图（包括给别的地址填坐标）直接落在自己所在的城市，
 * 而不是每次都从默认城市重新找。用户换城市了，再点一次就更新。
 */
const locate = () => {
  if (!geolocation.value || locating.value) return
  locating.value = true
  geolocation.value.getCurrentPosition((status, result) => {
    locating.value = false
    const coords = status === 'complete' ? toLngLat(result?.position) : null
    if (coords) {
      saveLocated(coords.longitude, coords.latitude)
      map.value?.setZoomAndCenter(16, [coords.longitude, coords.latitude])
      reverseGeocode(coords)
      /* 浏览器不给精确定位时，高德会退回**网络（IP）定位**，误差可能几公里 ——
         这种不能报「定位成功」了事，得明确告诉用户去核对，否则填出来的是隔壁街道。 */
      const coarse = result?.location_type === 'ip' || Number(result?.accuracy) > 1000
      if (coarse) {
        ElMessage.warning('只拿到网络大致位置（误差可能几公里），请拖动标记核对')
      } else {
        ElMessage.success('已定位到当前位置，并记为默认视野')
      }
      return
    }
    // 失败分档给建议：浏览器拒绝授权 / 超时 / 其他（含非 HTTPS 环境拿不到定位）
    const message = String(result?.message || '')
    if (/denied|permission|拒绝/i.test(message)) {
      ElMessage.warning('浏览器拒绝了定位授权，可点地图选点或直接手填')
    } else if (/timeout|超时/i.test(message)) {
      ElMessage.warning('定位超时，可点地图选点或搜索地点')
    } else {
      ElMessage.warning('定位失败，可点地图选点或搜索地点')
    }
  })
}

/**
 * 兜底：只补「缺失」的省/市/区，不覆盖已有值，也不动详细地址。
 * 少数 POI（公交站、纯门牌、境外地点）就算 extensions: 'all' 也拿不到行政区，
 * 而表单里省/市/区是必填项，缺了就保存不了。
 */
const fillRegionFromGeocoder = (longitude, latitude) => {
  if (!geocoder.value) return
  geocoder.value.getAddress([longitude, latitude], (status, result) => {
    if (status !== 'complete' || !result?.regeocode) return
    // 回调是异步的：用户可能已经又点了别的地方，别把新区划盖到新位置上
    if (picked.value.longitude !== longitude || picked.value.latitude !== latitude) return
    const ac = result.regeocode.addressComponent || {}
    const province = textOf(ac.province) || textOf(ac.city)
    picked.value = {
      ...picked.value,
      province: picked.value.province || province,
      city: picked.value.city || province,
      district: picked.value.district || textOf(ac.district),
    }
    commit()
  })
}

/** 搜索地点 */
const doSearch = () => {
  const word = keyword.value.trim()
  if (!word) {
    ElMessage.warning('请输入要搜索的地点')
    return
  }
  if (!placeSearch.value) return
  searching.value = true
  results.value = []
  placeSearch.value.search(word, (status, result) => {
    searching.value = false
    if (status !== 'complete') {
      ElMessage.warning(status === 'no_data' ? '没有找到相关地点' : '搜索失败，请稍后重试')
      return
    }
    const pois = result?.poiList?.pois || []
    if (!pois.length) {
      ElMessage.warning('没有找到相关地点')
      return
    }
    results.value = pois.map((poi, i) => ({
      id: `${poi.id || i}`,
      name: poi.name || '',
      address: poi.address || '',
      // POI 自带省 / 市 / 区三级（extensions: 'all' 才有），比逆地理编码更贴合收货地址习惯
      province: textOf(poi.pname),
      city: textOf(poi.cityname),
      district: textOf(poi.adname),
      longitude: Number(poi.location?.lng),
      latitude: Number(poi.location?.lat),
    }))
  })
}

/** 选中搜索结果 */
const chooseResult = (row) => {
  if (!isValidLngLat(row.longitude, row.latitude)) return
  placeMarker([row.longitude, row.latitude])
  map.value?.setZoomAndCenter(16, [row.longitude, row.latitude])
  picked.value = {
    province: row.province,
    city: row.city || row.province,
    district: row.district,
    // 「名称 + 门牌」最实用：光有门牌找不到楼，光有楼名不知道门牌
    detail: [row.name, row.address].filter(Boolean).join(' ').slice(0, 255),
    longitude: row.longitude,
    latitude: row.latitude,
  }
  results.value = []
  keyword.value = row.name
  commit()
  // 个别 POI 没有行政区字段，补一次逆地理编码（见 fillRegionFromGeocoder 的说明）
  if (!row.province || !row.city) fillRegionFromGeocoder(row.longitude, row.latitude)
}

/** 清除定位：只清坐标与地图标记，文字地址交给父组件自己处理 */
const clear = () => {
  marker.value?.setMap?.(null)
  picked.value = {
    province: picked.value.province,
    city: picked.value.city,
    district: picked.value.district,
    detail: picked.value.detail,
    longitude: null,
    latitude: null,
  }
  emit('clear')
}
</script>

<template>
  <div class="map-field">
    <!-- 未配置 Key：给出配置引导，而不是一句「加载失败」 -->
    <div v-if="!configured" class="map-config-tip">
      <p class="tip-title">尚未配置高德地图 Key</p>
      <ol class="tip-steps">
        <li>到高德开放平台申请「Web 端 (JS API)」Key：console.amap.com/dev/key/app</li>
        <li>在控制台给该 Key 配置 Referer 白名单（本地填 localhost）</li>
        <li>在项目根目录 <code>.env.local</code> 写入：</li>
      </ol>
      <pre class="tip-code">VITE_AMAP_KEY=你的Key
VITE_AMAP_SECURITY_CODE=你的安全密钥</pre>
      <p class="tip-note">
        改完重启 dev server 生效。占位符当前为：<code>{{ AMAP_KEY_PLACEHOLDER }}</code>
      </p>
      <p class="tip-note">没有 Key 也不影响填地址 —— 上面的省/市/区/详细地址照常手填。</p>
    </div>

    <template v-else>
      <div class="map-search">
        <input
          v-model="keyword"
          class="map-search-input"
          type="text"
          placeholder="搜索小区 / 写字楼 / 街道，回车确认"
          @keyup.enter="doSearch"
        />
        <el-button type="primary" :icon="Search" :loading="searching" @click="doSearch">搜索</el-button>
        <!-- 定位到「我现在在哪」：成功后同时记为默认定位，下次打开就在这儿 -->
        <el-button :icon="Aim" :loading="locating" @click="locate">定位当前位置</el-button>
      </div>

      <!-- 搜索结果自己渲染：不依赖 AMap 的浮层，避免被弹窗遮住 -->
      <ul v-if="results.length" class="map-results">
        <li v-for="row in results" :key="row.id">
          <button type="button" class="result-item" @click="chooseResult(row)">
            <span class="result-name">{{ row.name }}</span>
            <span class="result-addr">
              {{ [row.province, row.city, row.district, row.address].filter(Boolean).join(' ') }}
            </span>
          </button>
        </li>
      </ul>

      <div v-if="sdkError" class="map-error">
        <p>{{ sdkError === 'AMAP_NOT_CONFIGURED' ? '尚未配置高德地图 Key' : sdkError }}</p>
        <p class="map-error-sub">可在 .env.local 中配置 VITE_AMAP_KEY 后重启；也可直接手填地址。</p>
      </div>

      <div class="map-stage">
        <div ref="mapEl" class="map-canvas" />
        <div v-if="loadingSdk" class="map-loading">地图加载中…</div>
        <div v-else-if="!hasPicked" class="map-hint">
          <el-icon :size="14"><Location /></el-icon>
          点地图选点，或点「定位当前位置」
        </div>
      </div>

      <div class="map-selected">
        <span class="selected-label">位置</span>
        <span v-if="pickedText" class="selected-text">{{ pickedText }}</span>
        <span v-else class="selected-empty">还没有在地图上选点</span>
        <span v-if="hasPicked" class="selected-coord">
          {{ picked.longitude.toFixed(6) }}, {{ picked.latitude.toFixed(6) }}
        </span>
        <el-button v-if="hasPicked" link type="primary" size="small" @click="clear">清除定位</el-button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.map-field {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
}

.map-search {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.map-search-input {
  flex: 1 1 160px;
  min-width: 0;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-card-strong);
  color: var(--text-1);
  font-size: 14px;
  outline: none;
  transition: border-color 0.2s;
}

.map-search-input:focus {
  border-color: var(--brand);
}

.map-results {
  margin: 0;
  padding: 4px;
  max-height: 168px;
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-card-strong);
}

.result-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.result-item:hover {
  background: var(--brand-soft);
}

.result-name {
  font-size: 14px;
  color: var(--text-1);
}

.result-addr {
  font-size: 12px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ⚠ 固定高度是硬要求：flex 容器里高度塌成 0 时高德地图渲染不出任何东西 */
.map-stage {
  position: relative;
  height: 300px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.map-canvas {
  width: 100%;
  height: 100%;
}

.map-loading,
.map-hint {
  position: absolute;
  left: 50%;
  top: 12px;
  display: flex;
  align-items: center;
  gap: 4px;
  transform: translateX(-50%);
  padding: 5px 12px;
  border-radius: var(--radius-pill);
  background: rgba(17, 24, 39, 0.72);
  color: #fff;
  font-size: 12px;
  pointer-events: none;
}

.map-error {
  padding: 10px 12px;
  border: 1px solid #fecaca;
  border-radius: var(--radius-sm);
  background: #fef2f2;
  color: #b91c1c;
  font-size: 13px;
}

.map-error-sub {
  margin-top: 4px;
  color: #9a3412;
  font-size: 12px;
}

.map-selected {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  background: var(--brand-soft);
  font-size: 13px;
}

.selected-label {
  color: var(--brand);
  font-weight: 600;
}

.selected-text {
  color: var(--text-1);
  word-break: break-all;
}

.selected-empty {
  color: var(--text-3);
}

.selected-coord {
  margin-left: auto;
  color: var(--text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

/* 配置引导 */
.map-config-tip {
  padding: 4px 2px 8px;
  color: var(--text-2);
  font-size: 14px;
  line-height: 1.7;
}

.tip-title {
  margin-bottom: 8px;
  color: var(--text-1);
  font-weight: 600;
}

.tip-steps {
  padding-left: 20px;
  margin: 0 0 10px;
}

.tip-code {
  margin: 0 0 10px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: #0f172a;
  color: #e5e7eb;
  font-size: 12px;
  line-height: 1.7;
  overflow-x: auto;
}

.tip-note {
  margin: 4px 0 0;
  color: var(--text-3);
  font-size: 12px;
  word-break: break-all;
}

.tip-note code,
.tip-steps code {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 12px;
}
</style>
