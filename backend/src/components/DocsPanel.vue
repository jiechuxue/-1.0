<script lang="js" setup>
/**
 * 文档面板：顶部搜索 + 内容区（一次只渲染一个分组）。
 *
 * 被两个页面复用（内容不同、结构相同）：
 *   - views/docs/index.vue  字段说明 ← config/fieldDocs.js
 *   - views/logs/index.vue  系统日志 ← config/logDocs.js
 *
 * 分组导航不在这里：它已经上行到侧边栏的三级菜单
 * （系统文档 → 字段说明 / 系统日志 → 各分组），由路由 ?group= 决定当前展示哪一组。
 * 所以这个组件只认 activeKey 这个 prop，不再自己维护「展开了哪一组」。
 *
 * 搜索是唯一的例外：一旦输入关键词就跨分组铺开所有命中结果 ——
 * 否则搜到的东西不在当前分组里，用户会以为「什么都没搜到」。
 */
import { ref, computed, watch, onMounted } from 'vue'
import {
  InfoFilled,
  Search,
  DocumentCopy,
  CircleClose,
  Document,
  Plus,
  Delete
} from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getLogNotes, createLogNote, deleteLogNote } from '@/api/logNote'
import SubPage from '@/components/SubPage.vue'
import { useSubPage } from '@/composables/useSubPage'

// 添加说明走整页（?panel=addNote&id=<分组key>），与全站「弹窗改页面」一致
const { panel, panelId, openPanel, closePanel } = useSubPage()

const props = defineProps({
  /** 分组内容源（结构见 config/fieldDocs.js、config/logDocs.js） */
  groups: { type: Array, required: true },
  /** 默认分组 key（直接进页面、网址没带 ?group= 时用） */
  defaultKey: { type: String, default: '' },
  /**
   * 当前分组 key —— 由侧边栏三级菜单通过路由 ?group= 传进来。
   * 页面内的分组导航已经移到侧边栏，这里不再自己维护「展开了哪一组」。
   */
  activeKey: { type: String, default: '' },
  /** 搜索框占位文案 */
  searchPlaceholder: { type: String, default: '搜索内容' },
  /** 第二列表头（字段页是「来源」，可按需改） */
  sourceLabel: { type: String, default: '来源' },
  /**
   * 是否启用「新增 / 删除说明」能力，默认关。
   * 传了才启用：分组上标了 `addable: true` 的组会多出「添加说明」按钮，
   * 新增条目通过 /log-notes 接口落在后端数据库（log_notes 表），
   * 与 config 里的预置内容合并展示。
   */
  notesApi: { type: Boolean, default: false }
})

const keyword = ref('')

// ===== 用户新增的说明条目（存后端 log_notes 表） =====
// config 里的内容是「预置」的，运行时改不了源码；页面上新增的条目走接口落库，
// 与预置内容合并展示。只有传了 notesApi 的页面才启用这套逻辑。
const customRows = ref({}) // { [groupKey]: row[] }
const notesLoading = ref(false)
const noteSubmitting = ref(false)

// 早期版本把新增的说明存在本机 localStorage 里，这里做一次性迁移
const LEGACY_NOTES_KEY = 'adminLogNotes'

function readLegacyNotes() {
  try {
    const raw = JSON.parse(localStorage.getItem(LEGACY_NOTES_KEY) || 'null')
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    // 存坏了就当没有，别让整页崩掉
    return {}
  }
}

// 写回本机副本（空了就整个删掉）
function writeLegacyNotes(map) {
  const keys = Object.keys(map).filter((k) => (map[k] || []).length)
  if (!keys.length) {
    localStorage.removeItem(LEGACY_NOTES_KEY)
    return
  }
  localStorage.setItem(
    LEGACY_NOTES_KEY,
    JSON.stringify(Object.fromEntries(keys.map((k) => [k, map[k]])))
  )
}

/**
 * 把早期存在本机的条目补录进数据库。
 *
 * 每条迁成功后立刻从本机副本里删掉，而不是「整批成功才清空」：
 * 中途失败（比如后端没起）既不丢数据，下次进页面也不会因为整体重迁而造出重复行。
 */
