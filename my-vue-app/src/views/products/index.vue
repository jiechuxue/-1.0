<script setup>
import { ref, reactive, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search, Refresh, Edit, Delete, View, WarningFilled, Upload, Download, CircleCheck } from '@element-plus/icons-vue'
import * as XLSX from 'xlsx'
import {
  getMyProductList,
  createProduct,
  updateProduct,
  deleteProduct,
  uploadImage,
  uploadImages,
  getBrands,
  createBrand
} from '@/api/product'
import { getProductReviews } from '@/api/review'
import { getMerchantId } from '@/utils/storage'
import {
  PRODUCT_CATEGORIES,
  MAX_PRODUCT_CATEGORIES,
  cleanCategories,
  productCategories,
  CATEGORY_TREE,
  SUBCATEGORY_SET,
  parentOfSubcategory
} from '@/config/categories'

// 列宽自适应：数据列一律 min-width: 0，由表格按内容自动分配，
// 保证表格永远贴合容器宽度、不出现横向滚动条。
// 仅保留几个定宽窄列（勾选框 / 序号 / 图片 / 操作）作为不压缩的锚点。

// 商家身份取「有效商家 id」（员工账号 = 所属店主），不能直接用账号自己的 id
const userId = getMerchantId()

// 区分「商品管理」与「组合套餐」两种入口：后者复用同一页面，仅头部文案不同
const route = useRoute()
const isBundleMode = computed(() => route.path === '/merchant/bundles')

const loading = ref(false)
const tableData = ref([])
const total = ref(0)
const tableRef = ref(null)
const selectedRows = ref([])
const batchUpdating = ref(false)

// 库存总价：当前筛选范围内全部商品的「单价 × 库存」之和
const stockValue = ref(0)
const stockCount = ref(0)

// 金额千分位格式化，如 10121119 -> "10,121,119.00"
const formatMoney = (value) =>
  Number(value || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

// 时间格式化，如 "2026-09-22T06:35:00.000Z" -> "2026-09-22 14:35"（按浏览器本地时区显示）
const formatTime = (value) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// 聚合库存总价
const sumStockValue = (list) =>
  list.reduce(
    (sum, item) => sum + Number(item.price || 0) * Number(item.stock || 0),
    0
  )

const getProductStockCount = (product) =>
  Array.isArray(product?.specs) && product.specs.length
    ? product.specs.reduce((sum, spec) => sum + Number(spec?.stock || 0), 0)
    : Number(product?.stock || 0)

const sumStockCount = (list) =>
  list.reduce((sum, product) => sum + getProductStockCount(product), 0)

const query = reactive({
  page: 1,
  pageSize: 10,
  keyword: '',
  category: '',
  condition: '',
  status: ''
})

// 分类筛选（与商品种类同一份数据源，见 @/config/categories）
const categoryOptions = PRODUCT_CATEGORIES
const conditions = ['new', 'used']
const shelfStatusOptions = [
  { label: '全部', value: '' },
  { label: '上架', value: 'on' },
  { label: '下架', value: 'off' }
]

const dialogVisible = ref(false)
const dialogTitle = ref('新增商品')
const formRef = ref(null)
const submitting = ref(false)
const uploading = ref(false)
const uploadingImages = ref(false)
const uploadingDescriptionImages = ref(false)

const form = reactive({
  id: null,
  name: '',
  productId: '',
  price: 0,
  // 划线价（原价）：买家端售价旁展示「原价」营造优惠感；需 ≥ 售价，0 = 不设
  originalPrice: 0,
  // 单用户限购件数：0 / 空 = 不限购
  perLimit: 0,
  // 品牌：brandId 指向全局共享品牌字典，brandName 由后端按 id 回填快照
  brandId: null,
  brandName: '',
  stock: 0,
  // 毛利率（% ，0-100）：纯利 ≈ 销售额 × 毛利率，老板据此看纯利
  margin: 0,
  // 商品种类是多值的：表单只维护数组，提交时再派生单值 category（= 第一项）
  categories: [],
  condition: 'new',
  // 商品颜色：多值，可留空，不影响价格/库存；提交时收敛为主色 color = 第一项
  color: '',
  colors: [],
  status: 'on',
  description: '',
  descriptionImages: [],
  image: '',
  // 商品多图（详情页画廊用，不含主图；主图单独存 image）
  images: [],
  // 商品品种（规格）：[{ name, price, stock, image? }]，空数组 = 单一规格
  specs: [],
  // 组合套餐：[{ name, price?, items:[{productId,...}] }]，详情页右侧「一键加购」
  bundles: []
})

// 两级分类级联的选中项：存所选「小分类」叶子名数组（emitPath:false），
// 变化时据此重建 form.categories（= 大分类去重 + 叶子），见下方 watch
const categorySel = ref([])

// 回填级联时置 true，让 watch 跳过重建 —— 否则 openEdit 一赋值 categorySel，
// 就会把老数据里「仅存大分类名」的旧值冲掉（见 openEdit 注释）
let suppressCascaderSync = false

// 用户改级联 → 重算 categories：每个叶子按顺序补齐其大分类（同大分类只计一次），再集齐叶子
// flush:'sync' 让回调在赋值后同步执行，suppress 标志才能可靠地在赋值前后圈住
watch(
  categorySel,
  (leaves) => {
    if (suppressCascaderSync) return
    const cats = []
    for (const leaf of leaves) {
      const parent = parentOfSubcategory(leaf)
      if (parent && !cats.includes(parent)) cats.push(parent)
      if (!cats.includes(leaf)) cats.push(leaf)
    }
    form.categories = cleanCategories(cats)
  },
  { flush: 'sync' }
)

// 多图上限：与后端批量上传接口的单次上限一致
const MAX_IMAGES = 5
const MAX_DESCRIPTION_IMAGES = 5

// 是否填写了商品品种：填了品种，总库存就以品种库存总和为准，顶部不再手填
const hasSpecs = computed(() => form.specs.length > 0)
const specStockTotal = computed(() =>
  form.specs.reduce((sum, spec) => sum + (Number(spec?.stock) || 0), 0)
)
// 总库存：有品种 = 各品种库存之和；单一规格(无品种) = 顶部手填的库存
const totalStock = computed(() =>
  hasSpecs.value ? specStockTotal.value : Number(form.stock) || 0
)

const rules = {
  name: [{ required: true, message: '请输入商品名称', trigger: 'blur' }],
  productId: [{ required: true, message: '请输入商品编号', trigger: 'blur' }],
  price: [{ required: true, message: '请输入价格', trigger: 'blur' }],
  stock: [{ required: true, message: '请输入库存', trigger: 'blur' }],
  // 数组校验必须带 type:'array'：空数组会被当成「有值」放过去，
  // 保存成功但一个种类都没有，商品就从用户端所有分类页里消失了
  categories: [
    {
      required: true,
      type: 'array',
      min: 1,
      message: '请至少选择一个商品种类',
      trigger: 'change'
    }
  ]
}

const getShelfStatusValue = (value) => {
  if (value === true || value === 'true' || value === 1 || value === 'on' || value === 'on_sale' || value === '上架') return 'on'
  if (value === false || value === 'false' || value === 0 || value === 'off' || value === 'off_sale' || value === '下架') return 'off'
  return 'on'
}

const getShelfStatusLabel = (value) => {
  return getShelfStatusValue(value) === 'on' ? '上架' : '下架'
}

// 是否已售罄（库存 <= 0）。库存为 0 的商品后端不允许上架，会自动下架，
// 所以前端所有「上架」入口都要先过这一关，避免点了没反应或者被后端打回
const isSoldOut = (row) => Number(row?.stock ?? 0) <= 0

// 商品当前是否在架
const isOnShelf = (row) =>
  getShelfStatusValue(
    row.status ?? row.shelfStatus ?? row.isOnSale ?? row.isOnShelf
  ) === 'on'

// 「上架/下架」按钮的禁用与悬停说明：没货的下架商品点「上架」是没有意义的
const shelfToggleDisabled = (row) => !isOnShelf(row) && isSoldOut(row)

const shelfToggleTip = (row) =>
  shelfToggleDisabled(row) ? '库存为 0，无法上架，请先补充库存' : ''

// 上架时间显示值。
// 「从没上架过」的商品（下架创建，或库存为 0 创建时被自动下架）shelfAt 为空，
// 这时显示占位符，而不是拿创建时间冒充上架时间 —— 两者含义完全不同
const shelfTimeText = (row) => {
  const raw = row.shelfAt ?? (isOnShelf(row) ? row.createdAt : null)
  return formatTime(raw) || '—'
}

const shelfTimeTip = (row) => {
  if (isOnShelf(row)) return '商品当前在售'
  return row.shelfAt ? '最后一次上架时间' : '尚未上架过'
}

// 表单里选了「上架」但总库存为 0：保存后会被自动下架，提前提示
const willAutoDelist = computed(
  () => Number(totalStock.value) <= 0 && form.status === 'on'
)

const generateProductId = () => {
  const now = new Date()
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((value) => String(value).padStart(2, '0'))
    .join('')
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((value) => String(value).padStart(2, '0'))
    .join('')
  const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0')
  return `SP${date}${time}${random}`
}

const fetchList = async () => {
  loading.value = true
  selectedRows.value = []
  tableRef.value?.clearSelection()
  try {
    // 后端 status 字段用 @IsIn(['on', 'off']) 校验，而 @IsOptional() 只跳过 null/undefined、
    // 不跳过空字符串：一旦把「全部」的 status='' 原样发出去，接口直接返回 code 1001，
    // 列表就永远是空的。所以未选择的筛选项必须整项剔除，不能传空串。
    const params = Object.fromEntries(
      Object.entries(query).filter(
        ([, value]) => value !== '' && value !== null && value !== undefined
      )
    )
    const res = await getMyProductList(params)
    tableData.value = res?.list ?? []
    total.value = res?.total ?? 0

    // 库存总数和总价是「筛选范围内全量」的聚合，而列表是分页的：
    // 当前页已覆盖全部数据时直接算，否则补拉一次全量（pageSize 放大），避免只统计到当页少数几条。
    if (total.value <= tableData.value.length) {
      stockValue.value = sumStockValue(tableData.value)
      stockCount.value = sumStockCount(tableData.value)
    } else {
      const all = await getMyProductList({ ...params, page: 1, pageSize: 1000 })
      const allProducts = all?.list ?? []
      stockValue.value = sumStockValue(allProducts)
      stockCount.value = sumStockCount(allProducts)
    }
  } catch (e) {
    // 拦截器已提示
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  query.page = 1
  fetchList()
}

const handleReset = () => {
  query.keyword = ''
  query.category = ''
  query.condition = ''
  query.status = ''
  query.page = 1
  fetchList()
}

const resetForm = () => {
  form.id = null
  form.name = ''
  form.productId = generateProductId()
  form.price = 0
  form.originalPrice = 0
  form.perLimit = 0
  form.brandId = null
  form.brandName = ''
  form.stock = 0
  form.margin = 0
  form.categories = []
  categorySel.value = []
  form.condition = 'new'
  form.status = 'on'
  form.description = ''
  form.descriptionImages = []
  form.image = ''
  form.images = []
  form.color = ''
  form.colors = []
  form.specs = []
  form.bundles = []
}

const openCreate = () => {
  resetForm()
  dialogTitle.value = '新增商品'
  dialogVisible.value = true
  loadBrands()
}

const openEdit = (row) => {
  resetForm()
  Object.assign(form, {
    id: row.id,
    name: row.name,
    productId: row.productId,
    price: row.price,
    originalPrice: Number(row.originalPrice) || 0,
    perLimit: Number(row.perLimit) || 0,
    brandId: row.brandId ?? null,
    brandName: row.brandName || '',
    stock: row.stock,
    margin: Number(row.margin ?? 0),
    // 种类：后端单值 category 与多值 categories 两列合并去重后回填
    categories: productCategories(row),
    condition: row.condition,
    status: getShelfStatusValue(row.status ?? row.shelfStatus ?? row.isOnSale ?? row.isOnShelf),
    description: row.description || '',
    descriptionImages: Array.isArray(row.descriptionImages)
      ? row.descriptionImages.slice(0, MAX_DESCRIPTION_IMAGES)
      : [],
    image: row.image || '',
    images: Array.isArray(row.images) ? [...row.images] : [],
    // 颜色：多值 colors 优先回填；老数据只有单值 color 时退化为单元素数组
    color: row.color || '',
    colors: Array.isArray(row.colors) && row.colors.length
      ? [...row.colors]
      : (row.color ? [row.color] : []),
    specs: Array.isArray(row.specs)
      ? row.specs.map((s) => ({
          ...s,
          stock: Number(s.stock) || 0,
          status: Number(s.stock) <= 0 || s.status === 'off' ? 'off' : 'on',
          // 品种图只保留一张：兼容早期多图数据，回填时取第一张
          image: s.image
            || (Array.isArray(s.images) && s.images[0] ? s.images[0] : '')
        }))
      : [],
    bundles: Array.isArray(row.bundles) ? JSON.parse(JSON.stringify(row.bundles)) : []
  })
  // 级联只点亮「已知小分类」叶子；老数据里的大分类名不在叶子集，不点亮但不破坏 ——
  // 只有用户改动级联才会把 categories 重写为「大 + 小」口径。
  // 赋值前后把 suppress 圈住，避免 watch 把回填的 categories 冲掉
  suppressCascaderSync = true
  categorySel.value = form.categories.filter((c) => SUBCATEGORY_SET.has(c))
  suppressCascaderSync = false
  // 品牌回填：先加载字典，再按已存 brandId 点亮授权标记
  loadBrands().then(() => onBrandSelect(form.brandId))
  dialogTitle.value = '编辑商品'
  dialogVisible.value = true
}

/**
 * 把套餐数组清洗成可提交的形式：缺名 / 无关联商品的套餐剔除；
 * items 仅保留有商品名或有真实 productId 的行（手填内容行 productId 置 null）；
 * 数值统一兜底。弹窗与列表行内编辑共用。
 */
const cleanBundles = (bundles) =>
  (Array.isArray(bundles) ? bundles : [])
    .map((b) => ({
      name: String(b?.name ?? '').trim(),
      ...(Number.isFinite(Number(b?.price)) && Number(b.price) > 0
        ? { price: Number(b.price) }
        : {}),
      items: (Array.isArray(b?.items) ? b.items : [])
        // 手动添加的内容行可能没有真实的 productId（null），只要有商品名就保留
        .filter((it) => {
          const id = Number(it?.productId)
          const hasName =
            typeof it?.productName === 'string' && it.productName.trim() !== ''
          return Number.isFinite(id) || hasName
        })
        .map((it) => {
          const id = Number(it?.productId)
          return {
            // 非本商品/无真实商品的内容行 productId 置 null；前台「加购」时跳过这类行
            productId: Number.isFinite(id) && id > 0 ? id : null,
            productNo: String(it?.productNo ?? '').trim(),
            productName: String(it?.productName ?? '').trim(),
            merchantId: Number(it?.merchantId) || 0,
            price: Number(it?.price) || 0,
            stock: Number(it?.stock) || 0,
            image: it?.image || '',
            quantity: Math.max(1, Number(it?.quantity) || 1)
          }
        })
    }))
    .filter((b) => b.name && b.items.length)

const handleSubmit = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return
    submitting.value = true
    try {
      // 划线价平台规则：前端先拦一道（原价 ≥ 售价），后端还有同款校验兜底
      const orig = Number(form.originalPrice) || 0
      const salePrice = Number(form.price)
      if (orig > 0 && salePrice > 0 && orig < salePrice) {
        ElMessage.warning('划线价（原价）不能低于售价')
        submitting.value = false
        return
      }
      // 品种级划线价同样要 ≥ 该品种售价
      const badSpec = form.specs.find(
        (s) => {
          const p = Number(s?.price) || 0
          const o = Number(s?.originalPrice) || 0
          return o > 0 && p > 0 && o < p
        }
      )
      if (badSpec) {
        ElMessage.warning(`品种「${badSpec.name || '未命名'}」的划线价不能低于其售价`)
        submitting.value = false
        return
      }
      // 库存为 0 的商品保持下架：这里主动把状态压成 off 再提交，
      // 而不是原样提交「上架」等后端打回 —— 缺货不该让整个保存动作失败。
      // 总库存以 totalStock 为准：有品种 = 各品种之和，无品种 = 顶部手填
      const soldOut = Number(totalStock.value) <= 0
      // 直接从表单数组取（不要用 productCategories(form)，表单上残留的 category
      // 会把用户刚删掉的种类救回来）
      const categories = cleanCategories(form.categories)
      const payload = {
        name: form.name,
        productId: form.productId,
        price: salePrice,
        // 划线价：只发「>0 有效」的值，0 不发（=不设）
        ...(orig > 0 ? { originalPrice: orig } : {}),
        // 限购：0/空直接清掉（不发 = 后端置 null = 不限购）
        ...(Number(form.perLimit) > 0
          ? { perLimit: Number(form.perLimit) }
          : { perLimit: null }),
        // 品牌：选了才带 brandId，后端据此回填 brandName 快照
        ...(form.brandId ? { brandId: form.brandId } : {}),
        stock: Number(totalStock.value),
        margin: Number(form.margin) || 0,
        // categories 是事实来源，单值 category 由服务端收敛为它的第一项
        categories,
        // 空数组时整个键去掉：不发 category=''，后端 @IsNotEmpty 会判成 1001
        ...(categories.length ? { category: categories[0] } : {}),
        condition: form.condition,
        // 颜色：colors 是事实来源，单值 color 随其第一项（后端 normalizeColorsFields 再收敛一道）
        colors: [...new Set(form.colors.map((c) => String(c ?? '').trim()).filter(Boolean))],
        // 空数组时整个键去掉：不发 color=null 也一样，后端可空。取第一项作主色（无则 null）
        ...(form.colors.length
          ? { color: String(form.colors[0]).trim() || null }
          : { color: null }),
        status: soldOut ? 'off' : form.status,
        description: form.description,
        descriptionImages: [...form.descriptionImages],
        image: form.image,
        // 多图整体提交（后端 update DTO 已支持 images），而不是追加式上传：
        // 表单里能删图、能设主图，只有整体提交才能让删除真正生效
        images: [...form.images],
        // 品种列表：清洗后整体提交。缺名、全空白的行在提交层就被剔除，
        // 不会把 '' 之类脏值发到后端（后端 normalizeSpecs 会再兜一道）
        specs: form.specs.map((s) => {
          const img = String(s?.image ?? '').trim()
          const stock = Number(s?.stock) || 0
          const specPrice = Number(s?.price) || 0
          const specOrig = Number(s?.originalPrice) || 0
          return {
            name: String(s?.name ?? '').trim(),
            price: specPrice,
            // 规格级划线价：> 其售价才带；否则去掉（后端有同款平台规则校验兜底）
            ...(specOrig > 0 && specOrig >= specPrice ? { originalPrice: specOrig } : {}),
            stock,
            status: stock <= 0 || s.status === 'off' ? 'off' : 'on',
            ...(img ? { image: img } : {})
          }
        }).filter((s) => s.name),
        // 组合套餐：清洗后整体提交。缺名 / 无关联商品的套餐剔除
        bundles: cleanBundles(form.bundles)
      }
      if (form.id) {
        await updateProduct(form.id, payload)
        ElMessage.success(
          willAutoDelist.value ? '更新成功，库存为 0 已自动下架' : '更新成功'
        )
      } else {
        await createProduct(payload)
        ElMessage.success(
          willAutoDelist.value ? '创建成功，库存为 0 已自动下架' : '创建成功'
        )
      }
      dialogVisible.value = false
      fetchList()
    } catch (e) {
      // 拦截器已提示
    } finally {
      submitting.value = false
    }
  })
}

