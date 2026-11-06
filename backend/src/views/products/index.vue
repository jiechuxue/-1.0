<script lang="js" setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search, Refresh, Edit, Delete, Download, ZoomIn, Star, WarningFilled } from '@element-plus/icons-vue'
import {
  getProductList,
  getProductDetail,
  createProduct,
  updateProduct,
  updateProductStatus,
  deleteProduct,
  uploadImage,
  uploadImages
} from '@/api/product'
import { formatTime, isTimeLike } from '@/utils/format'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'
import { getProductReviews } from '@/api/review'
import {
  categoryOptions,
  MAX_PRODUCT_CATEGORIES,
  cleanCategories,
  productCategories,
  categoryTree,
  isSubcategory,
  parentOfSubcategory
} from '@/config/categories'
import { getRole, getUserId } from '@/utils/storage'
import { resolveImage } from '@/utils/image'
import {
  SHELF_STATUS_OPTIONS as shelfStatusOptions,
  isOnShelf,
  isSoldOut,
  shelfActionText,
  nextShelfStatus,
  shelfToggleDisabled,
  shelfToggleTip,
  shelfStatusTag
} from '@/config/shelf'
import SubPage from '@/components/SubPage.vue'
import { useSubPage } from '@/composables/useSubPage'

// 新增/编辑、详情是同一路由下的一层页面（?panel=form|detail&id=xx），不再是弹窗
const { panel, panelId, openPanel, closePanel } = useSubPage()

// ===== 列表与查询 =====
const loading = ref(false)
const tableData = ref([])
const total = ref(0)
const currentUserId = computed(() => {
  const userId = Number(getUserId())
  return Number.isFinite(userId) && userId > 0 ? userId : null
})
// 超级管理员只读：可查看所有商品详情，但无权增删改
const isSuperAdmin = computed(() => getRole() === 'admin')
const query = reactive({
  keyword: '',
  category: '',
  // 上架状态筛选：'' 表示「全部」。后端 QueryProductDto 用 @IsIn(['on','off']) 校验，
  // 空字符串会被判成 1001，所以发请求前必须转成 undefined（见 fetchList）
  status: '',
  page: 1,
  // 每页条数沿用上次的选择（存 localStorage）
  pageSize: loadPageSize()
})

// 商品种类选项（categoryOptions）来自 @/config/categories，与商城端保持同一套分类

// 商品状况
const conditionOptions = [
  { label: '新品', value: 'new' },
  { label: '二手', value: 'used' },
  { label: '翻新', value: 'refurbished' }
]

const conditionMap = {
  new: { label: '新品', type: 'success' },
  used: { label: '二手', type: 'warning' },
  refurbished: { label: '翻新', type: 'info' }
}

const getCondition = (val) => conditionMap[val] || { label: val || '-', type: 'info' }

// ===== 图片地址处理 =====
// 统一走 @/utils/image：相对路径补前缀，库里存的 127.0.0.1 绝对地址收敛成同源路径
// （原来这里对 http:// 开头的地址直接放行，导致历史数据里的 127.0.0.1:3000 图全裂）
const MAX_IMAGES = 5
// 商品介绍图上限：与后端 MAX_DESCRIPTION_IMAGES 一致
const MAX_DESCRIPTION_IMAGES = 5

// 接口返回的 images 可能是数组、JSON 字符串或 null，统一整理成字符串数组
const normalizeImages = (raw) => {
  let list = raw
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list)
    } catch (e) {
      list = list ? [list] : []
    }
  }
  if (!Array.isArray(list)) return []
  return list.filter((u) => typeof u === 'string' && u).slice(0, MAX_IMAGES)
}

// 列表行取图：优先多图，无多图时退回单图 image（老数据兼容）
const rowImages = (row) => {
  const imgs = normalizeImages(row?.images)
  if (imgs.length) return imgs
  return row?.image ? [row.image] : []
}

// ===== 数组类 json 字段的统一读取 =====
// 后端 json 列读出来可能是数组、JSON 字符串或 null，统一成数组
const toArray = (raw) => {
  let list = raw
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list)
    } catch (e) {
      list = []
    }
  }
  return Array.isArray(list) ? list : []
}

// ===== 上架状态归一 =====
// 老数据的 status 写成布尔 / 0-1 / on-off 都有过，统一收敛成 'on' | 'off'
const normalizeStatus = (value) => {
  if (value === true || value === 1 || value === '1' || value === 'on' || value === 'on_sale') {
    return 'on'
  }
  if (value === false || value === 0 || value === '0' || value === 'off' || value === 'off_sale') {
    return 'off'
  }
  return 'on'
}

// ===== 获取列表 =====
const fetchList = async () => {
  loading.value = true
  // 列表数据一旦重建（搜索 / 重置 / 翻页 / 增删改后），清掉旧的选择，避免批量条残留
  selectedRows.value = []
  tableRef.value?.clearSelection()
  try {
    // 不传 merchantId：所有角色（超管 / 商家）都看到全部商品。
    // 编辑、删除按钮仍按「是否本人商品」单独判断，见 canManageProduct / canDeleteProduct
    const res = await getProductList({
      keyword: query.keyword || undefined,
      category: query.category || undefined,
      status: query.status || undefined,
      page: query.page,
      pageSize: query.pageSize
    })
    tableData.value = (res && res.list) || []
    total.value = (res && res.total) || 0
  } catch (e) {
    // 错误由请求拦截器统一提示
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
  query.status = ''
  query.page = 1
  fetchList()
}

const handleSizeChange = (size) => {
  query.pageSize = size
  query.page = 1
  savePageSize(size)
  fetchList()
}

const handleCurrentChange = (p) => {
  query.page = p
  fetchList()
}

// ===== 新增 / 编辑页与表单 =====
const submitting = ref(false)
const uploading = ref(false)
// 介绍图上传中 / 品种图上传中（记录行号，null = 无）
const uploadingDescriptionImages = ref(false)
const uploadingSpecImage = ref(null)
const formRef = ref()

const createDefaultForm = () => ({
  id: null,
  name: '',
  productId: '',
  price: undefined,
  stock: undefined,
  // 毛利率（% ，0-100）：纯利 ≈ 销售额 × 毛利率，老板据此看纯利
  margin: 0,
  // 商品种类是多值的：这里只维护数组，提交时再派生单值 category（= 第一项）
  categories: [],
  condition: 'new',
  // 商品颜色：纯属性，可空格，不影响价格/库存
  color: '',
  // 上架状态：与商家端一致（on/off）。超管不能建商品，但编辑自家商品时可改
  status: 'on',
  description: '',
  // 商品介绍图（详情页「商品介绍」栏的说明图组），与 images 职责不同
  descriptionImages: [],
  image: '',
  // 多图：数组第一张即主图（提交时同步到 image 字段）
  images: [],
  // 商品品种（规格）：[{ name, price, stock, status?, image? }]，空数组 = 单一规格
  specs: [],
  // 组合套餐：[{ name, price?, items: [...] }]
  bundles: []
})

const form = reactive(createDefaultForm())

// 页面标题随「新增 / 编辑」变
const dialogTitle = computed(() => (form.id ? '编辑商品' : '新增商品'))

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

const rules = {
  name: [{ required: true, message: '请输入商品名称', trigger: 'blur' }],
  productId: [{ required: true, message: '请输入商品编号', trigger: 'blur' }],
  price: [{ required: true, message: '请输入商品价格', trigger: 'blur' }],
  stock: [{ required: true, message: '请输入库存数量', trigger: 'blur' }],
  // 数组校验必须带 type:'array'：否则空数组会被当成「有值」直接放过去，
  // 保存成功但商品一个种类都没有，前台任何分类页都看不到它
  categories: [
    {
      required: true,
      type: 'array',
      min: 1,
      message: '请至少选择一个商品种类',
      trigger: 'change'
    }
  ],
  condition: [{ required: true, message: '请选择商品状况', trigger: 'change' }]
}

const resetForm = () => {
  Object.assign(form, createDefaultForm())
  categorySel.value = []
  formRef.value && formRef.value.clearValidate()
}

const openCreateDefault = () => {
  Object.assign(form, createDefaultForm())
  categorySel.value = []
}

const openCreate = () => {
  openCreateDefault()
  openPanel('form')
  nextTick(() => formRef.value && formRef.value.clearValidate())
}

// 把后端商品详情灌进编辑表单（编辑与「刷新后复原」共用）
const fillFormFromProduct = (res) => {
  Object.assign(form, createDefaultForm(), res || {})
  // 老数据只有单图 image：并入多图数组，界面上统一按多图管理
  form.images = normalizeImages(res?.images)
  if (!form.images.length && res?.image) form.images = [res.image]
  form.image = form.images[0] || ''
  // 种类：后端单值 category 与多值 categories 两列合并去重后回填
  // （老数据只有单值列，categories 可能是 null）
  form.categories = productCategories(res)
  // 级联只点亮「已知小分类」叶子；老数据里的大分类名不在叶子集，不点亮但不破坏 ——
  // 只有用户改动级联才会把 categories 重写为「大 + 小」口径。
  // 赋值前后把 suppress 圈住，避免 watch 把回填的 categories 冲掉
  suppressCascaderSync = true
  categorySel.value = form.categories.filter((c) => isSubcategory(c))
  suppressCascaderSync = false
  // 上架状态：老数据 status 可能是布尔 / 0-1 / on-off 各种写法，统一成 on/off
  form.status = normalizeStatus(res?.status ?? res?.shelfStatus ?? res?.isOnSale)
  // 介绍图：json 列读出来可能是数组、JSON 字符串或 null
  form.descriptionImages = toArray(res?.descriptionImages)
    .filter((u) => typeof u === 'string' && u)
    .slice(0, MAX_DESCRIPTION_IMAGES)
  // 品种：库存兜底成数字，并补出 status（库存为 0 视为下架）
  form.specs = toArray(res?.specs).map((s) => {
    const stock = Number(s?.stock) || 0
    return {
      ...s,
      stock,
      status: stock <= 0 || s?.status === 'off' ? 'off' : 'on',
      // 品种图只保留一张：兼容早期多图数据，回填时取第一张
      image: s?.image || (Array.isArray(s?.images) && s.images[0] ? s.images[0] : '')
    }
  })
  // 套餐：深拷贝一份，避免直接改到接口返回对象（列表行还引用着它）
  form.bundles = toArray(res?.bundles).map((b) => ({
    ...b,
    items: toArray(b?.items).map((it) => ({ ...it }))
  }))
}

const openEdit = async (row) => {
  if (!canManageProduct(row)) {
    ElMessage.warning('当前账号无权编辑该商品')
    return
  }
  try {
    const res = await getProductDetail(row.id)
    fillFormFromProduct(res)
    openPanel('form', { id: row.id })
    nextTick(() => formRef.value && formRef.value.clearValidate())
  } catch (e) {
    // 错误由请求拦截器统一提示
  }
}

// 只有商品所属商家本人可以编辑；超管仅可查看
const canManageProduct = (row) =>
  currentUserId.value !== null && Number(row?.merchantId) === currentUserId.value

// 删除权限：超管 + 商品所属商家本人
const canDeleteProduct = (row) => isSuperAdmin.value || canManageProduct(row)

// 上架/下架权限：与删除同口径（超管 + 商品所属商家本人）。
// ⚠ 超管必须能操作：这个后台是超管登录的，若只放开给商品所属商家，
// 超管点下去只会得到「无权」，功能看起来就是坏的。
// 后端 changeStatus 也是同一口径（role==='admin' 跳过归属校验）。
const canToggleShelf = (row) => isSuperAdmin.value || canManageProduct(row)

const canCreateProduct = computed(() => !isSuperAdmin.value)

// ===== 只读详情页（任何角色可查看，不可修改） =====
const detailLoading = ref(false)
const detail = ref(null)
// 详情弹窗里当前预览第几张图
const detailActiveIndex = ref(0)

// 商品评价区：打开详情时按商品拉一次公开评价（均分 / 好评率 / 列表）
const detailReviewsLoading = ref(false)
const detailReviews = ref([])
const detailReviewSummary = ref(null) // { total, avg, goodAll }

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

// 分区导航：详情内容可达 2500px 高，提供「跳到某分区」的吸顶导航条
const detailBodyRef = ref(null)
const detailActiveSection = ref('')
// 折叠收起的分区（key → true 表示已折叠）。规格/套餐通常最多，默认折叠超量的那几个
const detailCollapsed = reactive({})

const loadDetailForView = async (id, fallback = null) => {
  detailLoading.value = true
  detail.value = fallback
  detailActiveIndex.value = 0
  detailActiveSection.value = ''
  // 每次打开都重置折叠状态，避免上一次的展开状态串到另一个商品
  Object.keys(detailCollapsed).forEach((k) => delete detailCollapsed[k])
  // 独立异步拉评价，不阻塞详情主体与导航（失败只影响评价区）
  loadDetailReviews(id)
  try {
    const res = await getProductDetail(id)
    detail.value = res || fallback
    // 规格超过 6 个、套餐超过 2 套时默认折叠，先给个概览再让用户按需展开
    const specs = toArray(detail.value?.specs)
    const bundles = toArray(detail.value?.bundles)
    if (specs.length > DETAIL_SPEC_PREVIEW) detailCollapsed.specs = true
    if (bundles.length > DETAIL_BUNDLE_PREVIEW) detailCollapsed.bundles = true
    await nextTick()
    syncDetailNav()
  } catch (e) {
    // 详情拉不到就停在这一页，提示已由请求拦截器给出
  } finally {
    detailLoading.value = false
  }
}

const openView = (row) => {
  openPanel('detail', { id: row.id })
  loadDetailForView(row.id, row)
}

const detailImages = computed(() => {
  const imgs = normalizeImages(detail.value?.images)
  if (imgs.length) return imgs
  return detail.value?.image ? [detail.value.image] : []
})

const detailActiveImage = computed(
  () => detailImages.value[detailActiveIndex.value] || ''
)

// 归属信息：详情接口返回店铺展示名与商家账号，管理员据此确认商品属于哪家店
const detailShopName = computed(() => {
  const d = detail.value
  if (!d) return ''
  return d.shopName || d.storeName || d.merchantName || ''
})
const detailShopAccount = computed(() => {
  const d = detail.value
  if (!d) return ''
  // 店铺展示名与商家账号同名时不重复展示
  return d.merchantName && d.merchantName !== detailShopName.value
    ? d.merchantName
    : ''
})

// 概览区经营指标：库存货值 = 售价 × 库存；毛利率为 0 时不占位
const detailStockValue = computed(
  () => Number(detail.value?.price || 0) * Number(detail.value?.stock || 0)
)
const detailMargin = computed(() => Number(detail.value?.margin || 0))
const detailOriginalPrice = computed(() => {
  const price = Number(detail.value?.price || 0)
  const origin = Number(detail.value?.originalPrice || 0)
  // 划线价低于售价属于脏数据，不展示，避免看起来像平台在抬价
  return origin > price ? origin : 0
})

const copyProductId = async () => {
  const text = detail.value?.productId
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('商品编号已复制')
  } catch (e) {
    ElMessage.warning('当前浏览器不支持自动复制，请手动选择商品编号')
  }
}

