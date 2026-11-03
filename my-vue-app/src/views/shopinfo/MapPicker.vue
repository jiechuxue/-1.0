<script setup>
/**
 * 店铺地图选点（高德）
 * ---------------------------------------------------------------------------
 * 给「店铺设置 → 店铺地址」用：在地图上点一下 → 拿到经纬度 + 逆地理编码出来的
 * 省 / 市 / 详细地址，回填到外面那个地址表单。
 *
 * ⚠ 三条踩过的规矩：
 *   1. 地图**只在 dialog 打开之后**才初始化 —— 组件挂载时容器还没尺寸，
 *      在隐藏的 div 上建地图会得到一张尺寸为 0 的灰里。
 *   2. 关窗要把实例 destroy 掉：反复开关会一直在 body 上堆 高德 的 DOM 节点。
 *   3. SDK 加载 / 逆地理编码失败都不许假装成功：加载失败就是不能用（提示 + 关闭），
 *      编码失败就只填坐标、地址让用户手填。
 */
import { ref, shallowRef, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import { Search, Aim } from '@element-plus/icons-vue'
import { AMAP_ENABLED, DEFAULT_CENTER } from '@/config/amap'
import { loadAMap, reverseGeocode, geocode, getCurrentPosition } from '@/utils/amap'
import { matchRegion, composeAddress } from '@/utils/address'

const props = defineProps({
  visible: { type: Boolean, default: false },
  /** 已有的值，用来决定初始中心点 */
  initial: { type: Object, default: () => ({}) }
})
const emit = defineEmits(['update:visible', 'confirm'])

const mapEl = ref(null)
const mapRef = shallowRef(null)
const markerRef = shallowRef(null)
const amapRef = shallowRef(null)
const inited = ref(false)
const loadingMap = ref(false)
const resolving = ref(false)
const loadError = ref('')

const keyword = ref('')
const searching = ref(false)
const locating = ref(false)

// 选中的点
const picked = ref({ latitude: null, longitude: null })
const result = ref({ province: '', city: '', detail: '', formattedAddress: '' })

/**
 * 已存的坐标可能存在阿里巴巴翻的情况：库里那家店存的是 lat=113.95 / lng=22.535，
 * 物理上纬度不可能超过 ±90 —— 这里是深圳的经纬度写反了两列。
 * 与后端 `buildShopLocation` 同样处理：越界的那一列兑过来再显示，
 * 不协调用 AMap 的初始中心会直接落在地图外面。
 */
const initialCoords = () => {
  let lat = Number(props.initial.latitude)
  let lng = Number(props.initial.longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 180) {
    console.warn('[shopinfo] 库里的门店经纬度两列存反了，已按合法值对调后再上图')
    return { latitude: lng, longitude: lat }
  }
  return { latitude: lat, longitude: lng }
}

const center = () => {
  const init = initialCoords()
  if (init) return [init.longitude, init.latitude]
  if (picked.value.latitude && picked.value.longitude) {
    return [picked.value.longitude, picked.value.latitude]
  }
  const hasInitialAddr =
    props.initial.province || props.initial.city || props.initial.detail
  return hasInitialAddr ? null : DEFAULT_CENTER
}

const setMarker = (AMap, lng, lat) => {
  if (!mapRef.value) return
  if (markerRef.value) {
    markerRef.value.setPosition([lng, lat])
  } else {
    markerRef.value = new AMap.Marker({ position: [lng, lat] })
    mapRef.value.add(markerRef.value)
  }
  mapRef.value.setCenter([lng, lat])
}

/** 反查这一格：坐标 → 行政区划 + 详细地址 */
const resolveAddress = async (lng, lat) => {
  resolving.value = true
  try {
    const info = await reverseGeocode(amapRef.value, lng, lat)
    if (!info) {
      result.value = { province: '', city: '', detail: '', formattedAddress: '' }
      ElMessage.info('没能识别出这个位置的地址，经纬度已选中，地址请手动补一下')
      return
    }
    const m = matchRegion({ province: info.province, city: info.city })
    result.value = {
      province: m.province,
      city: m.city,
      detail: info.detail || info.formattedAddress,
      formattedAddress: info.formattedAddress
    }
  } finally {
    resolving.value = false
  }
}

const onMapClick = async (e) => {
  const lng = Number(e?.lnglat?.lng)
  const lat = Number(e?.lnglat?.lat)
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return
  picked.value = { latitude: lat, longitude: lng }
  setMarker(amapRef.value, lng, lat)
  await resolveAddress(lng, lat)
}

const doSearch = async () => {
  const kw = keyword.value.trim()
  if (!kw) return
  searching.value = true
  try {
    const hit = await geocode(amapRef.value, kw)
    if (!hit) {
      ElMessage.warning('没找到这个位置，换个关键词试试（带上城市名更准）')
      return
    }
    const lng = Number(hit.longitude)
    const lat = Number(hit.latitude)
    picked.value = { latitude: lat, longitude: lng }
    setMarker(amapRef.value, lng, lat)
    await resolveAddress(lng, lat)
  } finally {
    searching.value = false
  }
}

/** 「定位到这里」：先取浏览器当前定位，再上图 + 反解析地址 */
const locateNow = async () => {
  if (locating.value || !amapRef.value) return
  locating.value = true
  try {
    const pos = await getCurrentPosition()
    if (!pos) {
      ElMessage.warning('无法获取当前定位，请检查浏览器定位权限（需 HTTPS / localhost），或改用搜索 / 点地图选点')
      return
    }
    picked.value = { latitude: pos.latitude, longitude: pos.longitude }
    setMarker(amapRef.value, pos.longitude, pos.latitude)
    await resolveAddress(pos.longitude, pos.latitude)
  } finally {
    locating.value = false
  }
}

const initMap = async () => {
  if (inited.value || mapRef.value) return
  if (!AMAP_ENABLED) {
    loadError.value = '未配置高德 Key（src/config/amap.js）'
    return
  }
  loadingMap.value = true
  loadError.value = ''
  try {
    const AMap = await loadAMap()
    amapRef.value = AMap
    await nextTick()
    if (!mapEl.value) return

    // 有老地址但没坐标：先正向编码过去，免得每次都从默认城市开始挪
    let c = center()
    if (!c) {
      const hit = await geocode(AMap, composeAddress({
        province: props.initial.province,
        city: props.initial.city,
        detail: props.initial.detail
      }))
      c = hit ? [hit.longitude, hit.latitude] : DEFAULT_CENTER
    }

    mapRef.value = new AMap.Map(mapEl.value, {
      center: c,
      zoom: 15,
      resizeEnable: true
    })
    mapRef.value.on('click', onMapClick)
    const init = initialCoords()
    if (init) {
      setMarker(AMap, init.longitude, init.latitude)
      picked.value = { latitude: init.latitude, longitude: init.longitude }
    }
    inited.value = true
    // 打开地图先定位到当前位置：授权能拿到就走，拿不到就停在已有的坐标/默认中心
    autoLocate(AMap)
  } catch (e) {
    loadError.value = e?.message || '地图加载失败'
    ElMessage.error(loadError.value)
  } finally {
    loadingMap.value = false
  }
}

/** 打开地图时的静默自动定位：失败不弹窗，停在当前中心（已有坐标/默认城市） */
const autoLocate = async (AMap) => {
  const pos = await getCurrentPosition()
  if (!AMap || !pos) return
  picked.value = { latitude: pos.latitude, longitude: pos.longitude }
  setMarker(AMap, pos.longitude, pos.latitude)
  await resolveAddress(pos.longitude, pos.latitude)
}

const destroyMap = () => {
  mapRef.value?.destroy?.()
  mapRef.value = null
  markerRef.value = null
  inited.value = false
}

const onOpened = () => {
  if (!AMAP_ENABLED) {
    loadError.value = '未配置高德 Key（src/config/amap.js）'
    return
  }
  initMap()
}

const onClosed = () => {
  destroyMap()
  keyword.value = ''
  loadError.value = ''
}

const close = () => emit('update:visible', false)

const confirm = () => {
  if (!picked.value.latitude || !picked.value.longitude) {
    ElMessage.warning('请在地图上点一下门店位置')
    return
  }
  emit('confirm', {
    latitude: picked.value.latitude,
    longitude: picked.value.longitude,
    province: result.value.province,
    city: result.value.city,
    detail: result.value.detail,
    // 字典里选不到的省 / 市不回写：写进去选不中，看着像没保存
    partialRegion: result.value.province && !result.value.city
  })
  close()
}
</script>

<template>
  <el-dialog
    :model-value="visible"
    title="在地图上选择门店位置"
    width="720px"
    top="6vh"
    :close-on-click-modal="false"
    @update:model-value="(v) => emit('update:visible', v)"
    @opened="onOpened"
    @closed="onClosed"
  >
    <div v-loading="loadingMap" class="mp-search">
      <el-input
        v-model="keyword"
        placeholder="搜索地点，如：深圳市南山区科技园南路"
        clearable
        :prefix-icon="Search"
        @keyup.enter="doSearch"
      />
      <el-button type="primary" :icon="Aim" :loading="locating" @click="locateNow"
        title="获取浏览器当前位置（需授权定位）"
      >
        定位到这里
      </el-button>
    </div>

    <div class="mp-map-wrap">
      <div ref="mapEl" class="mp-map"></div>
      <p v-if="loadError && !loadingMap" class="mp-error">{{ loadError }}</p>
    </div>

    <p class="mp-tip">
      点地图任意位置选点，选中后会自动识别省 / 市 / 详细地址（识别不出来时可以手改）。
    </p>

    <dl class="mp-result">
      <div>
        <dt>坐标</dt>
        <dd>
          <template v-if="picked.latitude && picked.longitude">
            {{ picked.latitude.toFixed(6) }}, {{ picked.longitude.toFixed(6) }}
          </template>
          <span v-else class="mp-none">未选点</span>
        </dd>
      </div>
      <div>
        <dt>识别结果</dt>
        <dd>
          <template v-if="resolving">识别中…</template>
          <template v-else-if="result.formattedAddress">
            {{ result.formattedAddress }}
          </template>
          <span v-else class="mp-none">—</span>
        </dd>
      </div>
    </dl>

    <template #footer>
      <el-button @click="close">取消</el-button>
      <el-button type="primary" :disabled="resolving" @click="confirm">
        用这个位置
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.mp-search {
  display: flex;
  gap: 10px;
  margin-bottom: 12px;
}

.mp-map-wrap {
  position: relative;
}

.mp-map {
  width: 100%;
  height: 380px;
  border-radius: 10px;
  overflow: hidden;
  background: #eef2f7;
}

.mp-error {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: 0;
  font-size: calc(13px * var(--fs-scale));
  color: #8a94a6;
  background: #f7f9fc;
  border-radius: 10px;
}

.mp-tip {
  margin: 10px 0 14px;
  font-size: calc(12.5px * var(--fs-scale));
  color: #93a3b8;
}

.mp-result {
  display: flex;
  gap: 24px;
  margin: 0;
  flex-wrap: wrap;
}

.mp-result div {
  min-width: 0;
}

.mp-result dt {
  font-size: calc(12px * var(--fs-scale));
  color: #93a3b8;
  margin-bottom: 4px;
}

.mp-result dd {
  margin: 0;
  font-size: calc(13px * var(--fs-scale));
  color: #1f2d3d;
  word-break: break-all;
}

.mp-none {
  color: #c0c8d4;
}
</style>
