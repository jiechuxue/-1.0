<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useRoute } from 'vue-router'
import { Plus, Delete, Search } from '@element-plus/icons-vue'
import { getHomeSettings, updateHomeSettings } from '@/api/homeSettings'
import { getProductList } from '@/api/product'
import { uploadImage } from '@/api/product'
import { resolveImage } from '@/utils/image'
import { shelfStatusTag } from '@/config/shelf'

const STORAGE_KEY = 'mallHomePromotionSettings'

const route = useRoute()

// 三个版块拆成了三个二级菜单（/admin/home-settings?tab=…），页面只渲染当前版块。
// tab 值必须与 menus.service 里的菜单路径、AdminLayout 的 HOME_SETTING_TABS 保持一致。
const TABS = ['hot', 'new', 'carousel']
const currentTab = computed(() => (TABS.includes(route.query.tab) ? route.query.tab : 'hot'))

const createDefaults = () => ({
  // hiddenProductIds：在 productIds 里被逐行隐藏的商品，只影响首页展示
  hot: { enabled: true, productIds: [], hiddenProductIds: [] },
  new: { enabled: true, productIds: [], hiddenProductIds: [], days: 7 },
  // 限时秒杀由独立页面（运营管理 → 限时秒杀）按场次管理，这一页只原样透传。
  // 默认给空场次而不是老的单场字段：万一真的带着空配置提交，后端会明确报
  // 「至少保留一个秒杀场次」，而不是按老结构悄悄把多场覆盖成一场。
  sale: { enabled: true, sessions: [] },
  carousel: []
})

const settings = reactive(createDefaults())
const products = ref([])
const loading = ref(false)
const saving = ref(false)

const applySettings = (source) => {
  for (const key of ['hot', 'new', 'sale', 'carousel']) {
    if (source?.[key] && typeof source[key] === 'object') {
      Object.assign(settings[key], source[key])
    }
  }
}

// ===== 轮播图（第 04 版块） =====
// 列表只读，仅保留一个「编辑」文字按钮；新增/修改/删除都在弹窗里完成
const uploadingCarousel = ref(false)
const carouselDialogVisible = ref(false)
// -1 = 新增；>=0 = 编辑 settings.carousel 中的第几条
const editingCarouselIndex = ref(-1)
const carouselDraft = reactive({
  image: '',
  alt: '',
  remark: '',
  link: '',
  sort: 0,
  enabled: true
})

const openCarouselEditor = (item) => {
  editingCarouselIndex.value = item ? settings.carousel.indexOf(item) : -1
  Object.assign(carouselDraft, {
    image: item?.image || '',
    alt: item?.alt || '',
    remark: item?.remark || '',
    link: item?.link || '',
    sort: Number(item?.sort) || 0,
    enabled: item?.enabled !== false
  })
  carouselDialogVisible.value = true
}

const addCarousel = () => openCarouselEditor(null)

// 单图上传：走通用上传接口拿到绝对 URL 写回草稿（before-upload 返回 false，禁止 el-upload 自动提交）
const uploadCarouselImage = async (file) => {
  if (!file?.type?.startsWith('image/')) {
    ElMessage.warning('请选择图片文件')
    return false
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.warning('图片大小不能超过 5MB')
    return false
  }
  uploadingCarousel.value = true
  try {
    const formData = new FormData()
    formData.append('file', file)
    const res = await uploadImage(formData)
    const url = res?.url || res
    if (url) carouselDraft.image = url
    ElMessage.success('图片上传成功')
  } catch {
    // 请求拦截器负责显示失败原因。
  } finally {
    uploadingCarousel.value = false
  }
  return false
}

