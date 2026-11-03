<script lang="js" setup>
/**
 * 店铺位置（后台商家详情专用）
 * ---------------------------------------------------------------------------
 * 展示「这家店在哪」：一段文字地址 + 一张高德地图，管理员能直接看着位置核对商家。
 *
 * 坐标有三种来路，界面上必须标清楚 —— 免得管理员把「查出来的位置」当成商家自己报的：
 *   ① `hasCoords` → 商家自己登记的经纬度（users.latitude/longitude），最准
 *   ② 只有文字地址 → 拿地址去高德**正向地理编码**查一次坐标再标点（可能查不到）
 *   ③ 两者都没有 → 空态，只说明「未填写店铺位置」
 *
 * 位置属于「店」不属于账号：员工账号传进来的也是所属店主那条记录的位置
 * （后端 getMerchantSummary 已按 scopeId 取店铺主体）。
 *
 * 高德 key / 加载器在 `@/utils/amap.js`，与手机端共用同一个 key。
 */
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { Location, CopyDocument, TopRight } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { loadAMap, geocode, amapMarkerUrl } from '@/utils/amap'

const props = defineProps({
  /** 后端 buildShopLocation 的产物（可能为 null）：{ text, source, latitude, longitude, hasCoords } */
  location: { type: Object, default: null },
  /** 店铺名 —— 地图气泡与「在高德打开」用 */
  shopName: { type: String, default: '' }
})

/** 地址来源列的说明。storeAddress 是店铺专用列；address 是账号详细地址（商家端「店铺设置」写的就是它） */
const SOURCE_LABEL = {
  storeAddress: '店铺地址',
  address: '账号详细地址（商家端店铺设置）'
}

const addressText = computed(() => props.location?.text || '')
const hasText = computed(() => addressText.value !== '')
const sourceLabel = computed(() => SOURCE_LABEL[props.location?.source] || '')

/** loading = 加载 SDK / 查坐标；ready = 地图已渲染；noCoords = 有地址但定位不出来 */
const status = ref('loading')
const errorText = ref('')
/** 最终采用的坐标 + 它是怎么来的 */
const point = ref(null)
const locatedBy = ref('') // 'coords' | 'geocode'

const mapEl = ref(null)
let AMapRef = null
let map = null
let marker = null
let infoWindow = null
let resizeObserver = null
/** 异步链路（SDK + 地理编码）没有取消机制，用它挡住过期回包：换一家店后旧结果不许再画到图上 */
let loadToken = 0

const markerUrl = computed(() =>
  point.value ? amapMarkerUrl(point.value.longitude, point.value.latitude, props.shopName) : ''
)

const statusTip = computed(() => {
  if (!hasText.value && !point.value) return '这家店还没填店铺位置，商家可在商家端「店铺设置」里补上地址。'
  if (locatedBy.value === 'geocode') return '商家未登记坐标，这里按填写的地址在高德查到的位置，可能有偏差。'
  return errorText.value
})

/** 销毁旧地图实例。换商家 / 组件卸载都要走它，否则同一容器上叠多个 Map 会花屏 */
const destroyMap = () => {
  try {
    map?.destroy()
  } catch (e) {
    /* 容器已经被移除时 destroy 偶发抛错，忽略 */
  }
  map = null
  marker = null
  infoWindow = null
}

/**
 * 解析坐标：有商家登记的坐标就用它；只有文字地址才去高德查。
 * @returns {Promise<{ longitude: number, latitude: number } | null>}
 */
const resolvePoint = async () => {
  const loc = props.location
  if (!loc) return null

  // ① 商家自己登记的坐标：直接用，不请求高德（省一次配额，也不受网络影响）
  const { latitude, longitude } = loc
  if (
    loc.hasCoords &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude))
  ) {
    return { longitude: Number(longitude), latitude: Number(latitude) }
  }

  // ② 只有文字地址 → 正向地理编码
  const text = addressText.value
  if (!text) return null
  AMapRef = await loadAMap()
  const hit = await geocode(AMapRef, text)
  if (!hit) return null
  return { longitude: hit.longitude, latitude: hit.latitude }
}

const renderMap = async (pt, token) => {
  // 等一帧，确保容器已经有宽高（el-dialog 刚打开时容器尺寸还是 0，直接 new Map 会白屏）
  await nextTick()
  if (token !== loadToken || !mapEl.value) return

  destroyMap()
  map = new AMapRef.Map(mapEl.value, {
    zoom: 16,
    center: [pt.longitude, pt.latitude],
    viewMode: '2D',
    // 后台是浅色主题，底图用默认的即可；这里关掉额外的按钮组，保持和卡片一样干净
    showLabel: true
  })

  marker = new AMapRef.Marker({
    position: [pt.longitude, pt.latitude],
    title: props.shopName || '店铺位置'
  })
  infoWindow = new AMapRef.InfoWindow({
    offset: new AMapRef.Pixel(0, -8),
    isCustom: false,
    content: `<div style="padding:2px 4px;font-size:12px;line-height:1.6">` +
      `<b>${escapeHtml(props.shopName || '店铺位置')}</b><br/>${escapeHtml(addressText.value || '')}` +
      `</div>`
  })
  marker.on('click', () => infoWindow.open(map, marker.getPosition()))
  map.add(marker)

  // 弹窗是带缩放动画的：打开动画结束前容器宽度还在变，不 resize 会画歪/留白
  setTimeout(() => {
    if (token === loadToken) map?.resize()
  }, 320)

  // 容器尺寸变化（窗口缩放、弹窗拖动）时同步地图，否则会出现灰块/错位
  if (typeof ResizeObserver !== 'undefined' && mapEl.value) {
    resizeObserver = new ResizeObserver(() => {
      if (token === loadToken) map?.resize()
    })
    resizeObserver.observe(mapEl.value)
  }
}

