<script setup>
/**
 * 限时秒杀（管理端）
 * ---------------------------------------------------------------------------
 * 数据形态：一组「场次」，每场 = 自己的时段 + 自己的商品。
 *   [ { startTime: '10:00', endTime: '12:00', productIds: [1,2] },
 *     { startTime: '20:00', endTime: '22:00', productIds: [3]   } ]
 *
 * 这一页做三件事：
 *   1. 排期：一览今天的时间轴（谁在抢、谁没开始、谁结束），点色块直接进编辑；
 *   2. 配货：每场单独挑商品，商品带缩略图/价格/库存，能复制场次快速铺货；
 *   3. 防呆：时段重叠、结束早于开始、空场次都在弹窗里实时拦下，
 *      有未保存改动时给提示，离开页面前会确认一次。
 *
 * 与后端约定（home-settings 模块）：
 *   · 读：settings.sale 一定会被归一成 { enabled, sessions }（老数据升成一场）；
 *   · 写：仍然回写 startTime/endTime/productIds（= 第一场），兼容老版本用户端；
 *   · 校验：至少一场、结束晚于开始、场次之间不许重叠 —— 这里先按同样规则拦一遍。
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Close,
  CopyDocument,
  Delete,
  Edit,
  Lightning,
  List,
  Odometer,
  Plus,
  Refresh,
  Search
} from '@element-plus/icons-vue'
import { getHomeSettings, updateHomeSettings } from '@/api/homeSettings'
import { getProductList } from '@/api/product'
import { resolveImage } from '@/utils/image'
import SubPage from '@/components/SubPage.vue'
import { useSubPage } from '@/composables/useSubPage'

// 场次编辑 / 选品是同一路由下的一层页面（?panel=session|picker），不再是弹窗
const { panel, panelId, openPanel, switchPanel, closePanel } = useSubPage()

/* ============================================================
 * 常量
 * ============================================================ */

// 后端返回的图片可能是 /uploads/xxx.jpg 相对路径，也可能是带域名的绝对地址，
// 统一交给 @/utils/image 归一化（库里 127.0.0.1 的历史地址会被收敛成同源路径）
const PRESETS = [
  { label: '上午场', startTime: '10:00', endTime: '12:00' },
  { label: '下午场', startTime: '14:00', endTime: '16:00' },
  { label: '晚间场', startTime: '20:00', endTime: '22:00' }
]

const STATE_LABEL = { live: '进行中', soon: '未开始', done: '已结束' }

/* ============================================================
 * 状态
 * ============================================================ */

const loading = ref(false)
const saving = ref(false)
const products = ref([])

// 只编辑秒杀（sale）这一块；其余区块原样带回，避免覆盖首页运营里其它配置
const sale = reactive({
  enabled: true,
  sessions: []
})

// 保存快照：用来算「有没有未保存的改动」
const snapshot = ref('')

/* ---------- 场次编辑页 ---------- */
// -1 = 新增；>=0 = 编辑第几条
const editingIndex = ref(-1)
const form = reactive({ startTime: '10:00', endTime: '12:00', productIds: [] })

/* ============================================================
 * 时间与场次状态
 * ============================================================ */