// ===== 品牌 =====
const brandOptions = ref([])
const selectedBrandAuth = ref('')
// 新增品牌弹窗
const brandDialogVisible = ref(false)
const brandSubmitting = ref(false)
const newBrand = reactive({ name: '', authImage: '', uploadingAuth: false })
const brandFormRef = ref(null)

/** 拉取品牌字典（已过审 + 本人待审核），刷新下拉选项 */
const loadBrands = async () => {
  try {
    const list = await getBrands()
    brandOptions.value = Array.isArray(list) ? list : []
  } catch (e) {
    // 拦截器已提示；下拉空了让用户也能手输新品牌
    brandOptions.value = []
  }
}

/** 选中品牌后，展示授权标记（品牌带授权图时点亮） */
const onBrandSelect = (id) => {
  const b = brandOptions.value.find((x) => x.id === id)
  form.brandName = b?.name || ''
  selectedBrandAuth.value = b?.authImage || ''
}

/** 新增品牌：授权图先传 /products/upload/image 拿 URL */
const handleBrandAuthUpload = async (file) => {
  if (!file?.type?.startsWith('image/')) {
    ElMessage.warning('请选择图片文件')
    return false
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.warning('图片大小不能超过 5MB')
    return false
  }
  const fd = new FormData()
  fd.append('file', file)
  newBrand.uploadingAuth = true
  try {
    const res = await uploadImage(fd)
    newBrand.authImage = res?.url || res
    ElMessage.success('授权图已上传')
    return true
  } catch (e) {
    return false
  } finally {
    newBrand.uploadingAuth = false
  }
}

/** 提交新品牌（进入待审核）；同名已通过的品牌会直接返回，可直接选中 */
const submitBrand = async () => {
  if (!newBrand.name.trim()) {
    ElMessage.warning('请填写品牌名')
    return
  }
  brandSubmitting.value = true
  try {
    const created = await createBrand({
      name: newBrand.name.trim(),
      ...(newBrand.authImage ? { authImage: newBrand.authImage } : {})
    })
    await loadBrands()
    // 落地：选中刚提交（或已存在的同名）品牌
    form.brandId = created?.id
    form.brandName = created?.name || newBrand.name.trim()
    selectedBrandAuth.value = created?.authImage || ''
    brandDialogVisible.value = false
    newBrand.name = ''
    newBrand.authImage = ''
    ElMessage.success('品牌已提交，平台审核通过后即可选用')
  } catch (e) {
    // 拦截器已提示（同名未过审时报 Conflict）
  } finally {
    brandSubmitting.value = false
  }
}

const handleShelfToggle = (row) => {
  const nextStatus = getShelfStatusValue(row.status ?? row.shelfStatus ?? row.isOnSale ?? row.isOnShelf) === 'on' ? 'off' : 'on'
  const actionText = nextStatus === 'on' ? '上架' : '下架'

  // 没货不能上架。后端也拦（返回 400），这里先给更直白的提示，省一次必然失败的请求
  if (nextStatus === 'on' && isSoldOut(row)) {
    ElMessage.warning('该商品库存为 0，无法上架，请先补充库存')
    return
  }

  ElMessageBox.confirm(`确定将商品「${row.name}」${actionText}吗？`, '提示', { type: 'warning' })
    .then(async () => {
      try {
        await updateProduct(row.id, {
          ...row,
          status: nextStatus
        })
        ElMessage.success(`${actionText}成功`)
        fetchList()
      } catch (e) {
        // 拦截器已提示
      }
    })
    .catch(() => {})
}

const handleSelectionChange = (rows) => {
  selectedRows.value = rows
}

const handleBatchShelfUpdate = async (nextStatus) => {
  if (batchUpdating.value || !selectedRows.value.length) return

  const actionText = nextStatus === 'on' ? '上架' : '下架'
  const targetRows = selectedRows.value.filter((row) => !isOnShelf(row) === (nextStatus === 'on'))
  const soldOutRows = nextStatus === 'on'
    ? targetRows.filter(isSoldOut)
    : []
  const updateRows = targetRows.filter((row) => !isSoldOut(row) || nextStatus === 'off')

  if (!updateRows.length) {
    ElMessage.warning(soldOutRows.length ? '选中的下架商品库存均为 0，无法上架' : `所选商品已全部${actionText}`)
    return
  }

  const skippedText = soldOutRows.length ? `，另有 ${soldOutRows.length} 件缺货商品将跳过` : ''
  try {
    await ElMessageBox.confirm(
      `确定将 ${updateRows.length} 件商品批量${actionText}吗${skippedText}？`,
      '批量操作确认',
      { type: 'warning' }
    )
  } catch {
    return
  }

  batchUpdating.value = true
  try {
    const results = await Promise.allSettled(
      updateRows.map((row) => updateProduct(row.id, { ...row, status: nextStatus }))
    )
    const succeeded = results.filter((result) => result.status === 'fulfilled').length
    const failed = results.length - succeeded
    if (failed) {
      ElMessage.warning(`${actionText}完成：成功 ${succeeded} 件，失败 ${failed} 件${soldOutRows.length ? `，跳过缺货 ${soldOutRows.length} 件` : ''}`)
    } else {
      ElMessage.success(`${actionText}成功 ${succeeded} 件${soldOutRows.length ? `，跳过缺货 ${soldOutRows.length} 件` : ''}`)
    }
    await fetchList()
  } finally {
    batchUpdating.value = false
  }
}

const batchDeleting = ref(false)

const handleBatchDelete = async () => {
  const rows = selectedRows.value
  if (batchDeleting.value || !rows.length) return
  try {
    await ElMessageBox.confirm(
      `确定删除选中的 ${rows.length} 件商品吗？删除后不可恢复，请谨慎操作。`,
      '批量删除确认',
      { type: 'warning' }
    )
  } catch {
    return
  }
  batchDeleting.value = true
  try {
    const results = await Promise.allSettled(
      rows.map((row) => deleteProduct(row.id))
    )
    const succeeded = results.filter((result) => result.status === 'fulfilled').length
    const failed = results.length - succeeded
    if (failed) {
      ElMessage.warning(`删除完成：成功 ${succeeded} 件，失败 ${failed} 件`)
    } else {
      ElMessage.success(`删除成功 ${succeeded} 件`)
    }
    await fetchList()
  } finally {
    batchDeleting.value = false
  }
}

const handleDelete = (row) => {
  ElMessageBox.confirm(
    `确定删除商品「${row.name}」吗？`,
    '提示',
    { type: 'warning' }
  )
    .then(async () => {
      try {
        await deleteProduct(row.id)
        ElMessage.success('删除成功')
        fetchList()
      } catch (e) {
        // 拦截器已提示
      }
    })
    .catch(() => {})
}

const handleUpload = async (file) => {
  if (!file.type?.startsWith('image/')) {
    ElMessage.warning('请选择图片文件')
    return false
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.warning('图片大小不能超过 5MB')
    return false
  }

  const formData = new FormData()
  formData.append('file', file)
  uploading.value = true
  try {
    const res = await uploadImage(formData)
    form.image = res?.url || res
    ElMessage.success('图片上传成功')
  } catch (e) {
    // 拦截器已提示
  } finally {
    uploading.value = false
  }
  return false
}

/* ===== 商品多图（详情页画廊用） ===== */

// el-upload 一次多选会给每个文件各触发一次 on-change，
// 用 0 延迟的收集器把它们合并成**一次**批量上传请求
let pendingImageFiles = []
let flushTimer = null

const handleImagesChange = (uploadFile) => {
  const file = uploadFile?.raw
  if (!file) return
  if (!file.type?.startsWith('image/')) {
    ElMessage.warning(`${file.name} 不是图片文件，已忽略`)
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.warning(`${file.name} 超过 5MB，已忽略`)
    return
  }
  pendingImageFiles.push(file)
  clearTimeout(flushTimer)
  flushTimer = setTimeout(flushImages, 0)
}

const flushImages = async () => {
  const files = pendingImageFiles
  pendingImageFiles = []
  if (!files.length) return

  const room = MAX_IMAGES - form.images.length
  if (room <= 0) {
    ElMessage.warning(`最多上传 ${MAX_IMAGES} 张图片`)
    return
  }
  const take = files.slice(0, room)
  if (files.length > room) {
    ElMessage.warning(
      `最多 ${MAX_IMAGES} 张，本次已忽略 ${files.length - room} 张`
    )
  }

  const formData = new FormData()
  take.forEach((file) => formData.append('files', file))
  uploadingImages.value = true
  try {
    const res = await uploadImages(formData)
    const list = Array.isArray(res) ? res : res?.list || []
    const urls = list
      .map((item) => (typeof item === 'string' ? item : item?.url))
      .filter(Boolean)
    if (!urls.length) {
      ElMessage.warning('图片上传失败，请重试')
      return
    }
    form.images = [...form.images, ...urls].slice(0, MAX_IMAGES)
    ElMessage.success(`已添加 ${urls.length} 张图片`)
  } catch (e) {
    // 拦截器已提示
  } finally {
    uploadingImages.value = false
  }
}

const removeImage = (index) => {
  form.images.splice(index, 1)
}

/* ===== 商品介绍图 ===== */
let pendingDescriptionImageFiles = []
let descriptionImageFlushTimer = null

const handleDescriptionImagesChange = (uploadFile) => {
  const file = uploadFile?.raw
  if (!file) return
  if (!file.type?.startsWith('image/')) {
    ElMessage.warning(`${file.name} 不是图片文件，已忽略`)
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.warning(`${file.name} 超过 5MB，已忽略`)
    return
  }
  pendingDescriptionImageFiles.push(file)
  clearTimeout(descriptionImageFlushTimer)
  descriptionImageFlushTimer = setTimeout(flushDescriptionImages, 0)
}