async function migrateLegacyNotes() {
  const legacy = readLegacyNotes()
  const map = { ...legacy }
  let moved = 0

  for (const [key, rows] of Object.entries(legacy)) {
    if (!Array.isArray(rows)) {
      delete map[key]
      writeLegacyNotes(map)
      continue
    }
    for (const row of rows.slice()) {
      const name = String(row?.name || '').trim()
      const desc = String(row?.desc || '').trim()
      // 缺标题/内容的脏条目直接丢弃 —— 迁过去也不合法（后端 DTO 会拒）
      if (!name || !desc) {
        map[key] = (map[key] || []).filter((r) => r !== row)
        writeLegacyNotes(map)
        continue
      }
      try {
        await createLogNote({ groupKey: key, name, desc })
      } catch {
        // 失败的这批留在本机，下次进页面继续迁
        writeLegacyNotes(map)
        return moved
      }
      map[key] = (map[key] || []).filter((r) => r !== row)
      writeLegacyNotes(map)
      moved += 1
    }
  }
  return moved
}

// 拉取后端已保存的条目，按 groupKey 分桶；行的字段结构与 config 预置行保持一致，
// 这样两边可以直接拼进同一张表格渲染。
async function loadCustomRows() {
  if (!props.notesApi) return
  notesLoading.value = true
  try {
    // 先补录本机遗留的条目（老版本用 localStorage 存），再统一按库里的结果渲染
    const moved = await migrateLegacyNotes()
    if (moved) ElMessage.success(`已把本机遗留的 ${moved} 条说明迁移到服务端`)

    const list = await getLogNotes()
    const grouped = {}
    for (const item of list || []) {
      const key = item.groupKey || 'notes'
      if (!grouped[key]) grouped[key] = []
      grouped[key].push({
        id: item.id,
        name: item.name,
        desc: item.desc,
        source: item.source || '—',
        // 来自数据库的行才可删；config 里的预置行没有这个标记
        custom: true
      })
    }
    customRows.value = grouped
  } catch {
    // 请求拦截器已经弹过错误提示，这里让预置内容照常可读即可
  } finally {
    notesLoading.value = false
  }
}

onMounted(async () => {
  await loadCustomRows()
  // 刷页复原「添加说明」整页（restoreAddPanel 定义在下方，函数声明提升可直接调用）
  await restoreAddPanel()
})

// 把接口来的条目并到对应分组（放在预置内容后面）
const mergedGroups = computed(() =>
  props.groups.map((group) => {
    const extra = props.notesApi ? customRows.value[group.key] || [] : []
    if (!extra.length) return group
    return { ...group, columns: [...(group.columns || []), ...extra] }
  })
)

// 当前分组是否可添加（页面开关 + 配置里标了 addable）
const canAdd = (group) => Boolean(props.notesApi && group.addable)