// 详情字段中文映射（覆盖后端常见字段）
const detailFieldLabels = {
  id: '商品ID',
  name: '商品名称',
  productName: '商品名称',
  title: '商品标题',
  productId: '商品编号',
  sku: '商品编码',
  merchantId: '商家ID',
  merchantName: '商家名称',
  shopName: '店铺名称',
  price: '价格',
  originalPrice: '划线价',
  originPrice: '原价',
  costPrice: '成本价',
  margin: '毛利率',
  perLimit: '单用户限购',
  stock: '库存',
  sales: '销量',
  views: '浏览量',
  unit: '单位',
  category: '商品种类',
  categoryId: '种类ID',
  brand: '品牌',
  brandName: '品牌',
  colors: '商品颜色',
  condition: '商品状况',
  status: '上架状态',
  // shelfAt 不在词典里时会被拆词拼成「shelf时间」（labelTokens 里没有 shelf）
  shelfAt: '上架时间',
  description: '商品介绍',
  detail: '商品详情',
  content: '商品内容',
  image: '商品图片',
  images: '图片列表',
  cover: '封面图',
  remark: '备注',
  sort: '排序',
  createdAt: '创建时间',
  updatedAt: '更新时间',
  deletedAt: '删除时间',
  createTime: '创建时间',
  updateTime: '更新时间'
}

// 字段名分词翻译词典：未收录的字段按驼峰/下划线拆词后拼成中文标签
const labelTokens = {
  id: 'ID',
  name: '名称',
  title: '标题',
  price: '价格',
  stock: '库存',
  count: '数量',
  num: '编号',
  no: '编号',
  code: '编码',
  status: '状态',
  state: '状态',
  type: '类型',
  desc: '描述',
  description: '描述',
  detail: '详情',
  content: '内容',
  image: '图片',
  img: '图片',
  photo: '图片',
  url: '链接',
  link: '链接',
  time: '时间',
  date: '日期',
  at: '时间',
  is: '是否',
  has: '是否有',
  enable: '启用',
  enabled: '是否启用',
  active: '是否激活',
  merchant: '商家',
  shop: '店铺',
  store: '门店',
  category: '种类',
  brand: '品牌',
  unit: '单位',
  remark: '备注',
  note: '备注',
  sort: '排序',
  weight: '重量',
  size: '规格',
  color: '颜色',
  sales: '销量',
  sold: '已售',
  view: '浏览',
  views: '浏览量',
  user: '用户',
  owner: '所属人',
  tag: '标签',
  tags: '标签',
  address: '地址',
  phone: '手机号',
  mobile: '手机号',
  email: '邮箱',
  created: '创建',
  updated: '更新',
  deleted: '删除'
}

const toChineseLabel = (key) => {
  if (detailFieldLabels[key]) return detailFieldLabels[key]
  const parts = String(key)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .split(/[_\s-]+/)
    .filter(Boolean)
  const words = parts.map((p) => labelTokens[p.toLowerCase()] || p)
  const label = words.join('')
  return /[\u4e00-\u9fa5]/.test(label) ? label : `其他信息（${key}）`
}

// 字段值中文映射：布尔值与常见英文枚举统一转中文
const valueLabels = {
  true: '是',
  false: '否',
  new: '新品',
  used: '二手',
  refurbished: '翻新',
  active: '启用',
  inactive: '停用',
  enabled: '启用',
  disabled: '停用',
  on: '上架',
  off: '下架',
  online: '上架',
  offline: '下架',
  pending: '待处理',
  success: '成功',
  failed: '失败',
  normal: '正常',
  deleted: '已删除'
}

const translateValue = (val) => {
  if (val === null || val === undefined || val === '') return '-'
  // 时间字段按本地时区格式化：接口返回的是 UTC，直接渲染会少 8 小时
  if (isTimeLike(val)) return formatTime(val)
  if (typeof val === 'boolean') return val ? '是' : '否'
  // 数组按顿号连起来展示；直接 JSON.stringify 出来的是 ["a","b"]，没人愿意在详情里看这个
  if (Array.isArray(val)) return val.length ? val.map((item) => translateValue(item)).join('、') : '-'
  if (typeof val === 'object') return JSON.stringify(val)
  const hit = valueLabels[String(val).toLowerCase()]
  return hit || val
}

// 图片类字段统一在顶部主图区展示，不在表格里重复出现
const hiddenDetailKey = /image|img|photo|picture|gallery|cover|thumb|banner/i

// 这几个字段各自有专门的展示区（规格/套餐/介绍/介绍图），不再进「基本信息」表格，
// 否则同一份数据会既出现在卡片里、又出现在表格里，读起来重复且互相干扰
const exclusiveDetailKeys = ['specs', 'bundles', 'descriptionImages', 'description']