const submitCarousel = () => {
  if (!carouselDraft.image) {
    ElMessage.warning('请先上传轮播图片')
    return
  }
  const payload = {
    image: carouselDraft.image,
    alt: carouselDraft.alt.trim(),
    remark: carouselDraft.remark.trim(),
    link: carouselDraft.link.trim(),
    sort: Number(carouselDraft.sort) || 0,
    enabled: carouselDraft.enabled
  }
  if (editingCarouselIndex.value >= 0) {
    Object.assign(settings.carousel[editingCarouselIndex.value], payload)
  } else {
    settings.carousel.push(payload)
  }
  carouselDialogVisible.value = false
}

const confirmRemoveCarousel = () =>
  ElMessageBox.confirm('确定删除这张轮播图吗？', '删除确认', {
    type: 'warning',
    confirmButtonText: '删除',
    cancelButtonText: '取消'
  })

// 列表行内删除（搜索后行号不等于原数组下标，按行对象定位）
const removeCarouselRow = async (item) => {
  try {
    await confirmRemoveCarousel()
  } catch {
    return
  }
  const index = settings.carousel.indexOf(item)
  if (index >= 0) settings.carousel.splice(index, 1)
}

// 弹窗内删除
const deleteCarousel = async () => {
  const index = editingCarouselIndex.value
  if (index < 0) return
  try {
    await confirmRemoveCarousel()
  } catch {
    return
  }
  settings.carousel.splice(index, 1)
  carouselDialogVisible.value = false
}

// ===== 热销榜 / 新品发售：商品列表 =====
const productInfo = (id) => products.value.find((p) => Number(p.id) === Number(id)) || null
const productName = (id) => productInfo(id)?.name || `#${id}（已删除或不在售）`
const productNo = (id) => productInfo(id)?.productId || id
const productThumb = (id) => resolveImage(productInfo(id)?.image || '')
const productPrice = (id) => {
  const p = productInfo(id)
  return p ? `¥${Number(p.price || 0).toFixed(2)}` : '--'
}

// 列表搜索：按商品名称 / 编号过滤
const hotKeyword = ref('')
const newKeyword = ref('')
const carouselKeyword = ref('')

// 状态分类：按「显示 / 隐藏」筛选
const VISIBLE_OPTIONS = [
  { label: '全部', value: 'all' },
  { label: '显示', value: 'shown' },
  { label: '隐藏', value: 'hidden' }
]
const hotVisibleFilter = ref('all')
const newVisibleFilter = ref('all')
const carouselVisibleFilter = ref('all')

const matchProduct = (id, keyword) => {
  const k = keyword.trim().toLowerCase()
  if (!k) return true
  const p = productInfo(id)
  if (!p) return String(id).includes(k)
  return (
    String(p.name || '').toLowerCase().includes(k) ||
    String(p.productId || p.id).toLowerCase().includes(k)
  )
}

/** 该商品是否被逐行隐藏 */
const isHiddenProduct = (key, id) =>
  (settings[key].hiddenProductIds || []).some((x) => Number(x) === Number(id))

/** 行开关：关闭 = 加入隐藏列表，打开 = 从隐藏列表移除 */
const setRowVisible = (key, id, visible) => {
  const list = settings[key].hiddenProductIds || []
  settings[key].hiddenProductIds = visible
    ? list.filter((x) => Number(x) !== Number(id))
    : [...list, Number(id)]
}

const matchVisible = (filter, hidden) => {
  if (filter === 'all') return true
  return filter === 'hidden' ? hidden : !hidden
}

const rowsOf = (ids) => (ids || []).map((id) => ({ id: Number(id) }))
const hotRows = computed(() =>
  rowsOf(settings.hot.productIds).filter(
    (row) =>
      matchProduct(row.id, hotKeyword.value) &&
      matchVisible(hotVisibleFilter.value, isHiddenProduct('hot', row.id))
  )
)
const newRows = computed(() =>
  rowsOf(settings.new.productIds).filter(
    (row) =>
      matchProduct(row.id, newKeyword.value) &&
      matchVisible(newVisibleFilter.value, isHiddenProduct('new', row.id))
  )
)