const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm || '').split(':')
  return (parseInt(h, 10) || 0) * 60 + (parseInt(m, 10) || 0)
}
const toHHmm = (minutes) => {
  const total = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
const pad2 = (n) => String(n).padStart(2, '0')

// 半分钟刷一次就够：运营看的是「现在哪场在跑」，不需要秒级
const now = ref(new Date())
let tickTimer = null
const nowMinutes = computed(() => now.value.getHours() * 60 + now.value.getMinutes())
const nowLabel = computed(() => `${pad2(now.value.getHours())}:${pad2(now.value.getMinutes())}`)

const stateOf = (session) => {
  const start = toMinutes(session.startTime)
  const end = toMinutes(session.endTime)
  if (nowMinutes.value >= start && nowMinutes.value < end) return 'live'
  if (nowMinutes.value >= end) return 'done'
  return 'soon'
}

// 表格行状态：与时间轴同一套配色，进行中的场次整行标红
const sessionRowClass = ({ row }) => `row-${stateOf(row)}`
const stateTagType = (session) => {
  const state = stateOf(session)
  if (state === 'live') return 'danger'
  if (state === 'soon') return 'warning'
  return 'info'
}

const liveCount = computed(() => sale.sessions.filter((s) => stateOf(s) === 'live').length)
const liveSessions = computed(() => sale.sessions.filter((s) => stateOf(s) === 'live'))

/* ---------- 24 小时时间轴 ---------- */
const segStyle = (session) => {
  const start = Math.max(0, Math.min(1440, toMinutes(session.startTime)))
  const end = Math.max(start, Math.min(1440, toMinutes(session.endTime)))
  return {
    left: `${(start / 1440) * 100}%`,
    // 最短给 0.8%，否则十几分钟的场次会窄成一条线看不见
    width: `${Math.max(((end - start) / 1440) * 100, 0.8)}%`
  }
}
const nowStyle = computed(() => ({ left: `${(nowMinutes.value / 1440) * 100}%` }))

/* ============================================================
 * 商品
 * ============================================================ */
const productMap = computed(() => {
  const map = new Map()
  products.value.forEach((p) => map.set(Number(p.id), p))
  return map
})
const productLabel = (id) => {
  const p = productMap.value.get(Number(id))
  if (!p) return `#${id}（已删除或不在售）`
  return p.name
}
const productImage = (id) => {
  const p = productMap.value.get(Number(id))
  return p ? resolveImage(p.image || '') : ''
}
/** 列表里最多展示 6 个缩略图，其余收成 +N */
const shownGoods = (session) => {
  const ids = Array.isArray(session.productIds) ? session.productIds : []
  return { ids: ids.slice(0, 6), rest: Math.max(0, ids.length - 6), total: ids.length }
}
const totalGoods = computed(
  () => new Set(sale.sessions.flatMap((s) => s.productIds.map(Number))).size
)

/* ============================================================
 * 未保存改动
 * ============================================================ */
const serialize = () =>
  JSON.stringify({
    enabled: sale.enabled,
    sessions: sale.sessions.map((s) => ({
      startTime: s.startTime,
      endTime: s.endTime,
      productIds: s.productIds.map(Number)
    }))
  })
const dirty = computed(() => snapshot.value !== '' && serialize() !== snapshot.value)
const commitSnapshot = () => {
  snapshot.value = serialize()
}

// 关标签页 / 刷新前提示，避免配了半天被手滑刷掉
const handleBeforeUnload = (event) => {
  if (!dirty.value) return
  event.preventDefault()
  event.returnValue = ''
}
// 切菜单同理，但给一次「留下」的机会
onBeforeRouteLeave(async () => {
  if (!dirty.value || saving.value) return true
  try {
    await ElMessageBox.confirm('秒杀配置还有未保存的改动，确定离开吗？', '未保存的改动', {
      type: 'warning',
      confirmButtonText: '离开',
      cancelButtonText: '留下'
    })
    return true
  } catch {
    return false
  }
})

/* ============================================================
 * 加载 / 保存
 * ============================================================ */
const load = async () => {
  loading.value = true
  try {
    const result = await getHomeSettings()
    const settings = result?.settings || {}
    const current = settings.sale || {}
    sale.enabled = current.enabled !== false
    // 后端已归一成 sessions；只有「压根没有 sessions 字段」时才按老结构补一场
    // （空的 sessions 是管理员删光了场次，原样展示，别悄悄补一场假的）
    const list = Array.isArray(current.sessions)
      ? current.sessions
      : [
          {
            startTime: current.startTime || '10:00',
            endTime: current.endTime || '12:00',
            productIds: current.productIds || []
          }
        ]
    sale.sessions = list.map((s) => ({
      startTime: s.startTime || '10:00',
      endTime: s.endTime || '12:00',
      productIds: Array.isArray(s.productIds) ? s.productIds.map(Number) : []
    }))
    commitSnapshot()
  } catch {
    // 请求拦截器负责显示错误
  } finally {
    loading.value = false
  }
}

// products 里累积「这次会话见过的商品」：初始一次拉 200 个在售 + 搜索选商品的翻页结果都往里塞，
// 按 id 去重。这样无论商品是初始列表里的、还是搜索才拉出来的，缩略图/名称都能解析。
const upsertProducts = (list) => {
  if (!Array.isArray(list) || !list.length) return
  const map = new Map(products.value.map((p) => [Number(p.id), p]))
  list.forEach((p) => map.set(Number(p.id), p))
  products.value = [...map.values()]
}

const loadProducts = async () => {
  try {
    const result = await getProductList({ page: 1, pageSize: 200, status: 'on' })
    upsertProducts(result?.list)
  } catch {
    // 请求拦截器负责显示错误
  }
}

/* ---------- 独立商品选择页 ---------- */
// 只选在售商品；keyword 走服务端模糊搜索，超过一页时手动「加载更多」翻页
const pickKeyword = ref('')
const pickList = ref([])
const pickLoading = ref(false)
const pickPage = ref(1)
const pickPageSize = ref(20)
const pickTotal = ref(0)
const pickSelected = ref(new Set())
let pickKeywordTimer = null

const isPickChecked = (id) => pickSelected.value.has(Number(id))

const openPicker = () => {
  pickKeyword.value = ''
  pickSelected.value = new Set(form.productIds.map(Number))
  pickPage.value = 1
  loadPickProducts(true)
  // 选品页从场次页进来，返回键也回场次页
  switchPanel('picker', editingIndex.value >= 0 ? { id: editingIndex.value } : {})
}

const loadPickProducts = async (reset = false) => {
  pickLoading.value = true
  try {
    const result = await getProductList({
      page: pickPage.value,
      pageSize: pickPageSize.value,
      status: 'on',
      keyword: pickKeyword.value.trim() || undefined
    })
    const list = Array.isArray(result?.list) ? result.list : []
    pickList.value = reset ? list : [...pickList.value, ...list]
    pickTotal.value = Number(result?.total ?? pickList.value.length)
    upsertProducts(list)
  } catch {
    // 请求拦截器负责显示错误
  } finally {
    pickLoading.value = false
  }
}

const onPickKeywordInput = () => {
  if (pickKeywordTimer) clearTimeout(pickKeywordTimer)
  pickKeywordTimer = setTimeout(() => {
    pickPage.value = 1
    loadPickProducts(true)
  }, 300)
}

const pickHasMore = computed(() => pickList.value.length < pickTotal.value)
const loadPickMore = () => {
  if (pickLoading.value || !pickHasMore.value) return
  pickPage.value += 1
  loadPickProducts(false)
}

const togglePick = (id, checked) => {
  const next = new Set(pickSelected.value)
  const key = Number(id)
  if (checked) next.add(key)
  else next.delete(key)
  pickSelected.value = next
}

const confirmPicker = () => {
  form.productIds = [...pickSelected.value].map(Number)
  switchPanel('session', editingIndex.value >= 0 ? { id: editingIndex.value } : {})
}

const removeSelectedProduct = (id) => {
  form.productIds = form.productIds.filter((x) => Number(x) !== Number(id))
}

/** 与后端 assertSessions 同一套规则，先在本地拦一遍 */
const validate = () => {
  if (!sale.sessions.length) {
    ElMessage.warning('至少保留一个秒杀场次')
    return false
  }
  const ranges = sale.sessions.map((s) => ({
    startTime: s.startTime,
    endTime: s.endTime,
    text: `${s.startTime}-${s.endTime}`
  }))
  for (const s of ranges) {
    if (!s.startTime || !s.endTime) {
      ElMessage.warning('每个场次都要填开始和结束时间')
      return false
    }
    if (toMinutes(s.endTime) <= toMinutes(s.startTime)) {
      ElMessage.warning(`场次 ${s.text} 的结束时间必须晚于开始时间`)
      return false
    }
  }
  const sorted = [...ranges].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime))
  for (let i = 1; i < sorted.length; i++) {
    if (toMinutes(sorted[i].startTime) < toMinutes(sorted[i - 1].endTime)) {
      ElMessage.warning(`场次 ${sorted[i - 1].text} 与 ${sorted[i].text} 时段重叠`)
      return false
    }
  }
  return true
}