// 基础信息表里不展示的内部字段：运营人员不需要看商家的头像 / 系统 ID 这类技术值
const mutedDetailKeys = ['merchantAvatar', 'avatar', 'shopName', 'storeName']

// 概览区已经展示过的字段不再进基本信息表，避免同一信息出现两次
const overviewDetailKeys = [
  'id',
  'name',
  'productName',
  'title',
  'productId',
  'price',
  'originalPrice',
  'margin',
  'stock',
  'status',
  'category',
  'condition',
  'merchantId',
  'createdBy',
  'brandId',
  'delistedByBan'
]

// 基本信息表的列数：窄屏（<640px）单列；宽屏整页铺开时三列，信息密度更合适
const detailColumns = ref(2)
const syncDetailColumns = () => {
  const width = window.innerWidth
  detailColumns.value = width < 640 ? 1 : width >= 1440 ? 3 : 2
}

const detailRows = computed(() => {
  if (!detail.value) return []
  const categoryList = productCategories(detail.value)
  const colorList = toArray(detail.value.colors).filter(
    (c) => typeof c === 'string' && c
  )
  return (
    Object.entries(detail.value)
      // category / categories、color / colors 都是同一份数据的两种存法，
      // 各保留一行合并展示，否则会出现两个同名且内容不一致的字段
      .filter(
        ([key]) =>
          key !== 'image' &&
          key !== 'categories' &&
          key !== 'colors' &&
          !overviewDetailKeys.includes(key) &&
          !exclusiveDetailKeys.includes(key) &&
          !mutedDetailKeys.includes(key) &&
          !hiddenDetailKey.test(key)
      )
      .map(([key, value]) => ({
        key,
        label: toChineseLabel(key),
        value:
          key === 'category'
            ? categoryList.join('、') || '-'
            : key === 'color'
              ? colorList.join('、') || translateValue(value)
              : key === 'perLimit'
                ? Number(value) > 0
                  ? `${Number(value)} 件`
                  : '不限购'
                : key === 'shelfAt' && !value
                  ? '从未上架'
                  : translateValue(value),
        // 时间、地址这类偏长的字段占满整行；其余短字段并排。
        // 上限收敛到当前列数——单列布局下 span 不能大于 column，否则 Element 会告警
        span: /At$|time$|address/i.test(key) ? detailColumns.value : 1
      }))
      // 未收录字段（标签为「其他信息（xxx）」）不展示
      .filter((row) => !row.label.startsWith('其他信息'))
  )
})

// ===== 详情：规格品种 / 套餐 / 介绍图（后端已有字段，此前详情里没展示） =====
// 规格品种：{ name, price, stock, image? }，按配色分组展示更易读（同名前缀归一组）
const detailSpecs = computed(() => toArray(detail.value?.specs))

// 规格里的最低价，用于提示「起」
const specPriceRange = computed(() => {
  const prices = detailSpecs.value
    .map((s) => Number(s?.price))
    .filter((n) => !Number.isNaN(n))
  if (!prices.length) return null
  return { min: Math.min(...prices), max: Math.max(...prices) }
})

// 套餐组合：{ name, price?, items: [{ productName, image, price, quantity, ... }] }
const detailBundles = computed(() => toArray(detail.value?.bundles))

// 套餐原价合计（各单品价 × 数量）；用于把「套餐价省了多少」算出来
const bundleOriginTotal = (bundle) =>
  toArray(bundle?.items).reduce(
    (sum, item) => sum + Number(item?.price || 0) * Number(item?.quantity || 1),
    0
  )

// 介绍图：详情页向下读的长图，整幅展示不裁切
const detailDescriptionImages = computed(() =>
  toArray(detail.value?.descriptionImages).filter((u) => typeof u === 'string' && u)
)

// 商品介绍正文：保留原有换行（后端存的是带 \n 的长文本）
const detailDescription = computed(() => {
  const raw = detail.value?.description
  return typeof raw === 'string' ? raw.trim() : ''
})

/* ===== 详情：分区导航 + 长内容折叠 =====
   商品详情的完整内容可达 2500px（规格 10 行 + 套餐 4 套 + 介绍图），
   在 545px 高的滚动区里要滚很久。这里两件事：
     1) 折叠：规格 >6 个、套餐 >2 套时默认只显示前几个，给「展开全部」按钮
     2) 导航：顶部吸顶条，点哪个分区跳哪个，滚动时高亮当前分区 */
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

// 分区导航项：只列真的有内容的分区，避免点了跳不到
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

/**
 * 取某个分区相对滚动容器（.detail-body）的偏移。
 * ⚠ 不能用 el.offsetTop：它相对的是「最近的定位祖先」，而 .detail-body 没设 position，
 *   所以 offsetTop 会一路算到更外层，跳转位置整个偏掉（实测差 269px）。
 *   用 boundingClientRect 相减才是真实偏移，跟容器有没有定位无关。
 */
const sectionOffsetTop = (box, el) =>
  el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop

// 点导航跳到分区：滚动容器是 .detail-body，不能直接用 scrollIntoView（会带着整页一起滚）
const scrollToDetailSection = (key) => {
  const box = detailBodyRef.value
  if (!box) return
  const target = box.querySelector('[data-section="' + key + '"]')
  if (!target) return
  // 减去导航条自身高度，否则分区标题会被吸顶导航条盖住。
  const navH = box.querySelector('.detail-nav')?.offsetHeight || 0
  // 高亮交给 syncDetailNav（平滑滚动过程中会连续触发），这里不写死，
  // 否则点到远处分区时高亮会先跳过去、再被滚动回调改回来，看起来像闪了一下
  box.scrollTo({ top: sectionOffsetTop(box, target) - navH - 8, behavior: 'smooth' })
}