// 删掉一条页面新增的说明（config 里的预置内容删不掉）
const removeRow = async (group, row) => {
  try {
    await ElMessageBox.confirm(`确定删除「${row.name}」这条说明吗？`, '删除确认', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return // 点了取消
  }
  noteSubmitting.value = true
  try {
    await deleteLogNote(row.id)
    const list = (customRows.value[group.key] || []).filter((r) => r.id !== row.id)
    customRows.value = { ...customRows.value, [group.key]: list }
    ElMessage.success('已删除')
  } catch {
    // 拦截器已提示失败原因（比如这条已被别人删掉，返回 1004）。
    // 顺手重拉一次，保证页面和库里的真实状态一致。
    loadCustomRows()
  } finally {
    noteSubmitting.value = false
  }
}

// ===== 新增说明（整页） =====
const addForm = ref({ name: '', desc: '' })
const addTargetKey = ref('')
const addFormRef = ref(null)

// 整页标题用：当前要往哪一组里加
const addTargetGroup = computed(
  () => mergedGroups.value.find((g) => g.key === addTargetKey.value) || null
)

const addRules = {
  name: [
    { required: true, message: '请填写标题', trigger: 'blur' },
    { max: 40, message: '标题不超过 40 个字', trigger: 'blur' }
  ],
  desc: [{ required: true, message: '请填写说明内容', trigger: 'blur' }]
}

const openAddDialog = async (group) => {
  addTargetKey.value = group.key
  addForm.value = { name: '', desc: '' }
  await openPanel('addNote', { id: group.key })
  addFormRef.value?.clearValidate()
}

// 刷页 / 从外部链接进来时把整页复原（分组来自静态配置，只要把 key 放回去即可）
const restoreAddPanel = async () => {
  if (panel.value !== 'addNote') return
  const key = panelId.value
  // 分组不存在、或这组本来就不支持新增（字段说明页），直接退回列表，别留个点不动的表单
  const target = props.groups.find((g) => g.key === key)
  if (!target || !canAdd(target)) {
    await closePanel()
    return
  }
  addTargetKey.value = key
  addForm.value = { name: '', desc: '' }
}

const confirmAdd = async () => {
  if (!addFormRef.value) return
  try {
    await addFormRef.value.validate()
  } catch {
    return // 校验没过，Element 会自己提示
  }
  const key = addTargetKey.value
  noteSubmitting.value = true
  try {
    // 以后端返回的行为准（带 id）—— 自己造行的话拿不到 id，之后删不掉
    const saved = await createLogNote({
      groupKey: key,
      name: addForm.value.name.trim(),
      desc: addForm.value.desc.trim()
    })
    const row = {
      id: saved?.id,
      name: saved?.name ?? addForm.value.name.trim(),
      desc: saved?.desc ?? addForm.value.desc.trim(),
      source: saved?.source || '—',
      // 标记来源，模板里据此显示删除按钮
      custom: true
    }
    customRows.value = { ...customRows.value, [key]: [...(customRows.value[key] || []), row] }
    await closePanel()
    ElMessage.success('已添加')
  } catch {
    // 请求拦截器负责提示失败原因；页面保持打开，用户不用重填
  } finally {
    noteSubmitting.value = false
  }
}

// 命中搜索的行：给出字段名/来源/说明任一匹配
const matchRows = (group) => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return null
  const all = [...(group.columns || []), ...(group.extra?.columns || [])]
  return all.filter((row) =>
    [row.name, row.source, row.desc, row.code, row.meaning, row.type]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(kw))
  )
}

// 排查手册类的内容不在 columns 里，搜索时按「现象/原因/步骤」文本再兜一层
const matchTroubleshoot = (group) => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return null
  if (!group.troubleshoot) return null
  return group.troubleshoot.filter((item) =>
    [item.symptom, item.cause, ...(item.steps || [])]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(kw))
  )
}

// 组的「补充文字」：分组简介 + rules/notes 段落。
// 这些文字不在 columns 里，但页面上真实可见，
// 不纳入搜索会出现「明明页面上有这个词、却搜不到」的假空结果。
const groupTexts = (group) => [
  group.title,
  group.desc,
  ...(group.rules || []),
  ...(group.extra?.rules || [])
]

const matchTexts = (group) => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return null
  return groupTexts(group).filter((t) => String(t || '').toLowerCase().includes(kw))
}

// 该组在当前搜索下是否命中（字段 / 排查卡 / 补充文字 任一命中即可）
const groupHits = (group) => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return null
  return (
    (matchRows(group) || []).length +
    (matchTroubleshoot(group) || []).length +
    (matchTexts(group) || []).length
  )
}

// 带搜索时：只显示有命中的分组
const visibleGroups = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return mergedGroups.value
  return mergedGroups.value.filter((g) => groupHits(g) > 0)
})

const visibleRows = (group) => matchRows(group) || group.columns || []
// 搜索时只显示真正命中的排查卡；没搜索就全给。
// 不能写成 `matchTroubleshoot(group) || group.troubleshoot`，
// 否则「字段/文字命中但排查卡没命中」时会把 6 张卡全倒出来。
const visibleTroubleshoot = (group) => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return group.troubleshoot || []
  return matchTroubleshoot(group) || []
}

// 搜索时只留下命中的补充文字；没搜索就全给
const visibleRules = (group) => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return group.rules || []
  return matchTexts(group) || []
}

// 当前展示的分组：由侧边栏三级菜单（路由 ?group=）决定。
// key 无效时兜底回第一组 —— 用户手改网址或分组被重命名后不至于看到一片空白。
const currentKey = computed(() => {
  const wanted = props.activeKey || props.defaultKey
  if (mergedGroups.value.some((g) => g.key === wanted)) return wanted
  return mergedGroups.value[0]?.key || ''
})

// 页面实际渲染哪些分组：
// 平时只渲染当前分组（分组导航已经在侧边栏了）；一旦搜索，就铺开所有命中分组 ——
// 否则「搜到了但不在当前组」等于没搜到，用户还得挨个去点菜单。
const displayedGroups = computed(() => {
  if (keyword.value.trim()) return visibleGroups.value
  return mergedGroups.value.filter((g) => g.key === currentKey.value)
})