/** 只有一个纯展示的小气泡，店铺名是商家自己填的，插到 innerHTML 前先转义一下 */
const escapeHtml = (s) =>
  String(s || '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  )

const load = async () => {
  const token = ++loadToken
  destroyMap()
  resizeObserver?.disconnect()
  resizeObserver = null
  point.value = null
  locatedBy.value = ''
  errorText.value = ''

  if (!props.location || (!hasText.value && !props.location.hasCoords)) {
    status.value = 'empty'
    return
  }

  status.value = 'loading'
  try {
    const pt = await resolvePoint()
    if (token !== loadToken) return
    if (!pt) {
      // 有地址但查不到坐标：地址照常展示，只是不给地图，避免白框吓人
      status.value = hasText.value ? 'noCoords' : 'empty'
      return
    }
    point.value = pt
    // resolvePoint 里第一条路（商家登记坐标）不发请求，这里靠有没有走高德来区分
    locatedBy.value = props.location.hasCoords ? 'coords' : 'geocode'
    status.value = 'ready'
    AMapRef = AMapRef || (await loadAMap())
    await renderMap(pt, token)
  } catch (e) {
    if (token !== loadToken) return
    errorText.value = e?.message || '地图加载失败'
    status.value = 'error'
  }
}

const copyAddress = async () => {
  if (!addressText.value) return
  try {
    await navigator.clipboard.writeText(addressText.value)
    ElMessage.success('地址已复制')
  } catch (e) {
    ElMessage.warning('复制失败，请手动选中地址复制')
  }
}

watch(
  () => [props.location, props.shopName],
  () => load()
)

onMounted(load)

onBeforeUnmount(() => {
  loadToken++ // 作废在途请求
  resizeObserver?.disconnect()
  destroyMap()
})
</script>

<template>
  <div class="shop-location">
    <!-- 文字地址行：有地址就展示 + 可复制；没有就只留一句空态说明 -->
    <div class="loc-line">
      <el-icon class="loc-icon"><Location /></el-icon>
      <span v-if="hasText" class="loc-text">{{ addressText }}</span>
      <span v-else class="loc-empty">未填写店铺位置</span>
      <el-tag v-if="sourceLabel" size="small" effect="plain" type="info" class="loc-src">
        {{ sourceLabel }}
      </el-tag>
      <el-button
        v-if="hasText"
        link
        size="small"
        class="loc-act"
        @click="copyAddress"
      >
        <el-icon><CopyDocument /></el-icon>复制
      </el-button>
    </div>

    <!-- 地图区：只定位方式与地图 -->
    <template v-if="status === 'ready'">
      <div ref="mapEl" class="loc-map"></div>
      <div class="loc-foot">
        <el-tag size="small" :type="locatedBy === 'coords' ? 'success' : 'warning'" effect="light">
          {{ locatedBy === 'coords' ? '商家登记坐标' : '按地址文本解析定位' }}
        </el-tag>
        <!-- 库里两列填反过时后端已对调（纬度不可能 > 90°），这里如实标出来，
             别让管理员把它当成「精确到米的准确定位」 -->
        <el-tag v-if="location.coordsSwapped" size="small" type="danger" effect="plain">
          原登记经纬度填反了，已按合法值对调
        </el-tag>
        <span class="loc-coord">
          {{ point.latitude.toFixed(6) }}, {{ point.longitude.toFixed(6) }}
        </span>
        <a v-if="markerUrl" class="loc-link" :href="markerUrl" target="_blank" rel="noopener">
          <el-icon><TopRight /></el-icon>在高德打开
        </a>
      </div>
    </template>

    <div v-else class="loc-status" :class="`is-${status}`">
      <span v-if="status === 'loading'">正在定位…</span>
      <span v-else-if="status === 'noCoords'">
        有地址但高德没查到对应坐标，先看文字地址：
        {{ addressText }}
      </span>
      <span v-else-if="status === 'error'">
        地图没加载出来（{{ errorText }}），不影响上方文字地址。
        <el-button link size="small" @click="load">重试</el-button>
      </span>
      <span v-else>{{ statusTip }}</span>
    </div>
  </div>
</template>

<style scoped>
.shop-location {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* ===== 地址行 ===== */
.loc-line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: var(--app-fs-sm);
  line-height: 1.6;
}

.loc-icon {
  margin-top: 3px;
  color: var(--app-primary);
}

.loc-text {
  min-width: 0;
  color: var(--app-text);
  word-break: break-all;
}

.loc-empty {
  color: var(--app-text-muted);
}

.loc-src {
  flex: none;
  transform: translateY(1px);
}

.loc-act {
  flex: none;
  padding: 0 2px;
}

/* ===== 地图 ===== */
.loc-map {
  width: 100%;
  height: 240px;
  overflow: hidden;
  background: var(--app-border-soft);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-sm);
}

/* 地图底下的那行：定位方式 + 坐标 + 跳转 */
.loc-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
}

.loc-coord {
  font-family: Consolas, Monaco, monospace;
}

.loc-link {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
  color: var(--app-primary);
  text-decoration: none;
}

.loc-link:hover {
  text-decoration: underline;
}

/* ===== 非地图态（空 / 查不到 / 加载失败）===== */
.loc-status {
  padding: 10px 12px;
  font-size: var(--app-fs-xs);
  line-height: 1.7;
  color: var(--app-text-muted);
  background: var(--app-border-soft);
  border-radius: var(--app-radius-sm);
}

.loc-status.is-error {
  color: #b45309;
  background: #fff7ed;
}
</style>