// 滚动时高亮当前分区（滚到哪个分区就把导航对应项点亮）
const syncDetailNav = () => {
  const box = detailBodyRef.value
  if (!box) return
  const navH = box.querySelector('.detail-nav')?.offsetHeight || 0

  // 已经滚到底：直接高亮最后一个分区。
  // 否则最后一段（基本信息）因为顶不到锚点线，永远点不亮 —— 用户点「基本信息」
  // 会被停在「介绍图」上，看起来像导航失灵（实测踩过）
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

// 库存档位：0 缺货 / ≤10 偏低 / 其余充足。用于给库存条上色
const stockLevel = (stock) => {
  const n = Number(stock) || 0
  if (n <= 0) return 'out'
  if (n <= 10) return 'low'
  return 'ok'
}

/**
 * 库存条宽度：按当前商品内的最大库存等比换算，最小留 6% 免得 0 库存也看不见底。
 * 20 为「参考满格」上限 —— 库存普遍很大时也按各自相对值排，不会全都顶满看不出差别。
 */
const stockBarWidth = (stock) => {
  const n = Math.max(0, Number(stock) || 0)
  const list = detailSpecs.value.map((s) => Number(s?.stock) || 0)
  const max = Math.max(20, ...list)
  return Math.max(n > 0 ? 6 : 0, Math.round((n / max) * 100)) + '%'
}

/**
 * 套餐里的「本商品」判定：拿当前商品的 id / 编号去比对 items 里的快照。
 * 套餐的 items 存的是下单时的快照，可能只有 productNo 没有 productId，
 * 所以两个都试 —— 只判一个会在老数据上漏标。
 */
const isDetailSelfItem = (item) => {
  const self = detail.value
  if (!self || !item) return false
  if (item.productId != null && self.id != null) {
    return Number(item.productId) === Number(self.id)
  }
  if (item.productNo && self.productId) {
    return String(item.productNo) === String(self.productId)
  }
  return false
}

const formatMoney = (val) =>
  Number(val ?? 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const handleDialogClose = () => {
  resetForm()
}

// 返回列表：沿用原来弹窗关闭时的清理（重置表单，避免下次新增带上旧值）
const closeFormPage = async () => {
  handleDialogClose()
  await closePanel()
}

const handleSubmit = async () => {
  if (!formRef.value) return
  try {
    await formRef.value.validate()
  } catch (e) {
    return
  }
  submitting.value = true
  try {
    const images = normalizeImages(form.images)
    // 直接从表单的数组取，不要用 productCategories(form)：表单上可能残留
    // 上次回填的 category，会把用户刚删掉的种类救回来
    const categories = cleanCategories(form.categories)
    // 库存为 0 的商品保持下架：主动压成 off 再提交，而不是原样提交「上架」
    // 等后端打回 —— 缺货不该让整个保存动作失败
    const soldOut = Number(form.stock) <= 0
    const payload = {
      name: form.name,
      productId: form.productId,
      price: Number(form.price),
      stock: Number(form.stock),
      margin: Number(form.margin) || 0,
      // 两个字段一起提交：categories 是事实来源，单值 category 由服务端收敛为它的第一项
      categories,
      // 空数组时整个键去掉，不发 category='' —— 后端 @IsNotEmpty 会把它判成 1001
      ...(categories.length ? { category: categories[0] } : {}),
      condition: form.condition,
      // 颜色：空值提交 ''，后端可空列存 null
      color: (form.color ?? '').trim() || null,
      status: soldOut ? 'off' : form.status,
      description: form.description,
      descriptionImages: [...form.descriptionImages],
      // 主图 = 多图第一张；images 存全量，供详情/画廊展示。
      // 整体提交而不是追加式上传：表单里能删图、能设主图，只有整体提交删除才真正生效
      image: images[0] || '',
      images,
      // 品种列表：清洗后整体提交（缺名的行在这里剔除，后端 normalizeSpecs 会再兜一道）
      specs: form.specs
        .map((s) => {
          const img = String(s?.image ?? '').trim()
          const stock = Number(s?.stock) || 0
          return {
            name: String(s?.name ?? '').trim(),
            price: Number(s?.price) || 0,
            stock,
            status: stock <= 0 || s?.status === 'off' ? 'off' : 'on',
            ...(img ? { image: img } : {})
          }
        })
        .filter((s) => s.name),
      bundles: cleanBundles(form.bundles)
    }
    if (form.id) {
      await updateProduct(form.id, payload)
      ElMessage.success(willAutoDelist.value ? '商品更新成功，库存为 0 已自动下架' : '商品更新成功')
    } else {
      await createProduct(payload)
      ElMessage.success(willAutoDelist.value ? '商品创建成功，库存为 0 已自动下架' : '商品创建成功')
    }
    await closePanel()
    fetchList()
  } catch (e) {
    // 错误由请求拦截器统一提示
  } finally {
    submitting.value = false
  }
}

/**
 * 上架 / 下架。
 *
 * ⚠ 只提交 `{ status }`（走专用端点），**不要**像列表行那样把整个 row 铺开发回去：
 * 列表里的价格/库存可能已经过期，整体回写会把别人刚改的值覆盖掉。
 * 上架时间由服务端在「下架 → 上架」时刷新，前端不参与。
 */
const handleShelfToggle = (row) => {
  if (!canToggleShelf(row)) {
    ElMessage.warning('当前账号无权修改该商品的状态')
    return
  }
  const next = nextShelfStatus(row)
  const actionText = shelfActionText(row)

  // 没货不能上架：后端会返回 1001，这里先给更直白的提示，省一次必然失败的请求
  if (next === 'on' && isSoldOut(row)) {
    ElMessage.warning('该商品库存为 0，无法上架，请先补充库存')
    return
  }

  ElMessageBox.confirm(`确定将商品「${row.name}」${actionText}吗？`, '提示', {
    type: 'warning'
  })
    .then(async () => {
      try {
        await updateProductStatus(row.id, next)
        ElMessage.success(`${actionText}成功`)
        fetchList()
      } catch (e) {
        // 错误由请求拦截器统一提示
      }
    })
    .catch(() => {})
}

const handleDelete = (row) => {
  if (!canDeleteProduct(row)) {
    ElMessage.warning('当前账号无权删除该商品')
    return
  }
  ElMessageBox.confirm(`确定要删除商品「${row.name}」吗？`, '删除确认', {
    confirmButtonText: '确定删除',
    cancelButtonText: '取消',
    type: 'warning'
  })
    .then(async () => {
      try {
        await deleteProduct(row.id)
        ElMessage.success('删除成功')
        // 当前页只剩一条且不是首页时，回退一页
        if (tableData.value.length === 1 && query.page > 1) {
          query.page--
        }
        fetchList()
      } catch (e) {
        // 错误由请求拦截器统一提示
      }
    })
    .catch(() => {})
}

// ===== 多选批量操作（删除 / 下架） =====
const tableRef = ref(null)
const selectedRows = ref([])
const handleSelectionChange = (rows) => {
  selectedRows.value = rows
}

// 从多选项里挑出当前账号有权操作的，其余被过滤掉（超管可全选，商家只能选自己店）
const batchEligible = (predicate) => selectedRows.value.filter(predicate)

// 批量下架：只处理「在架且有货、且有权」的商品，已下架的直接跳过
const handleBatchDelist = () => {
  const targets = batchEligible((r) => canToggleShelf(r))
  if (!targets.length) {
    ElMessage.warning('所选商品中没有可下架的商品')
    return
  }
  const names = targets
    .map((r) => r.name)
    .slice(0, 3)
    .join('、')
  const suffix = targets.length > 3 ? ` 等 ${targets.length} 项` : ''
  ElMessageBox.confirm(`确定下架选中的 ${targets.length} 件商品？涉及「${names}${suffix}」`, '批量下架', {
    confirmButtonText: '确定下架',
    cancelButtonText: '取消',
    type: 'warning'
  })
    .then(async () => {
      const onShelf = targets.filter((r) => isOnShelf(r) && !isSoldOut(r))
      await Promise.all(
        onShelf.map((r) => updateProductStatus(r.id, 'off').catch(() => {}))
      )
      ElMessage.success(`已下架 ${onShelf.length} 件商品`)
      clearSelectionAndRefresh()
    })
    .catch(() => {})
}

// 批量删除：只删有权处理的，删除不可恢复
const handleBatchDelete = () => {
  const targets = batchEligible((r) => canDeleteProduct(r))
  if (!targets.length) {
    ElMessage.warning('所选商品中没有可删除的商品')
    return
  }
  const names = targets
    .map((r) => r.name)
    .slice(0, 3)
    .join('、')
  const suffix = targets.length > 3 ? ` 等 ${targets.length} 项` : ''
  ElMessageBox.confirm(
    `确定删除选中的 ${targets.length} 件商品？涉及「${names}${suffix}」。删除后不可恢复！`,
    '批量删除',
    { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' }
  )
    .then(async () => {
      await Promise.all(targets.map((r) => deleteProduct(r.id).catch(() => {})))
      ElMessage.success(`已删除 ${targets.length} 件商品`)
      // 整页都被删光时回退一页
      if (tableData.value.length === targets.length && query.page > 1) {
        query.page--
      }
      clearSelectionAndRefresh()
    })
    .catch(() => {})
}

const clearSelectionAndRefresh = () => {
  selectedRows.value = []
  tableRef.value?.clearSelection()
  fetchList()
}

// ===== 图片上传（多图） =====
const beforeUpload = (file) => {
  const isImage = [
    'image/jpeg',
    'image/png',
    'image/jpg',
    'image/webp',
    'image/gif'
  ].includes(file.type)
  if (!isImage) {
    ElMessage.error('只能上传图片文件（JPG/PNG/WebP/GIF）')
    return false
  }
  const isLt2M = file.size / 1024 / 1024 < 2
  if (!isLt2M) {
    ElMessage.error('图片大小不能超过 2MB')
    return false
  }
  if (form.images.length >= MAX_IMAGES) {
    ElMessage.warning(`最多上传 ${MAX_IMAGES} 张图片，请先删除不需要的`)
    return false
  }
  return true
}

const handleUploadRequest = async (options) => {
  // 多选时 el-upload 会对每个文件各调一次本函数，
  // 并发下 beforeUpload 的额度检查可能都通过，这里再兜一次底
  if (form.images.length >= MAX_IMAGES) {
    ElMessage.warning(`最多上传 ${MAX_IMAGES} 张图片`)
    return
  }
  const formData = new FormData()
  formData.append('file', options.file)
  uploading.value = true
  try {
    // 响应拦截器已解包，res 即 { url, filename, ... }
    const res = await uploadImage(formData)
    if (res && res.url) {
      form.images.push(res.url)
      // 第一张自动作为主图
      form.image = form.images[0]
      ElMessage.success(`图片上传成功（${form.images.length}/${MAX_IMAGES}）`)
    }
  } catch (e) {
    // 错误由请求拦截器统一提示
  } finally {
    uploading.value = false
  }
}

// 删除某一张；删掉的若是主图，由顺位第二张自动补位
const removeImage = (index) => {
  form.images.splice(index, 1)
  form.image = form.images[0] || ''
}

// 把某张提到第一位 = 设为主图
const setAsCover = (index) => {
  if (index === 0) return
  const [picked] = form.images.splice(index, 1)
  form.images.unshift(picked)
  form.image = form.images[0]
  ElMessage.success('已设为主图')
}

// 表单内图片预览
const viewerVisible = ref(false)
const viewerIndex = ref(0)
const previewImage = (index) => {
  viewerIndex.value = index
  viewerVisible.value = true
}

/* ===== 商品介绍图 =====
   与商品图片分开存：images 是详情页顶部画廊（挑货时看），
   descriptionImages 是往下读详情时的说明长图。上限各自独立。 */
const handleDescriptionImageUpload = async (options) => {
  if (form.descriptionImages.length >= MAX_DESCRIPTION_IMAGES) {
    ElMessage.warning(`商品介绍图最多 ${MAX_DESCRIPTION_IMAGES} 张`)
    return
  }
  const formData = new FormData()
  formData.append('file', options.file)
  uploadingDescriptionImages.value = true
  try {
    const res = await uploadImage(formData)
    if (res && res.url) {
      form.descriptionImages.push(res.url)
      ElMessage.success(
        `介绍图上传成功（${form.descriptionImages.length}/${MAX_DESCRIPTION_IMAGES}）`
      )
    }
  } catch (e) {
    // 错误由请求拦截器统一提示
  } finally {
    uploadingDescriptionImages.value = false
  }
}

const beforeUploadDescriptionImage = (file) => {
  if (!/^image\//.test(file.type)) {
    ElMessage.error('只能上传图片文件')
    return false
  }
  if (file.size / 1024 / 1024 >= 2) {
    ElMessage.error('图片大小不能超过 2MB')
    return false
  }
  if (form.descriptionImages.length >= MAX_DESCRIPTION_IMAGES) {
    ElMessage.warning(`商品介绍图最多 ${MAX_DESCRIPTION_IMAGES} 张`)
    return false
  }
  return true
}

const removeDescriptionImage = (index) => {
  form.descriptionImages.splice(index, 1)
}

/* ===== 商品品种（规格） ===== */
const addSpec = () => {
  form.specs.push({ name: '', price: 0, stock: 0, status: 'off', image: '' })
}

const removeSpec = (index) => {
  form.specs.splice(index, 1)
}

// 库存归零自动置为下架：与商家端同口径（后端也会在下架时兜一道）
const handleSpecStockChange = (spec) => {
  if (Number(spec.stock) <= 0) spec.status = 'off'
}

// 品种图：每个品种只能一张，详情页展示在价格前面
const handleSpecImageUpload = async (file, index) => {
  const spec = form.specs[index]
  if (!spec) return false
  if (!/^image\//.test(file.type)) {
    ElMessage.warning('请选择图片文件')
    return false
  }
  if (file.size / 1024 / 1024 >= 2) {
    ElMessage.warning('图片大小不能超过 2MB')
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
    // 错误由请求拦截器统一提示
  } finally {
    uploadingSpecImage.value = null
  }
  return false
}

/* ===== 组合套餐 ===== */
const addBundle = () => {
  const bundle = { name: '', price: undefined, items: [] }
  // 与商家端一致：新建的套餐自动带上本体商品（新建商品尚无 id 时跳过）
  ensureBundleSelf(bundle, form, currentUserId.value)
  form.bundles.push(bundle)
}

const removeBundle = (index) => {
  form.bundles.splice(index, 1)
}

const addBundleItem = (bundle) => {
  if (!Array.isArray(bundle.items)) bundle.items = []
  bundle.items.push({
    productId: null,
    productNo: '',
    productName: '',
    merchantId: 0,
    price: 0,
    stock: 0,
    image: '',
    quantity: 1
  })
}

const removeBundleItem = (bundle, index) => {
  const item = bundle.items[index]
  // 本体商品是套餐里的自动项，标出来且不可移除
  if (isSelfBundleItem(item, form)) {
    ElMessage.warning('本体商品是套餐里的自动项，无需也不可移除')
    return
  }
  bundle.items.splice(index, 1)
}

// 当前商品的快照，作为套餐里自动加入的本体项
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

// 套餐 items 里必须含有本体商品：缺了就补在首位
const ensureBundleSelf = (bundle, self, merchantId) => {
  if (!self || self.id == null) return
  if (!Array.isArray(bundle.items)) bundle.items = []
  const has = bundle.items.some((it) => Number(it.productId) === Number(self.id))
  if (!has) bundle.items.unshift(currentProductSnapshot(self, merchantId))
}

const isSelfBundleItem = (item, self) =>
  !!item && !!self && item.productId != null && Number(item.productId) === Number(self.id)

/**
 * 套餐清洗：缺名 / 无关联商品的套餐剔除；items 只保留「有真实 productId 或有商品名」的行
 * （手填内容行 productId 置 null，前台「加购」时会跳过这类行）。
 * 与商家端同口径，保证提交上去的结构一致。
 */
const cleanBundles = (bundles) =>
  (Array.isArray(bundles) ? bundles : [])
    .map((b) => ({
      name: String(b?.name ?? '').trim(),
      ...(Number.isFinite(Number(b?.price)) && Number(b.price) > 0
        ? { price: Number(b.price) }
        : {}),
      items: (Array.isArray(b?.items) ? b.items : [])
        .filter((it) => {
          const id = Number(it?.productId)
          const hasName =
            typeof it?.productName === 'string' && it.productName.trim() !== ''
          return Number.isFinite(id) || hasName
        })
        .map((it) => {
          const id = Number(it?.productId)
          return {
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

// 表单里选了「上架」但库存填 0：保存后会被自动下架，提前提示
const willAutoDelist = computed(() => Number(form.stock) <= 0 && form.status === 'on')

// 直接刷新 / 外部链接进来时按 URL 复原：详情按 id 重拉，编辑按 id 回填表单，新增给空表单
const restorePanel = async () => {
  if (panel.value === 'detail' && panelId.value) {
    loadDetailForView(panelId.value)
    return
  }
  if (panel.value === 'form') {
    if (!panelId.value) {
      openCreateDefault()
      return
    }
    const res = await getProductDetail(panelId.value).catch(() => null)
    if (res) fillFormFromProduct(res)
  }
}

onMounted(() => {
  fetchList()
  restorePanel()
  // 详情页里基本信息表的列数跟随视口宽度
  syncDetailColumns()
  window.addEventListener('resize', syncDetailColumns)
})

onUnmounted(() => {
  window.removeEventListener('resize', syncDetailColumns)
})
</script>

<template>
  <div class="products-page">
    <!-- 搜索栏 -->
    <div v-show="!panel" class="search-card">
      <el-form :inline="true" :model="query" class="search-form" @submit.prevent>
        <el-form-item label="关键词">
          <el-input
            v-model="query.keyword"
            placeholder="请输入商品名称"
            clearable
            :prefix-icon="Search"
            style="width: 220px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="商品种类">
          <el-select
            v-model="query.category"
            placeholder="全部"
            clearable
            style="width: 160px"
          >
            <el-option
              v-for="opt in categoryOptions"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="上架状态">
          <el-select
            v-model="query.status"
            placeholder="全部"
            clearable
            style="width: 120px"
          >
            <el-option
              v-for="opt in shelfStatusOptions"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :icon="Search" @click="handleSearch">搜索</el-button>
          <el-button :icon="Refresh" @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
      <div class="search-actions">
        <div class="total-chip">
          商品总数 <b>{{ total }}</b> 件
        </div>
        <el-button v-if="canCreateProduct" type="primary" :icon="Plus" @click="openCreate">新增商品</el-button>
      </div>
    </div>

    <!-- 数据表格 -->
    <div v-show="!panel" class="table-card">
      <!-- 批量操作条：选中后出现 -->
      <div v-if="selectedRows.length" class="batch-bar">
        <span class="batch-bar__tip">
          已选 <b>{{ selectedRows.length }}</b> 件商品
        </span>
        <div class="batch-bar__actions">
          <el-button size="small" :icon="Download" @click="handleBatchDelist">批量下架</el-button>
          <el-button size="small" type="danger" :icon="Delete" @click="handleBatchDelete">批量删除</el-button>
          <el-button size="small" link @click="clearSelectionAndRefresh">取消选择</el-button>
        </div>
      </div>
      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="tableData"
        stripe
        border
        style="width: 100%"
        :header-cell-style="{ background: '#fafafa', color: '#606266' }"
        @selection-change="handleSelectionChange"
      >
        <el-table-column type="selection" width="46" align="center" />
        <el-table-column prop="id" label="ID" width="60" align="center" />
        <el-table-column label="商品图片" width="84" align="center">
          <template #default="{ row }">
            <div v-if="rowImages(row).length" class="thumb-wrap">
              <el-image
                :src="resolveImage(rowImages(row)[0])"
                fit="cover"
                class="product-thumb"
                :preview-src-list="rowImages(row).map(resolveImage)"
                preview-teleported
                hide-on-click-modal
              />
              <span v-if="rowImages(row).length > 1" class="thumb-count">
                {{ rowImages(row).length }} 张
              </span>
            </div>
            <div v-else class="thumb-placeholder">暂无</div>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="商品名称" min-width="150" show-overflow-tooltip />
        <el-table-column prop="productId" label="商品编号" min-width="112" show-overflow-tooltip />
        <el-table-column prop="merchantId" label="商家ID" width="80" align="center" />
        <el-table-column label="价格" width="96" align="right">
          <template #default="{ row }">
            <span class="price-text">¥{{ formatMoney(row.price) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="stock" label="库存" width="72" align="center" />
        <!-- 上架状态紧跟库存：这是要动手改的字段，必须落在默认视口里。
             列数多时表格会横向滚动，而「操作」列是 fixed="right" 的 ——
             放在最后一列会被它盖住，看起来像「这一列没渲染」。
             列名刻意不叫「状态」：旁边的「状况」是全新/二手，两个同义词并排会分不清 -->
        <el-table-column label="上架状态" width="96" align="center">
          <template #default="{ row }">
            <el-tag :type="shelfStatusTag(row).type" effect="light">
              {{ shelfStatusTag(row).label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="商品种类" min-width="150" align="center">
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
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="状况" width="88" align="center">
          <template #default="{ row }">
            <el-tag :type="getCondition(row.condition).type" effect="light">
              {{ getCondition(row.condition).label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="240" align="center" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link @click="openView(row)">查看</el-button>
            <el-button
              v-if="canManageProduct(row)"
              type="primary"
              link
              :icon="Edit"
              @click="openEdit(row)"
            >编辑</el-button>
            <el-tooltip
              v-if="canToggleShelf(row)"
              :disabled="!shelfToggleDisabled(row)"
              :content="shelfToggleTip(row)"
              placement="top"
            >
              <el-button
                :type="isOnShelf(row) ? 'warning' : 'success'"
                link
                @click="handleShelfToggle(row)"
              >{{ shelfActionText(row) }}</el-button>
            </el-tooltip>
            <el-button
              v-if="canDeleteProduct(row)"
              type="danger"
              link
              :icon="Delete"
              @click="handleDelete(row)"
            >删除</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty description="暂无商品数据" />
        </template>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-wrap">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>

    <!-- 新增/编辑（整页，不再是弹窗） -->
    <!-- 左右分栏：左＝商品基本信息与图片，右＝品种 / 套餐（与商家端编辑内容对齐） -->
    <SubPage
      v-if="panel === 'form'"
      :title="dialogTitle"
      :subtitle="form.id ? `商品 #${form.id} · ${form.name || '未命名'}` : '填好后直接上架到商城'"
      @back="closeFormPage"
    >
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-width="90px"
        label-position="right"
        class="product-form"
      >
        <!-- ========== 左栏：基本信息 + 图片 ========== -->
        <div class="product-form__col">
          <el-form-item label="商品名称" prop="name">
            <el-input v-model="form.name" placeholder="请输入商品名称" clearable maxlength="200" />
          </el-form-item>
          <el-form-item label="商品编号" prop="productId">
            <el-input v-model="form.productId" placeholder="请输入商品编号" clearable maxlength="50" />
          </el-form-item>
          <el-form-item label="商品种类" prop="categories">
            <el-cascader
              v-model="categorySel"
              :options="categoryTree"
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
          <el-row :gutter="20">
            <el-col :span="12">
              <el-form-item label="价格" prop="price">
                <el-input-number
                  v-model="form.price"
                  :min="0"
                  :precision="2"
                  controls-position="right"
                  style="width: 100%"
                />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="库存" prop="stock">
                <el-input-number
                  v-model="form.stock"
                  :min="0"
                  :precision="0"
                  controls-position="right"
                  style="width: 100%"
                />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item label="毛利率">
            <el-input-number
              v-model="form.margin"
              :min="0"
              :max="100"
              :precision="1"
              controls-position="right"
              style="width: 100%"
            />
            <div class="form-tip">
              纯利 ≈ 销售额 × 毛利率 %，首页统计图可切「纯利」查看
            </div>
          </el-form-item>
          <el-row :gutter="20">
            <el-col :span="12">
              <el-form-item label="状况" prop="condition">
                <el-select v-model="form.condition" placeholder="请选择状况" style="width: 100%">
                  <el-option
                    v-for="opt in conditionOptions"
                    :key="opt.value"
                    :label="opt.label"
                    :value="opt.value"
                  />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="上架状态" prop="status">
                <el-radio-group v-model="form.status">
                  <el-radio-button value="on">上架</el-radio-button>
                  <el-radio-button value="off">下架</el-radio-button>
                </el-radio-group>
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item label="商品颜色">
            <el-input
              v-model="form.color"
              placeholder="如：黑色 / 红色 / 蓝色，可留空"
              clearable
              maxlength="50"
            />
          </el-form-item>
          <el-form-item v-if="willAutoDelist" label=" ">
            <div class="field-hint">
              <el-icon><WarningFilled /></el-icon>
              库存为 0，保存后将自动下架（补货后可再手动上架）
            </div>
          </el-form-item>

          <el-form-item label="商品介绍" prop="description">
            <el-input
              v-model="form.description"
              type="textarea"
              :rows="4"
              placeholder="请输入商品介绍"
              maxlength="500"
              show-word-limit
            />
          </el-form-item>

          <!-- 商品图片：第一张即主图，可点星标换主图；也可切换成大图预览 -->
          <el-form-item label="商品图片" prop="images">
            <div class="image-grid">
              <div
                v-for="(url, idx) in form.images"
                :key="url + '-' + idx"
                class="image-cell"
              >
                <img :src="resolveImage(url)" alt="商品图片" />
                <span v-if="idx === 0" class="image-cover-badge">主图</span>
                <div class="image-cell-mask">
                  <el-icon :size="18" title="预览" @click="previewImage(idx)">
                    <ZoomIn />
                  </el-icon>
                  <el-icon
                    v-if="idx !== 0"
                    :size="17"
                    title="设为主图"
                    @click="setAsCover(idx)"
                  >
                    <Star />
                  </el-icon>
                  <el-icon :size="18" title="删除" @click="removeImage(idx)">
                    <Delete />
                  </el-icon>
                </div>
              </div>

              <el-upload
                v-if="form.images.length < MAX_IMAGES"
                class="image-add"
                :show-file-list="false"
                :before-upload="beforeUpload"
                :http-request="handleUploadRequest"
                accept="image/*"
                multiple
              >
                <div v-loading="uploading" class="image-add-inner">
                  <el-icon :size="24"><Plus /></el-icon>
                  <span>{{ uploading ? '上传中' : '添加图片' }}</span>
                </div>
              </el-upload>
            </div>
            <div class="image-tip">
              JPG / PNG / WebP / GIF，单张不超过 2MB，最多 {{ MAX_IMAGES }} 张；第一张为主图
            </div>
          </el-form-item>

          <!-- 商品介绍图：详情页「商品介绍」栏的说明长图，与上面的商品图像职责不同 -->
          <el-form-item label="商品介绍图">
            <div class="image-grid">
              <div
                v-for="(url, idx) in form.descriptionImages"
                :key="url + '-' + idx"
                class="image-cell"
              >
                <img :src="resolveImage(url)" alt="商品介绍图" />
                <div class="image-cell-mask">
                  <el-icon :size="18" title="预览" @click="previewImage(idx)">
                    <ZoomIn />
                  </el-icon>
                  <el-icon :size="18" title="删除" @click="removeDescriptionImage(idx)">
                    <Delete />
                  </el-icon>
                </div>
              </div>

              <el-upload
                v-if="form.descriptionImages.length < MAX_DESCRIPTION_IMAGES"
                class="image-add"
                :show-file-list="false"
                :before-upload="beforeUploadDescriptionImage"
                :http-request="handleDescriptionImageUpload"
                accept="image/*"
                multiple
              >
                <div v-loading="uploadingDescriptionImages" class="image-add-inner">
                  <el-icon :size="24"><Plus /></el-icon>
                  <span>{{ uploadingDescriptionImages ? '上传中' : '添加图片' }}</span>
                </div>
              </el-upload>
            </div>
            <div class="image-tip">
              展示在顾客端「商品介绍」中，最多 {{ MAX_DESCRIPTION_IMAGES }} 张；单张不超过 2MB
            </div>
          </el-form-item>
        </div>

        <!-- ========== 右栏：商品品种 + 组合套餐 ========== -->
        <div class="product-form__aside">
          <div class="aside-section">
            <div class="aside-head">
              <span class="aside-title">商品品种</span>
              <span class="aside-sub">
                不填则为单一规格；前台选中后价格、库存、缺货状态联动
              </span>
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
                <el-upload
                  :show-file-list="false"
                  :before-upload="(f) => handleSpecImageUpload(f, i)"
                  accept="image/*"
                  :disabled="uploadingSpecImage === i"
                  class="spec-img-upload"
                >
                  <div v-if="spec.image" class="spec-img-preview">
                    <img :src="resolveImage(spec.image)" alt="品种图" />
                    <span class="spec-img-del" @click.stop="spec.image = ''">×</span>
                  </div>
                  <div v-else class="spec-img-placeholder">
                    {{ uploadingSpecImage === i ? '…' : '图' }}
                  </div>
                </el-upload>
                <el-button type="danger" plain size="small" @click="removeSpec(i)">
                  删除
                </el-button>
              </div>
              <el-button size="small" :icon="Plus" @click="addSpec">添加品种</el-button>
              <div class="form-tip">每个品种一行：名称、价格、库存、状态与可选缩略图</div>
            </div>
          </div>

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
                  <el-button type="danger" plain size="small" @click="removeBundle(bi)">
                    删除套餐
                  </el-button>
                </div>

                <div v-for="(it, ii) in bundle.items" :key="ii" class="bundle-item-row">
                  <el-image
                    v-if="it.image"
                    :src="resolveImage(it.image)"
                    fit="cover"
                    class="bundle-item-img"
                  />
                  <el-input
                    v-model="it.productName"
                    placeholder="商品名"
                    class="bundle-item-name"
                  />
                  <el-tag
                    v-if="isSelfBundleItem(it, form)"
                    size="small"
                    type="success"
                    effect="light"
                    class="self-tag"
                  >本商品</el-tag>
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
                    :disabled="isSelfBundleItem(it, form)"
                    title="本体商品自动加入套餐，不可移除"
                    @click="removeBundleItem(bundle, ii)"
                  >移除</el-button>
                </div>

                <el-button
                  size="small"
                  type="success"
                  plain
                  :icon="Plus"
                  @click="addBundleItem(bundle)"
                >添加商品</el-button>
              </div>
              <el-button size="small" :icon="Plus" @click="addBundle">添加套餐</el-button>
              <div class="form-tip">
                套餐用于详情页展示与选购：本商品自动加入，可再添加可编辑的套餐内容项；不填则为无套餐商品
              </div>
            </div>
          </div>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="closeFormPage">取消</el-button>
        <el-button
          type="primary"
          :loading="submitting"
          :disabled="uploadingDescriptionImages"
          @click="handleSubmit"
        >确定</el-button>
      </template>
    </SubPage>

    <!-- 商品详情（整页） -->
    <!-- 宽度自适应：详情分区多，整页后可完整铺开 -->
    <SubPage
      v-if="panel === 'detail'"
      class="detail-subpage"
      title="商品详情"
      :subtitle="detail?.productId ? '商品编号 · ' + detail.productId : ''"
      :loading="detailLoading"
      @back="closePanel"
    >
      <template #badge>
        <el-tag
          v-if="detail && productCategories(detail).length"
          type="info"
          effect="plain"
          size="small"
        >
          {{ productCategories(detail)[0] }}
          <template v-if="productCategories(detail).length > 1">
            +{{ productCategories(detail).length - 1 }}
          </template>
        </el-tag>
      </template>
      <div
        ref="detailBodyRef"
        class="detail-body"
        @scroll.passive="syncDetailNav"
      >
        <template v-if="detail">
          <!-- ① 概览：主图 + 名称 + 归属 + 编号 + 价格 + 指标 -->
          <div class="detail-header">
            <div class="detail-cover">
              <el-image
                v-if="detailActiveImage"
                :src="resolveImage(detailActiveImage)"
                fit="cover"
                class="detail-image"
                :preview-src-list="detailImages.map(resolveImage)"
                :initial-index="detailActiveIndex"
                preview-teleported
                hide-on-click-modal
              />
              <div v-else class="detail-image detail-image-empty">暂无图片</div>
              <span v-if="detailImages.length > 1" class="detail-cover-count">
                {{ detailActiveIndex + 1 }} / {{ detailImages.length }}
              </span>
            </div>
            <div class="detail-title">
              <h3>{{ detail.name || '未命名商品' }}</h3>
              <!-- 归属：管理员看全平台商品，店铺与商家账号要能一眼确认 -->
              <div v-if="detailShopName" class="detail-shop">
                <span class="detail-shop-label">所属店铺</span>
                <span class="detail-shop-name">{{ detailShopName }}</span>
                <span v-if="detailShopAccount" class="detail-shop-account">
                  账号 {{ detailShopAccount }}
                </span>
              </div>
              <p class="detail-no">
                <span class="detail-no-label">商品编号</span>
                <span class="detail-no-value">{{ detail.productId || '-' }}</span>
                <button
                  v-if="detail.productId"
                  type="button"
                  class="detail-no-copy"
                  title="复制商品编号"
                  @click="copyProductId"
                >复制</button>
              </p>
              <div class="detail-price-row">
                <span class="detail-price">
                  <i class="detail-price-symbol">¥</i>{{ formatMoney(detail.price) }}
                </span>
                <!-- 划线价：有原价时旁边给出对比 -->
                <span v-if="detailOriginalPrice" class="detail-origin-price">
                  ¥{{ formatMoney(detailOriginalPrice) }}
                </span>
                <!-- 有规格时把价格区间点出来，避免只看主价误判 -->
                <span
                  v-if="specPriceRange && specPriceRange.min !== specPriceRange.max"
                  class="detail-price-hint"
                >
                  规格价 {{ formatMoney(specPriceRange.min) }} ~ {{ formatMoney(specPriceRange.max) }}
                </span>
              </div>
              <!-- 概览指标：库存 / 货值 / 毛利率 / 状况 / 上架状态，不用滚到基本信息 -->
              <div class="detail-metrics">
                <span class="metric" :class="'is-' + stockLevel(detail.stock)">
                  <em>库存</em>
                  <b>{{ detail.stock ?? 0 }}</b>
                </span>
                <span class="metric">
                  <em>库存货值</em>
                  <b>¥{{ formatMoney(detailStockValue) }}</b>
                </span>
                <span v-if="detailMargin > 0" class="metric is-margin">
                  <em>毛利率</em>
                  <b>{{ detailMargin }}%</b>
                </span>
                <span class="metric">
                  <em>状况</em>
                  <b>{{ getCondition(detail.condition).label }}</b>
                </span>
                <span class="metric" :class="isOnShelf(detail) ? 'is-ok' : 'is-out'">
                  <em>状态</em>
                  <b>{{ isOnShelf(detail) ? '已上架' : '已下架' }}</b>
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
              <img :src="resolveImage(url)" alt="商品图片" />
            </div>
            <span class="detail-gallery-count">共 {{ detailImages.length }} 张</span>
          </div>

          <!-- 分区导航：吸顶，点哪个跳哪个，滚动时高亮当前分区 -->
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

          <!-- ② 规格品种：每个规格一张卡，含配色图 / 价格 / 库存 -->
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
                  <img v-if="spec.image" :src="resolveImage(spec.image)" alt="规格图" />
                  <span v-else class="spec-thumb-empty">无图</span>
                </div>
                <div class="spec-info">
                  <p class="spec-name" :title="spec.name">{{ spec.name || '未命名规格' }}</p>
                  <p class="spec-price">
                    ¥{{ formatMoney(spec.price) }}
                    <del
                      v-if="Number(spec.originalPrice) > Number(spec.price)"
                      class="spec-origin-price"
                    >¥{{ formatMoney(spec.originalPrice) }}</del>
                  </p>
                  <div class="spec-stock">
                    <span class="stock-label">库存</span>
                    <b>{{ spec.stock ?? 0 }}</b>
                    <!-- 库存条：按档位着色，充足/偏低/缺货一眼分辨 -->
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

          <!-- ③ 套餐组合：名称 + 套餐价（含省多少）+ 内含商品清单 -->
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
                  <span class="bundle-badge">{{ toArray(bundle.items).length }} 件商品</span>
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
                    v-for="(item, iIdx) in toArray(bundle.items)"
                    :key="item.productNo + '-' + iIdx"
                    class="bundle-item"
                    :class="{ 'is-self': isDetailSelfItem(item) }"
                  >
                    <div class="bundle-item-thumb">
                      <img
                        v-if="item.image"
                        :src="resolveImage(item.image)"
                        alt="套餐商品图"
                      />
                    </div>
                    <span class="bundle-item-name" :title="item.productName">
                      {{ item.productName || '未知商品' }}
                      <!-- 本商品是套餐的主件，标出来才知道这套是围绕谁组的 -->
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

          <!-- ④ 商品介绍：原文排版，保留换行 -->
          <section v-if="detailDescription" data-section="desc" class="detail-section">
            <div class="section-head">
              <span class="section-bar"></span>
              <h4>商品介绍</h4>
            </div>
            <div class="desc-text">{{ detailDescription }}</div>
          </section>

          <!-- ⑤ 介绍图：详情长图，整幅展示不裁切 -->
          <section
            v-if="detailDescriptionImages.length"
            data-section="descImages"
            class="detail-section"
          >
            <div class="section-head">
              <span class="section-bar"></span>
              <h4>介绍图</h4>
              <span class="section-count">{{ detailDescriptionImages.length }} 张</span>
            </div>
            <div class="desc-images">
              <el-image
                v-for="(url, idx) in detailDescriptionImages"
                :key="url + '-' + idx"
                :src="resolveImage(url)"
                fit="contain"
                class="desc-image"
                :preview-src-list="detailDescriptionImages.map(resolveImage)"
                :initial-index="idx"
                preview-teleported
                hide-on-click-modal
              />
            </div>
          </section>

          <!-- ⑥ 商品评价：均分 + 好评率 + 最近评价列表（公开接口，按商品拉取） -->
          <section data-section="reviews" class="detail-section">
            <div class="section-head">
              <span class="section-bar"></span>
              <h4>商品评价</h4>
              <span v-if="detailReviewSummary" class="section-count">
                共 {{ detailReviewSummary.total }} 条
              </span>
            </div>

            <div v-if="detailReviewsLoading" class="detail-reviews-loading">评价加载中…</div>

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
                      :src="resolveImage(img)"
                      :preview-src-list="reviewImgs(r).map(resolveImage)"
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
            <el-descriptions :column="detailColumns" border class="detail-desc">
              <el-descriptions-item
                v-for="row in detailRows"
                :key="row.key"
                :label="row.label"
                :span="row.span"
              >
                <span>{{ row.value }}</span>
              </el-descriptions-item>
            </el-descriptions>
          </section>
        </template>
      </div>
      <template #footer>
        <el-button class="detail-close-btn" @click="closePanel">返回列表</el-button>
      </template>
    </SubPage>

    <!-- 表单内图片大图预览 -->
    <el-image-viewer
      v-if="viewerVisible"
      :url-list="form.images.map(resolveImage)"
      :initial-index="viewerIndex"
      teleported
      hide-on-click-modal
      @close="viewerVisible = false"
    />
  </div>
</template>

<style scoped>
.products-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  /* 撑满主内容区：详情页据此把内容铺满高度，不在卡片底部留白 */
  height: 100%;
}

/* 商品详情整页：卡片占满可用高度，内容区跟随卡片一起铺满 */
.detail-subpage {
  flex: 1;
  min-height: 0;
}

.detail-subpage :deep(.subpage-body) {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

/* ===== 搜索栏 ===== */
.search-card {
  background: #fff;
  border-radius: 12px;
  padding: 18px 20px 2px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.search-form {
  flex: 1;
  min-width: 320px;
}

.search-actions {
  padding-bottom: 18px;
  display: flex;
  align-items: center;
  gap: 12px;
}

/* .total-chip 已上移到全局主题（src/styles/theme.css），各列表页共用 */

/* ===== 表格卡片 ===== */
.table-card {
  background: #fff;
  border-radius: 12px;
  padding: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

/* 批量操作条：选中行后出现在表格上方 */
.batch-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid #d8e6ff;
  background: linear-gradient(135deg, #f2f7ff, #f8fbff);
}

.batch-bar__tip {
  font-size: var(--app-fs-sm);
  color: var(--app-secondary, #4b5563);
}

.batch-bar__tip b {
  color: var(--app-primary);
  font-size: var(--app-fs-base);
}

.batch-bar__actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

/* 缩略图 */
.thumb-wrap {
  position: relative;
  width: 50px;
  margin: 0 auto;
}

.product-thumb {
  width: 50px;
  height: 50px;
  border-radius: 8px;
  overflow: hidden;
  display: block;
  border: 1px solid #ebeef5;
}

/* 多图张数角标 */
.thumb-count {
  position: absolute;
  right: 0;
  bottom: 0;
  padding: 0 5px;
  border-radius: 8px 0 8px 0;
  background: rgba(15, 23, 42, 0.68);
  color: #fff;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
  white-space: nowrap;
  pointer-events: none;
}

.thumb-placeholder {
  width: 50px;
  height: 50px;
  border-radius: 8px;
  background: #f5f7fa;
  color: #c0c4cc;
  font-size: var(--app-fs-xs);
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto;
}

.price-text {
  color: #fa541c;
  font-weight: 600;
}

/* 多值「商品种类」：一格里可能挂好几个标签，换行居中排，别把列撑爆 */
.cat-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  justify-content: center;
}

/* 表单项下方的补充说明（例如种类数量的上限） */
.form-tip {
  margin-top: 4px;
  color: #909399;
  font-size: 12px;
  line-height: 1.5;
}

/* 分页 */
.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

/* ===== 多图上传 ===== */
.image-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.image-cell,
.image-add-inner {
  width: 96px;
  height: 96px;
}

.image-cell {
  position: relative;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid #ebeef5;
  background: #fafafa;
}

.image-cell img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* 第一张即主图，左上角挂个角标 */
.image-cover-badge {
  position: absolute;
  top: 0;
  left: 0;
  padding: 1px 7px;
  border-radius: 0 0 8px 0;
  background: linear-gradient(135deg, #60a5fa, #2563eb);
  color: #fff;
  font-size: var(--app-fs-xs);
  line-height: 1.7;
}

/* 悬停才出现的操作条：预览 / 设为主图 / 删除 */
.image-cell-mask {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  color: #fff;
  background: rgba(15, 23, 42, 0.55);
  opacity: 0;
  transition: opacity 0.22s ease;
}

.image-cell:hover .image-cell-mask {
  opacity: 1;
}

.image-cell-mask :deep(.el-icon) {
  cursor: pointer;
  transition: transform 0.18s ease;
}

.image-cell-mask :deep(.el-icon:hover) {
  transform: scale(1.18);
}

/* 「添加图片」占位框 */
.image-add :deep(.el-upload) {
  display: block;
  border: 1px dashed #d3dced;
  border-radius: 10px;
  cursor: pointer;
  transition: border-color 0.22s ease, background 0.22s ease;
}

.image-add :deep(.el-upload:hover) {
  border-color: var(--app-primary);
  background: var(--app-primary-soft);
}

.image-add-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  color: #9aa4b6;
  font-size: var(--app-fs-xs);
}

.image-add :deep(.el-upload:hover) .image-add-inner {
  color: var(--app-primary);
}

.image-tip {
  margin-top: 8px;
  font-size: var(--app-fs-xs);
  color: #9aa4b6;
  line-height: 1.5;
}

/* ===== 只读详情弹窗 ===== */
/* 内容多（规格/套餐/介绍图）时会很高，必须限高 + 内部滚动：
   不限的话弹窗会超出视口，底部「关闭」按钮被顶到屏幕外（实测 1113px > 900px 视口） */
.detail-body {
  /* 跟随卡片铺满：subpage-body 已改成纵向 flex，这里 flex:1 吃掉剩余高度，
     不再用写死的视口差值——分辨率或页头高度一变，底部就会露白。
     仍保留自己的滚动条，分区导航的 sticky 就是相对这块滚动区算的 */
  flex: 1;
  min-height: 240px;
  overflow-y: auto;
  overflow-x: hidden;
  /* 隐藏详情区的滚动条：保留滚动能力，只是不画那条竖杠
     （有它就等于在页面里再嵌一根滚动条，视觉上很碎）。Firefox 用这个属性 */
  scrollbar-width: none;
}

.detail-body::-webkit-scrollbar {
  width: 0;
  height: 0;
  display: none;
}

/* ===== 分区导航：吸顶条 =====
   详情内容可达 2500px，靠滚动找分区很累。这条贴着滚动区顶部，
   点哪个分区跳哪个，滚动时高亮当前分区。
   ⚠ sticky 的 top 必须是 0（相对 .detail-body 的滚动区），写 padding 会把内容顶开 */
.detail-nav {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 16px;
  padding: 8px 0;
  /* 背景必须不透明：否则下面滚过的内容会透出来 */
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

/* 库存：偏低橙、缺货红 */
.metric.is-low b {
  color: #e6a23c;
}

.metric.is-out b {
  color: #f56c6c;
}

.metric.is-ok b {
  color: #16a34a;
}

.metric.is-margin b {
  color: #7c3aed;
}

/* 详情里的分区卡片：白底 + 细边框，把规格/套餐/评价/基本信息分成独立信息块 */
.detail-section {
  margin-bottom: 16px;
  padding: 16px 18px;
  border: 1px solid #eef2f7;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.04);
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
.detail-reviews-loading,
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

.detail-header {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 20px;
  border-radius: 14px;
  background: linear-gradient(135deg, #f4f8ff, #fdfdff 60%, #f7f2ff);
  border: 1px solid #eaf1ff;
  margin-bottom: 16px;
}

/* 封面：图片 + 右下角「第几张 / 共几张」，多图时不用先去数缩略图 */
.detail-cover {
  position: relative;
  flex-shrink: 0;
  line-height: 0;
}

.detail-cover-count {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 2px 7px;
  border-radius: 99px;
  background: rgba(17, 24, 39, 0.62);
  color: #fff;
  font-size: var(--app-fs-xxs);
  line-height: 1.5;
  pointer-events: none;
}

.detail-image {
  width: 112px;
  height: 112px;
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
  margin: 0 0 10px;
  font-size: var(--app-fs-xl);
  font-weight: 600;
  color: #1f2937;
  line-height: 1.4;
  word-break: break-all;
}

/* 归属店铺：标签 + 店铺名 + 商家账号 */
.detail-shop {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0 0 10px;
  font-size: var(--app-fs-sm);
}

.detail-shop-label {
  padding: 1px 7px;
  border-radius: 4px;
  background: #eef6ff;
  color: #2563eb;
  font-size: var(--app-fs-xxs);
}

.detail-shop-name {
  color: #1f2937;
  font-weight: 600;
}

.detail-shop-account {
  color: #8b95a7;
  font-size: var(--app-fs-xs);
}

.detail-no {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 10px;
  font-size: var(--app-fs-sm);
  color: #909399;
}

.detail-no-value {
  color: #4b5563;
  font-variant-numeric: tabular-nums;
}

.detail-no-copy {
  appearance: none;
  padding: 0 7px;
  border: 1px solid #e6ecf5;
  border-radius: 5px;
  background: #fff;
  color: #6b7688;
  font-size: var(--app-fs-xxs);
  line-height: 18px;
  cursor: pointer;
  transition: all 0.18s ease;
}

.detail-no-copy:hover {
  border-color: #c7dbff;
  background: #eef4ff;
  color: var(--app-primary);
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

/* ¥ 符号小一号，让数字本身更突出 */
.detail-price-symbol {
  font-size: 0.62em;
  font-style: normal;
  font-weight: 600;
  margin-right: 1px;
}

/* 价格行：主价 + 规格价格区间提示 */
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

/* 划线价：灰字删除线，和红色现价拉开层级 */
.detail-origin-price {
  color: #a6b0c1;
  font-size: var(--app-fs-sm);
  text-decoration: line-through;
}

/* 规格卡里的划线价 */
.spec-origin-price {
  margin-left: 4px;
  color: #b9c0cc;
  font-size: var(--app-fs-xxs);
  font-weight: 400;
}

/* ===== 规格品种：卡片网格 ===== */
.spec-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 10px;
}

/* 窄屏：卡片最小宽度收到 150px，否则 390px 屏上只能挤下一列且被裁 */
@media (max-width: 640px) {
  .spec-grid {
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  }

  /* 导航条在窄屏要能横向滑动，否则分区多了会折成两行占掉半屏 */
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
    padding: 14px;
  }

  /* 窄屏封面收小，标题与指标占满宽度 */
  .detail-cover {
    align-self: center;
  }

  .detail-image {
    width: 96px;
    height: 96px;
  }

  .detail-section {
    padding: 13px 12px;
    border-radius: 12px;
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

/* 低库存标橙，方便运营一眼看出要补货的规格 */
.spec-card.is-low .spec-stock b {
  color: #e6a23c;
}

/* 缺货：整卡灰掉 + 库存标红，与有货规格明显区分 */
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

/* 库存条：底槽 + 按档位着色的填充，宽度按当前商品内相对值算 */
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

/* 套餐里的主件（本商品）加底色 + 标签，与配件区分开 */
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
  /* 后端存的是带 \n 的长文本，保留换行与连续空格 */
  white-space: pre-wrap;
  word-break: break-word;
}

/* ===== 介绍图：纵向排列、整幅不裁切 ===== */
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

/* 详情表格 */
.detail-desc :deep(.el-descriptions__label) {
  background: #f8fafc;
  color: #606266;
  font-weight: 500;
  width: 96px;
  /* 窄屏下两列分不到足够宽度，标签会被压成「商品 ID」逐字竖排 */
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

/* 窄屏：基本信息表从两列改单列，避免标签竖排、值被截断 */
@media (max-width: 640px) {
  .detail-desc :deep(.el-descriptions__label) {
    width: 84px;
  }

  .detail-desc :deep(.el-descriptions__cell) {
    padding: 10px 12px;
  }
}

.detail-close-btn {
  min-width: 88px;
  border-radius: 8px;
}

/* ===== 表格细节美化 ===== */
:deep(.el-table) {
  border-radius: 8px;
  overflow: hidden;
}

:deep(.el-table th) {
  font-weight: 600;
}

/* ===== 编辑整页：左右分栏 =====
   左栏：商品基本信息 + 图片（内部再排两列，短字段并排）
   右栏：商品品种 + 组合套餐两个编辑面板（与商家端编辑内容对齐） */
:deep(.el-form-item__label) {
  white-space: nowrap;
}

.product-form {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  align-items: start;
}

.product-form__col {
  display: block;
  min-width: 0;
}

/* 窄屏：左右分栏收成单列，否则两栏各自只剩 300px 出头，输入框全被挤变形 */
@media (max-width: 900px) {
  .product-form {
    grid-template-columns: 1fr;
  }
}

/* ---------- 右栏：品种 + 套餐 ---------- */
.product-form__aside {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  padding: 16px;
  border: 1px solid #eef1f6;
  border-radius: 12px;
  background: #fbfcfe;
}

.aside-section + .aside-section {
  border-top: 1px dashed #e6ecf5;
  padding-top: 16px;
}

.aside-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
}

.aside-title {
  font-size: var(--app-fs-base);
  font-weight: 600;
  color: #1f2937;
}

.aside-sub {
  font-size: var(--app-fs-xs);
  line-height: 1.5;
  color: #9aa4b6;
}

/* ---------- 商品品种 ---------- */
.spec-field {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.spec-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.spec-name {
  flex: 1;
  min-width: 120px;
}

/* 品种图：一张缩略图 + 角标删除 */
.spec-img-upload {
  display: inline-flex;
}

.spec-img-preview {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 6px;
  overflow: hidden;
  border: 1px solid #eef1f6;
  cursor: pointer;
}

.spec-img-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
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

.spec-img-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 1px dashed #d3dced;
  border-radius: 6px;
  background: #f7f9fc;
  color: #9aa4b6;
  font-size: var(--app-fs-xs);
  cursor: pointer;
  transition: border-color 0.2s ease;
}

.spec-img-placeholder:hover {
  border-color: var(--app-primary);
}

/* ---------- 组合套餐 ---------- */
.bundle-field {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bundle-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid #eef1f6;
  border-radius: 10px;
  background: #fff;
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
  border-radius: 6px;
  border: 1px solid #eef1f6;
}

.bundle-item-name {
  flex: 1;
  min-width: 110px;
}

.bundle-item-price-input {
  flex: none;
  width: 100px;
}

.self-tag {
  flex: none;
}

/* 库存为 0 会触发自动下架的提示（表单里换行顶到左边） */
.field-hint {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  font-size: var(--app-fs-xs);
  line-height: 1.5;
  color: #e6a23c;
}
</style>