// 切换到别的分组时清空搜索词，免得上一次的过滤条件把新分组也滤没了。
// ⚠ 别写成 `() => [a, b]`：getter 每次返回新数组，Object.is 判定恒不相等，
//   回调会在每次渲染时触发，搜索框会被反复清空、根本没法输。
watch([() => props.activeKey, () => props.defaultKey], () => {
  keyword.value = ''
})

const totalHitCount = computed(() =>
  visibleGroups.value.reduce((sum, g) => sum + groupHits(g), 0)
)

// 分组内的条目数（字段说明看字段，日志页可能只有排查条目）
const groupSize = (group) =>
  (group.columns?.length || 0) +
  (group.extra?.columns?.length || 0) +
  (group.troubleshoot?.length || 0)

// 空分组（只有标题说明、没有任何正文块）→ 渲染一块占位提示，
// 否则页面上只剩一个光秃秃的标题，看起来像加载失败。
const isGroupEmpty = (group) =>
  !visibleRows(group).length &&
  !visibleTroubleshoot(group).length &&
  !visibleRules(group).length &&
  !group.flow?.length &&
  !(group.extra?.columns?.length)

// 复制字段名（mono 小按钮），方便联调时贴到代码里
const copyText = async (text) => {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(`已复制：${text}`)
  } catch (e) {
    ElMessage.warning('当前环境不支持自动复制，请手动选中')
  }
}

// 错误码等级 → tag 颜色
const codeTagType = (level) => {
  if (level === 'ok') return 'success'
  if (level === 'warn') return 'warning'
  if (level === 'danger') return 'danger'
  return 'info'
}

// 整份文档的条目总数，展示在面板标题右侧
const totalCount = computed(() =>
  mergedGroups.value.reduce((sum, g) => sum + groupSize(g), 0)
)

// 文本里允许用 **粗体** 与 `代码` 两种轻量标记，这里转成 HTML。
// ⚠ 内容现在既有 config 预置文本、也有用户在「添加说明」里输入的文字，
//   所以 `&<>` 三个字符必须**先转义再注入**（顺序不能反），
//   否则用户输入 <img onerror=...> 会直接执行。
const renderRule = (text) =>
  String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
</script>