const save = async () => {
  if (!validate()) return
  saving.value = true
  try {
    // 重新取一次，尽量基于最新的其它区块（热销/新品/轮播）保存
    const result = await getHomeSettings()
    const settings = result?.settings || {}
    const next = {
      hot: settings.hot,
      new: settings.new,
      sale: {
        enabled: sale.enabled,
        sessions: [...sale.sessions]
          .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime))
          .map((s) => ({
            startTime: s.startTime,
            endTime: s.endTime,
            productIds: s.productIds.map(Number)
          }))
      },
      carousel: settings.carousel || []
    }
    const saved = await updateHomeSettings(next)
    const savedSale = saved?.settings?.sale
    if (savedSale) {
      sale.enabled = savedSale.enabled !== false
      sale.sessions = (savedSale.sessions || []).map((s) => ({
        startTime: s.startTime,
        endTime: s.endTime,
        productIds: Array.isArray(s.productIds) ? s.productIds.map(Number) : []
      }))
    }
    commitSnapshot()
    ElMessage.success('限时秒杀已同步到用户端')
  } catch {
    // 请求拦截器负责显示错误；后端校验失败时会把原因提示出来
  } finally {
    saving.value = false
  }
}

/* ============================================================
 * 场次增删改
 * ============================================================ */

/** 默认时段：接在 afterMin 之后 2 小时；夜里排满就退回上午，避免兜出跨天时段 */
const nextRange = (afterMinute) => {
  let startMin = Number.isFinite(afterMinute) ? afterMinute : 600
  if (startMin >= 23 * 60) startMin = 9 * 60
  const endMin = Math.min(startMin + 120, 23 * 60 + 59)
  return [toHHmm(startMin), toHHmm(endMin)]
}

const lastEndMinute = () => {
  if (!sale.sessions.length) return 600
  return Math.max(...sale.sessions.map((s) => toMinutes(s.endTime)))
}

const openCreate = (preset) => {
  editingIndex.value = -1
  const [start, end] = preset
    ? [preset.startTime, preset.endTime]
    : nextRange(lastEndMinute())
  Object.assign(form, { startTime: start, endTime: end, productIds: [] })
  openPanel('session')
}

const fillSession = (index) => {
  const target = sale.sessions[index]
  if (!target) return false
  editingIndex.value = index
  Object.assign(form, {
    startTime: target.startTime,
    endTime: target.endTime,
    productIds: [...target.productIds]
  })
  return true
}

const openEdit = (index) => {
  if (!fillSession(index)) return
  openPanel('session', { id: index })
}

/** 复制场次：商品照搬，时段顺延；等于「同一批货再开一场」 */
const copySession = (index) => {
  const source = sale.sessions[index]
  if (!source) return
  editingIndex.value = -1
  const [start, end] = nextRange(toMinutes(source.endTime))
  Object.assign(form, {
    startTime: start,
    endTime: end,
    productIds: [...source.productIds]
  })
  openPanel('session')
  ElMessage.info('已复制该场商品，确认时段后点「添加」')
}