// 商品当前上架状态（已删除的商品单独标出来）
const productStatus = (id) =>
  productInfo(id) ? shelfStatusTag(productInfo(id)) : { label: '已删除', type: 'danger' }

const carouselRows = computed(() => {
  const k = carouselKeyword.value.trim().toLowerCase()
  return settings.carousel.filter((item) => {
    const matchKeyword =
      !k ||
      String(item.alt || '').toLowerCase().includes(k) ||
      String(item.remark || '').toLowerCase().includes(k) ||
      String(item.link || '').toLowerCase().includes(k)
    // 轮播图的「隐藏」就是每行的 enabled=false
    return matchKeyword && matchVisible(carouselVisibleFilter.value, item.enabled === false)
  })
})

const removeProduct = (key, id) => {
  settings[key].productIds = settings[key].productIds.filter((x) => Number(x) !== Number(id))
  // 移除商品时同步清理它的隐藏标记，避免下次重新添加时还带着旧状态
  settings[key].hiddenProductIds = (settings[key].hiddenProductIds || []).filter(
    (x) => Number(x) !== Number(id)
  )
}

/* ---------- 添加商品弹窗 ---------- */
const pickerVisible = ref(false)
const pickerKey = ref('hot')
const pickerKeyword = ref('')
const pickerSelected = ref(new Set())

const pickerTitle = computed(() => (pickerKey.value === 'hot' ? '选择热销榜商品' : '选择新品发售商品'))
const isPickerChecked = (id) => pickerSelected.value.has(Number(id))

// 在售商品已一次性拉到本地，这里直接按名称/编号前端过滤
const pickerProducts = computed(() => {
  const keyword = pickerKeyword.value.trim().toLowerCase()
  if (!keyword) return products.value
  return products.value.filter(
    (p) =>
      String(p.name || '').toLowerCase().includes(keyword) ||
      String(p.productId || p.id).toLowerCase().includes(keyword)
  )
})

const openPicker = (key) => {
  pickerKey.value = key
  pickerKeyword.value = ''
  pickerSelected.value = new Set(settings[key].productIds.map(Number))
  pickerVisible.value = true
}

const togglePickerProduct = (id) => {
  const next = new Set(pickerSelected.value)
  const key = Number(id)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  pickerSelected.value = next
}

const confirmPicker = () => {
  const key = pickerKey.value
  const ids = [...pickerSelected.value]
  settings[key].productIds = ids
  // 只保留仍在列表里的隐藏标记
  const kept = new Set(ids)
  settings[key].hiddenProductIds = (settings[key].hiddenProductIds || []).filter((id) =>
    kept.has(Number(id))
  )
  pickerVisible.value = false
}

const loadSettings = async () => {
  try {
    const result = await getHomeSettings()
    applySettings(result?.settings)

    if (!result?.configured) {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
      if (saved && typeof saved === 'object') {
        applySettings(saved)
        await updateHomeSettings(settings)
        localStorage.removeItem(STORAGE_KEY)
      }
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // 请求拦截器会显示 API 错误，保留本机草稿以便之后重试迁移。
  } finally {
    // 初次加载的赋值不算改动：锁定当前快照，之后只有真正编辑才触发自动保存
    lastSaved = serializeSettings()
    loaded = true
  }
}

const loadProducts = async () => {
  loading.value = true
  try {
    const result = await getProductList({ page: 1, pageSize: 200, status: 'on' })
    products.value = Array.isArray(result?.list) ? result.list : []
  } finally {
    loading.value = false
  }
}

// ===== 自动保存 =====
// 页面不再保留「保存并同步」按钮：任何改动（添加/移除商品、切换显示、上传图片等）
// 都会在短暂防抖后自动同步到服务端。
let saveTimer = null
let pendingSave = false
let loaded = false
let lastSaved = ''

const serializeSettings = () => JSON.stringify(settings)

const saveSettings = async () => {
  if (saving.value) {
    // 上一次保存还没结束，结束后再补一次，避免丢掉这次的改动
    pendingSave = true
    return
  }
  saving.value = true
  try {
    await updateHomeSettings(settings)
    lastSaved = serializeSettings()
    localStorage.removeItem(STORAGE_KEY)
    ElMessage.success('已自动保存')
  } catch {
    // 请求拦截器负责显示保存失败原因。
  } finally {
    saving.value = false
    if (pendingSave) {
      pendingSave = false
      scheduleSave()
    }
  }
}

const scheduleSave = () => {
  if (!loaded) return
  if (serializeSettings() === lastSaved) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => saveSettings(), 700)
}