<template>
  <div class="docs-panel-wrap">
    <!-- 顶部：搜索 + 统计（整页打开时整体隐藏，搜索词保留） -->
    <div v-show="!panel" class="search-bar">
      <el-form :inline="true" class="search-form">
        <el-form-item label="内容搜索">
          <el-input
            v-model="keyword"
            :placeholder="searchPlaceholder"
            clearable
            :prefix-icon="Search"
            style="width: 380px"
          />
        </el-form-item>
        <el-form-item>
          <div class="total-chip">
            共 <b>{{ totalCount }}</b> 条，分 <b>{{ groups.length }}</b> 组
          </div>
        </el-form-item>
      </el-form>
      <p v-if="keyword.trim()" class="search-hint">
        命中 <b>{{ totalHitCount }}</b> 条，涉及 {{ visibleGroups.length }} 个分组
      </p>
    </div>

    <!-- 内容区：分组导航在侧边栏（系统文档 → 字段说明 / 系统日志 → 各分组） -->
    <div v-show="!panel" class="docs-panel">
      <section class="docs-content">
        <el-empty
          v-if="keyword.trim() && !visibleGroups.length"
          description="没有匹配的内容，换个关键词试试"
        />

        <template v-else>
          <article v-for="group in displayedGroups" :key="group.key" class="docs-section">
            <!-- 分区标题 -->
            <header class="section-head">
              <span class="section-bar"></span>
              <div class="section-titles">
                <h3>{{ group.title }}</h3>
                <p>{{ group.desc }}</p>
              </div>
              <span v-if="groupSize(group)" class="section-count">{{ groupSize(group) }} 条</span>
              <span v-if="notesLoading" class="notes-loading">同步中…</span>
              <el-button
                v-if="canAdd(group)"
                type="primary"
                size="small"
                :icon="Plus"
                :loading="noteSubmitting"
                @click="openAddDialog(group)"
              >
                添加说明
              </el-button>
            </header>

            <!-- 字段表（有 columns 才渲染） -->
            <div v-if="visibleRows(group).length" class="field-table">
              <div class="field-row field-row--head">
                <span class="col-name">字段 / 列名</span>
                <span class="col-source">{{ sourceLabel }}</span>
                <span class="col-desc">说明</span>
              </div>
              <div v-for="row in visibleRows(group)" :key="row.id ?? row.name" class="field-row">
                <span class="col-name">
                  <span class="field-name">{{ row.name }}</span>
                  <span v-if="row.required" class="req-dot" title="必填"></span>
                </span>
                <span class="col-source">
                  <button
                    v-if="row.source && row.source !== '—'"
                    type="button"
                    class="source-btn"
                    :title="`点击复制 ${row.source}`"
                    @click="copyText(row.source)"
                  >
                    <span class="mono-text">{{ row.source }}</span>
                    <el-icon :size="11"><DocumentCopy /></el-icon>
                  </button>
                  <span v-else class="muted-text">—</span>
                  <em v-if="row.type" class="type-tag">{{ row.type }}</em>
                </span>
                <span class="col-desc">
                  <span class="desc-text" v-html="renderRule(row.desc)"></span>
                  <span v-if="row.values" class="value-tags">
                    <el-tag
                      v-for="v in row.values"
                      :key="v"
                      :type="codeTagType(row.level)"
                      effect="plain"
                      size="small"
                      class="value-tag"
                    >{{ v }}</el-tag>
                  </span>
                  <!-- 日志样例：等宽字体逐行展示，模拟终端输出 -->
                  <span v-if="row.sample" class="sample-block">
                    <code v-for="(line, i) in row.sample" :key="i">{{ line }}</code>
                  </span>
                  <!-- 本机新增的条目可以删；config 里的预置内容不给删 -->
                  <button
                    v-if="row.custom"
                    type="button"
                    class="row-del"
                    title="删除这条说明"
                    @click="removeRow(group, row)"
                  >
                    <el-icon :size="13"><Delete /></el-icon>
                    删除
                  </button>
                </span>
              </div>
            </div>

            <!-- 附加字段块（如微信相关字段） -->
            <template v-if="group.extra && !keyword.trim()">
              <div class="section-sub-title">{{ group.extra.title }}</div>
              <div class="field-table">
                <div class="field-row field-row--head">
                  <span class="col-name">字段 / 列名</span>
                  <span class="col-source">接口字段</span>
                  <span class="col-desc">说明</span>
                </div>
                <div v-for="row in group.extra.columns" :key="row.name" class="field-row">
                  <span class="col-name">
                    <span class="field-name">{{ row.name }}</span>
                    <span v-if="row.required" class="req-dot" title="必填"></span>
                  </span>
                  <span class="col-source">
                    <button
                      v-if="row.source && row.source !== '—'"
                      type="button"
                      class="source-btn"
                      :title="`点击复制 ${row.source}`"
                      @click="copyText(row.source)"
                    >
                      <span class="mono-text">{{ row.source }}</span>
                      <el-icon :size="11"><DocumentCopy /></el-icon>
                    </button>
                    <span v-else class="muted-text">—</span>
                    <em v-if="row.type" class="type-tag">{{ row.type }}</em>
                  </span>
                  <span class="col-desc">
                    <span class="desc-text" v-html="renderRule(row.desc)"></span>
                    <span v-if="row.values" class="value-tags">
                      <el-tag
                        v-for="v in row.values"
                        :key="v"
                        type="info"
                        effect="plain"
                        size="small"
                        class="value-tag"
                      >{{ v }}</el-tag>
                    </span>
                  </span>
                </div>
              </div>
            </template>

            <!-- 状态流转（订单组） -->
            <template v-if="group.flow">
              <div class="section-sub-title">状态流转</div>
              <ul class="flow-list">
                <li v-for="item in group.flow" :key="item.from" class="flow-item">
                  <span class="flow-from">{{ item.from }}</span>
                  <span class="flow-arrow">→</span>
                  <span v-if="item.to.length" class="flow-to">
                    <span v-for="t in item.to" :key="t" class="flow-to-tag">{{ t }}</span>
                  </span>
                  <span v-else class="flow-end">
                    <el-icon :size="13"><CircleClose /></el-icon>
                    终态
                  </span>
                  <span class="flow-note">{{ item.note }}</span>
                </li>
              </ul>
            </template>

            <!-- 排查手册（系统日志专用） -->
            <template v-if="visibleTroubleshoot(group).length">
              <div class="trouble-list">
                <div
                  v-for="(item, idx) in visibleTroubleshoot(group)"
                  :key="idx"
                  class="trouble-card"
                >
                  <div class="trouble-head">
                    <span class="trouble-index">{{ idx + 1 }}</span>
                    <span class="trouble-symptom">{{ item.symptom }}</span>
                  </div>
                  <p class="trouble-cause">
                    <span class="cause-label">原因</span><span v-html="renderRule(item.cause)"></span>
                  </p>
                  <ol class="trouble-steps">
                    <li v-for="(step, i) in item.steps" :key="i" v-html="renderRule(step)"></li>
                  </ol>
                </div>
              </div>
            </template>

            <!-- 补充规则 -->
            <template v-if="visibleRules(group).length">
              <div class="rules-block">
                <div class="rules-head">
                  <el-icon :size="14"><InfoFilled /></el-icon>
                  <span>需要注意</span>
                </div>
                <ul>
                  <li
                    v-for="(rule, i) in visibleRules(group)"
                    :key="i"
                    v-html="renderRule(rule)"
                  ></li>
                </ul>
              </div>
            </template>
            <!-- 空分组的占位提示 -->
            <template v-if="isGroupEmpty(group)">
              <div class="group-blank">
                <el-icon :size="30"><Document /></el-icon>
                <p class="group-blank-title">这一页还是空的</p>
                <p class="group-blank-desc">
                  在 <code>src/config/logDocs.js</code> 的该分组里补上
                  <code>columns</code> 或 <code>troubleshoot</code> 即可。
                </p>
              </div>
            </template>
          </article>
        </template>
      </section>
    </div>

    <!-- 添加说明（整页） -->
    <SubPage
      v-if="panel === 'addNote'"
      title="添加日志说明"
      :subtitle="
        addTargetGroup
          ? `新增的说明会挂在「${addTargetGroup.title}」分组下，所有管理员都能看到`
          : '新增的说明会保存到服务端数据库，所有管理员都能看到'
      "
      @back="closePanel"
    >
      <el-form
        ref="addFormRef"
        :model="addForm"
        :rules="addRules"
        label-width="72px"
        class="add-note-form"
        @submit.prevent
      >
        <el-form-item label="标题" prop="name">
          <el-input
            v-model="addForm.name"
            placeholder="如：本地调试时怎么临时提高日志级别"
            maxlength="40"
            show-word-limit
            clearable
          />
        </el-form-item>
        <el-form-item label="说明" prop="desc">
          <el-input
            v-model="addForm.desc"
            type="textarea"
            :rows="6"
            placeholder="写清楚这条说明的内容；用 ** 包住可加粗，用反引号包住会显示为代码"
          />
        </el-form-item>
        <p class="add-note-tip">
          新增的说明会保存到<strong>服务端数据库</strong>（<code>log_notes</code> 表），
          所有管理员都能看到，换设备或清缓存都不会丢。
        </p>
      </el-form>
      <template #footer>
        <el-button @click="closePanel">取消</el-button>
        <el-button type="primary" :loading="noteSubmitting" @click="confirmAdd">添加</el-button>
      </template>
    </SubPage>
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供 */
.docs-panel-wrap {
  box-sizing: border-box;
}