const removeSession = async (index) => {
  const target = sale.sessions[index]
  if (!target) return
  try {
    await ElMessageBox.confirm(
      `删除场次 ${target.startTime}-${target.endTime}（${target.productIds.length} 件商品）？删除后记得保存并同步。`,
      '删除场次',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
  } catch {
    return // 用户取消
  }
  sale.sessions.splice(index, 1)
}

/** 弹窗里的实时校验：返回空字符串表示没问题 */
const formConflict = computed(() => {
  const { startTime, endTime } = form
  if (!startTime || !endTime) return ''
  const start = toMinutes(startTime)
  const end = toMinutes(endTime)
  if (end <= start) return '结束时间必须晚于开始时间'
  for (let i = 0; i < sale.sessions.length; i++) {
    if (i === editingIndex.value) continue
    const other = sale.sessions[i]
    if (start < toMinutes(other.endTime) && end > toMinutes(other.startTime)) {
      return `与第 ${i + 1} 场（${other.startTime}-${other.endTime}）时段重叠`
    }
  }
  return ''
})

const formDuration = computed(() => {
  const diff = toMinutes(form.endTime) - toMinutes(form.startTime)
  if (!Number.isFinite(diff) || diff <= 0) return ''
  const hours = diff / 60
  return Number.isInteger(hours) ? `${hours} 小时` : `${diff} 分钟`
})

const submitSession = () => {
  if (!form.startTime || !form.endTime) {
    ElMessage.warning('请选择开始和结束时间')
    return
  }
  if (formConflict.value) {
    ElMessage.warning(formConflict.value)
    return
  }
  if (!form.productIds.length) {
    ElMessage.warning('请至少选择一个商品，空场次用户端会没有内容')
    return
  }
  const payload = {
    startTime: form.startTime,
    endTime: form.endTime,
    productIds: [...form.productIds]
  }
  const isEdit = editingIndex.value >= 0
  if (isEdit) {
    sale.sessions[editingIndex.value] = payload
  } else {
    sale.sessions.push(payload)
  }
  // 列表始终按时段先后展示，配完就能看出当天排期
  sale.sessions.sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime))
  closePanel()
  ElMessage.success(isEdit ? '场次已更新，记得保存并同步' : '场次已添加，记得保存并同步')
}

/* ============================================================
 * 生命周期
 * ============================================================ */
// 直接刷新 / 外部链接进来时按 URL 复原场次页；选品页依赖内存里的勾选态，退回场次页
const restorePanel = async () => {
  if (panel.value === 'picker') {
    const idx = Number(panelId.value)
    await switchPanel('session', panelId.value === '' ? {} : { id: idx })
    return
  }
  if (panel.value !== 'session') return
  if (panelId.value !== '' && fillSession(Number(panelId.value))) return
  // 新建场次：给一组默认时段，和点「添加场次」一致
  editingIndex.value = -1
  const [start, end] = nextRange(lastEndMinute())
  Object.assign(form, { startTime: start, endTime: end, productIds: [] })
}

onMounted(async () => {
  await load()
  loadProducts()
  restorePanel()
  window.addEventListener('beforeunload', handleBeforeUnload)
  tickTimer = setInterval(() => {
    now.value = new Date()
  }, 30000)
})