watch(settings, scheduleSave, { deep: true })

onMounted(() => {
  loadSettings()
  loadProducts()
})
</script>

<template>
  <div class="home-settings-page">
    <div class="promotion-list" v-loading="loading">
      <section v-if="currentTab === 'hot'" class="promotion-section">
        <div class="list-toolbar">
          <div class="toolbar-left">
            <el-input
              v-model="hotKeyword"
              placeholder="搜索商品名称或编号"
              :prefix-icon="Search"
              clearable
              class="toolbar-search"
            />
            <el-select v-model="hotVisibleFilter" class="toolbar-filter">
              <el-option
                v-for="opt in VISIBLE_OPTIONS"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </el-select>
          </div>
          <el-button class="toolbar-add" type="primary" plain :icon="Plus" @click="openPicker('hot')">
            添加商品
          </el-button>
        </div>

        <el-table :data="hotRows" class="list-table" size="small" border stripe>
          <el-table-column label="序号" width="64" align="center">
            <template #default="{ $index }">{{ $index + 1 }}</template>
          </el-table-column>
          <el-table-column label="商品" min-width="260">
            <template #default="{ row }">
              <div class="product-cell">
                <div class="product-thumb">
                  <img v-if="productThumb(row.id)" :src="productThumb(row.id)" alt="" />
                  <span v-else>{{ productName(row.id).slice(0, 1) }}</span>
                </div>
                <div class="product-info">
                  <p class="product-name">{{ productName(row.id) }}</p>
                  <p class="product-no">编号 {{ productNo(row.id) }}</p>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="价格" width="120">
            <template #default="{ row }">{{ productPrice(row.id) }}</template>
          </el-table-column>
          <el-table-column label="上架状态" width="100" align="center">
            <template #default="{ row }">
              <el-tag :type="productStatus(row.id).type" size="small" effect="light">
                {{ productStatus(row.id).label }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="显示状态" width="110" align="center">
            <template #default="{ row }">
              <el-switch
                :model-value="!isHiddenProduct('hot', row.id)"
                active-text="显示"
                inactive-text="隐藏"
                @change="(v) => setRowVisible('hot', row.id, v)"
              />
            </template>
          </el-table-column>
          <el-table-column label="操作" width="100" align="right" fixed="right">
            <template #default="{ row }">
              <el-button type="danger" link :icon="Delete" @click="removeProduct('hot', row.id)">
                移除
              </el-button>
            </template>
          </el-table-column>
          <template #empty>
            <p class="table-empty">
              {{
                hotKeyword.trim() || hotVisibleFilter !== 'all'
                  ? '没有符合条件的商品'
                  : '还没有指定商品，将按实际销量展示'
              }}
            </p>
          </template>
        </el-table>
      </section>

      <section v-if="currentTab === 'new'" class="promotion-section">
        <div class="list-toolbar">
          <div class="toolbar-left">
            <span class="field-inline">
              新品统计周期
              <el-input-number v-model="settings.new.days" :min="1" :max="90" size="small" />
              天
            </span>
            <el-input
              v-model="newKeyword"
              placeholder="搜索商品名称或编号"
              :prefix-icon="Search"
              clearable
              class="toolbar-search"
            />
            <el-select v-model="newVisibleFilter" class="toolbar-filter">
              <el-option
                v-for="opt in VISIBLE_OPTIONS"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </el-select>
          </div>
          <el-button class="toolbar-add" type="primary" plain :icon="Plus" @click="openPicker('new')">
            添加商品
          </el-button>
        </div>

        <el-table :data="newRows" class="list-table" size="small" border stripe>
          <el-table-column label="序号" width="64" align="center">
            <template #default="{ $index }">{{ $index + 1 }}</template>
          </el-table-column>
          <el-table-column label="商品" min-width="260">
            <template #default="{ row }">
              <div class="product-cell">
                <div class="product-thumb">
                  <img v-if="productThumb(row.id)" :src="productThumb(row.id)" alt="" />
                  <span v-else>{{ productName(row.id).slice(0, 1) }}</span>
                </div>
                <div class="product-info">
                  <p class="product-name">{{ productName(row.id) }}</p>
                  <p class="product-no">编号 {{ productNo(row.id) }}</p>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="价格" width="120">
            <template #default="{ row }">{{ productPrice(row.id) }}</template>
          </el-table-column>
          <el-table-column label="上架状态" width="100" align="center">
            <template #default="{ row }">
              <el-tag :type="productStatus(row.id).type" size="small" effect="light">
                {{ productStatus(row.id).label }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="显示状态" width="110" align="center">
            <template #default="{ row }">
              <el-switch
                :model-value="!isHiddenProduct('new', row.id)"
                active-text="显示"
                inactive-text="隐藏"
                @change="(v) => setRowVisible('new', row.id, v)"
              />
            </template>
          </el-table-column>
          <el-table-column label="操作" width="100" align="right" fixed="right">
            <template #default="{ row }">
              <el-button type="danger" link :icon="Delete" @click="removeProduct('new', row.id)">
                移除
              </el-button>
            </template>
          </el-table-column>
          <template #empty>
            <p class="table-empty">
              {{
                newKeyword.trim() || newVisibleFilter !== 'all'
                  ? '没有符合条件的商品'
                  : '还没有指定商品，将按最新上架时间展示'
              }}
            </p>
          </template>
        </el-table>
      </section>

      <section v-if="currentTab === 'carousel'" class="promotion-section">
        <div class="list-toolbar">
          <div class="toolbar-left">
            <el-input
              v-model="carouselKeyword"
              placeholder="搜索标题或链接"
              :prefix-icon="Search"
              clearable
              class="toolbar-search"
            />
            <el-select v-model="carouselVisibleFilter" class="toolbar-filter">
              <el-option
                v-for="opt in VISIBLE_OPTIONS"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </el-select>
          </div>
          <el-button class="toolbar-add" type="primary" plain :icon="Plus" @click="addCarousel">
            添加轮播图
          </el-button>
        </div>

        <el-table
          v-if="settings.carousel.length"
          :data="carouselRows"
          class="list-table"
          size="small"
          border
          stripe
        >
          <el-table-column label="序号" width="64" align="center">
            <template #default="{ $index }">{{ $index + 1 }}</template>
          </el-table-column>
          <el-table-column label="图片" width="140">
            <template #default="{ row }">
              <div class="carousel-thumb">
                <img v-if="row.image" :src="resolveImage(row.image)" alt="" />
                <span v-else class="carousel-thumb-empty">无图</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="标题" min-width="170">
            <template #default="{ row }">{{ row.alt || '未命名' }}</template>
          </el-table-column>
          <el-table-column label="备注" min-width="200">
            <template #default="{ row }">
              <span class="text-muted">{{ row.remark || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="排序" width="80" align="center">
            <template #default="{ row }">{{ row.sort ?? 0 }}</template>
          </el-table-column>
          <el-table-column label="状态" width="100" align="center">
            <template #default="{ row }">
              <el-tag :type="row.enabled === false ? 'info' : 'success'" size="small" effect="light">
                {{ row.enabled === false ? '隐藏' : '展示' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="140" align="right" fixed="right">
            <template #default="{ row }">
              <div class="row-actions">
                <el-button type="primary" link @click="openCarouselEditor(row)">编辑</el-button>
                <el-button type="danger" link @click="removeCarouselRow(row)">删除</el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
        <p v-else class="carousel-empty">还没有轮播图，点击「添加轮播图」开始配置</p>
      </section>
    </div>

    <!-- ===== 添加商品弹窗 ===== -->
    <el-dialog v-model="pickerVisible" :title="pickerTitle" width="760px" append-to-body>
      <el-input
        v-model="pickerKeyword"
        placeholder="搜索商品名称或编号"
        :prefix-icon="Search"
        clearable
        class="picker-search"
      />

      <el-table
        :data="pickerProducts"
        height="380"
        size="small"
        border
        stripe
        class="picker-table"
        @row-click="(row) => togglePickerProduct(row.id)"
      >
        <el-table-column width="48" align="center">
          <template #default="{ row }">
            <div @click.stop>
              <el-checkbox
                :model-value="isPickerChecked(row.id)"
                @change="() => togglePickerProduct(row.id)"
              />
            </div>
          </template>
        </el-table-column>
        <el-table-column label="商品" min-width="260">
          <template #default="{ row }">
            <div class="product-cell">
              <div class="product-thumb">
                <img v-if="productThumb(row.id)" :src="productThumb(row.id)" alt="" />
                <span v-else>{{ String(row.name || '?').slice(0, 1) }}</span>
              </div>
              <div class="product-info">
                <p class="product-name">{{ row.name }}</p>
                <p class="product-no">编号 {{ row.productId || row.id }}</p>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="价格" width="110">
          <template #default="{ row }">¥{{ Number(row.price || 0).toFixed(2) }}</template>
        </el-table-column>
        <template #empty>
          <p class="table-empty">没有匹配的在售商品</p>
        </template>
      </el-table>

      <template #footer>
        <span class="picker-summary">已选 {{ pickerSelected.size }} 件</span>
        <el-button @click="pickerVisible = false">取消</el-button>
        <el-button type="primary" @click="confirmPicker">确定</el-button>
      </template>
    </el-dialog>

    <!-- ===== 轮播图编辑弹窗 ===== -->
    <el-dialog
      v-model="carouselDialogVisible"
      :title="editingCarouselIndex >= 0 ? '编辑轮播图' : '添加轮播图'"
      width="620px"
      append-to-body
    >
      <el-form label-position="top" class="carousel-form">
        <el-form-item label="图片">
          <div class="carousel-editor-image">
            <div class="carousel-thumb carousel-thumb-large">
              <img v-if="carouselDraft.image" :src="resolveImage(carouselDraft.image)" alt="" />
              <span v-else class="carousel-thumb-empty">无图</span>
            </div>
            <div class="carousel-editor-actions">
              <el-upload
                :show-file-list="false"
                :before-upload="uploadCarouselImage"
                accept="image/*"
                :disabled="uploadingCarousel"
              >
                <el-button :loading="uploadingCarousel">
                  {{ carouselDraft.image ? '更换图片' : '上传图片' }}
                </el-button>
              </el-upload>
              <span class="field-hint">建议比例 16:9，大小不超过 5MB</span>
            </div>
          </div>
        </el-form-item>
        <el-form-item label="标题">
          <el-input
            v-model="carouselDraft.alt"
            maxlength="200"
            show-word-limit
            placeholder="图片对应的标题"
          />
        </el-form-item>
        <el-form-item label="备注">
          <el-input
            v-model="carouselDraft.remark"
            type="textarea"
            :rows="2"
            maxlength="200"
            show-word-limit
            placeholder="仅管理端可见，用于记录活动说明"
          />
        </el-form-item>
        <el-form-item label="跳转链接">
          <el-input v-model="carouselDraft.link" placeholder="如 /product/12，可不填" />
        </el-form-item>
        <div class="carousel-form-row">
          <el-form-item label="排序">
            <el-input-number v-model="carouselDraft.sort" :min="0" />
          </el-form-item>
          <el-form-item label="状态">
            <el-switch v-model="carouselDraft.enabled" active-text="展示" inactive-text="隐藏" />
          </el-form-item>
        </div>
      </el-form>

      <template #footer>
        <div class="carousel-dialog-footer">
          <el-button
            v-if="editingCarouselIndex >= 0"
            type="danger"
            plain
            @click="deleteCarousel"
          >
            删除
          </el-button>
          <div class="carousel-dialog-actions">
            <el-button @click="carouselDialogVisible = false">取消</el-button>
            <el-button type="primary" @click="submitCarousel">保存</el-button>
          </div>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.home-settings-page {
  width: 100%;
  color: #172b3a;
}

.promotion-list {
  display: grid;
  gap: 14px;
}

.promotion-section {
  padding: 20px 20px 6px;
  background: #fff;
  border: 1px solid #e4ebee;
  border-radius: 6px;
}

/* ---------- 列表样式 ---------- */
.list-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}

.toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.toolbar-search {
  width: 240px;
}

.toolbar-filter {
  width: 110px;
}

.toolbar-add {
  margin-left: auto;
}

.field-inline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #647886;
  font-size: 13px;
}

.list-table {
  width: 100%;
  margin-bottom: 14px;
}

.list-table :deep(.el-table__cell) {
  vertical-align: middle;
}

.list-table :deep(.el-table__header th) {
  background: #f6f8fa;
  color: #43566a;
  font-weight: 600;
}

.list-table :deep(.el-table__empty-block) {
  min-height: 90px;
}

/* ---------- 添加商品弹窗 ---------- */
.picker-search {
  margin-bottom: 12px;
}

.picker-table :deep(.el-table__row) {
  cursor: pointer;
}

.picker-summary {
  margin-right: auto;
  color: #647886;
  font-size: 13px;
}

.product-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.product-thumb {
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 6px;
  overflow: hidden;
  background: #eef1f4;
  display: grid;
  place-items: center;
  color: #93a1ad;
  font-size: 13px;
  font-weight: 600;
}

.product-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.product-info {
  min-width: 0;
}

.product-name,
.product-no {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.product-name {
  color: #172b3a;
  font-size: 13px;
  font-weight: 600;
}

.product-no {
  margin-top: 2px;
  color: #93a1ad;
  font-size: 12px;
}

.table-empty {
  margin: 0;
  padding: 10px 0;
  color: #93a1ad;
  font-size: 13px;
}

/* ---------- 轮播图缩略图 ---------- */
.carousel-thumb {
  width: 96px;
  height: 48px;
  border-radius: 4px;
  overflow: hidden;
  background: #eef1f4;
  display: grid;
  place-items: center;
}

.carousel-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.carousel-thumb-empty {
  color: #93a1ad;
  font-size: 12px;
}

.carousel-empty {
  color: #93a1ad;
  font-size: 13px;
  padding: 8px 0 16px;
}

.text-muted {
  color: #93a1ad;
}

/* 操作列：编辑/删除固定在一行 */
.row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  white-space: nowrap;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

/* ---------- 轮播图编辑弹窗 ---------- */
.carousel-editor-image {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.carousel-thumb-large {
  width: 180px;
  height: 100px;
}

.carousel-editor-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.field-hint {
  color: #8a9aa8;
  font-size: 12px;
}

.carousel-form-row {
  display: flex;
  gap: 24px;
}

.carousel-dialog-footer {
  display: flex;
  align-items: center;
}

.carousel-dialog-actions {
  display: flex;
  gap: 10px;
  margin-left: auto;
}

@media (max-width: 640px) {
  .promotion-section {
    padding: 18px 16px 4px;
  }

  .toolbar-left,
  .toolbar-search {
    width: 100%;
  }

  .toolbar-add {
    width: 100%;
    margin-left: 0;
  }
}
</style>