/* ===== 搜索栏 ===== */
.search-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 14px;
  padding: 14px 18px;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.search-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin: 0;
}

.search-form :deep(.el-form-item) {
  margin-bottom: 0;
  margin-right: 14px;
}

.search-hint {
  width: 100%;
  margin: 0;
  color: #909399;
  font-size: var(--app-fs-xs);
}

.search-hint b {
  color: #2563eb;
}

/* ===== 文档主体 =====
   分组导航已经挪到侧边栏的三级菜单，页面里只剩一块内容区，
   所以这里不再是「左菜单 + 右内容」的双列栅格。 */
.docs-panel {
  display: block;
}

/* ---- 内容区 ---- */
.docs-content {
  min-width: 0;
}

.docs-section {
  min-width: 0;
  padding: 20px 22px 24px;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.section-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding-bottom: 14px;
  margin-bottom: 16px;
  border-bottom: 1px solid #f0f2f5;
}

.section-bar {
  flex-shrink: 0;
  width: 3px;
  height: 18px;
  margin-top: 3px;
  border-radius: 2px;
  background: linear-gradient(180deg, #4facfe, #2f80ed);
}

.section-titles {
  flex: 1;
  min-width: 0;
}

.section-titles h3 {
  margin: 0 0 4px;
  color: #303133;
  font-size: var(--app-fs-lg);
  font-weight: 600;
}

.section-titles p {
  margin: 0;
  color: #909399;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.section-count {
  flex-shrink: 0;
  /* 标题区是 flex-start 对齐，徽标单独往下压一点，跟标题基线对齐 */
  margin-top: 2px;
  padding: 2px 9px;
  border-radius: 10px;
  background: #f0f2f5;
  color: #909399;
  font-size: var(--app-fs-xxs);
  font-variant-numeric: tabular-nums;
}

/* 「添加说明」按钮：跟标题行对齐 */
.section-head .el-button {
  flex-shrink: 0;
  margin-top: -2px;
}

/* ===== 字段表 ===== */
.field-table {
  min-width: 0;
}

.field-row {
  display: grid;
  grid-template-columns: 190px 190px 1fr;
  gap: 14px;
  padding: 11px 12px;
  border-radius: 8px;
}

.field-row--head {
  padding-top: 4px;
  padding-bottom: 8px;
  color: #909399;
  font-size: var(--app-fs-xs);
  font-weight: 500;
}

.field-row:not(.field-row--head) {
  border-top: 1px solid #f5f7fa;
}

.field-row:not(.field-row--head):hover {
  background: #fafbfc;
}

.col-name {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.field-name {
  color: #303133;
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: var(--app-fs-sm);
  word-break: break-all;
}

.req-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #f56c6c;
}

.col-source {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.source-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 2px 7px;
  border: 1px solid #e4e7ed;
  border-radius: 6px;
  background: #fafbfc;
  color: #606266;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s;
}

.source-btn:hover {
  border-color: #a8c4f5;
  color: #2563eb;
}

.mono-text {
  overflow: hidden;
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: var(--app-fs-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.type-tag {
  padding: 1px 6px;
  border-radius: 4px;
  background: #f0f2f5;
  color: #909399;
  font-size: var(--app-fs-xxs);
  font-style: normal;
}

.muted-text {
  color: #c0c4cc;
}

.col-desc {
  min-width: 0;
}

.desc-text {
  color: #606266;
  line-height: 1.7;
  word-break: break-word;
}

/* desc 里允许 **粗体** 与 `代码`，v-html 注入后要带上样式 */
.desc-text :deep(strong) {
  color: #303133;
  font-weight: 600;
}

.desc-text :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: #f0f2f5;
  color: #2563eb;
  font-family: 'JetBrains Mono', Consolas, Monaco, monospace;
  font-size: 12px;
}

.value-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 7px;
}

.value-tag {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
}

/* ===== 本机新增条目的删除按钮 ===== */
.row-del {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-top: 8px;
  padding: 2px 9px;
  border: 1px solid #fbc4c4;
  border-radius: 6px;
  background: #fff5f5;
  color: #f56c6c;
  font-size: var(--app-fs-xxs);
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.row-del:hover {
  border-color: #f56c6c;
  background: #ffecec;
}

/* 整页表单：宽屏下别让输入框拉满整行 */
.add-note-form {
  max-width: 720px;
}

.add-note-tip {
  margin: 0;
  color: #909399;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.add-note-tip strong {
  color: #606266;
  font-weight: 600;
}

.add-note-tip code {
  padding: 1px 5px;
  border-radius: 4px;
  background: #f0f2f5;
  color: #2563eb;
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: 0.94em;
}

/* 「同步中…」：与标题行的计数徽标同一调性 */
.notes-loading {
  flex-shrink: 0;
  margin-top: 2px;
  color: #a8abb2;
  font-size: var(--app-fs-xxs);
}

/* 日志样例：深色终端块 */
.sample-block {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 8px;
  padding: 8px 11px;
  border-radius: 8px;
  background: #1e293b;
  overflow-x: auto;
}

.sample-block code {
  color: #cbd5e1;
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: var(--app-fs-xs);
  line-height: 1.7;
  white-space: pre;
}

/* ===== 排查手册 ===== */
.trouble-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.trouble-card {
  padding: 14px 16px;
  border: 1px solid #f0f2f5;
  border-left: 3px solid #f59e0b;
  border-radius: 10px;
  background: #fffdf7;
}

.trouble-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 7px;
}

.trouble-index {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  background: #f59e0b;
  color: #fff;
  font-size: var(--app-fs-xxs);
  font-weight: 600;
}

.trouble-symptom {
  color: #303133;
  font-size: var(--app-fs-base);
  font-weight: 600;
}

.trouble-cause {
  margin: 0 0 8px;
  color: #6b7280;
  font-size: var(--app-fs-xs);
  line-height: 1.7;
  word-break: break-word;
}

.cause-label {
  display: inline-block;
  margin-right: 6px;
  padding: 0 6px;
  border-radius: 4px;
  background: #fff7e6;
  color: #d46b08;
  font-size: var(--app-fs-xxs);
  line-height: 16px;
  vertical-align: 1px;
}

.trouble-steps {
  margin: 0;
  padding-left: 20px;
  color: #6b7280;
  font-size: var(--app-fs-xs);
  line-height: 1.8;
}

.trouble-steps li {
  word-break: break-word;
}

.trouble-steps li + li {
  margin-top: 3px;
}

/* cause 与 steps 都支持 **粗体** / `代码`，统一在卡片作用域下给样式 */
.trouble-card :deep(strong) {
  color: #303133;
  font-weight: 600;
}

.trouble-card :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: #eef1f6;
  color: #2563eb;
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: 0.94em;
}