const flushDescriptionImages = async () => {
  const files = pendingDescriptionImageFiles
  pendingDescriptionImageFiles = []
  if (!files.length) return

  const room = MAX_DESCRIPTION_IMAGES - form.descriptionImages.length
  if (room <= 0) {
    ElMessage.warning(`商品介绍图最多 ${MAX_DESCRIPTION_IMAGES} 张`)
    return
  }
  const take = files.slice(0, room)
  if (files.length > room) {
    ElMessage.warning(`商品介绍图最多 ${MAX_DESCRIPTION_IMAGES} 张，本次已忽略 ${files.length - room} 张`)
  }

  const formData = new FormData()
  take.forEach((file) => formData.append('files', file))
  uploadingDescriptionImages.value = true
  try {
    const res = await uploadImages(formData)
    const list = Array.isArray(res) ? res : res?.list || []
    const urls = list
      .map((item) => (typeof item === 'string' ? item : item?.url))
      .filter(Boolean)
    if (!urls.length) {
      ElMessage.warning('商品介绍图上传失败，请重试')
      return
    }
    form.descriptionImages = [...form.descriptionImages, ...urls].slice(0, MAX_DESCRIPTION_IMAGES)
    ElMessage.success(`已添加 ${urls.length} 张商品介绍图`)
  } catch (e) {
    // 拦截器已提示
  } finally {
    uploadingDescriptionImages.value = false
  }
}

const removeDescriptionImage = (index) => {
  form.descriptionImages.splice(index, 1)
}

/* ===== 商品品种（规格） ===== */

const addSpec = () => {
  form.specs.push({ name: '', price: 0, originalPrice: 0, stock: 0, status: 'off', image: '' })
}

const removeSpec = (index) => {
  form.specs.splice(index, 1)
}

/* ===== 商品颜色 ===== */
const MAX_COLORS = 10

const addColor = () => {
  if (form.colors.length >= MAX_COLORS) {
    ElMessage.warning(`最多添加 ${MAX_COLORS} 个颜色`)
    return
  }
  form.colors.push('')
}

const removeColor = (index) => {
  form.colors.splice(index, 1)
}

const handleSpecStockChange = (spec) => {
  if (Number(spec.stock) <= 0) spec.status = 'off'
}

// 正在上传品种图片的行号（null = 无），用于按钮 loading 与禁用
const uploadingSpecImage = ref(null)

// 每个品种只能有一张图（详情页的品种选择块里显示在价格前）
const handleSpecImageUpload = async (file, index) => {
  const spec = form.specs[index]
  if (!spec) return false
  if (!file.type?.startsWith('image/')) {
    ElMessage.warning('请选择图片文件')
    return false
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.warning('图片大小不能超过 5MB')
    return false
  }

  const formData = new FormData()
  formData.append('file', file)
  uploadingSpecImage.value = index
  try {
    const res = await uploadImage(formData)
    const url = res?.url || res
    if (url) spec.image = url
    ElMessage.success('品种图片上传成功')
  } catch (e) {
    // 拦截器已提示
  } finally {
    uploadingSpecImage.value = null
  }
  return false
}

/* ===== 组合套餐 ===== */

const addBundle = () => {
  const bundle = { name: '', price: 0, items: [] }
  // 弹窗里也自动带上本体商品（新建商品尚无 id 时跳过）
  ensureBundleSelf(
    bundle,
    { id: form.id, name: form.name, productId: form.productId, price: form.price, stock: totalStock.value, image: form.image, images: form.images },
    form.merchantId ?? userId
  )
  form.bundles.push(bundle)
}

const removeBundle = (index) => {
  form.bundles.splice(index, 1)
}

const removeBundleItem = (bundle, index) => {
  const it = bundle.items[index]
  if (isSelfItem(it, form)) {
    ElMessage.warning('本体商品是套餐里的自动项，无需也不可移除')
    return
  }
  bundle.items.splice(index, 1)
}

// 空的内容行：套餐里的商品不是必须对应真实商品，可以只填名字与价格
const addItemRow = (bundle) => {
  bundle.items.push({ productId: null, productNo: '', productName: '', merchantId: 0, price: 0, stock: 0, image: '', quantity: 1 })
}

/* ===== 组合套餐（在商品编辑弹窗内维护，列表不再内嵌） ===== */

// 当前商品的快照：作为套餐内含的本体项（套餐名/价之外的固定一份）
const currentProductSnapshot = (src, merchantId) => {
  const image = src.image || (Array.isArray(src.images) && src.images[0]) || ''
  return {
    productId: Number(src.id),
    productNo: String(src.productId ?? '').trim(),
    productName: String(src.name ?? '').trim(),
    merchantId: Number(merchantId) || 0,
    price: Number(src.price) || 0,
    stock: Number(src.stock) || 0,
    image: image || '',
    quantity: 1
  }
}

// 确保套餐 items 里含有本体商品：自动加入（无需手动选择），缺了就补在首位
const ensureBundleSelf = (bundle, self, merchantId) => {
  if (!self || self.id == null) return
  if (!Array.isArray(bundle.items)) bundle.items = []
  const has = bundle.items.some((it) => Number(it.productId) === Number(self.id))
  if (!has) bundle.items.unshift(currentProductSnapshot(self, merchantId))
}

// 套餐项是否是「本体商品」：它是每次自动加入的核心项，标出来且不可移除
const isSelfItem = (it, self) => !!it && self && it.productId != null && Number(it.productId) === Number(self.id)

/**
 * 把某张多图设为封面主图。
 * 主图决定列表页 / 购物车 / 订单里显示哪张，不能让卖家只在首次上传时定死；
 * 设为封面后把它从多图里摘掉，避免详情页画廊出现两张一样的图。
 * （原主图不回填：要换回来，重新点一次即可）
 */
const setMainImage = (index) => {
  const url = form.images[index]
  if (!url) return
  form.images.splice(index, 1)
  form.image = url
  ElMessage.success('已设为主图')
}

// 图片预览
const previewVisible = ref(false)
const previewUrl = ref('')
const handlePreview = (url) => {
  previewUrl.value = url
  previewVisible.value = true
}

/* ===== 商品只读详情（列表「详情」按钮） ===== */

const detailVisible = ref(false)
const detailRow = ref(null)

// 商品评价区：打开详情时按商品拉一次公开评价（均分 / 好评率 / 列表）
const detailReviewsLoading = ref(false)
const detailReviews = ref([])
const detailReviewSummary = ref(null) // { total, avg, goodRate }