onBeforeUnmount(() => {
  if (tickTimer) clearInterval(tickTimer)
  window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>

<template>
  <div class="fs-page">
    <!-- 列表视图：打开场次 / 选品子页面时整体隐藏（不销毁，未保存的场次改动都还在） -->
    <div v-show="!panel" v-loading="loading" class="fs-list">
    <!-- ===== 页头 ===== -->
    <section class="fs-hero">
      <div class="hero-left">
        <div class="hero-badge">
          <el-icon :size="23"><Lightning /></el-icon>
        </div>
        <div class="hero-text">
          <h1 class="hero-title">限时秒杀</h1>
          <p class="hero-desc">按场次排期：每场独立时段、独立商品，用户端按当前时间自动定位正在抢的那场</p>
        </div>
      </div>

      <div class="hero-right">
        <div class="stat-pill" :class="{ 'is-live': liveCount > 0 }">
          <b>{{ liveCount }}</b>
          <span>场进行中</span>
        </div>
        <div class="stat-pill is-plain">
          <b>{{ sale.sessions.length }}</b>
          <span>场次</span>
        </div>
        <div class="stat-pill is-plain">
          <b>{{ totalGoods }}</b>
          <span>件商品</span>
        </div>
        <el-tooltip content="重新拉取服务端配置" placement="bottom">
          <el-button :icon="Refresh" circle @click="load" />
        </el-tooltip>
        <el-button type="primary" :loading="saving" @click="save">保存并同步</el-button>
      </div>
    </section>

    <!-- ===== 今日排期：时间轴 ===== -->
    <section class="fs-card">
      <div class="card-head">
        <div class="card-title">
          <el-icon class="title-icon"><Odometer /></el-icon>
          <span>今日排期</span>
        </div>
        <div class="card-extra">
          <span v-if="liveSessions.length" class="live-hint">
            正在抢：{{ liveSessions.map((s) => `${s.startTime}-${s.endTime}`).join('、') }}
          </span>
          <span v-else class="idle-hint">当前没有进行中的场次</span>
          <el-switch
            v-model="sale.enabled"
            inline-prompt
            active-text="展示"
            inactive-text="隐藏"
            class="enable-switch"
          />
        </div>
      </div>

      <div class="timeline">
        <div class="timeline-track">
          <div
            v-for="(session, index) in sale.sessions"
            :key="`seg-${index}`"
            class="timeline-seg"
            :class="[`is-${stateOf(session)}`]"
            :style="segStyle(session)"
            :title="`第 ${index + 1} 场 ${session.startTime}-${session.endTime} · ${session.productIds.length} 件商品`"
            @click="openEdit(index)"
          />
          <div class="timeline-now" :style="nowStyle">
            <span class="now-dot" />
            <span class="now-label">{{ nowLabel }}</span>
          </div>
        </div>
        <div class="timeline-axis">
          <span>00:00</span>
          <span>06:00</span>
          <span>12:00</span>
          <span>18:00</span>
          <span>24:00</span>
        </div>
      </div>
    </section>

    <!-- ===== 场次列表 ===== -->
    <section class="fs-card">
      <div class="card-head">
        <div class="card-title">
          <el-icon class="title-icon"><List /></el-icon>
          <span>秒杀场次</span>
          <span class="count-badge">{{ sale.sessions.length }}</span>
        </div>
        <div class="card-extra">
          <span v-if="dirty" class="dirty-hint">有未保存的改动</span>
          <el-button type="primary" plain :icon="Plus" @click="openCreate()">添加场次</el-button>
        </div>
      </div>

      <!-- 空态：给三个常用时段，点一下直接进弹窗，不用从零填 -->
      <div v-if="!sale.sessions.length" class="empty-state">
        <div class="empty-icon">
          <el-icon :size="26"><Lightning /></el-icon>
        </div>
        <p class="empty-title">还没有秒杀场次</p>
        <p class="empty-desc">先挑一个常用时段开始，没配商品的场次不会展示给顾客</p>
        <div class="preset-row">
          <el-button
            v-for="preset in PRESETS"
            :key="preset.label"
            round
            @click="openCreate(preset)"
          >
            {{ preset.label }} {{ preset.startTime }}-{{ preset.endTime }}
          </el-button>
        </div>
      </div>

      <el-table
        v-else
        :data="sale.sessions"
        class="session-table"
        size="small"
        border
        stripe
        :row-class-name="sessionRowClass"
      >
        <el-table-column label="场次" width="90" align="center">
          <template #default="{ $index }">
            <span class="row-index">第 {{ $index + 1 }} 场</span>
          </template>
        </el-table-column>
        <el-table-column label="时段" min-width="150">
          <template #default="{ row }">
            <span class="row-range">
              {{ row.startTime }}<i class="range-dash">–</i>{{ row.endTime }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="stateTagType(row)" size="small" effect="light">
              {{ STATE_LABEL[stateOf(row)] }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="商品" min-width="300">
          <template #default="{ row, $index }">
            <div class="row-goods">
              <template v-if="row.productIds.length">
                <div
                  v-for="id in shownGoods(row).ids"
                  :key="`${$index}-${id}`"
                  class="thumb"
                  :title="productLabel(id)"
                >
                  <img v-if="productImage(id)" :src="productImage(id)" :alt="productLabel(id)" />
                  <span v-else class="thumb-fallback">{{ productLabel(id).slice(0, 1) }}</span>
                </div>
                <span v-if="shownGoods(row).rest" class="thumb-more">
                  +{{ shownGoods(row).rest }}
                </span>
                <span class="goods-count">共 {{ row.productIds.length }} 件</span>
              </template>
              <span v-else class="goods-empty">未选商品（该场不会展示）</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="210" align="right" fixed="right">
          <template #default="{ $index }">
            <div class="ops-actions">
              <el-button link type="primary" :icon="Edit" @click="openEdit($index)">编辑</el-button>
              <el-button link :icon="CopyDocument" @click="copySession($index)">复制</el-button>
              <el-button link type="danger" :icon="Delete" @click="removeSession($index)">删除</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <footer class="card-foot">
        <span class="foot-text">
          共 {{ sale.sessions.length }} 场 · 涉及 {{ totalGoods }} 件商品 · 在售商品 {{ products.length }} 件
        </span>
        <el-button type="primary" :loading="saving" @click="save">保存并同步</el-button>
      </footer>
    </section>

    </div>

    <!-- ===== 场次编辑（整页） ===== -->
    <SubPage
      v-if="panel === 'session'"
      :title="editingIndex >= 0 ? '编辑场次' : '添加场次'"
      :subtitle="`${form.startTime} - ${form.endTime} · 已选 ${form.productIds.length} 件商品`"
      @back="closePanel"
    >
      <div class="dialog-presets">
        <span class="presets-label">常用时段</span>
        <el-button
          v-for="preset in PRESETS"
          :key="preset.label"
          size="small"
          round
          @click="form.startTime = preset.startTime; form.endTime = preset.endTime"
        >
          {{ preset.label }} {{ preset.startTime }}-{{ preset.endTime }}
        </el-button>
      </div>

      <el-form label-position="top">
        <div class="time-fields">
          <el-form-item label="开始时间">
            <el-time-picker
              v-model="form.startTime"
              format="HH:mm"
              value-format="HH:mm"
              placeholder="选择开始时间"
            />
          </el-form-item>
          <span class="time-separator">至</span>
          <el-form-item label="结束时间">
            <el-time-picker
              v-model="form.endTime"
              format="HH:mm"
              value-format="HH:mm"
              placeholder="选择结束时间"
            />
          </el-form-item>
          <span v-if="formDuration" class="duration-hint">本场时长 {{ formDuration }}</span>
        </div>

        <!-- 时段问题当场说清楚，不让用户点了「添加」才被打回 -->
        <p v-if="formConflict" class="conflict-hint">{{ formConflict }}</p>

        <el-form-item :label="`秒杀商品（已选 ${form.productIds.length} 件）`">
          <div class="selected-goods">
            <template v-if="form.productIds.length">
              <span
                v-for="id in form.productIds"
                :key="`sel-${id}`"
                class="selected-chip"
              >
                <img
                  v-if="productImage(id)"
                  class="selected-img"
                  :src="productImage(id)"
                  :alt="productLabel(id)"
                />
                <span v-else class="selected-fallback">{{ productLabel(id).slice(0, 1) }}</span>
                <span class="selected-name" :title="productLabel(id)">{{ productLabel(id) }}</span>
                <el-icon class="selected-remove" @click="removeSelectedProduct(id)"><Close /></el-icon>
              </span>
            </template>
            <span v-else class="selected-empty">还没有选择商品，点右下角「添加商品」挑选</span>
          </div>
          <el-button class="add-product-btn" type="primary" plain :icon="Plus" @click="openPicker">
            添加商品
          </el-button>
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="closePanel">取消</el-button>
        <el-button type="primary" :disabled="Boolean(formConflict)" @click="submitSession">
          {{ editingIndex >= 0 ? '保存场次' : '添加' }}
        </el-button>
      </template>
    </SubPage>

    <!-- ===== 选择秒杀商品（整页）：搜索 + 卡片多选 ===== -->
    <SubPage
      v-if="panel === 'picker'"
      title="选择秒杀商品"
      :subtitle="`已选 ${pickSelected.size} 件 · 在售商品共 ${pickTotal} 件`"
      @back="switchPanel('session', editingIndex >= 0 ? { id: editingIndex } : {})"
    >
      <div class="picker-search">
        <el-input
          v-model="pickKeyword"
          placeholder="搜索商品名称，全量在售商品都搜得到"
          :prefix-icon="Search"
          clearable
          @input="onPickKeywordInput"
          @clear="onPickKeywordInput"
        />
        <span class="picker-count">共 {{ pickTotal }} 件在售商品</span>
      </div>

      <el-table
        v-loading="pickLoading"
        :data="pickList"
        class="picker-table"
        height="calc(100vh - 380px)"
        size="small"
        border
        stripe
        @row-click="(row) => togglePick(row.id, !isPickChecked(row.id))"
      >
        <el-table-column width="48" align="center">
          <template #default="{ row }">
            <div @click.stop>
              <el-checkbox
                :model-value="isPickChecked(row.id)"
                @change="(v) => togglePick(row.id, v)"
              />
            </div>
          </template>
        </el-table-column>
        <el-table-column label="商品" min-width="260">
          <template #default="{ row }">
            <div class="product-cell">
              <img
                v-if="row.image"
                class="picker-img"
                :src="resolveImage(row.image)"
                :alt="row.name"
              />
              <span v-else class="picker-img is-empty">{{ String(row.name || '?').slice(0, 1) }}</span>
              <span class="product-name">{{ row.name }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="价格" width="110">
          <template #default="{ row }">¥{{ Number(row.price || 0).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="库存" width="100">
          <template #default="{ row }">{{ row.stock ?? '--' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="90" align="center">
          <template #default="{ row }">
            <el-tag v-if="isPickChecked(row.id)" type="warning" size="small" effect="light">已选</el-tag>
            <span v-else class="picker-unselected">未选</span>
          </template>
        </el-table-column>
        <template #empty>
          <div class="picker-empty">
            <el-icon :size="22"><Search /></el-icon>
            <span>{{ pickKeyword.trim() ? '没有匹配该关键词的在售商品' : '暂无在售商品' }}</span>
          </div>
        </template>
      </el-table>

      <template #footer>
        <span class="picker-picked">已选 {{ pickSelected.size }} 件</span>
        <el-button @click="switchPanel('session', editingIndex >= 0 ? { id: editingIndex } : {})">
          取消
        </el-button>
        <el-button
          :loading="pickLoading"
          :disabled="!pickHasMore"
          @click="loadPickMore"
        >
          {{ pickHasMore ? '加载更多' : '已全部加载' }}
        </el-button>
        <el-button type="primary" :disabled="!pickSelected.size" @click="confirmPicker">
          确定添加（{{ pickSelected.size }} 件）
        </el-button>
      </template>
    </SubPage>
  </div>
</template>

<style scoped>
.fs-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  color: #1f2937;
}

/* 列表视图（原页面内容）：子页面打开时整体 v-show 隐藏，内部仍是原来的纵向节奏 */
.fs-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
}

/* ===== 页头 ===== */
.fs-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 18px;
  padding: 20px 22px;
  border-radius: 16px;
  background:
    radial-gradient(120% 160% at 0% 0%, rgba(251, 146, 60, 0.13), transparent 58%),
    linear-gradient(180deg, #ffffff, #fffaf6);
  border: 1px solid rgba(226, 232, 240, 0.9);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.05);
}

.hero-left {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.hero-badge {
  width: 46px;
  height: 46px;
  flex-shrink: 0;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, #fb923c, #f43f5e);
  box-shadow: 0 10px 22px rgba(244, 63, 94, 0.3);
}

.hero-title {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.hero-desc {
  margin: 4px 0 0;
  font-size: 13px;
  color: #8a94a6;
  line-height: 1.5;
}

.hero-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.stat-pill {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 7px 13px;
  border-radius: 99px;
  background: rgba(251, 146, 60, 0.1);
  border: 1px solid rgba(251, 146, 60, 0.18);
}

.stat-pill b {
  font-size: 16px;
  font-weight: 800;
  color: #ea580c;
  font-variant-numeric: tabular-nums;
}

.stat-pill span {
  font-size: 12px;
  color: #8a94a6;
}

.stat-pill.is-plain {
  background: #fff;
  border-color: rgba(226, 232, 240, 0.9);
}

.stat-pill.is-plain b {
  color: #1f2937;
}

.stat-pill.is-live {
  background: rgba(244, 63, 94, 0.1);
  border-color: rgba(244, 63, 94, 0.22);
}

.stat-pill.is-live b {
  color: #e11d48;
}

/* ===== 卡片 ===== */
.fs-card {
  padding: 18px 20px;
  border-radius: 16px;
  background: #fff;
  border: 1px solid rgba(226, 232, 240, 0.9);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.04);
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.card-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 600;
}

.title-icon {
  color: #f97316;
}

.count-badge {
  padding: 1px 8px;
  border-radius: 99px;
  background: rgba(249, 115, 22, 0.1);
  color: #ea580c;
  font-size: 12px;
  font-weight: 700;
}

.card-extra {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.live-hint {
  padding: 4px 10px;
  border-radius: 99px;
  background: rgba(244, 63, 94, 0.1);
  color: #e11d48;
  font-size: 12px;
  font-weight: 600;
}

.idle-hint {
  font-size: 12px;
  color: #a2acbb;
}

.dirty-hint {
  font-size: 12px;
  color: #d97706;
  font-weight: 600;
}

.dirty-hint::before {
  content: '●';
  margin-right: 4px;
  font-size: 10px;
}

/* ===== 时间轴 ===== */
.timeline {
  padding-top: 2px;
}

.timeline-track {
  position: relative;
  height: 38px;
  border-radius: 12px;
  background:
    repeating-linear-gradient(
      to right,
      #f4f7fb 0,
      #f4f7fb calc(4.1667% - 1px),
      #e8eef6 calc(4.1667% - 1px),
      #e8eef6 4.1667%
    );
  box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.04);
  overflow: hidden;
}

.timeline-seg {
  position: absolute;
  top: 7px;
  bottom: 7px;
  border-radius: 8px;
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease, filter 0.18s ease;
}

.timeline-seg:hover {
  transform: translateY(-1px);
  filter: brightness(1.04);
  box-shadow: 0 6px 14px rgba(15, 23, 42, 0.16);
}

.timeline-seg.is-live {
  background: linear-gradient(180deg, #fb7185, #e11d48);
}

.timeline-seg.is-soon {
  background: linear-gradient(180deg, #fbbf24, #f59e0b);
}

.timeline-seg.is-done {
  background: linear-gradient(180deg, #cbd5e1, #94a3b8);
}

.timeline-now {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 0;
  border-left: 2px dashed #e11d48;
  pointer-events: none;
}

.now-dot {
  position: absolute;
  top: -2px;
  left: -4px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #e11d48;
  box-shadow: 0 0 0 3px rgba(225, 29, 72, 0.16);
}

.now-label {
  position: absolute;
  top: 2px;
  left: 4px;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(225, 29, 72, 0.9);
  color: #fff;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.timeline-axis {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  color: #a2acbb;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

/* ===== 场次列表（表格） ===== */
.session-table {
  width: 100%;
}

.session-table :deep(.el-table__cell) {
  vertical-align: middle;
}

.session-table :deep(.el-table__header th),
.picker-table :deep(.el-table__header th) {
  background: #f8fafc;
  color: #43566a;
  font-weight: 600;
}

.session-table :deep(.row-live) {
  background: linear-gradient(90deg, #fff5f7, #ffffff);
}

.session-table :deep(.row-live .row-range) {
  color: #e11d48;
}

.session-table :deep(.row-done .row-range) {
  color: #94a3b8;
}

.row-index {
  padding: 2px 8px;
  border-radius: 6px;
  background: #f1f5f9;
  color: #64748b;
  font-size: 12px;
  font-weight: 600;
}

.session-table :deep(.row-live .row-index) {
  background: rgba(244, 63, 94, 0.12);
  color: #e11d48;
}

.row-range {
  font-size: 15px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
}

.range-dash {
  margin: 0 2px;
  color: #b6c0cd;
  font-style: normal;
  font-weight: 400;
}



.row-goods {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

.thumb {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  overflow: hidden;
  border: 1px solid #eef2f7;
  background: #f8fafc;
  flex-shrink: 0;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}

.thumb:hover {
  transform: scale(1.06);
  box-shadow: 0 6px 14px rgba(15, 23, 42, 0.12);
}

.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.thumb-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: #94a3b8;
  font-size: 13px;
  font-weight: 700;
}

.thumb-more {
  padding: 0 6px;
  height: 24px;
  line-height: 24px;
  border-radius: 7px;
  background: #f1f5f9;
  color: #64748b;
  font-size: 12px;
  font-weight: 600;
}

.goods-count {
  margin-left: 4px;
  color: #94a3b8;
  font-size: 12px;
}

.goods-empty {
  color: #c2cbd6;
  font-size: 13px;
}

/* ===== 空态 ===== */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 34px 16px 28px;
  border-radius: 14px;
  background: linear-gradient(180deg, #fffdfb, #fff);
  border: 1px dashed #e6ecf3;
}

.empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  border-radius: 50%;
  color: #f97316;
  background: rgba(251, 146, 60, 0.12);
  margin-bottom: 4px;
}

.empty-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.empty-desc {
  margin: 0;
  color: #94a3b8;
  font-size: 13px;
}

.preset-row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
  margin-top: 10px;
}

/* 操作列：多个按钮固定在一行，不因列宽被挤到下一行 */
.ops-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  white-space: nowrap;
}

.ops-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

/* ===== 卡片底部 ===== */
.card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px dashed #eef2f7;
}

.foot-text {
  color: #94a3b8;
  font-size: 12px;
}

/* ===== 弹窗 ===== */
.dialog-presets {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 14px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #f8fafc;
}

.presets-label {
  color: #94a3b8;
  font-size: 12px;
}

.time-fields {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.time-fields :deep(.el-date-editor) {
  width: 168px;
}

.time-separator {
  padding-top: 22px;
  color: #94a3b8;
}

.duration-hint {
  margin-top: 22px;
  padding: 3px 9px;
  border-radius: 99px;
  background: rgba(37, 99, 235, 0.08);
  color: #2563eb;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.conflict-hint {
  margin: -4px 0 10px;
  padding: 7px 11px;
  border-radius: 8px;
  background: rgba(244, 63, 94, 0.08);
  color: #e11d48;
  font-size: 12px;
}

/* ===== 已选商品 ===== */
.selected-goods {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid #eef2f7;
  background: #f8fafc;
  width: 100%;
  min-height: 60px;
  align-content: flex-start;
}

.selected-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 220px;
  padding: 4px 6px 4px 4px;
  border-radius: 8px;
  background: #fff;
  border: 1px solid #e6ecf3;
}

.selected-chip:hover {
  border-color: rgba(251, 146, 60, 0.5);
}

.selected-img {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  object-fit: cover;
  flex-shrink: 0;
}

.selected-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background: #f1f5f9;
  color: #94a3b8;
  font-size: 12px;
  font-weight: 700;
  flex-shrink: 0;
}

.selected-name {
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  color: #334155;
}

.selected-remove {
  flex-shrink: 0;
  color: #b6c0cd;
  cursor: pointer;
  border-radius: 4px;
  padding: 2px;
  transition: color 0.15s ease, background 0.15s ease;
}

.selected-remove:hover {
  color: #e11d48;
  background: rgba(244, 63, 94, 0.08);
}

.selected-empty {
  align-self: center;
  color: #a2acbb;
  font-size: 13px;
}

.add-product-btn {
  margin-top: 10px;
}

/* ===== 商品选择弹窗 ===== */
.picker-search {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.picker-search .el-input {
  flex: 1;
}

.picker-count {
  flex-shrink: 0;
  color: #94a3b8;
  font-size: 12px;
  white-space: nowrap;
}

.picker-table {
  width: 100%;
  min-height: 300px;
}

.picker-table :deep(.el-table__cell) {
  vertical-align: middle;
}

.picker-table :deep(.el-table__row) {
  cursor: pointer;
}

.product-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.product-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
  color: #1f2937;
}

.picker-unselected {
  color: #b6c0cd;
  font-size: 12px;
}

.picker-img {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
  background: #f1f5f9;
}

.picker-img.is-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #94a3b8;
  font-size: 15px;
  font-weight: 700;
}

.picker-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 36px 16px;
  color: #b6c0cd;
  font-size: 13px;
}

.picker-picked {
  margin-right: auto;
  color: #64748b;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

/* ===== 小屏 ===== */

@media (max-width: 640px) {
  .fs-hero {
    align-items: flex-start;
  }

  .fs-card {
    padding: 16px 14px;
  }

  .card-head {
    align-items: flex-start;
  }

  .card-foot {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>