/* ===== 附加子标题 ===== */
.section-sub-title {
  margin: 22px 0 10px;
  padding-left: 10px;
  border-left: 3px solid #409eff;
  color: #303133;
  font-size: var(--app-fs-md);
  font-weight: 600;
}

/* ===== 状态流转 ===== */
.flow-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.flow-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 8px;
}

.flow-item + .flow-item {
  border-top: 1px solid #f5f7fa;
}

.flow-from {
  padding: 2px 10px;
  border-radius: 6px;
  background: #eef4ff;
  color: #2563eb;
  font-size: var(--app-fs-xs);
  font-weight: 600;
}

.flow-arrow {
  color: #c0c4cc;
}

.flow-to {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.flow-to-tag {
  padding: 2px 10px;
  border-radius: 6px;
  background: #f0f2f5;
  color: #606266;
  font-size: var(--app-fs-xs);
}

.flow-end {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: #f56c6c;
  font-size: var(--app-fs-xs);
}

.flow-note {
  flex: 1;
  min-width: 120px;
  color: #909399;
  font-size: var(--app-fs-xs);
}

/* ===== 规则块 ===== */
.rules-block {
  margin-top: 18px;
  padding: 14px 16px;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid #eef1f6;
}

.rules-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 9px;
  color: #606266;
  font-size: var(--app-fs-sm);
  font-weight: 600;
}