// 评价相关的展示辅助（星级 / 昵称 / 日期 / 图片）
const reviewStars = (rating) => {
  const r = Math.max(0, Math.min(5, Number(rating) || 0))
  return '★'.repeat(Math.floor(r)) + '☆'.repeat(5 - Math.floor(r))
}
const reviewNick = (r) => {
  const u = r?.user
  return (u && (u.nickname || u.username)) || '匿名买家'
}
const reviewDate = (t) => {
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const reviewImgs = (r) =>
  (Array.isArray(r?.images) ? r.images : []).filter((u) => u && typeof u === 'string')

const loadDetailReviews = async (productId) => {
  detailReviewsLoading.value = true
  detailReviews.value = []
  detailReviewSummary.value = null
  try {
    const res = await getProductReviews(productId, { page: 1, pageSize: 20 })
    const list = Array.isArray(res?.list) ? res.list : []
    detailReviews.value = list
    const total = Number(res?.totalCount ?? res?.total ?? list.length)
    const good = Number(res?.tiers?.good ?? 0)
    detailReviewSummary.value = {
      total,
      avg: Number(res?.avgRating) || 0,
      // 好评率 = 好评 / 总数；0 条时显示 --
      goodRate: total ? Math.round((good / total) * 100) + '%' : '--'
    }
  } catch (e) {
    // 拦截器已提示；评价拉不到不影响商品详情其它部分
    detailReviews.value = []
    detailReviewSummary.value = null
  } finally {
    detailReviewsLoading.value = false
  }
}

const openDetail = (row) => {
  detailRow.value = row
  detailActiveIndex.value = 0
  detailActiveSection.value = ''
  Object.keys(detailCollapsed).forEach((k) => delete detailCollapsed[k])
  detailVisible.value = true
  // 独立异步拉评价，不阻塞详情主体与导航（失败只影响评价区）
  loadDetailReviews(row.id)
  nextTick(syncDetailNav)
}

// 详情里主图 + 多图合成一组可切换的画廊（预览时能左右滑动）
const detailImages = computed(() => {
  const row = detailRow.value
  if (!row) return []
  return [row.image, ...(Array.isArray(row.images) ? row.images : [])].filter(Boolean)
})

// ===== 分区导航 + 规格 / 套餐 / 介绍（镜像管理端详情样式） =====
const detailActiveIndex = ref(0)
const detailBodyRef = ref(null)
const detailActiveSection = ref('')
const detailCollapsed = reactive({})

const detailActiveImage = computed(
  () => detailImages.value[detailActiveIndex.value] || ''
)
const detailSpecs = computed(() =>
  Array.isArray(detailRow.value?.specs) ? detailRow.value.specs : []
)
const detailBundles = computed(() =>
  Array.isArray(detailRow.value?.bundles) ? detailRow.value.bundles : []
)
const detailDescriptionImages = computed(() =>
  (Array.isArray(detailRow.value?.descriptionImages)
    ? detailRow.value.descriptionImages
    : []
  ).filter((u) => typeof u === 'string' && u)
)
const detailDescription = computed(() => {
  const raw = detailRow.value?.description
  return typeof raw === 'string' ? raw.trim() : ''
})

const specPriceRange = computed(() => {
  const prices = detailSpecs.value
    .map((s) => Number(s?.price))
    .filter((n) => !Number.isNaN(n))
  if (!prices.length) return null
  return { min: Math.min(...prices), max: Math.max(...prices) }
})

const bundleOriginTotal = (bundle) =>
  (Array.isArray(bundle?.items) ? bundle.items : []).reduce(
    (sum, item) => sum + Number(item?.price || 0) * Number(item?.quantity || 1),
    0
  )

const isDetailSelfItem = (item) => {
  if (!item || !detailRow.value) return false
  return Number(item.productId) === Number(detailRow.value.id)
}

const getCondition = (val) =>
  val === 'new'
    ? { label: '全新', type: 'success' }
    : { label: '二手', type: 'info' }

// 库存档位：0 缺货 / ≤10 偏低 / 其余充足（与管理端同口径）
const stockLevel = (stock) => {
  const n = Number(stock) || 0
  if (n <= 0) return 'out'
  if (n <= 10) return 'low'
  return 'ok'
}

const stockBarWidth = (stock) => {
  const n = Math.max(0, Number(stock) || 0)
  const list = detailSpecs.value.map((s) => Number(s?.stock) || 0)
  const max = Math.max(20, ...list)
  return Math.max(n > 0 ? 6 : 0, Math.round((n / max) * 100)) + '%'
}

const DETAIL_SPEC_PREVIEW = 6
const DETAIL_BUNDLE_PREVIEW = 2

const visibleSpecs = computed(() =>
  detailCollapsed.specs ? detailSpecs.value.slice(0, DETAIL_SPEC_PREVIEW) : detailSpecs.value
)
const visibleBundles = computed(() =>
  detailCollapsed.bundles
    ? detailBundles.value.slice(0, DETAIL_BUNDLE_PREVIEW)
    : detailBundles.value
)

const detailNavItems = computed(() => {
  const items = []
  if (detailSpecs.value.length) items.push({ key: 'specs', label: '规格品种' })
  if (detailBundles.value.length) items.push({ key: 'bundles', label: '套餐组合' })
  if (detailDescription.value) items.push({ key: 'desc', label: '商品介绍' })
  if (detailDescriptionImages.value.length) items.push({ key: 'descImages', label: '介绍图' })
  items.push({ key: 'reviews', label: '商品评价' })
  items.push({ key: 'basic', label: '基本信息' })
  return items
})

const sectionOffsetTop = (box, el) =>
  el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop

const scrollToDetailSection = (key) => {
  const box = detailBodyRef.value
  if (!box) return
  const target = box.querySelector('[data-section="' + key + '"]')
  if (!target) return
  const navH = box.querySelector('.detail-nav')?.offsetHeight || 0
  box.scrollTo({ top: sectionOffsetTop(box, target) - navH - 8, behavior: 'smooth' })
}

const syncDetailNav = () => {
  const box = detailBodyRef.value
  if (!box) return
  const navH = box.querySelector('.detail-nav')?.offsetHeight || 0
  const maxScroll = box.scrollHeight - box.clientHeight
  if (maxScroll > 0 && box.scrollTop >= maxScroll - 2) {
    detailActiveSection.value = detailNavItems.value[detailNavItems.value.length - 1]?.key || ''
    return
  }
  const anchor = box.scrollTop + navH + 24
  let current = detailNavItems.value[0]?.key || ''
  for (const item of detailNavItems.value) {
    const el = box.querySelector('[data-section="' + item.key + '"]')
    if (el && sectionOffsetTop(box, el) <= anchor) current = item.key
  }
  detailActiveSection.value = current
}

const toggleDetailSection = (key) => {
  detailCollapsed[key] = !detailCollapsed[key]
}

const handleSizeChange = (size) => {
  query.pageSize = size
  query.page = 1
  fetchList()
}

const handleCurrentChange = (page) => {
  query.page = page
  fetchList()
}

/* ===== 商品 Excel 一键导入（前端解析 + 逐行创建） ===== */
// 模板列头（中文，* = 必填）。下载模板与解析共用这一份定义，保证表头两边一致。
const IMPORT_COLUMNS = [
  { key: 'name', label: '商品名称*' },
  { key: 'productId', label: '商品编号*' },
  { key: 'price', label: '价格*' },
  { key: 'stock', label: '库存' },
  { key: 'condition', label: '成色' },
  { key: 'status', label: '状态' },
  { key: 'margin', label: '毛利率(%)' },
  { key: 'category', label: '种类' },
  { key: 'description', label: '商品描述' },
  { key: 'image', label: '主图URL' }
]

const importVisible = ref(false)
const importing = ref(false)
const importFileName = ref('')
const importRows = ref([])
// 打开弹窗时拉一次「我的全部商品编号」，预览阶段预检重复编号
const existingIds = ref(new Set())

// 有效（无校验错误且未导入）的行
const validImportRows = computed(() => importRows.value.filter((r) => !r.error && r.imported !== 'ok'))

// 预览区统计：共几行 / 有效几行 / 已导入几件
const importSummaryText = computed(() => {
  const total = importRows.value.length
  if (!total) return ''
  const valid = validImportRows.value.length
  const ok = importRows.value.filter((r) => r.imported === 'ok').length
  return `共 ${total} 行 · 可导入 ${valid} 件${importing.value ? ` · 已导入 ${ok} 件` : ''}`
})

const downloadTemplate = () => {
  const header = IMPORT_COLUMNS.map((c) => c.label)
  // 示例行：给必填与枚举列留一个占位口径，用户照着改即可
  const sample = ['示例商品', 'SP2026001', 199, 10, 'new', 'on', 15, '手机数码', '示例描述', '']
  const ws = XLSX.utils.aoa_to_sheet([header, sample])
  ws['!cols'] = IMPORT_COLUMNS.map((c) => ({ wch: c.key === 'description' ? 36 : 16 }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '商品导入')
  XLSX.writeFile(wb, '商品导入模板.xlsx')
}

const openImport = async () => {
  importVisible.value = true
  importFileName.value = ''
  importRows.value = []
  importing.value = false
  try {
    const res = await getMyProductList({ page: 1, pageSize: 10000 })
    existingIds.value = new Set(
      (Array.isArray(res?.list) ? res.list : []).map((p) => String(p.productId))
    )
  } catch (e) {
    existingIds.value = new Set()
  }
}

// el-upload（auto-upload=false）选中文件时触发；返回 false 阻止默认上传，改由本地解析
const onImportFile = (uploadFile) => {
  const file = uploadFile?.raw || uploadFile
  if (!file) return false
  importFileName.value = file.name
  readFileToRows(file)
  return false
}

const readFileToRows = (file) => {
  const reader = new FileReader()
  reader.onload = (e) => {
    try {
      const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' })
      const sheet = wb.Sheets[wb.SheetNames[0]]
      const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
      importRows.value = buildImportRows(raw)
    } catch (err) {
      ElMessage.error('Excel 解析失败，请确认文件格式')
      importRows.value = []
    }
  }
  reader.readAsArrayBuffer(file)
}

const buildImportRows = (raw) => {
  if (!raw || raw.length < 2) {
    ElMessage.warning('表格里没有可导入的数据（至少需要一行表头 + 一行数据）')
    return []
  }
  // 用表头匹配列位置（容错：模板带 '*' 的列名去掉 '*' 再比，用户删掉 '*' 也能识别）
  const headerRow = raw[0].map((h) => String(h ?? '').trim())
  const colIndex = {}
  IMPORT_COLUMNS.forEach((c) => {
    const i = headerRow.indexOf(c.label.replace('*', ''))
    if (i >= 0) colIndex[c.key] = i
  })
  if (colIndex.name == null) {
    ElMessage.error('未识别到表头，请使用「下载模板」生成的表格填写')
    return []
  }

  const seen = new Map() // 文件内 productId 出现次数，用于标重复行的后半段
  const rows = []
  raw.slice(1).forEach((cells, idx) => {
    const get = (key) => {
      const i = colIndex[key]
      return i == null ? '' : String(cells[i] ?? '').trim()
    }
    const row = {
      index: idx + 2, // 对应 Excel 行号（表头是第 1 行）
      name: get('name'),
      productId: get('productId'),
      price: get('price'),
      stock: get('stock'),
      condition: get('condition'),
      status: get('status'),
      margin: get('margin'),
      category: get('category'),
      description: get('description'),
      image: get('image'),
      error: '',
      imported: '' // '' 未处理 | 'ok' 已创建 | 'fail' 创建失败
    }
    // 整行全空跳过，不入预览
    if (IMPORT_COLUMNS.every((c) => row[c.key] === '')) return
    rows.push(row)
  })

  rows.forEach((row) => {
    const n = (seen.get(row.productId) || 0) + 1
    seen.set(row.productId, n)
    validateImportRow(row, n > 1)
  })
  return rows
}

const validateImportRow = (row, isDupInFile) => {
  const errs = []
  if (!row.name) errs.push('缺少商品名称')
  if (!row.productId) errs.push('缺少商品编号')
  else if (isDupInFile) errs.push('商品编号在文件中重复')
  else if (existingIds.value.has(row.productId)) errs.push('商品编号已存在')

  const price = Number(row.price)
  if (row.price === '' || !Number.isFinite(price) || price < 0) errs.push('价格不是有效数字')

  if (row.stock !== '') {
    const stock = Number(row.stock)
    if (!Number.isFinite(stock) || stock < 0) errs.push('库存不是有效数字')
  }
  if (row.margin !== '') {
    const margin = Number(row.margin)
    if (!Number.isFinite(margin) || margin < 0 || margin > 100) errs.push('毛利率需在 0-100')
  }
  if (row.condition && !['new', 'used', 'refurbished'].includes(row.condition)) errs.push('成色值无效')
  if (row.status && !['on', 'off'].includes(row.status)) errs.push('状态值无效')

  row.error = errs.join('；')
  row.imported = ''
}

// 预览表里按行上传主图：复用现有单图上传接口，成功后写回该行的 image
const onImportRowImage = async (uploadFile, row) => {
  const file = uploadFile?.raw || uploadFile
  if (!file) return false
  if (!file.type?.startsWith('image/')) {
    ElMessage.warning('请选择图片文件')
    return false
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.warning('图片大小不能超过 5MB')
    return false
  }
  const formData = new FormData()
  formData.append('file', file)
  try {
    const res = await uploadImage(formData)
    row.image = res?.url || res
  } catch (e) {
    // 拦截器已提示
  }
  return false
}

// 与新增商品 handleSubmit 同款 payload 形状（只发导入支持的基础字段）
const buildImportPayload = (row) => {
  const stock = row.stock === '' ? 0 : Number(row.stock)
  const categories = row.category ? [row.category] : []
  return {
    name: row.name,
    productId: row.productId,
    price: Number(row.price),
    stock,
    margin: row.margin === '' ? 0 : Number(row.margin),
    ...(categories.length ? { categories, category: row.category } : {}),
    condition: row.condition || 'new',
    // 库存 0 只能下架，与新增商品一致（后端也会拦）
    status: stock <= 0 ? 'off' : row.status || 'on',
    description: row.description || '',
    image: row.image || ''
  }
}

// 串行逐行创建：一行失败不中断其余行，结束后刷新列表 + 汇总
const startImport = async () => {
  const rows = validImportRows.value
  if (!rows.length || importing.value) return
  importing.value = true
  let ok = 0
  let fail = 0
  for (const row of rows) {
    try {
      await createProduct(buildImportPayload(row))
      row.imported = 'ok'
      row.error = ''
      ok++
    } catch (e) {
      row.imported = 'fail'
      row.error = e?.message || '创建失败'
      fail++
    }
  }
  importing.value = false
  await fetchList()
  const skipped = importRows.value.filter((r) => r.error && !r.imported).length
  const msg = fail
    ? `导入完成：成功 ${ok} 件，失败 ${fail} 件${skipped ? `，跳过 ${skipped} 行` : ''}`
    : `导入成功 ${ok} 件`
  ElMessage[fail || skipped ? 'warning' : 'success'](msg)
}

onMounted(fetchList)
</script>

<template>
  <div class="products-page">
    <!-- 页面头部：标题 + 关键指标 + 主操作 -->
    <div class="page-head">
      <div class="page-head__main">
        <div class="page-head__title">
          {{ isBundleMode ? '组合套餐' : '商品管理' }}
          <span class="product-count">{{ isBundleMode ? `可配置套餐 ${total} 件` : `在售商品 ${total} 件` }}</span>
        </div>
        <div class="page-head__desc" v-if="!isBundleMode">
          维护商品信息、价格与库存，并按当前筛选范围汇总库存货值
        </div>
        <div class="page-head__desc" v-else>
          商品编辑弹窗的「组合套餐」栏中维护套装与组合价：前台详情页选中后整套加购
        </div>
      </div>
      <div class="page-head__actions">
        <span
          v-if="!isBundleMode"
          class="stock-value"
          title="当前筛选范围内商品库存与各品种库存之和"
        >
          库存总数 <b>{{ stockCount }}</b>
        </span>
        <span
          class="stock-value"
          title="当前筛选范围内全部商品的「单价 × 库存」之和"
        >
          库存总价 <b>¥{{ formatMoney(stockValue) }}</b>
        </span>
        <el-button type="primary" :icon="Plus" @click="openCreate">
          新增商品
        </el-button>
        <el-button v-if="!isBundleMode" :icon="Download" @click="downloadTemplate">
          下载模板
        </el-button>
        <el-button v-if="!isBundleMode" :icon="Upload" @click="openImport">
          导入商品
        </el-button>
      </div>
    </div>

    <div class="panel">
      <!-- 搜索栏 -->
      <div class="search-bar">
        <el-input
          v-model="query.keyword"
          placeholder="商品名称"
          clearable
          style="width: 200px"
          @keyup.enter="handleSearch"
        />
        <el-select
          v-model="query.category"
          placeholder="分类"
          clearable
          filterable
          style="width: 140px"
        >
          <el-option
            v-for="c in categoryOptions"
            :key="c"
            :label="c"
            :value="c"
          />
        </el-select>
        <el-select
          v-model="query.condition"
          placeholder="成色"
          clearable
          style="width: 120px"
        >
          <el-option label="全新" value="new" />
          <el-option label="二手" value="used" />
        </el-select>
        <el-select
          v-model="query.status"
          placeholder="状态"
          clearable
          style="width: 120px"
        >
          <el-option
            v-for="item in shelfStatusOptions"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
        <el-button type="primary" :icon="Search" @click="handleSearch">
          查询
        </el-button>
        <el-button :icon="Refresh" @click="handleReset">重置</el-button>
        <template v-if="!isBundleMode">
          <el-button
            type="success"
            :loading="batchUpdating"
            :disabled="!selectedRows.length"
            @click="handleBatchShelfUpdate('on')"
          >批量上架</el-button>
          <el-button
            type="warning"
            :loading="batchUpdating"
            :disabled="!selectedRows.length"
            @click="handleBatchShelfUpdate('off')"
          >批量下架</el-button>
          <el-button
            type="danger"
            :loading="batchDeleting"
            :disabled="!selectedRows.length"
            @click="handleBatchDelete"
          >批量删除</el-button>
          <span v-if="selectedRows.length" class="selection-count">已选 {{ selectedRows.length }} 件</span>
        </template>
      </div>

      <!-- 表格 -->
      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="tableData"
        highlight-current-row
        @selection-change="handleSelectionChange"
        empty-text="暂无商品数据，点击右上角「新增商品」开始添加"
        class="data-table"
      >
        <el-table-column v-if="!isBundleMode" type="selection" width="48" align="center" />
        <el-table-column type="index" label="#" width="56" align="center" />
        <el-table-column label="图片" min-width="0" width="80" align="center">
          <template #default="{ row }">
            <el-image
              v-if="row.image"
              :src="row.image"
              style="width: 60px; height: 60px; border-radius: 6px; cursor: pointer"
              fit="cover"
              :preview-src-list="[row.image]"
              preview-teleported
              hide-on-click-modal
            />
            <span v-else class="no-image">无</span>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="商品名称" min-width="0" show-overflow-tooltip />
        <el-table-column label="上架店员" min-width="0" align="center" show-overflow-tooltip>
          <template #default="{ row }">
            <span :class="{ 'shelf-clerk-empty': !row.createdByName }">
              {{ row.createdByName || '—' }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="品种" min-width="0" align="center">
          <template #default="{ row }">
            <span v-if="Array.isArray(row.specs) && row.specs.length" class="spec-count">
              {{ row.specs.length }} 种
            </span>
            <span v-else class="cat-empty">-</span>
          </template>
        </el-table-column>
        <el-table-column label="商品种类" min-width="0">
          <template #default="{ row }">
            <div v-if="productCategories(row).length" class="cat-tags">
              <el-tag
                v-for="name in productCategories(row)"
                :key="name"
                type="info"
                effect="plain"
                size="small"
              >{{ name }}</el-tag>
            </div>
            <span v-else class="cat-empty">-</span>
          </template>
        </el-table-column>
        <el-table-column label="成色" min-width="0" align="center">
          <template #default="{ row }">
            <el-tag :type="row.condition === 'new' ? 'success' : 'info'">
              {{ row.condition === 'new' ? '全新' : '二手' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="0" align="center">
          <template #default="{ row }">
            <el-tag
              :type="getShelfStatusValue(row.status ?? row.shelfStatus ?? row.isOnSale ?? row.isOnShelf) === 'on' ? 'success' : 'info'"
              :effect="getShelfStatusValue(row.status ?? row.shelfStatus ?? row.isOnSale ?? row.isOnShelf) === 'on' ? 'light' : 'plain'"
              :title="shelfToggleDisabled(row) ? '库存为 0，已自动下架' : ''"
            >
              {{ getShelfStatusLabel(row.status ?? row.shelfStatus ?? row.isOnSale ?? row.isOnShelf) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="price" label="价格" min-width="0" align="right">
          <template #default="{ row }">
            <span class="price">¥{{ formatMoney(row.price) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="库存" min-width="0" align="center">
          <template #default="{ row }">
            <span :class="['stock-val', getProductStockCount(row) === 0 ? 'stock-out' : getProductStockCount(row) <= 5 ? 'stock-low' : '']">
              {{ getProductStockCount(row) }}
            </span>
            <el-tag
              v-if="getProductStockCount(row) === 0"
              size="small"
              type="danger"
              effect="plain"
              style="margin-left: 4px"
            >缺货</el-tag>
            <el-tag
              v-else-if="getProductStockCount(row) <= 5"
              size="small"
              type="warning"
              effect="plain"
              style="margin-left: 4px"
            >低</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="上架时间" min-width="0" align="center">
          <template #default="{ row }">
            <span
              class="shelf-time"
              :class="{ 'shelf-time-off': !isOnShelf(row) }"
              :title="shelfTimeTip(row)"
            >
              {{ shelfTimeText(row) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="300" align="center">
          <template #default="{ row }">
            <span class="shelf-toggle-wrap" :title="shelfToggleTip(row)">
              <el-button
                :type="isOnShelf(row) ? 'warning' : 'success'"
                size="small"
                :disabled="shelfToggleDisabled(row)"
                @click="handleShelfToggle(row)"
              >
                {{ isOnShelf(row) ? '下架' : '上架' }}
              </el-button>
            </span>
            <el-button size="small" :icon="View" @click="openDetail(row)">
              详情
            </el-button>
            <el-button
              type="primary"
              size="small"
              :icon="Edit"
              @click="openEdit(row)"
            >
              编辑
            </el-button>
            <el-button
              type="danger"
              size="small"
              :icon="Delete"
              @click="handleDelete(row)"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.pageSize"
          :page-sizes="[10, 20, 50]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>

    <!-- 新增/编辑弹窗 -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogTitle"
      width="1240px"
      class="product-dialog"
      destroy-on-close
    >
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-width="104px"
        class="product-form"
      >
        <div class="product-form__col">
        <el-form-item label="商品名称" prop="name" class="span-full">
          <el-input v-model="form.name" placeholder="请输入商品名称" />
        </el-form-item>
        <el-form-item label="商品编号" prop="productId" class="span-full">
          <el-input v-model="form.productId" placeholder="请输入商品编号" :readonly="Boolean(form.id)">
            <template #append>
              <el-button v-if="!form.id" :icon="Refresh" @click="form.productId = generateProductId()">
                重新生成
              </el-button>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item label="商品种类" prop="categories" class="span-full">
          <el-cascader
            v-model="categorySel"
            :options="CATEGORY_TREE"
            :props="{ multiple: true, emitPath: false }"
            collapse-tags
            collapse-tags-tooltip
            :max-collapse-tags="3"
            :multiple-limit="MAX_PRODUCT_CATEGORIES"
            placeholder="先选大分类，再选小分类"
            clearable
            style="width: 100%"
          />
          <div class="form-tip">
            多选，最多 {{ MAX_PRODUCT_CATEGORIES }} 个；同一大分类在售出的种类里只计一次
          </div>
        </el-form-item>
        <div class="span-full form-pair">
        <el-form-item label="成色" prop="condition">
          <el-radio-group v-model="form.condition">
            <el-radio value="new">全新</el-radio>
            <el-radio value="used">二手</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="状态" prop="status">
          <el-radio-group v-model="form.status">
            <el-radio value="on">上架</el-radio>
            <el-radio value="off">下架</el-radio>
          </el-radio-group>
        </el-form-item>
        </div>
        <div class="span-full form-pair">
        <el-form-item label="售价" prop="price">
          <el-input-number
            v-model="form.price"
            :min="0"
            :precision="2"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="划线价(原价)">
          <el-input-number
            v-model="form.originalPrice"
            :min="0"
            :precision="2"
            style="width: 100%"
          />
          <div class="form-tip">需 ≥ 售价才生效；买家端售价旁展示「原价」删除线</div>
        </el-form-item>
        <el-form-item label="总库存" prop="stock">
          <el-input-number
            v-if="hasSpecs"
            :model-value="totalStock"
            :min="0"
            :precision="0"
            disabled
            style="width: 100%"
          />
          <el-input-number
            v-else
            v-model="form.stock"
            :min="0"
            :precision="0"
            style="width: 100%"
          />
          <div v-if="hasSpecs" class="form-tip">
            总库存自动 = 各「商品品种」库存之和，无需手填
          </div>
          <div v-else-if="willAutoDelist" class="field-hint">
            <el-icon><WarningFilled /></el-icon>
            库存为 0，保存后将自动下架（补货后可再手动上架）
          </div>
        </el-form-item>
        <el-form-item label="单用户限购">
          <el-input-number
            v-model="form.perLimit"
            :min="0"
            :precision="0"
            style="width: 100%"
          />
          <div class="form-tip">0 = 不限购；买家下单时按「每人累计已购」拦截</div>
        </el-form-item>
        </div>
        <el-form-item label="品牌" class="span-full">
          <div class="brand-field">
            <el-select
              v-model="form.brandId"
              filterable
              clearable
              placeholder="选择或搜索品牌"
              style="min-width: 260px"
              @change="onBrandSelect"
            >
              <el-option
                v-for="b in brandOptions"
                :key="b.id"
                :label="b.name"
                :value="b.id"
              />
            </el-select>
            <el-button size="default" @click="brandDialogVisible = true">
              <el-icon><Plus /></el-icon>新增品牌
            </el-button>
            <span v-if="form.brandId && form.brandName" class="brand-meta">
              {{ form.brandName }}
              <el-tooltip v-if="selectedBrandAuth" content="品牌授权" :show-after="300">
                <el-icon class="brand-auth-ico"><CircleCheck /></el-icon>
              </el-tooltip>
            </span>
          </div>
          <div class="form-tip">品牌来自全局共享字典，新增需平台审核后生效</div>
        </el-form-item>
        <el-form-item label="毛利率" class="span-full">
          <el-input-number
            v-model="form.margin"
            :min="0"
            :max="100"
            :precision="1"
            controls-position="right"
            style="width: 100%"
          />
          <div class="form-tip">
            纯利 ≈ 销售额 × 毛利率 %，首页统计图可切换「纯利」查看
          </div>
        </el-form-item>
        <el-form-item label="商品主图" class="span-full">
          <el-upload
            :show-file-list="false"
            :before-upload="handleUpload"
            accept="image/*"
            :disabled="uploading"
          >
            <div v-if="form.image" class="upload-preview">
              <el-image :src="form.image" style="width: 100px; height: 100px" fit="cover" />
              <div class="upload-mask" @click.stop="handlePreview(form.image)">
                <el-icon><View /></el-icon>
                <span>预览</span>
              </div>
            </div>
            <el-button v-else type="primary" plain :loading="uploading">
              {{ uploading ? '上传中...' : '点击上传' }}
            </el-button>
          </el-upload>
        </el-form-item>

        <!-- 商品多图：详情页会把「主图 + 这里这些图」做成一排可切换的画廊 -->
        <el-form-item label="商品多图" class="span-full">
          <div class="gallery-field">
            <div class="gallery-list">
              <div
                v-for="(url, i) in form.images"
                :key="`${url}-${i}`"
                class="gallery-item"
              >
                <el-image :src="url" fit="cover" />
                <div class="gallery-mask">
                  <span @click.stop="handlePreview(url)">预览</span>
                  <span @click.stop="setMainImage(i)">设主图</span>
                  <span class="is-danger" @click.stop="removeImage(i)">删除</span>
                </div>
              </div>

              <el-upload
                v-if="form.images.length < MAX_IMAGES"
                :show-file-list="false"
                :auto-upload="false"
                :on-change="handleImagesChange"
                accept="image/*"
                multiple
                :disabled="uploadingImages"
                class="gallery-upload"
              >
                <div class="gallery-add">
                  <span v-if="uploadingImages">上传中…</span>
                  <el-icon v-else><Plus /></el-icon>
                </div>
              </el-upload>
            </div>
            <div class="field-hint">
              最多 {{ MAX_IMAGES }} 张（不含主图），详情页会做成可切换的画廊
            </div>
          </div>
        </el-form-item>

        <div class="span-full form-pair intro-pair">
        <el-form-item label="商品介绍图">
          <div class="gallery-field">
            <div class="gallery-list">
              <div
                v-for="(url, i) in form.descriptionImages"
                :key="`${url}-${i}`"
                class="gallery-item"
              >
                <el-image :src="url" fit="cover" />
                <div class="gallery-mask">
                  <span @click.stop="handlePreview(url)">预览</span>
                  <span class="is-danger" @click.stop="removeDescriptionImage(i)">删除</span>
                </div>
              </div>

              <el-upload
                v-if="form.descriptionImages.length < MAX_DESCRIPTION_IMAGES"
                :show-file-list="false"
                :auto-upload="false"
                :on-change="handleDescriptionImagesChange"
                accept="image/*"
                multiple
                :disabled="uploadingDescriptionImages"
                class="gallery-upload"
              >
                <div class="gallery-add">
                  <span v-if="uploadingDescriptionImages">上传中…</span>
                  <el-icon v-else><Plus /></el-icon>
                </div>
              </el-upload>
            </div>
            <div class="field-hint">
              最多 {{ MAX_DESCRIPTION_IMAGES }} 张，展示在顾客端商品介绍中；单张不超过 5MB
            </div>
          </div>
        </el-form-item>

        <el-form-item label="描述">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="3"
            placeholder="请输入商品描述"
          />
        </el-form-item>
        </div>

        </div>
        <!-- 组合套餐：本商品 + 关联商品组成的套装与组合价，前台详情页右侧「一键加购」整套 -->
        <div class="product-form__aside">
          <!-- 商品颜色：商品属性，风格与下方商品品种面板一致 -->
          <div class="aside-section">
            <div class="aside-head">
              <span class="aside-title">商品颜色</span>
              <span class="aside-sub">可填多个，可留空；保存后随商品展示</span>
            </div>
            <div class="spec-field">
              <div v-for="(_, i) in form.colors" :key="i" class="spec-row">
                <el-input
                  v-model="form.colors[i]"
                  placeholder="如：黑色 / 红色 / 蓝色"
                  class="spec-name"
                  maxlength="50"
                />
                <el-button type="danger" plain size="small" @click="removeColor(i)">
                  删除
                </el-button>
              </div>
              <el-button size="small" :icon="Plus" @click="addColor">
                添加颜色
              </el-button>
              <div class="form-tip">
                最多 {{ MAX_COLORS }} 个，每个颜色一行、可单独删除
              </div>
            </div>
          </div>
          <!-- 商品品种：前台按品种联动价格、库存、缺货 -->
          <div class="aside-section">
            <div class="aside-head">
              <span class="aside-title">商品品种</span>
              <span class="aside-sub">不填则为单一规格；前台选中后价格、库存、缺货状态联动</span>
            </div>
            <div class="spec-field">
              <div v-for="(spec, i) in form.specs" :key="i" class="spec-row">
                <el-input
                  v-model="spec.name"
                  placeholder="品种名，如 黑色 128G"
                  class="spec-name"
                />
                <el-input-number
                  v-model="spec.price"
                  :min="0"
                  :precision="2"
                  :controls="false"
                  placeholder="价格"
                  style="width: 90px"
                />
                <el-input-number
                  v-model="spec.originalPrice"
                  :min="0"
                  :precision="2"
                  :controls="false"
                  placeholder="原价"
                  style="width: 90px"
                />
                <el-input-number
                  v-model="spec.stock"
                  :min="0"
                  :precision="0"
                  :controls="false"
                  placeholder="库存"
                  style="width: 80px"
                  @change="handleSpecStockChange(spec)"
                />
                <el-switch
                  v-model="spec.status"
                  active-value="on"
                  inactive-value="off"
                  inline-prompt
                  active-text="上架"
                  inactive-text="下架"
                  :disabled="Number(spec.stock) <= 0"
                  :title="Number(spec.stock) <= 0 ? '库存为 0，自动下架' : ''"
                />
                <!-- 品种自带图（只能一张）：显示在详情页品种选择块里、价格前面 -->
                <el-upload
                  :show-file-list="false"
                  :before-upload="(f) => handleSpecImageUpload(f, i)"
                  accept="image/*"
                  :disabled="uploadingSpecImage === i"
                  class="spec-img-upload"
                >
                  <div v-if="spec.image" class="spec-img-preview">
                    <el-image :src="spec.image" fit="cover" />
                    <span class="spec-img-del" @click.stop="spec.image = ''">×</span>
                  </div>
                  <div v-else class="spec-img-placeholder">
                    {{ uploadingSpecImage === i ? '…' : '图' }}
                  </div>
                </el-upload>
                <el-button
                  type="danger"
                  plain
                  size="small"
                  @click="removeSpec(i)"
                >
                  删除
                </el-button>
              </div>
              <el-button size="small" :icon="Plus" @click="addSpec">
                添加品种
              </el-button>
              <div class="form-tip">
                每个品种一行：名称、价格、库存与可选缩略图
              </div>
            </div>
          </div>

          <!-- 组合套餐：本商品自动加入，可添加可编辑内容项 -->
          <div class="aside-section">
            <div class="aside-head">
              <span class="aside-title">组合套餐</span>
              <span class="aside-sub">本商品自动加入，可再添加可编辑的套餐内容项</span>
            </div>
            <div class="bundle-field">
            <div v-for="(bundle, bi) in form.bundles" :key="bi" class="bundle-row">
              <div class="bundle-row-head">
                <el-input
                  v-model="bundle.name"
                  placeholder="套餐名，如 超值办公套装"
                  style="width: 200px"
                />
                <span class="bundle-price-auto">价格 = 品种价 + 组合商品价</span>
                <el-button type="danger" plain size="small" @click="removeBundle(bi)">
                  删除套餐
                </el-button>
              </div>

              <div v-for="(it, ii) in bundle.items" :key="ii" class="bundle-item-row">
                <el-image v-if="it.image" :src="it.image" fit="cover" class="bundle-item-img" />
                <el-input
                  v-model="it.productName"
                  placeholder="商品名"
                  class="bundle-item-name"
                />
                <el-tag v-if="isSelfItem(it, form)" size="small" type="success" effect="light" class="self-tag">
                  本商品
                </el-tag>
                <el-input-number
                  v-model="it.price"
                  :min="0"
                  :precision="2"
                  controls-position="right"
                  class="bundle-item-price-input"
                />
                <el-input-number
                  v-model="it.quantity"
                  :min="1"
                  :precision="0"
                  :controls="false"
                  size="small"
                  style="width: 64px"
                />
                <el-button
                  link
                  type="danger"
                  size="small"
                  :disabled="isSelfItem(it, form)"
                  title="本体商品自动加入套餐，不可移除"
                  @click="removeBundleItem(bundle, ii)"
                >
                  移除
                </el-button>
              </div>

              <el-button
                size="small"
                type="success"
                plain
                :icon="Plus"
                @click="addItemRow(bundle)"
              >
                添加商品
              </el-button>
            </div>
            <el-button size="small" :icon="Plus" @click="addBundle">
              添加套餐
            </el-button>
            <div class="form-tip">
              套餐用于详情页右侧展示与选购：本商品自动加入，可再添加可编辑的套餐内容项；不填则为无套餐商品
            </div>
          </div>
          </div>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="submitting"
          :disabled="uploadingDescriptionImages"
          @click="handleSubmit"
        >
          确定
        </el-button>
      </template>
    </el-dialog>

    <!-- 新增品牌：（选填授权图；提交后进平台审核，通过前仅自己可见可选用） -->
    <el-dialog
      v-model="brandDialogVisible"
      title="新增品牌"
      width="min(440px, 92vw)"
      destroy-on-close
    >
      <el-form :model="newBrand" label-width="0">
        <el-form-item>
          <el-input
            v-model="newBrand.name"
            placeholder="品牌名，如 小米 / 华为"
            maxlength="100"
          />
        </el-form-item>
        <el-form-item label="品牌授权（选填）">
          <el-upload
            :show-file-list="false"
            :before-upload="handleBrandAuthUpload"
            accept="image/*"
          >
            <div v-if="newBrand.authImage" class="auth-upload-preview">
              <el-image :src="newBrand.authImage" fit="cover" style="width: 100px; height: 64px" />
              <span class="auth-upload-del" @click.stop="newBrand.authImage = ''">×</span>
            </div>
            <el-button v-else type="primary" plain :loading="newBrand.uploadingAuth">
              {{ newBrand.uploadingAuth ? '上传中…' : '上传授权图' }}
            </el-button>
          </el-upload>
          <div class="form-tip">部分平台要求提供品牌授权才能上架品牌商品；先传图片，审核时一并核验</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="brandDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="brandSubmitting" @click="submitBrand">
          提交审核
        </el-button>
      </template>
    </el-dialog>

    <!-- 商品 Excel 一键导入 -->
    <el-dialog
      v-model="importVisible"
      title="商品 Excel 一键导入"
      width="min(1080px, 94vw)"
      class="product-import-dialog"
      top="6vh"
      destroy-on-close
    >
      <div class="import-head">
        <el-link type="primary" :underline="false" style="margin-right: 12px" @click="downloadTemplate">
          <el-icon style="vertical-align: -2px"><Download /></el-icon>&nbsp;下载模板
        </el-link>
        <span class="import-head-tip">填好表格后上传，逐行校验、确认后一键创建。</span>
      </div>

      <el-upload
        drag
        accept=".xlsx,.xls"
        :show-file-list="false"
        :auto-upload="false"
        :on-change="onImportFile"
      >
        <el-icon class="el-icon--upload"><Upload /></el-icon>
        <div class="el-upload__text">将 Excel 拖到此处，或<em>点击选择文件</em></div>
        <template #tip>
          <div class="el-upload__tip">
            仅支持 .xlsx / .xls；表头用模板样式。图片可填「主图URL」列，或在下方预览表里按行上传。
          </div>
        </template>
      </el-upload>

      <div v-if="importFileName" class="import-file-name">已选择：{{ importFileName }}</div>
      <div v-if="importRows.length" class="import-summary">
        {{ importSummaryText }}
      </div>

      <el-table
        v-if="importRows.length"
        :data="importRows"
        border
        max-height="42vh"
        size="small"
        class="import-table"
      >
        <el-table-column label="行" width="56" align="center">
          <template #default="{ row }">{{ row.index }}</template>
        </el-table-column>
        <el-table-column label="主图" width="92">
          <template #default="{ row }">
            <el-upload
              class="import-img-upload"
              :show-file-list="false"
              :auto-upload="false"
              :before-upload="(f) => onImportRowImage(f, row)"
              style="width: 44px; height: 44px"
            >
              <img v-if="row.image" class="import-img" :src="row.image" alt="主图" />
              <div v-else class="import-img-add">＋</div>
            </el-upload>
          </template>
        </el-table-column>
        <el-table-column label="名称" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">{{ row.name || '—' }}</template>
        </el-table-column>
        <el-table-column label="编号" min-width="110" show-overflow-tooltip>
          <template #default="{ row }">{{ row.productId || '—' }}</template>
        </el-table-column>
        <el-table-column label="价格" width="86" align="right">
          <template #default="{ row }">{{ row.price }}</template>
        </el-table-column>
        <el-table-column label="库存" width="64" align="right">
          <template #default="{ row }">{{ row.stock === '' ? 0 : row.stock }}</template>
        </el-table-column>
        <el-table-column label="成色" width="76" align="center">
          <template #default="{ row }">{{ row.condition || 'new' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="60" align="center">
          <template #default="{ row }">{{ row.status || 'on' }}</template>
        </el-table-column>
        <el-table-column label="种类" min-width="90" show-overflow-tooltip>
          <template #default="{ row }">{{ row.category || '' }}</template>
        </el-table-column>
        <el-table-column label="校验" min-width="180">
          <template #default="{ row }">
            <el-tag v-if="row.imported === 'ok'" type="success" size="small">已创建</el-tag>
            <el-tag v-else-if="row.imported === 'fail'" type="danger" size="small">失败</el-tag>
            <span v-else-if="row.error" class="import-err">{{ row.error }}</span>
            <span v-else class="import-ok">✓</span>
          </template>
        </el-table-column>
      </el-table>

      <div v-else-if="importFileName" class="import-empty">该表格没有可导入的数据</div>

      <template #footer>
        <el-button @click="importVisible = false">关闭</el-button>
        <el-button
          type="primary"
          :loading="importing"
          :disabled="!validImportRows.length"
          @click="startImport"
        >
          开始导入{{ validImportRows.length ? `（${validImportRows.length} 件）` : '' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 商品只读详情（列表「详情」按钮） -->
    <el-dialog
      v-model="detailVisible"
      width="min(860px, 94vw)"
      destroy-on-close
      class="product-detail-dialog"
      top="6vh"
      :close-on-click-modal="false"
    >
      <template #header>
        <div class="detail-dialog-header">
          <span class="detail-dialog-bar"></span>
          <h3>商品详情</h3>
          <el-tag
            v-if="productCategories(detailRow).length"
            type="info"
            effect="plain"
            size="small"
          >
            {{ productCategories(detailRow)[0] }}
          </el-tag>
        </div>
      </template>
      <div
        ref="detailBodyRef"
        class="detail-body"
        @scroll.passive="syncDetailNav"
      >
        <template v-if="detailRow">
          <!-- ① 概览：主图 + 名称 + 编号 + 价格 + 指标 -->
          <div class="detail-header">
            <el-image
              v-if="detailActiveImage"
              :src="detailActiveImage"
              fit="cover"
              class="detail-image"
              :preview-src-list="detailImages"
              :initial-index="detailActiveIndex"
              preview-teleported
              hide-on-click-modal
            />
            <div v-else class="detail-image detail-image-empty">暂无图片</div>
            <div class="detail-title">
              <h3>{{ detailRow.name || '未命名商品' }}</h3>
              <p class="detail-no">
                <span class="detail-no-label">商品编号</span>
                {{ detailRow.productId || '-' }}
              </p>
              <div class="detail-price-row">
                <span class="detail-price">
                  <i class="detail-price-symbol">¥</i>{{ formatMoney(detailRow.price) }}
                </span>
                <span
                  v-if="specPriceRange && specPriceRange.min !== specPriceRange.max"
                  class="detail-price-hint"
                >
                  规格价 {{ formatMoney(specPriceRange.min) }} ~ {{ formatMoney(specPriceRange.max) }}
                </span>
              </div>
              <div class="detail-metrics">
                <span class="metric" :class="'is-' + stockLevel(detailRow.stock)">
                  <em>库存</em>
                  <b>{{ getProductStockCount(detailRow) }}</b>
                </span>
                <span class="metric">
                  <em>状况</em>
                  <b>{{ getCondition(detailRow.condition).label }}</b>
                </span>
                <span class="metric" :class="isOnShelf(detailRow) ? 'is-ok' : 'is-out'">
                  <em>状态</em>
                  <b>{{ isOnShelf(detailRow) ? '已上架' : '已下架' }}</b>
                </span>
              </div>
            </div>
          </div>

          <!-- 多图画廊：点缩略图切换左边大图 -->
          <div v-if="detailImages.length > 1" class="detail-gallery">
            <div
              v-for="(url, idx) in detailImages"
              :key="url + '-' + idx"
              class="detail-gallery-item"
              :class="{ 'is-active': idx === detailActiveIndex }"
              @click="detailActiveIndex = idx"
            >
              <img :src="url" alt="商品图片" />
            </div>
            <span class="detail-gallery-count">共 {{ detailImages.length }} 张</span>
          </div>

          <!-- 分区导航：吸顶，跳转 + 高亮 -->
          <nav v-if="detailNavItems.length > 1" class="detail-nav">
            <button
              v-for="item in detailNavItems"
              :key="item.key"
              type="button"
              class="detail-nav-item"
              :class="{ 'is-active': detailActiveSection === item.key }"
              @click="scrollToDetailSection(item.key)"
            >
              {{ item.label }}
            </button>
          </nav>

          <!-- ② 规格品种：卡片网格 -->
          <section v-if="detailSpecs.length" data-section="specs" class="detail-section">
            <div class="section-head">
              <span class="section-bar"></span>
              <h4>规格品种</h4>
              <span class="section-count">
                {{ detailSpecs.length }} 种
                <template v-if="detailCollapsed.specs">
                  · 显示前 {{ visibleSpecs.length }}
                </template>
              </span>
            </div>
            <div class="spec-grid">
              <div
                v-for="(spec, idx) in visibleSpecs"
                :key="spec.name + '-' + idx"
                class="spec-card"
                :class="'is-' + stockLevel(spec.stock)"
              >
                <div class="spec-thumb">
                  <img v-if="spec.image" :src="spec.image" alt="规格图" />
                  <span v-else class="spec-thumb-empty">无图</span>
                </div>
                <div class="spec-info">
                  <p class="spec-name" :title="spec.name">{{ spec.name || '未命名规格' }}</p>
                  <p class="spec-price">¥{{ formatMoney(spec.price) }}</p>
                  <div class="spec-stock">
                    <span class="stock-label">库存</span>
                    <b>{{ spec.stock ?? 0 }}</b>
                    <span class="stock-bar">
                      <i
                        :class="'is-' + stockLevel(spec.stock)"
                        :style="{ width: stockBarWidth(spec.stock) }"
                      ></i>
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <button
              v-if="detailSpecs.length > DETAIL_SPEC_PREVIEW"
              type="button"
              class="section-toggle"
              @click="toggleDetailSection('specs')"
            >
              {{ detailCollapsed.specs ? `展开全部 ${detailSpecs.length} 种` : '收起' }}
              <span class="toggle-arrow" :class="{ 'is-open': !detailCollapsed.specs }">▾</span>
            </button>
          </section>

          <!-- ③ 套餐组合 -->
          <section v-if="detailBundles.length" data-section="bundles" class="detail-section">
            <div class="section-head">
              <span class="section-bar"></span>
              <h4>套餐组合</h4>
              <span class="section-count">
                {{ detailBundles.length }} 套
                <template v-if="detailCollapsed.bundles">
                  · 显示前 {{ visibleBundles.length }}
                </template>
              </span>
            </div>
            <div class="bundle-list">
              <div
                v-for="(bundle, bIdx) in visibleBundles"
                :key="bundle.name + '-' + bIdx"
                class="bundle-card"
              >
                <div class="bundle-head">
                  <span class="bundle-name">{{ bundle.name || '未命名套餐' }}</span>
                  <span class="bundle-badge">{{ (Array.isArray(bundle.items) ? bundle.items : []).length }} 件商品</span>
                  <span v-if="bundle.price" class="bundle-price">
                    <i class="bundle-price-symbol">¥</i>{{ formatMoney(bundle.price) }}
                    <em
                      v-if="bundleOriginTotal(bundle) > Number(bundle.price)"
                      class="bundle-save"
                    >
                      省 ¥{{ formatMoney(bundleOriginTotal(bundle) - Number(bundle.price)) }}
                    </em>
                  </span>
                </div>
                <ul class="bundle-items">
                  <li
                    v-for="(item, iIdx) in (Array.isArray(bundle.items) ? bundle.items : [])"
                    :key="iIdx"
                    class="bundle-item"
                    :class="{ 'is-self': isDetailSelfItem(item) }"
                  >
                    <div class="bundle-item-thumb">
                      <img v-if="item.image" :src="item.image" alt="套餐商品图" />
                    </div>
                    <span class="bundle-item-name" :title="item.productName">
                      {{ item.productName || '未知商品' }}
                      <em v-if="isDetailSelfItem(item)" class="bundle-item-self">本商品</em>
                    </span>
                    <span class="bundle-item-qty">×{{ item.quantity || 1 }}</span>
                    <span class="bundle-item-price">¥{{ formatMoney(item.price) }}</span>
                  </li>
                </ul>
              </div>
            </div>
            <button
              v-if="detailBundles.length > DETAIL_BUNDLE_PREVIEW"
              type="button"
              class="section-toggle"
              @click="toggleDetailSection('bundles')"
            >
              {{ detailCollapsed.bundles ? `展开全部 ${detailBundles.length} 套` : '收起' }}
              <span class="toggle-arrow" :class="{ 'is-open': !detailCollapsed.bundles }">▾</span>
            </button>
          </section>

          <!-- ④ 商品介绍 -->
          <section v-if="detailDescription" data-section="desc" class="detail-section">
            <div class="section-head">
              <span class="section-bar"></span>
              <h4>商品介绍</h4>
            </div>
            <div class="desc-text">{{ detailDescription }}</div>
          </section>

          <!-- ⑤ 介绍图 -->
          <section v-if="detailDescriptionImages.length" data-section="descImages" class="detail-section">
            <div class="section-head">
              <span class="section-bar"></span>
              <h4>介绍图</h4>
              <span class="section-count">{{ detailDescriptionImages.length }} 张</span>
            </div>
            <div class="desc-images">
              <el-image
                v-for="(url, idx) in detailDescriptionImages"
                :key="url + '-' + idx"
                :src="url"
                fit="contain"
                class="desc-image"
                :preview-src-list="detailDescriptionImages"
                :initial-index="idx"
                preview-teleported
                hide-on-click-modal
              />
            </div>
          </section>

          <!-- ⑥ 基本信息 -->
          <!-- 商品评价：均分 + 好评率 + 最近评价列表（公开接口，按商品拉取） -->
          <section data-section="reviews" class="detail-section">
            <div class="section-head">
              <span class="section-bar"></span>
              <h4>商品评价</h4>
              <span v-if="detailReviewSummary" class="section-count">
                共 {{ detailReviewSummary.total }} 条
              </span>
            </div>

            <div v-if="detailReviewsLoading" class="detail-empty">评价加载中…</div>

            <template v-else-if="detailReviews.length">
              <!-- 汇总：均分 / 好评率 -->
              <div class="detail-reviews-summary">
                <span class="dr-sum-item">
                  <em>平均评分</em>
                  <b>{{ detailReviewSummary?.avg ? detailReviewSummary.avg.toFixed(1) : '--' }}</b>
                </span>
                <span class="dr-sum-driver"></span>
                <span class="dr-sum-item">
                  <em>好评率</em>
                  <b>{{ detailReviewSummary?.goodRate || '--' }}</b>
                </span>
              </div>

              <div class="detail-reviews-list">
                <div v-for="r in detailReviews" :key="r.id" class="dr-item">
                  <div class="dr-top">
                    <span class="dr-avatar">{{ reviewNick(r).charAt(0) }}</span>
                    <span class="dr-name">{{ reviewNick(r) }}</span>
                    <span class="dr-stars">{{ reviewStars(r.rating) }}</span>
                    <span class="dr-date">{{ reviewDate(r.createdAt) }}</span>
                  </div>
                  <p v-if="r.content" class="dr-content">{{ r.content }}</p>
                  <div v-if="reviewImgs(r).length" class="dr-imgs">
                    <el-image
                      v-for="(img, i) in reviewImgs(r)"
                      :key="i"
                      :src="img"
                      :preview-src-list="reviewImgs(r)"
                      :initial-index="i"
                      fit="cover"
                      class="dr-img"
                      preview-teleported
                      hide-on-click-modal
                    />
                  </div>
                </div>
              </div>
            </template>

            <div v-else class="detail-empty">暂无买家评价</div>
          </section>

          <section data-section="basic" class="detail-section">
            <div class="section-head">
              <span class="section-bar"></span>
              <h4>基本信息</h4>
            </div>
            <el-descriptions :column="2" border class="detail-desc">
              <el-descriptions-item label="商品编号">{{ detailRow.productId || '-' }}</el-descriptions-item>
              <el-descriptions-item label="价格">
                <span class="price-text">¥{{ formatMoney(detailRow.price) }}</span>
              </el-descriptions-item>
              <el-descriptions-item label="库存">{{ getProductStockCount(detailRow) }}</el-descriptions-item>
                <el-descriptions-item label="毛利率">{{ Number(detailRow.margin ?? 0) }}%</el-descriptions-item>
              <el-descriptions-item :span="2" label="种类">
                <el-tag
                  v-for="c in productCategories(detailRow)"
                  :key="c"
                  type="info"
                  effect="plain"
                  size="small"
                  style="margin-right: 4px"
                >{{ c }}</el-tag>
                <span v-if="!productCategories(detailRow).length">—</span>
              </el-descriptions-item>
              <el-descriptions-item label="上架状态">
                <el-tag :type="isOnShelf(detailRow) ? 'success' : 'info'" effect="light" size="small">
                  {{ isOnShelf(detailRow) ? '已上架' : '已下架' }}
                </el-tag>
              </el-descriptions-item>
              <el-descriptions-item label="上架店员">{{ detailRow.createdByName || '—' }}</el-descriptions-item>
              <el-descriptions-item label="上架时间">{{ shelfTimeText(detailRow) }}</el-descriptions-item>
              <el-descriptions-item label="创建时间">{{ formatTime(detailRow.createdAt) || '—' }}</el-descriptions-item>
            </el-descriptions>
          </section>
        </template>
      </div>
      <template #footer>
        <el-button class="detail-close-btn" @click="detailVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.products-page {
  width: 100%;
}

/* ---------- 面板 ---------- */
.panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  padding: 20px;
  box-shadow: var(--sh-sm);
}

.product-count {
  display: inline-flex;
  align-items: center;
  height: 21px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--c-brand-100);
  color: var(--c-brand);
  font-size: calc(12px * var(--fs-scale));
  font-weight: 600;
}

.stock-value {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 34px;
  padding: 0 14px;
  border-radius: var(--r-sm);
  background: var(--c-accent-soft);
  border: 1px solid #ffe3c2;
  color: #a06a20;
  font-size: calc(12px * var(--fs-scale));
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.stock-value b {
  font-size: calc(15px * var(--fs-scale));
  font-weight: 700;
  color: #d48806;
  letter-spacing: 0.2px;
}

/* ---------- 搜索栏 ---------- */
.search-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 14px 16px;
  margin-bottom: 16px;
  border-radius: var(--r-md);
  background: var(--bg-soft);
  border: 1px solid var(--line-soft);
}

/* 价格列在 1440 下宽 92px，已接近下限：
   不要再叠加倍宽数字字形（tabular-nums）或加粗到 700，
   否则 "¥121120.00" 会被挤成两行 */
.price {
  color: var(--c-danger);
  font-weight: 600;
}

.shelf-time {
  color: var(--t-2);
  font-size: calc(13px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.shelf-time-off {
  color: var(--t-4);
}

.shelf-clerk-empty {
  color: var(--t-4);
}

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

/* 表格基础样式由 theme.css 统一接管，这里只补本页的行交互 */
.data-table {
  width: 100%;
}

:deep(.data-table .el-checkbox__inner) {
  transform: scale(1.35);
}

:deep(.el-table__row:hover > td.el-table__cell) {
  background: var(--c-brand-50) !important;
}

:deep(.el-table .current-row > td.el-table__cell) {
  background: var(--c-brand-100) !important;
}

/* ---------- 图片上传 ---------- */
.upload-preview {
  position: relative;
  width: 108px;
  height: 108px;
  padding: 4px;
  border: 1px dashed var(--line);
  border-radius: var(--r-md);
  cursor: pointer;
  overflow: hidden;
  transition: border-color 0.2s var(--ease);
}

.upload-preview:hover {
  border-color: var(--c-brand);
}

.upload-preview .el-image {
  border-radius: var(--r-xs);
}

.upload-mask {
  position: absolute;
  inset: 4px;
  border-radius: var(--r-xs);
  background: rgba(11, 31, 56, 0.55);
  color: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: calc(12px * var(--fs-scale));
  opacity: 0;
  transition: opacity 0.2s var(--ease);
}

.upload-preview:hover .upload-mask {
  opacity: 1;
}

.upload-mask .el-icon {
  font-size: calc(20px * var(--fs-scale));
}

/* ---------- 商品多图 ---------- */
.gallery-field {
  width: 100%;
}

.gallery-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

/* 与主图的 .upload-preview 保持同一尺寸，视觉上是一组 */
.gallery-item {
  position: relative;
  width: 100px;
  height: 100px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
}

.gallery-item .el-image {
  width: 100%;
  height: 100%;
}

.gallery-mask {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: rgba(11, 31, 56, 0.58);
  color: #fff;
  font-size: calc(12px * var(--fs-scale));
  opacity: 0;
  transition: opacity 0.2s var(--ease);
}

.gallery-item:hover .gallery-mask {
  opacity: 1;
}

.gallery-mask span {
  cursor: pointer;
}

.gallery-mask span:hover {
  color: var(--c-brand-bright);
}

.gallery-mask .is-danger:hover {
  color: var(--c-danger, #f56c6c);
}

.gallery-add {
  display: grid;
  place-items: center;
  width: 100px;
  height: 100px;
  border: 1px dashed var(--line);
  border-radius: var(--r-md);
  color: var(--t-3);
  cursor: pointer;
  transition: border-color 0.2s var(--ease), color 0.2s var(--ease);
}

.gallery-add:hover {
  border-color: var(--c-brand);
  color: var(--c-brand);
}

.gallery-add .el-icon {
  font-size: calc(22px * var(--fs-scale));
}

.gallery-upload.is-disabled .gallery-add {
  cursor: not-allowed;
  opacity: 0.6;
}

.no-image {
  color: var(--t-4);
  font-size: calc(13px * var(--fs-scale));
}

/* ---------- 库存数值 ---------- */
.stock-val {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.stock-low {
  color: var(--c-warning);
}

.stock-out {
  color: var(--c-danger);
}

/* 「上架/下架」按钮外面套了一层 span，用来给禁用态挂悬停说明。
   注意：Element Plus 的按钮间距靠 `.el-button + .el-button` 相邻选择器实现，
   包一层后这层相邻关系断了，间距得手动补回来，否则按钮会粘在一起 */
.shelf-toggle-wrap {
  display: inline-block;
  vertical-align: middle;
  margin-right: 12px;
}

/* 表单里的补充说明（库存为 0 会触发自动下架） */
.field-hint {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  margin-top: 6px;
  font-size: calc(12px * var(--fs-scale));
  line-height: 1.5;
  color: #e6a23c;
}

/* 多值「商品种类」：一格里可能挂好几个标签，换行居中排，别把列撑爆 */
.cat-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  justify-content: center;
}

.cat-empty {
  color: var(--t-4);
}

.spec-count {
  display: inline-flex;
  height: 21px;
  align-items: center;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--c-brand-100);
  color: var(--c-brand);
  font-size: calc(12px * var(--fs-scale));
  white-space: nowrap;
}

/* 种类数量上限这类补充说明：中性灰，别跟 .field-hint 的橙色告警混在一起 */
.form-tip {
  width: 100%;
  margin-top: 6px;
  font-size: calc(12px * var(--fs-scale));
  line-height: 1.5;
  color: var(--t-3);
}

/* ---------- 弹窗左右分栏 ----------
   左侧：商品基本信息，内部再排两列（短字段并排、长字段整行）
   右侧：商品品种 + 组合套餐两个编辑面板，与左侧等高拉伸 */
.product-dialog {
  max-width: calc(100vw - 48px);
}

/* 四字标签（商品名称等）在较大显示缩放下会换行，强制单行不折行 */
.product-dialog :deep(.el-form-item__label) {
  white-space: nowrap;
}

.product-form {
  display: grid;
  grid-template-columns: 1fr 1.25fr;
  gap: 24px;
  align-items: stretch;
}

.product-form__col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 24px;
  align-content: start;
  min-width: 0;
}

.product-form__col .span-full {
  grid-column: 1 / -1;
}

/* 成色/状态、价格/库存：一对字段显式并排占一整行 */
.form-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 24px;
  min-width: 0;
}

/* 品牌选择：下拉 + 新增按钮 + 已选授权标记排成一行 */
.brand-field {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.brand-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #666;
}

.brand-auth-ico {
  color: #52c41a;
  cursor: help;
}

/* 新增品牌弹窗里的授权图预览 */
.auth-upload-preview {
  position: relative;
  display: inline-block;
  border-radius: 8px;
  overflow: hidden;
}

.auth-upload-del {
  position: absolute;
  top: 2px;
  right: 6px;
  width: 20px;
  height: 20px;
  line-height: 18px;
  text-align: center;
  border-radius: 50%;
  color: #fff;
  background: rgba(0, 0, 0, 0.55);
  cursor: pointer;
}

.intro-pair {
  grid-template-columns: 1fr;
  align-items: start;
}

.intro-pair :deep(.el-form-item),
.intro-pair :deep(.el-form-item__content) {
  min-width: 0;
}

.intro-pair .gallery-list {
  gap: 6px;
}

.intro-pair .gallery-item,
.intro-pair .gallery-add {
  width: 64px;
  height: 64px;
}

@media (max-width: 720px) {
  .intro-pair {
    grid-template-columns: 1fr;
  }
}

/* 成色/状态的单选在窄列里会被折行(默认 flex-wrap: wrap)，强制一组占一行 */
.form-pair :deep(.el-radio-group) {
  flex-wrap: nowrap;
  white-space: nowrap;
}

.product-form__aside {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg-soft);
}

.aside-section + .aside-section {
  border-top: 1px dashed var(--line);
  padding-top: 16px;
}

.aside-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
}

.aside-title {
  font-size: calc(14px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.aside-sub {
  font-size: calc(12px * var(--fs-scale));
  line-height: 1.5;
  color: var(--t-3);
}

/* 窄栏里的品种名自适应宽度 */
.spec-name {
  flex: 1;
  min-width: 120px;
}

/* ---------- 商品品种（规格） ---------- */
.spec-field {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.spec-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

/* 品种图上传：一张缩略图 + 角标删除 */
.spec-img-upload {
  display: inline-flex;
}

.spec-img-preview {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 6px;
  overflow: hidden;
  border: 1px solid var(--line);
  cursor: pointer;
}

.spec-img-preview :deep(.el-image) {
  width: 100%;
  height: 100%;
}

/* 无图占位：与缩略图同样大小，保证每一行的图片位等大 */
.spec-img-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 1px dashed var(--line);
  border-radius: 6px;
  background: var(--bg-soft);
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
  cursor: pointer;
  transition: border-color 0.2s var(--ease);
}

.spec-img-placeholder:hover {
  border-color: var(--c-brand);
}

.spec-img-del {
  position: absolute;
  top: 0;
  right: 0;
  width: 14px;
  height: 14px;
  line-height: 14px;
  text-align: center;
  font-size: 12px;
  color: #fff;
  background: rgba(0, 0, 0, 0.55);
  border-radius: 0 6px 0 6px;
  cursor: pointer;
}

/* ---------- 组合套餐 ---------- */
.bundle-field {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bundle-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg-soft);
}

.bundle-row-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.bundle-item-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bundle-item-img {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 4px;
  border: 1px solid var(--line);
}

.bundle-item-name {
  flex: 1;
  min-width: 120px;
}

.bundle-item-price-input {
  flex: none;
  width: 100px;
}

/* 套餐价不再手填，前台按 品种价 + 组合商品价 自动计算 */
.bundle-price-auto {
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
}

.self-tag {
  flex: none;
}

/* ---------- 表格：列宽自适应，彻底去掉横向滚动条 ----------
   原本每列都设了 min-width，所有列加起来恒大于容器宽度，
   Element Plus 因此永久显示横向滚动条；
   字号放大时 colW 又把各列等比放大，滚动条只会更长。
   这里让所有数据列改吃 min-width: 0，由 table-layout: auto 按内容自动分配，
   表格永远贴合容器宽度，不再出现横向滚动。 */
.data-table {
  width: 100%;
}

:deep(.data-table .el-table__body),
:deep(.data-table .el-table__header) {
  table-layout: auto;
}

/* 数据列不设最小宽度 → 自动收进容器，不再横向溢出 */
:deep(.data-table .el-table__cell:not(.el-table-column--selection)) {
  min-width: 0;
}

/* 内容超长时省略号截断，避免撑宽列 */
:deep(.data-table .cell) {
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 操作列按钮紧凑排布，窄列也能放下 */
:deep(.data-table .el-table__cell:last-child .cell) {
  white-space: nowrap;
}

/* ===== 商品只读详情弹窗（管理端样式） ===== */
.product-detail-dialog {
  --app-primary: #2563eb;
  --app-fs-xxs: calc(11px * var(--fs-scale));
  --app-fs-xs: calc(12px * var(--fs-scale));
  --app-fs-sm: calc(13px * var(--fs-scale));
  --app-fs-base: calc(14px * var(--fs-scale));
  --app-fs-lg: calc(16px * var(--fs-scale));
  --app-fs-xl: calc(18px * var(--fs-scale));
  --app-fs-xxl: calc(22px * var(--fs-scale));
}

/* 内容多（规格/套餐/介绍图）时很高，必须限高 + 内部滚动 */
.detail-body {
  min-height: 120px;
  max-height: 68vh;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;
}

.detail-body::-webkit-scrollbar {
  width: 0;
  height: 0;
  display: none;
}

/* ===== 分区导航：吸顶条 ===== */
.detail-nav {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 16px;
  padding: 8px 0;
  background: #fff;
  border-bottom: 1px solid #f0f3f8;
}

.detail-nav-item {
  appearance: none;
  border: 1px solid #e6ecf5;
  border-radius: 99px;
  background: #f7f9fc;
  color: #606266;
  font-size: var(--app-fs-xs);
  line-height: 1;
  padding: 6px 12px;
  cursor: pointer;
  transition: all 0.18s ease;
}

.detail-nav-item:hover {
  border-color: #c7dbff;
  background: #eef4ff;
  color: var(--app-primary);
}

.detail-nav-item.is-active {
  border-color: var(--app-primary);
  background: linear-gradient(135deg, #3b82f6, #2563eb);
  color: #fff;
  font-weight: 500;
  box-shadow: 0 4px 10px rgba(37, 99, 235, 0.22);
}

/* ===== 分区「展开全部 / 收起」按钮 ===== */
.section-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  margin-top: 10px;
  padding: 8px 0;
  border: 1px dashed #dbe4f0;
  border-radius: 10px;
  background: #fbfcfe;
  color: #6b7688;
  font-size: var(--app-fs-xs);
  cursor: pointer;
  transition: all 0.18s ease;
}

.section-toggle:hover {
  border-color: #c7dbff;
  background: #f2f7ff;
  color: var(--app-primary);
}

.toggle-arrow {
  display: inline-block;
  font-size: 10px;
  transition: transform 0.2s ease;
}

.toggle-arrow.is-open {
  transform: rotate(180deg);
}

/* ===== 概览指标条（库存 / 状况 / 状态） ===== */
.detail-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.metric {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 4px 10px;
  border: 1px solid #e6ecf5;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.75);
  font-size: var(--app-fs-xs);
  color: #6b7688;
}

.metric em {
  font-style: normal;
  color: #9aa4b6;
}

.metric b {
  font-size: var(--app-fs-sm);
  font-weight: 600;
  color: #303133;
}

.metric.is-low b {
  color: #e6a23c;
}

.metric.is-out b {
  color: #f56c6c;
}

.metric.is-ok b {
  color: #16a34a;
}

/* ===== 分区 ===== */
.detail-section {
  margin-bottom: 20px;
}

.section-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.section-bar {
  width: 3px;
  height: 15px;
  border-radius: 2px;
  background: linear-gradient(180deg, #60a5fa, #2563eb);
}

.section-head h4 {
  margin: 0;
  font-size: var(--app-fs-base);
  font-weight: 600;
  color: #1f2937;
}

.section-count {
  margin-left: auto;
  font-size: var(--app-fs-xs);
  color: #9aa4b6;
}

/* ===== 商品评价区 ===== */
.detail-empty {
  padding: 26px 0;
  text-align: center;
  font-size: var(--app-fs-sm);
  color: #9aa4b6;
}

.detail-reviews-summary {
  display: inline-flex;
  align-items: center;
  gap: 22px;
  margin-bottom: 16px;
  padding: 10px 18px;
  border-radius: 12px;
  background: linear-gradient(135deg, #f6faff, #eef4ff);
  border: 1px solid #e3eefc;
}

.dr-sum-item {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  font-size: var(--app-fs-sm);
  color: #6b7688;
}

.dr-sum-item b {
  font-size: 18px;
  font-weight: 700;
  color: #2563eb;
  font-variant-numeric: tabular-nums;
}

.dr-sum-driver {
  width: 1px;
  height: 18px;
  background: #d5e2f5;
}

.detail-reviews-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dr-item {
  padding: 14px 16px;
  border: 1px solid #eef2f7;
  border-radius: 12px;
  background: #fbfcfe;
}

.dr-top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.dr-avatar {
  flex: none;
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: linear-gradient(135deg, #60a5fa, #2563eb);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}

.dr-name {
  font-size: var(--app-fs-sm);
  font-weight: 600;
  color: #1f2937;
}

.dr-stars {
  color: #f59e0b;
  letter-spacing: 1px;
  font-size: 13px;
}

.dr-date {
  margin-left: auto;
  font-size: var(--app-fs-xs);
  color: #a6b0c1;
}

.dr-content {
  margin: 10px 0 0;
  font-size: var(--app-fs-sm);
  line-height: 1.7;
  color: #4b5563;
  white-space: pre-wrap;
  word-break: break-word;
}

.dr-imgs {
  display: flex;
  gap: 8px;
  margin-top: 10px;
  flex-wrap: wrap;
}

.dr-img {
  width: 62px;
  height: 62px;
  border-radius: 8px;
  border: 1px solid #eef2f7;
  cursor: zoom-in;
}

/* ===== 概览头部 ===== */
.detail-header {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 18px 20px;
  border-radius: 14px;
  background: linear-gradient(135deg, #f4f8ff, #fdfdff 60%, #f7f2ff);
  border: 1px solid #eaf1ff;
  margin-bottom: 18px;
}

.detail-image {
  width: 96px;
  height: 96px;
  border-radius: 12px;
  border: 1px solid #ebeef5;
  flex-shrink: 0;
  overflow: hidden;
  background: #fff;
  box-shadow: 0 6px 18px rgba(64, 158, 255, 0.14);
  cursor: zoom-in;
}

.detail-image-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f5f7fa;
  color: #c0c4cc;
  font-size: var(--app-fs-xs);
  box-shadow: none;
  cursor: default;
}

.detail-title {
  flex: 1;
  min-width: 0;
}

.detail-title h3 {
  margin: 0 0 8px;
  font-size: var(--app-fs-xl);
  font-weight: 600;
  color: #1f2937;
  line-height: 1.4;
  word-break: break-all;
}

.detail-no {
  margin: 0 0 10px;
  font-size: var(--app-fs-sm);
  color: #909399;
}

.detail-no-label {
  display: inline-block;
  margin-right: 6px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #eef2f8;
  color: #8b95a7;
  font-size: var(--app-fs-xxs);
}

.detail-price {
  display: inline-block;
  font-size: var(--app-fs-xxl);
  font-weight: 700;
  color: #fa541c;
  letter-spacing: 0.5px;
  line-height: 1.1;
}

.detail-price-symbol {
  font-size: 0.62em;
  font-style: normal;
  font-weight: 600;
  margin-right: 1px;
}

.detail-price-row {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 10px;
}

.detail-price-hint {
  font-size: var(--app-fs-xs);
  color: #8b95a7;
  background: #f3f6fb;
  border: 1px solid #e6ecf5;
  border-radius: 6px;
  padding: 2px 8px;
  white-space: nowrap;
}

.price-text {
  color: #fa541c;
  font-weight: 600;
}

/* ===== 规格品种：卡片网格 ===== */
.spec-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 10px;
}

.spec-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid #eef1f6;
  background: #fbfcfe;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.spec-card:hover {
  border-color: #cfe0ff;
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.08);
}

.spec-thumb {
  width: 46px;
  height: 46px;
  flex-shrink: 0;
  border-radius: 8px;
  overflow: hidden;
  background: #f2f4f8;
  display: flex;
  align-items: center;
  justify-content: center;
}

.spec-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.spec-thumb-empty {
  font-size: var(--app-fs-xxs);
  color: #b9c0cc;
}

.spec-info {
  flex: 1;
  min-width: 0;
}

.spec-name {
  margin: 0 0 3px;
  font-size: var(--app-fs-sm);
  color: #303133;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.spec-price {
  margin: 0 0 2px;
  font-size: var(--app-fs-base);
  font-weight: 600;
  color: #fa541c;
}

.spec-stock {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  font-size: var(--app-fs-xs);
  color: #9aa4b6;
}

.spec-stock .stock-label {
  color: #9aa4b6;
}

.spec-stock b {
  color: #4b5563;
  font-weight: 600;
  min-width: 18px;
}

.spec-card.is-low .spec-stock b {
  color: #e6a23c;
}

.spec-card.is-out {
  background: #fafbfc;
  border-color: #f0f0f0;
}

.spec-card.is-out .spec-thumb {
  opacity: 0.55;
}

.spec-card.is-out .spec-stock b {
  color: #f56c6c;
}

/* 库存条 */
.stock-bar {
  flex: 1;
  min-width: 32px;
  max-width: 64px;
  height: 4px;
  border-radius: 99px;
  background: #eef1f6;
  overflow: hidden;
}

.stock-bar i {
  display: block;
  height: 100%;
  border-radius: 99px;
  transition: width 0.3s ease;
}

.stock-bar i.is-ok {
  background: linear-gradient(90deg, #6ee7b7, #16a34a);
}

.stock-bar i.is-low {
  background: linear-gradient(90deg, #fcd34d, #e6a23c);
}

.stock-bar i.is-out {
  background: #f56c6c;
}

/* ===== 套餐组合 ===== */
.bundle-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bundle-card {
  border: 1px solid #eef1f6;
  border-radius: 10px;
  background: #fbfcfe;
  overflow: hidden;
}

.bundle-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: #f5f8fd;
  border-bottom: 1px solid #eef1f6;
}

.bundle-name {
  font-size: var(--app-fs-base);
  font-weight: 600;
  color: #1f2937;
}

.bundle-badge {
  font-size: var(--app-fs-xxs);
  color: #6b7688;
  background: #fff;
  border: 1px solid #e6ecf5;
  border-radius: 5px;
  padding: 1px 6px;
}

.bundle-price {
  margin-left: auto;
  font-size: var(--app-fs-lg);
  font-weight: 700;
  color: #fa541c;
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.bundle-price-symbol {
  font-size: 0.62em;
  font-style: normal;
  font-weight: 600;
  margin-right: 1px;
}

.bundle-save {
  font-size: var(--app-fs-xxs);
  font-style: normal;
  font-weight: 500;
  color: #16a34a;
  background: #eafaf0;
  border: 1px solid #d3f2e0;
  border-radius: 5px;
  padding: 1px 6px;
}

.bundle-items {
  list-style: none;
  margin: 0;
  padding: 8px 12px;
}

.bundle-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 0;
}

.bundle-item + .bundle-item {
  border-top: 1px dashed #f0f3f8;
}

.bundle-item-thumb {
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  border-radius: 6px;
  overflow: hidden;
  background: #f2f4f8;
}

.bundle-item-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.bundle-item-name {
  flex: 1;
  min-width: 0;
  font-size: var(--app-fs-sm);
  color: #4b5563;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bundle-item.is-self {
  margin: 0 -8px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 6px;
  background: #f4f9f5;
}

.bundle-item.is-self .bundle-item-name {
  color: #1f2937;
  font-weight: 500;
}

.bundle-item-self {
  display: inline-block;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 4px;
  background: #e6f7ec;
  color: #16a34a;
  font-size: var(--app-fs-xxs);
  font-style: normal;
  font-weight: 500;
  vertical-align: 1px;
}

.bundle-item-qty {
  font-size: var(--app-fs-xs);
  color: #9aa4b6;
  flex-shrink: 0;
}

.bundle-item-price {
  font-size: var(--app-fs-sm);
  color: #606266;
  min-width: 72px;
  text-align: right;
  flex-shrink: 0;
}

/* ===== 商品介绍正文 ===== */
.desc-text {
  padding: 14px 16px;
  border-radius: 10px;
  background: #fbfcfe;
  border: 1px solid #eef1f6;
  font-size: var(--app-fs-sm);
  color: #4b5563;
  line-height: 1.85;
  white-space: pre-wrap;
  word-break: break-word;
}

/* ===== 介绍图 ===== */
.desc-images {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.desc-image {
  width: 100%;
  max-height: 420px;
  border-radius: 10px;
  border: 1px solid #eef1f6;
  background: #fafbfd;
  overflow: hidden;
  cursor: zoom-in;
  display: block;
}

/* 多图画廊 */
.detail-gallery {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: -6px 0 18px;
  padding: 0 2px;
}

.detail-gallery-item {
  width: 56px;
  height: 56px;
  flex-shrink: 0;
  border-radius: 8px;
  overflow: hidden;
  border: 2px solid transparent;
  background: #fafafa;
  cursor: pointer;
  transition: border-color 0.2s ease, transform 0.2s ease;
}

.detail-gallery-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.detail-gallery-item:hover {
  transform: translateY(-2px);
}

.detail-gallery-item.is-active {
  border-color: var(--app-primary);
}

.detail-gallery-count {
  margin-left: auto;
  font-size: var(--app-fs-xs);
  color: #9aa4b6;
}

/* 弹窗标题栏 */
.detail-dialog-header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.detail-dialog-header h3 {
  margin: 0;
  font-size: var(--app-fs-lg);
  font-weight: 600;
  color: #1f2937;
}

.detail-dialog-bar {
  width: 4px;
  height: 18px;
  border-radius: 2px;
  background: linear-gradient(180deg, #409eff, #2563eb);
}

.detail-close-btn {
  min-width: 88px;
  border-radius: 8px;
}

/* 基本信息表 */
.detail-desc :deep(.el-descriptions__label) {
  background: #f8fafc;
  color: #606266;
  font-weight: 500;
  width: 96px;
  white-space: nowrap;
}

.detail-desc :deep(.el-descriptions__cell) {
  padding: 12px 14px;
  font-size: var(--app-fs-sm);
  color: #303133;
}

.detail-desc :deep(.el-descriptions__body) {
  border-radius: 10px;
  overflow: hidden;
}

/* 窄屏适配 */
@media (max-width: 640px) {
  .spec-grid {
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  }

  .detail-nav {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .detail-nav::-webkit-scrollbar {
    display: none;
  }

  .detail-nav-item {
    flex: none;
  }

  .detail-metrics {
    gap: 6px;
  }

  .detail-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }

  .bundle-price {
    margin-left: 0;
  }

  .bundle-head {
    flex-wrap: wrap;
  }

  .bundle-item-price {
    min-width: 0;
  }

  .detail-desc :deep(.el-descriptions__label) {
    width: 84px;
  }

  .detail-desc :deep(.el-descriptions__cell) {
    padding: 10px 12px;
  }
}

/* ===== 商品 Excel 一键导入 ===== */
.import-head {
  display: flex;
  align-items: center;
  margin-bottom: 12px;
  font-size: 13px;
}
.import-head-tip {
  color: var(--app-text-muted);
}
.import-file-name {
  margin: 10px 0 4px;
  font-size: 13px;
  font-weight: 600;
}
.import-summary {
  margin: 4px 0 10px;
  font-size: 12px;
  color: var(--app-text-muted);
}
.import-img-upload {
  display: inline-block;
  vertical-align: top;
}
.import-img {
  width: 44px;
  height: 44px;
  border-radius: 6px;
  object-fit: cover;
  border: 1px solid var(--el-border-color);
}
.import-img-add {
  width: 44px;
  height: 44px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  color: var(--app-text-muted);
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
  cursor: pointer;
}
.import-img-add:hover {
  color: var(--el-color-primary);
  border-color: var(--el-color-primary);
}
.import-err {
  font-size: 12px;
  color: var(--el-color-danger);
}
.import-ok {
  color: var(--el-color-success);
  font-weight: 600;
}
.import-empty {
  padding: 20px 0;
  text-align: center;
  font-size: 13px;
  color: var(--app-text-muted);
}
</style>