.rules-block ul {
  margin: 0;
  padding-left: 18px;
  color: #6b7280;
  font-size: var(--app-fs-xs);
  line-height: 1.85;
}

.rules-block li + li {
  margin-top: 5px;
}

.rules-block :deep(strong) {
  color: #303133;
  font-weight: 600;
}

.rules-block :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: #eef1f6;
  color: #2563eb;
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: 0.94em;
}

/* ===== 空分组占位 ===== */
.group-blank {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 52px 20px 58px;
  color: #c0c4cc;
  text-align: center;
}

.group-blank-title {
  margin: 4px 0 0;
  color: #909399;
  font-size: var(--app-fs-base);
}

.group-blank-desc {
  margin: 0;
  color: #b1b3b8;
  font-size: var(--app-fs-xs);
  line-height: 1.7;
}

.group-blank-desc code {
  padding: 1px 5px;
  border-radius: 4px;
  background: #f0f2f5;
  color: #2563eb;
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: 0.94em;
}

/* ===== 窄屏 ===== */
@media (max-width: 900px) {
  .field-row,
  .field-row--head {
    grid-template-columns: 1fr;
    gap: 6px;
  }

  .field-row--head {
    display: none;
  }

  .field-row:not(.field-row--head) {
    padding: 12px 14px;
  }

  .col-name {
    font-size: var(--app-fs-sm);
  }
}

@media (max-width: 600px) {
  .search-form :deep(.el-form-item) {
    display: block;
    margin-right: 0;
  }

  .search-form :deep(.el-input) {
    width: 100% !important;
  }
}
</style>
