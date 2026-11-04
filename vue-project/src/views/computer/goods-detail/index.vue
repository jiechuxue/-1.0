<!-- src/views/computer/goods-detail/index.vue
     商品详情页。
     视觉上已统一到全局设计令牌（--brand / --price / --text-* / --border / --radius-* /
     --shadow-*，见 src/style.css），不再用本页自带的 #1677ff + #ff4d4f 旧配色 ——
     之前头部是 --brand 的 #2563eb、卡片里是 #1677ff，同屏两种蓝。
     库存数字按需求不对外展示，只保留「有货 / 库存紧张 / 缺货」的状态标签，
     加购与下单的数量上限仍按真实 stock 限制。 -->
<script lang="ts" setup>
import { useRoute, useRouter } from 'vue-router'
import { reactive, onMounted, onBeforeUnmount, ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowDown, ArrowLeft, ArrowRight, ChatDotRound, EditPen, Plus, Shop, ShoppingCart } from '@element-plus/icons-vue'
import { getProductDetail } from '@/api/good'
import { getReviewsByProduct, createReview } from '@/api/review'
import { uploadFile } from '@/api/upload'
import { addToCart } from '@/api/cart'
import { useSearchStore } from '@/stores/search'
import { useCheckoutStore } from '@/stores/checkout'
import { isLoggedIn, getUserId, loginTarget } from '@/utils/auth'
import { REVIEW_TIERS as reviewTiers } from '@/config/reviewTiers'
import { toDisplayUrl } from '@/utils/image'

const route = useRoute()
const router = useRouter()
const searchStore = useSearchStore()
const checkoutStore = useCheckoutStore()

const goodsInfo = ref<any>(null)
const quantity = ref(1)
const loading = ref(false)
const descriptionImages = computed(() => {
  const value = goodsInfo.value?.descriptionImages
  if (Array.isArray(value)) return value.filter((image) => typeof image === 'string' && image.trim())
  if (typeof value !== 'string' || !value.trim()) return []

  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) {
      return parsed.filter((image) => typeof image === 'string' && image.trim())
    }
  } catch {
    return [value.trim()]
  }
  return []
})

/* ========== 快速跳转（左列模块锚点导航） ========== */
const quickNavItems = computed(() => {
  // 数组顺序须与 DOM 顺序一致，滚动高亮才正确
  const items: { key: string; label: string }[] = []
  // 参数信息卡：无描述文字时不渲染，导航也不该有它的锚点
  if (goodsInfo.value?.description) items.push({ key: 'desc', label: '参数信息' })
  // 图片详情卡（商品介绍详情图）：无图时不渲染
  if (descriptionImages.value.length) items.push({ key: 'desc-images', label: '图片详情' })
  // 用户评价模块固定存在
  items.push({ key: 'reviews', label: '用户评价' })
  return items
})
const activeNav = ref('')
const scrollTo = (key: string) => {
  const el = document.getElementById(`sec-${key}`)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
/** 滚动时把当前视口内最靠上的模块高亮 */
const updateActiveNav = () => {
  if (!quickNavItems.value.length) return
  const threshold = 160
  let current = quickNavItems.value[0].key
  for (const item of quickNavItems.value) {
    const el = document.getElementById(`sec-${item.key}`)
    if (!el) continue
    // 模块按 DOM 顺序自上而下，某个 top 已越过阈值，后续只会更大，直接收尾
    if (el.getBoundingClientRect().top <= threshold) current = item.key
    else break
  }
  activeNav.value = current
}

/* ========== 商品评价 ========== */
const reviews = ref<any[]>([])
const reviewsLoading = ref(false)
/**
 * 评价统计。两套口径别混（后端口径见 reviews.service.ts 的 findByProduct）：
 *   total    —— 全量条数，头部「共 N 条」与均分用它；切档位时这两个数字**不该跟着跳**
 *   filtered —— 当前档位命中条数，「查看全部 N 条」与空态判断用它
 *   tiers    —— 各档全量条数，tab 上的角标用它
 */
const reviewStats = ref({
  total: 0,
  filtered: 0,
  avgRating: 0,
  tiers: { all: 0, good: 0, mid: 0, bad: 0 } as Record<string, number>,
})
/** 当前评价档位（取值与后端 ReviewTier 一致：all / good / mid / bad） */
const reviewTier = ref('all')
/** 评价星级统一用暖橙色（对应用户端通用评分色） */
const ratingColor = ['#f59e0b', '#f59e0b', '#f59e0b', '#f59e0b', '#f59e0b']
/** 默认只展示前 5 条，点「查看全部」再拉齐所有分页 */
const REVIEW_VISIBLE = 5
const reviewShowAll = ref(false)
/** 是否已把分页数据全部拉齐（避免反复展开时重复请求） */
const reviewFetchedAll = ref(false)

/** 展示用的时间：YYYY-MM-DD HH:mm */
const formatTime = (t?: string) => {
  if (!t) return ''
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 当前档位的文案（空态里用：「暂无好评」比「暂无 good」像人话） */
const currentTierLabel = computed(
  () => reviewTiers.find((t) => t.value === reviewTier.value)?.label || ''
)

/** 实际渲染的评价（未展开时只取前 5 条） */
const visibleReviews = computed(() =>
  reviewShowAll.value ? reviews.value : reviews.value.slice(0, REVIEW_VISIBLE)
)

const loadReviews = async () => {
  const id = route.query.id as string
  if (!id) return
  reviewsLoading.value = true
  try {
    const res: any = await getReviewsByProduct(id, {
      page: 1,
      pageSize: 10,
      tier: reviewTier.value,
    })
    const d = res?.data || {}
    reviews.value = d.list || []
    reviewStats.value = {
      // totalCount 恒为全量；接口缺字段时退回当前列表长度，好过显示 0
      total: Number(d.totalCount ?? reviews.value.length) || 0,
      filtered: Number(d.total ?? reviews.value.length) || 0,
      avgRating: Number(d.avgRating) || 0,
      tiers: {
        all: Number(d.tiers?.all ?? d.totalCount) || 0,
        good: Number(d.tiers?.good) || 0,
        mid: Number(d.tiers?.mid) || 0,
        bad: Number(d.tiers?.bad) || 0,
      },
    }
    reviewShowAll.value = false
    // 比的是 filtered 而不是 total：否则筛到 3 条时会被误判成「还没拉齐」，展开按钮行为错乱
    reviewFetchedAll.value = reviews.value.length >= reviewStats.value.filtered
  } catch {
    reviews.value = []
    reviewStats.value = {
      total: 0,
      filtered: 0,
      avgRating: 0,
      tiers: { all: 0, good: 0, mid: 0, bad: 0 },
    }
  } finally {
    reviewsLoading.value = false
  }
}

/** 切换档位：重复点同一档位不做无谓请求 */
const switchReviewTier = (tier: string) => {
  if (reviewTier.value === tier) return
  reviewTier.value = tier
  loadReviews()
}

/** 展开/收起：展开时把剩余分页拉齐，保证「全部」名副其实 */
const toggleShowAllReviews = async () => {
  if (reviewShowAll.value) {
    reviewShowAll.value = false
    return
  }
  if (!reviewFetchedAll.value) {
    reviewsLoading.value = true
    try {
      let page = 2
      // 按「当前档位命中数」拉齐，不是全量数 —— 否则筛到 3 条时会一直空转到接口没数据
      while (reviews.value.length < reviewStats.value.filtered) {
        const res: any = await getReviewsByProduct(route.query.id as string, {
          page,
          pageSize: 10,
          tier: reviewTier.value,
        })
        const list = res?.data?.list || []
        if (!list.length) break
        reviews.value = reviews.value.concat(list)
        page += 1
      }
      reviewFetchedAll.value = true
    } finally {
      reviewsLoading.value = false
    }
  }
  reviewShowAll.value = true
}

/* ========== 写评价 ========== */
const reviewDialogVisible = ref(false)
const reviewForm = reactive({ rating: 5, content: '' })
const reviewImages = ref<string[]>([])
const reviewUploadList = ref<any[]>([])
const reviewUploading = ref(false)
const reviewSubmitting = ref(false)
const MAX_REVIEW_IMAGES = 6

// reviewImages 不能靠 watch(reviewUploadList) 派生：picture-card 列表里那条
// file.url 是 el-upload 用 URL.createObjectURL 生成的 blob 地址（仅本次会话有效，
// 刷新页面即失效），而自定义 http-request 拿到的 options.file 是原始 File，
// 给它 .url 赋值写不进列表。所以图片做了「列表负责展示、reviewImages 手动收 URL」
// 的解耦：上传成功时把真实 URL push 进数组，删除时按 response 里的 URL 移除。
const openReview = () => {
  if (needLogin()) return
  reviewForm.rating = 5
  reviewForm.content = ''
  reviewImages.value = []
  reviewUploadList.value = []
  reviewDialogVisible.value = true
}

const beforeReviewUpload = (file: File) => {
  if (file.size > 10 * 1024 * 1024) {
    ElMessage.warning('图片不能超过 10MB')
    return false
  }
  return true
}

const handleReviewUpload = async (options: any) => {
  reviewUploading.value = true
  try {
    const res: any = await uploadFile(options.file, (p: number) => {
      options.onProgress?.({ percent: p })
    })
    const url = res?.data?.url
    if (!url) throw new Error('上传成功但没有拿到图片地址')
    // 真实 URL 必须在这里手动收进来（不能从列表的 file.url 读，那是临时 blob）。
    // onSuccess(res) 会让 el-upload 把 res 挂到列表条的 file.response 上，
    // 供 on-remove 时反查 URL。
    reviewImages.value.push(url)
    options.onSuccess(res)
  } catch (err: any) {
    options.onError?.(err)
    if (!err?.response) ElMessage.error(err?.message || '图片上传失败')
  } finally {
    reviewUploading.value = false
  }
}

const handleReviewImageRemove = (file: any) => {
  const url = file?.response?.data?.url
  if (!url) return
  const i = reviewImages.value.indexOf(url)
  if (i > -1) reviewImages.value.splice(i, 1)
}

const handleReviewExceed = () => {
  ElMessage.warning(`最多上传 ${MAX_REVIEW_IMAGES} 张图片`)
}

const submitReview = async () => {
  if (!goodsInfo.value) return
  if (!reviewForm.content.trim()) {
    ElMessage.warning('请填写评价内容')
    return
  }
  reviewSubmitting.value = true
  try {
    await createReview({
      productId: goodsInfo.value.id,
      merchantId: goodsInfo.value.merchantId,
      rating: reviewForm.rating,
      content: reviewForm.content.trim(),
      images: reviewImages.value,
    })
    ElMessage.success('评价已发布')
    reviewDialogVisible.value = false
    loadReviews()
  } catch (err: any) {
    ElMessage.error(err?.message || '发布评价失败')
  } finally {
    reviewSubmitting.value = false
  }
}

/* ========== 商品品种（规格） ========== */
/**
 * 品种是扁平列表：每项 { name, price, stock, image? }。
 * 有品种时详情页展示选择块，选中联动价格 / 库存状态 / 数量上限；
 * 无品种商品 specs 为空数组，一切行为与以往一致。
 * 品种自带的 price/stock 缺省时退到商品顶层价格/库存。
 */
const specs = computed(() =>
  Array.isArray(goodsInfo.value?.specs) ? goodsInfo.value.specs : []
)
/** 组合套装：与本商品同素材，随商品详情一并返回（商家端在商品下配置） */
const bundles = computed(() =>
  Array.isArray(goodsInfo.value?.bundles) ? goodsInfo.value.bundles : []
)
/**
 * 套餐类型（京东风单选换价）。
 * 标配流程：必须先点选套餐再购买 —— 这里不做默认选中，保持 null
 * 直到用户主动点击某个套餐，`canBuy` 才会放行加购 / 立即购买。
 */
const selectedBundle = ref<any>(null)
watch(bundles, (list) => {
  if (!list.length) selectedBundle.value = null
}, { immediate: true })
/** 当前选中的套餐（随数据/选择联动；无套餐时为 null） */
const activeBundle = computed(() =>
  bundles.value.length &&
  selectedBundle.value &&
  bundles.value.some((b: any) => b === selectedBundle.value)
    ? selectedBundle.value
    : null
)
/** 组合内其它商品（不含本商品）各自价格之和 */
const calcBundleItemsTotal = (b: any) =>
  (Array.isArray(b?.items) ? b.items : [])
    .filter((it: any) => Number(it?.productId) !== Number(goodsInfo.value?.id))
    .reduce(
      (sum: number, it: any) =>
        sum + Number(it?.price || 0) * Math.max(1, Number(it?.quantity || 1)),
      0
    )

/**
 * 套餐价计算：当前品种价（未选品种回落商品基础价）+ 组合内其它商品各自价格之和。
 * 不再用后台手填的套装价 —— 价格随所选品种实时联动。
 */
const calcBundlePrice = (b: any) =>
  (Number(activePrice.value) || 0) + calcBundleItemsTotal(b)

/** 选中套餐时按其组合方式计算；未选套餐为 null，回落单品价 */
const bundlePrice = computed(() =>
  activeBundle.value ? calcBundlePrice(activeBundle.value) : null
)
/* 选择套餐：高亮 + 联动小计/价格 */
const selectBundle = (b: any) => {
  selectedBundle.value = b
  quantity.value = 1
}
const selectedSpec = ref<any>(null)
// 标配流程：品种也要用户主动点选后才可购买 —— 不做默认选中
watch(
  specs,
  (s) => {
    if (!s.length) {
      selectedSpec.value = null
      /* 尽早 return：specs 一开始是空数组，immediate 立刻跑一次；
         若不 return 就去调下面才声明（const）的 syncMainToSelection，
         会触发 TDZ ReferenceError 把整页打白屏。数据真正到位后再同步主图。 */
      return
    }
    syncMainToSelection()
  },
  { immediate: true }
)
const active = computed(() =>
  selectedSpec.value && specs.value.length ? selectedSpec.value : null
)
const activePrice = computed(() =>
  active.value?.price ?? goodsInfo.value?.price
)
const activeStock = computed(() =>
  active.value?.stock ?? goodsInfo.value?.stock
)
const isSpecOnShelf = (spec: any) =>
  Number(spec?.stock ?? 0) > 0 && spec?.status !== 'off'
// 所选品种的代表图（品种只有一张图时就是它）
const activeSpecImage = computed(() =>
  active.value?.images?.[0] || active.value?.image || ''
)
/**
 * 主图跟随所选品种：选中品种自带图则切到它；品种没图就退回商品默认主图。
 */
const syncMainToSelection = () => {
  if (activeSpecImage.value) {
    currentMainImg.value = activeSpecImage.value
  } else {
    currentMainImg.value = goodsInfo.value?.image || galleryImages.value[0] || ''
  }
}
// 点击品种：主图切换为所选品种的图，同时联动价格 / 库存 / 数量
const selectSpec = (s: any) => {
  selectedSpec.value = s
  quantity.value = 1
  syncMainToSelection()
}

// 品种选项里的展示图：多图取第 1 张，兼容老数据单张 image
const specImg = (s: any) => s?.images?.[0] || s?.image || ''

/* 从上一级列表提取的图片 */
const parentImage = computed(() => {
  const id = Number(route.query.id)
  const item = searchStore.productList.find((p: any) => p.id === id)
  return item?.image || item?.imageUrl || ''
})

const totalPrice = computed(() => {
  if (!goodsInfo.value) return 0
  /* 选中套餐时按套餐组合价×数量计小计；否则回落到单品价×数量 */
  return ((bundlePrice.value ?? activePrice.value) * quantity.value).toFixed(2)
})

/** 主价格也补足两位小数：同一屏里出现 1288.5 / 1288.50 两种写法很显眼 */
const priceText = computed(() => {
  const n = bundlePrice.value ?? Number(activePrice.value)
  return Number.isFinite(n) ? n.toFixed(2) : String(activePrice.value ?? '')
})

/**
 * 标配流程开关：有品种 / 有套餐时必须先点选才允许购买。
 * 两者都满足（或该项不存在）且库存>0 才放行加购与立即购买。
 */
const canBuy = computed(() => {
  if (!goodsInfo.value) return false
  const specOk = !specs.value.length || !!active.value
  const bundleOk = !bundles.value.length || !!activeBundle.value
  const shelfOk = !active.value || isSpecOnShelf(active.value)
  return specOk && bundleOk && shelfOk && (activeStock.value ?? 0) > 0
})
/** 未放行的原因（用于按钮提示）：null=可买 */
const buyHint = computed(() =>
  specs.value.length && !active.value
    ? '请先选择颜色分类'
    : active.value && !isSpecOnShelf(active.value) && Number(active.value.stock) > 0
      ? '该品种已下架'
    : bundles.value.length && !activeBundle.value
      ? '请先选择套餐'
      : (activeStock.value ?? 0) <= 0
        ? '暂时缺货'
        : ''
)

/**
 * 库存状态。
 * ⚠ 只给状态、不给数字：库存具体多少不在前台展示（业务要求），
 *   所以「仅剩 N 件」这种把数字写进文案的写法要避开。
 *   tone 直接对应样式类（tag-stock ok / low / out）。
 */
const stockStatus = computed(() => {
  if (!goodsInfo.value) return { text: '', tone: 'ok' }
  // 有品种时按所选品种库存判断，否则退回商品顶层库存
  const stock = activeStock.value ?? 0
  if (active.value && !isSpecOnShelf(active.value) && stock > 0) {
    return { text: '已下架', tone: 'out' }
  }
  if (stock <= 0) return { text: '缺货', tone: 'out' }
  if (stock <= 10) return { text: '库存紧张', tone: 'low' }
  return { text: '有货', tone: 'ok' }
})

const conditionText = computed(() => {
  const c = goodsInfo.value?.condition
  if (!c) return ''
  const map: Record<string, string> = { new: '全新', used: '二手', refurbished: '翻新' }
  return map[c] || c
})

/* 最终展示图片：优先所选品种自带图，其次 API 详情，再退到从上一级列表提取 */
const displayImage = computed(() => {
  return activeSpecImage.value || goodsInfo.value?.image || parentImage.value || ''
})

/**
 * 画廊：按 URL 去重，顺序固定为商品自带图（主图 + 多图 + 列表页兜底图），
 * 不随所选品种重排 —— 点击品种/套餐时缩略图顺序保持稳定。
 * 「主图跟随品种」由 syncMainToSelection 单独处理：主图切换，画廊顺序不动。
 */
const galleryImages = computed<string[]>(() => {
  const dedupe = (list: any[]) => {
    const seen = new Set<string>()
    return list.filter((url: any): url is string => {
      if (!url || typeof url !== 'string') return false
      if (seen.has(url)) return false
      seen.add(url)
      return true
    })
  }
  // 商品本身的基底图（无品种 / 品种无图时兜底用）
  const base: any[] = [
    goodsInfo.value?.image,
    ...(Array.isArray(goodsInfo.value?.images) ? goodsInfo.value.images : []),
    // 详情接口还没回来时先用列表页那张，别让图片区空着
    displayImage.value,
  ]
  return dedupe(base)
})

/* 当前主图 */
const currentMainImg = ref('')

/** 主图角标用的序号（0 起）；找不到时退回第 1 张，不显示 0 */
const imageIndex = computed(() =>
  Math.max(0, galleryImages.value.indexOf(currentMainImg.value))
)

const setMainImg = (img: string) => {
  currentMainImg.value = img
}

/** 上一张 / 下一张（首尾循环）；只有一张图时什么也不做 */
const stepImage = (delta: number) => {
  const list = galleryImages.value
  if (list.length < 2) return
  const next = (imageIndex.value + delta + list.length) % list.length
  currentMainImg.value = list[next]
}

const prevImage = () => stepImage(-1)
const nextImage = () => stepImage(1)

/**
 * ← / → 切换商品图。
 * 输入框里方向键移动光标不能被抢走，所以先看焦点是不是落在可输入元素上。
 */
const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  const el = event.target as HTMLElement | null
  const tag = el?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) return
  if (galleryImages.value.length < 2) return
  event.preventDefault()
  stepImage(event.key === 'ArrowLeft' ? -1 : 1)
}

const loadDetail = async () => {
  const id = route.query.id
  if (!id) {
    ElMessage.warning('缺少商品ID')
    return
  }
  loading.value = true
  try {
    const res = await getProductDetail(id)
    goodsInfo.value = res.data?.product ?? res.data
    // 主图优先用封面；封面为空时退回第一张多图 —— 否则明明有多图却显示「暂无图片」
    currentMainImg.value = galleryImages.value[0] || ''
  } catch (err: any) {
    ElMessage.error(err?.message || '获取商品详情失败')
  } finally {
    loading.value = false
  }
}

/**
 * 数量上限：取所选品种 / 商品的真实库存。
 * 取不到（缺字段 / 非数字）或 ≤0 一律视为 0 —— 与 canBuy 的口径一致，
 * 否则「缺货」状态下 + 号还能点（原来的 incQty 写的是 `stock <= 0 || ...`，
 * 条件反了，缺货商品能把数量点到几百）。
 */
const qtyUpperBound = computed(() => {
  const stock = Number(activeStock.value)
  if (!Number.isFinite(stock) || stock <= 0) return 0
  // 限购：同一买家累计最多可买 perLimit 件（后端才有准确「已购量」，前端按单笔上限引导）
  const perLimit = Number(goodsInfo.value?.perLimit)
  if (Number.isFinite(perLimit) && perLimit > 0) return Math.min(stock, perLimit)
  return stock
})

/** 划线价（原价）：选中品种且该品种设了原价则用品种原价，否则回落到商品级原价；无则 0 */
const activeOriginalPrice = computed(() => {
  const specOrig = Number((active.value as any)?.originalPrice) || 0
  const hasSpec = active.value && specOrig > 0
  const orig = hasSpec
    ? specOrig
    : Number(goodsInfo.value?.originalPrice) || 0
  const cur = Number(priceText.value) // 当前生效售价
  return orig > 0 && cur > 0 && orig > cur ? orig : 0
})

/** + 号是否可用：有货、且还没到库存上限 */
const canIncQty = computed(
  () => qtyUpperBound.value > 0 && quantity.value < qtyUpperBound.value
)

const decQty = () => {
  if (quantity.value > 1) quantity.value--
}

const incQty = () => {
  if (!goodsInfo.value || !canIncQty.value) return
  quantity.value++
}

/**
 * 未登录就送去登录页，并把**当前商品页**作为回跳地址。
 *
 * 游客可以自由浏览商品（列表 / 分类 / 详情都不需要登录），但「加入购物车」
 * 与「立即购买」动的是自己账号下的数据，必须登录。
 *
 * ⚠ 回跳地址必须用 `route.fullPath`：详情页靠 `?id=` 定位商品，
 *   用 `route.path` 会丢掉 query，登录回来只会看到「商品不存在」。
 *   （原实现是 `router.push('/login')`，不带任何回跳信息 ——
 *   用户登录完被丢回首页，刚才看的商品得重新找一遍。）
 */
const needLogin = () => {
  if (isLoggedIn()) return false
  ElMessage.warning('请先登录后再操作')
  router.push(loginTarget(route.fullPath))
  return true
}

/**
 * 把套餐展开成「可下单的明细行」。
 *
 * 数量选择器对套餐同样生效：页面「小计」写的是「套餐价 × 数量」，
 * 所以每一行都要乘上它。原来加购直接用套餐里写死的 quantity，
 * 数量框对套餐等于白设 —— 小计写着 2 套、购物车里只有 1 套。
 *
 * productId <= 0 的是商家手填的内容行（无真实商品），无法加购 / 下单，只在详情页展示。
 */
const bundleLineItems = (bundle: any) => {
  const rows = (Array.isArray(bundle?.items) ? bundle.items : []).filter(
    (it: any) => Number(it?.productId) > 0
  )
  const sets = Math.max(1, Number(quantity.value) || 1)
  return rows.map((it: any) => {
    // 本商品那一行：价格 / 品种 / 图片随页面当前选择走，其余配件用快照值
    const isSelf = Number(it.productId) === Number(goodsInfo.value?.id)
    return {
      productId: it.productId,
      merchantId: it.merchantId ?? goodsInfo.value?.merchantId,
      productName: it.productName || goodsInfo.value?.name || '',
      productNo: it.productNo || '',
      specName: isSelf ? active.value?.name || '' : '',
      price: isSelf ? Number(activePrice.value) || 0 : Number(it.price ?? 0),
      quantity: (Number(it.quantity) || 1) * sets,
      stock: Number(it.stock ?? 0),
      image:
        it.image || (isSelf ? activeSpecImage.value || goodsInfo.value?.image || '' : ''),
    }
  })
}

/* 把套餐里的每个关联商品各按 quantity 加入购物车（含当前商品本体）。 */
const addBundleToCart = async (bundle: any) => {
  const rows = bundleLineItems(bundle)
  if (!rows.length) return
  await Promise.all(
    rows.map((row: any) =>
      addToCart({
        userId: getUserId(),
        ...row,
      })
    )
  )
}

/* 加入购物车：选中套餐时整套加入；否则按单品加 */
const handleAddToCart = async () => {
  if (needLogin()) return
  if (!goodsInfo.value) return

  try {
    if (activeBundle.value) {
      await addBundleToCart(activeBundle.value)
      ElMessage.success(`套餐「${activeBundle.value.name || ''}」已加入购物车`)
      return
    }
    await addToCart({
      userId: getUserId(),
      productId: goodsInfo.value.id,
      merchantId: goodsInfo.value.merchantId,
      productName: goodsInfo.value.name,
      productNo: goodsInfo.value.productId,
      // 价格/库存/图片随所选品种走；无品种时退回商品顶层值
      specName: active.value?.name || '',
      price: activePrice.value ?? 0,
      quantity: quantity.value,
      image: activeSpecImage.value || goodsInfo.value.image || '',
      stock: activeStock.value ?? 0,
    })
    ElMessage.success('已加入购物车')
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || '加入购物车失败')
  }
}

/* 立即购买：不再双重弹窗确认 + 直接建单，
   改为把「要买的东西」写入结算草稿并跳转确认订单页，在那里统一核对收货地址、备注与金额。
   注意要买的东西可能是**一整套**（选了套餐时），不是永远只有一件。 */
const handleBuyNow = () => {
  if (needLogin()) return
  if (!goodsInfo.value) return
  if ((activeStock.value ?? 0) <= 0) {
    ElMessage.warning('该商品暂时缺货')
    return
  }

  /* 选中套餐时**整套**进入结算，价格与页面「小计」同源（套餐价 × 数量）。
     原来无论有没有选套餐都只传单品价 + 一件商品，于是：
     页面上小计 ￥1299（含配件），结算页应付 ￥999 —— 配件凭空消失。 */
  const bundleRows = activeBundle.value ? bundleLineItems(activeBundle.value) : []
  if (bundleRows.length) {
    checkoutStore.setBuyNowItems(bundleRows)
    router.push('/checkout')
    return
  }

  checkoutStore.setBuyNow({
    productId: goodsInfo.value.id,
    merchantId: goodsInfo.value.merchantId,
    productName: goodsInfo.value.name,
    productNo: goodsInfo.value.productId,
    specName: active.value?.name || '',
    price: activePrice.value ?? 0,
    quantity: quantity.value,
    stock: activeStock.value ?? 0,
    image: activeSpecImage.value || goodsInfo.value.image || parentImage.value || '',
  })
  router.push('/checkout')
}

/* ---------- 联系商家（与卖家的站内会话） ---------- */
/**
 * 店铺展示名（昵称优先）+ 头像，由商品详情接口一并返回
 * （`shopName`/`merchantAvatar`，后端 products.service.findOne 带的）。
 * 取不到就退化成「商家」，别让按钮旁边空一块。
 */
const shopName = computed(() => goodsInfo.value?.shopName || goodsInfo.value?.merchantName || '商家')
const merchantAvatar = computed(() => toDisplayUrl(goodsInfo.value?.merchantAvatar))
// 兼容旧数据：旧字段 merchantName 只用 username；新请求优先用 shopName
const merchantName = shopName

/**
 * 「联系商家」统一跳消息中心（/messages）聊，不再在商品页原地弹窗：
 *   ① 站内聊天入口收口到一处，用户还能顺手看到与其他商家的会话；
 *   ② 带上 merchantId，消息中心会直接选中这个商家开聊。
 * URL 里也带上商家名：万一用户和这个商家还没说过话（会话列表里查不到），
 * 消息中心照样能显示对方是谁，不至于空一块。
 *
 * 未登录就先去登录（消息中心要登录才能拉会话），并把带商家参数的地址
 * 作为回跳地址带上，登录后仍落在同一个会话上。
 */
const goChat = () => {
  const merchantId = goodsInfo.value?.merchantId
  if (!merchantId) {
    ElMessage.warning('该商品暂未关联商家，无法发起会话')
    return
  }
  const chatPath = `/messages?merchant=${merchantId}&name=${encodeURIComponent(merchantName.value)}`
  router.push(isLoggedIn() ? chatPath : loginTarget(chatPath))
}

// 进入店铺：跳该商家的店铺整页（游客可看，无需登录即能逛店）
const goShop = () => {
  const merchantId = goodsInfo.value?.merchantId
  if (!merchantId) {
    ElMessage.warning('该商品暂未关联商家')
    return
  }
  router.push({ name: 'Shop', query: { id: merchantId } })
}

onMounted(() => {
  loadDetail()
  loadReviews()
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('scroll', updateActiveNav, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('scroll', updateActiveNav)
})
</script>

<template>
  <div class="detail-page">
    <!-- 面包屑 -->
    <nav class="breadcrumb">
      <span class="crumb" @click="router.push('/Main/home')">首页</span>
      <span class="arrow">/</span>
      <span class="crumb" @click="router.back()">商品列表</span>
      <span class="arrow">/</span>
      <span class="crumb-current">{{ goodsInfo?.name || '商品详情' }}</span>
    </nav>

    <!-- 加载中：按真实版式铺骨架，比转圈少一次「跳一下」 -->
    <div v-if="loading" class="detail-grid is-skeleton">
      <div class="column-left">
        <div class="module-card">
          <div class="sk-img"></div>
        </div>
        <div class="module-card">
          <div class="sk-chat"></div>
          <div class="sk-line w40" style="margin-top: 12px;"></div>
        </div>
      </div>
      <div class="column-right">
        <div class="module-card">
          <div class="sk-info">
            <div class="sk-line w60"></div>
            <div class="sk-line w30"></div>
            <div class="sk-price"></div>
            <div class="sk-line w90"></div>
            <div class="sk-line w70"></div>
            <div class="sk-btn"></div>
          </div>
        </div>
      </div>
    </div>

    <!-- 商品不存在 -->
    <div v-else-if="!goodsInfo" class="state-box">
      <div class="state-icon">🔍</div>
      <p>商品不存在</p>
      <button class="btn-back" @click="router.push('/Main/home')">返回首页</button>
    </div>

    <!-- 商品详情：左右两个独立列表模块（不再是一张卡内部分左右） -->
    <div v-else class="detail-grid">
      <!-- 左列：图册 / 介绍 / 评价 独立卡片依次排开 -->
      <div class="column-left">
        <!-- 图册 + 店铺入口 卡片 -->
        <section class="module-card">
          <!-- 店铺小卡片 + 联系商家：同排，联系商家放卡片右侧 -->
          <div class="shop-entry-row">
            <!-- 店铺入口：头像 + 店铺名，点击进店 -->
            <button
              type="button"
              class="merchant-bar"
              :aria-label="`进入${shopName}店铺`"
              @click="goShop"
            >
            <span class="m-avatar">
              <img
                v-if="merchantAvatar"
                :src="merchantAvatar"
                alt="店铺头像"
                class="m-avatar-img"
              />
              <span v-else class="m-avatar-fallback">{{ shopName[0] }}</span>
            </span>
            <span class="m-info">
              <span class="m-name">
                <span class="m-name-text">{{ shopName }}</span>
                <span class="m-badge">
                  <el-icon :size="11"><Shop /></el-icon>
                </span>
              </span>
              <span class="m-sub">店铺主页 · 查看更多商品</span>
            </span>
            <span class="m-actions">
              <span class="m-cta go" @click.stop="goShop">
                <span>进店</span>
                <el-icon class="m-cta-icon" :size="14"><ArrowRight /></el-icon>
              </span>
            </span>
          </button>

          <!-- 联系商家：放在店铺卡片右侧，不进卡片（举报入口已移到右下角悬浮工具组，见 ProductReportButton.vue） -->
          <button type="button" class="btn-chat" @click="goChat">
            <el-icon :size="20"><ChatDotRound /></el-icon>
            <span class="btn-chat-label">联系商家</span>
          </button>
        </div>

        <div class="img-box">
          <!-- 竖排缩略图，靠左 -->
          <div v-if="galleryImages.length > 1" class="thumb-list">
            <button
              v-for="(img, i) in galleryImages"
              :key="img"
              type="button"
              class="thumb"
              :class="{ active: img === currentMainImg }"
              :aria-label="`查看第 ${i + 1} 张图`"
              @click="setMainImg(img)"
            >
              <img :src="img" :alt="`${goodsInfo.name} - ${i + 1}`" />
            </button>
          </div>

          <div class="main-img">
            <!-- 点大图可看原图（el-image 自带大图预览 / 左右切换 / 缩放）。
                 preview-teleported 必须开：图片区是 overflow:hidden，
                 预览层留在里面会被裁掉 -->
            <el-image
              v-if="currentMainImg"
              class="main-img-inner"
              :src="currentMainImg"
              :alt="goodsInfo.name"
              fit="cover"
              :preview-src-list="galleryImages"
              :initial-index="imageIndex"
              preview-teleported
              hide-on-click-modal
            />
            <div v-else class="img-placeholder">
              <span>暂无图片</span>
            </div>

            <!-- 多图才有：左右切换箭头 + 序号（键盘 ← / → 同样可用） -->
            <template v-if="galleryImages.length > 1">
              <button
                type="button"
                class="img-nav is-prev"
                aria-label="上一张商品图"
                @click="prevImage"
              >
                <el-icon :size="16"><ArrowLeft /></el-icon>
              </button>
              <button
                type="button"
                class="img-nav is-next"
                aria-label="下一张商品图"
                @click="nextImage"
              >
                <el-icon :size="16"><ArrowRight /></el-icon>
              </button>
            </template>
          </div>
        </div>
        </section>

        <!-- 快速跳转：左列模块锚点导航，点一下平滑滚到对应模块；滚动时高亮当前模块 -->
        <nav class="quick-nav" aria-label="页面快速跳转">
          <template v-for="item in quickNavItems" :key="item.key">
            <button
              type="button"
              class="qn-item"
              :class="{ 'is-active': activeNav === item.key }"
              @click="scrollTo(item.key)"
            >
              {{ item.label }}
            </button>
          </template>
        </nav>

        <!-- 商品介绍 卡片：文字描述 + 详情图 合成一张卡（内部分两段，图片块有独立锚点） -->
        <section
          id="sec-desc"
          v-if="goodsInfo.description || descriptionImages.length"
          class="module-card sec-anchor"
        >
          <div class="desc-title">商品介绍</div>
          <p v-if="goodsInfo.description" class="desc-text">{{ goodsInfo.description }}</p>
          <div v-if="descriptionImages.length" id="sec-desc-images" class="description-gallery">
            <el-image
              v-for="(image, index) in descriptionImages"
              :key="`${image}-${index}`"
              :src="image"
              :alt="`商品介绍图 ${index + 1}`"
              fit="contain"
              class="description-image"
              :preview-src-list="descriptionImages"
              :initial-index="index"
              preview-teleported
              hide-on-click-modal
            />
          </div>
        </section>

        <!-- 商品评价 卡片 -->
        <section id="sec-reviews" class="module-card sec-anchor">
          <div class="reviews-box">
          <div class="reviews-head">
            <span class="reviews-title">商品评价</span>
            <span class="reviews-head-right">
              <span v-if="reviewStats.total > 0" class="reviews-sum">
                <template v-if="reviewStats.avgRating > 0">
                  <span class="reviews-avg">{{ reviewStats.avgRating.toFixed(1) }}</span>
                  <span class="reviews-stars">
                    <el-rate
                      :model-value="reviewStats.avgRating"
                      disabled
                      :max="5"
                      :colors="ratingColor"
                    />
                  </span>
                </template>
                <span class="reviews-count">共 {{ reviewStats.total }} 条</span>
              </span>
              <button type="button" class="btn-review-write" @click="openReview">
                <el-icon :size="15"><EditPen /></el-icon> 写评价
              </button>
            </span>
          </div>

          <!-- 档位筛选：好评 4~5星 / 中评 3星 / 差评 1~2星（区间口径在后端 review-tiers.ts）
               角标取全量的 tiers，所以来回切档位时这四个数字是稳定的。
               一条评价都没有时整行不出现 —— 四个「0」的 tab 没有任何信息量。 -->
          <div v-if="reviewStats.total > 0" class="review-tabs" role="tablist">
            <button
              v-for="t in reviewTiers"
              :key="t.value"
              type="button"
              role="tab"
              class="review-tab"
              :class="{ 'is-active': reviewTier === t.value }"
              :aria-selected="reviewTier === t.value"
              @click="switchReviewTier(t.value)"
            >
              <span class="review-tab-label">{{ t.label }}</span>
              <span class="review-tab-count">{{ reviewStats.tiers[t.value] ?? 0 }}</span>
            </button>
          </div>

          <!-- 加载中 -->
          <div v-if="reviewsLoading" class="reviews-empty reviews-loading">评价加载中…</div>

          <!-- 一件商品一条评价都没有 -->
          <div v-else-if="!reviewStats.total" class="reviews-empty">
            <span class="reviews-empty-icon">💬</span>
            <p>暂无评价，快来购买并晒单吧</p>
          </div>

          <!-- 有评价、但当前档位是空的（比如整件商品没有差评）：
               这和「一条都没有」是两回事，得留一条回全部门的路，别让人卡在空列表里 -->
          <div v-else-if="!reviews.length" class="reviews-empty">
            <span class="reviews-empty-icon">💬</span>
            <p>该商品暂无{{ currentTierLabel }}</p>
            <button type="button" class="btn-reviews-reset" @click="switchReviewTier('all')">
              查看全部 {{ reviewStats.total }} 条评价
            </button>
          </div>

          <!-- 评价列表 -->
          <ul v-else class="reviews-list">
            <li v-for="r in visibleReviews" :key="r.id" class="review-item">
              <div class="review-top">
                <span class="review-avatar">
                  <img
                    v-if="r.user && r.user.avatar"
                    :src="toDisplayUrl(r.user.avatar)"
                    alt="用户头像"
                    class="review-avatar-img"
                  />
                  <span v-else class="review-avatar-fallback">
                    {{ (r.user && (r.user.nickname || r.user.username))?.[0] || '买' }}
                  </span>
                </span>
                <div class="review-user">
                  <span class="review-name">
                    {{ r.user ? (r.user.nickname || r.user.username) : '匿名用户' }}
                  </span>
                  <el-rate
                    :model-value="Number(r.rating)"
                    disabled
                    :max="5"
                    :colors="ratingColor"
                  />
                </div>
                <span class="review-time">{{ formatTime(r.createdAt) }}</span>
              </div>

              <p v-if="r.content" class="review-content">{{ r.content }}</p>

              <div v-if="r.images && r.images.length" class="review-imgs">
                <el-image
                  v-for="img in r.images"
                  :key="img"
                  :src="img"
                  fit="cover"
                  :preview-src-list="r.images"
                  :initial-index="r.images.indexOf(img)"
                  preview-teleported
                  hide-on-click-modal
                  class="review-img"
                />
              </div>
            </li>
          </ul>

          <!-- 超过默认条数才出现「查看全部」按钮（条数按**当前档位命中数**算） -->
          <button
            v-if="reviewStats.filtered > REVIEW_VISIBLE"
            type="button"
            class="btn-reviews-more"
            :class="{ 'is-open': reviewShowAll }"
            :disabled="reviewsLoading"
            @click="toggleShowAllReviews"
          >
            <span>{{ reviewShowAll ? '收起评价' : `查看全部 ${reviewStats.filtered} 条评价` }}</span>
            <el-icon :size="14" class="btn-reviews-more-icon"><ArrowDown /></el-icon>
          </button>
          </div>
        </section>
      </div>

      <!-- 右列：购买信息模块，购买卡吸顶，左侧滚动时保持不变 -->
      <aside class="column-right">
        <div class="buy-card-sticky">
        <section class="module-card buy-card">
        <div class="buy-card-fixed">
        <!-- 标题 + 标签 -->
        <div class="info-header">
          <h1 class="title">{{ goodsInfo.name }}</h1>
          <div class="tags">
            <span v-if="goodsInfo.brandName" class="tag tag-brand">{{ goodsInfo.brandName }}</span>
            <span v-if="conditionText" class="tag tag-blue">{{ conditionText }}</span>
            <span v-if="goodsInfo.category" class="tag tag-gray">{{ goodsInfo.category }}</span>
            <span v-if="stockStatus.text" class="tag tag-stock" :class="stockStatus.tone">
              {{ stockStatus.text }}
            </span>
          </div>
        </div>

        <!-- 价格区 -->
        <div class="price-box">
          <div class="price-row">
            <span class="price-symbol">￥</span>
            <span class="price-num">{{ priceText }}</span>
            <!-- 划线价（原价）：仅当 > 当前售价时展示删除线 -->
            <span v-if="activeOriginalPrice" class="price-orig">
              <del>￥{{ activeOriginalPrice.toFixed(2) }}</del>
            </span>
          </div>
          <div class="price-notes">
            <span class="note-chip">含税运</span>
            <span class="note-chip">7 天无理由退换</span>
            <!-- 限购提示：商品设置限购时展示（后端按累计已购真实拦截） -->
            <span v-if="Number(goodsInfo.perLimit) > 0" class="note-chip note-limit">
              每人限购 {{ goodsInfo.perLimit }} 件
            </span>
          </div>
        </div>
        </div><!-- /buy-card-fixed -->

        <!-- 中间可滚区：品种/套餐选择多时，超高时这里出滚动条，按钮区不跟着滚走 -->
        <div class="buy-card-scroll">
        <!-- 下单选项区：品种 / 数量 / 小计 归到同一个浅色面板里，和价格、按钮分开层次 -->
        <div class="options-panel">
          <!-- 品种选择（有品种时才显示） -->
          <div v-if="specs.length" class="spec-box">
            <span class="spec-label">颜色分类</span>
            <div class="spec-list">
              <button
                v-for="s in specs"
                :key="s.name"
                type="button"
                class="spec-opt"
                :class="{ active: selectedSpec === s }"
                :disabled="!isSpecOnShelf(s)"
                @click="selectSpec(s)"
              >
                <img
                  v-if="specImg(s)"
                  :src="specImg(s)"
                  class="spec-opt-img"
                  :alt="s.name"
                  loading="lazy"
                />
                <span class="spec-opt-text">
                  <span class="spec-name">{{ s.name }}</span>
                  <span v-if="Number(s.stock) <= 0" class="spec-out">缺货</span>
                  <span v-else-if="!isSpecOnShelf(s)" class="spec-out">已下架</span>
                </span>
              </button>
            </div>
          </div>

          <!-- 库存对外不展示（业务上不希望买家看到具体数字），
               加购 / 下单的数量上限仍按 stock 限制，按钮的「暂时缺货」也照旧 -->

          <!-- 数量选择 -->
          <div class="qty-box">
            <span class="qty-label">数量</span>
            <div class="qty-control">
              <button class="qty-btn" @click="decQty" :disabled="quantity <= 1">−</button>
              <span class="qty-val">{{ quantity }}</span>
              <button class="qty-btn" @click="incQty" :disabled="!canIncQty">+</button>
            </div>
          </div>

          <!-- 套餐类型：与「颜色分类」同款的圆角胶囊选择器，选中的套餐整套进入购物车 -->
          <div v-if="bundles.length" class="spec-box bundle-box">
            <span class="spec-label">套餐类型</span>
            <div class="spec-list bundle-list">
              <button
                v-for="b in bundles"
                :key="b.name"
                type="button"
                class="spec-opt"
                :class="{ active: selectedBundle === b }"
                :disabled="!(Array.isArray(b.items) && b.items.length)"
                @click="selectBundle(b)"
              >
                <span class="bundle-opt-text">
                  <span class="bundle-opt-name">{{ b.name }}</span>
                  <span v-if="calcBundlePrice(b) > 0" class="bundle-opt-price">￥{{ calcBundlePrice(b).toFixed(2) }}</span>
                </span>
              </button>
            </div>
          </div>

          <!-- 小计 -->
          <div class="subtotal-box">
            <span class="subtotal-label">小计</span>
            <span class="subtotal-price">￥{{ totalPrice }}</span>
          </div>
        </div>
        </div><!-- /buy-card-scroll -->

        <div class="buy-card-fixed">
        <!-- 操作按钮：标配流程需先点选颜色分类与套餐才放行 -->
        <div class="action-row">
          <button class="btn-cart" :disabled="!canBuy" @click="handleAddToCart">
            <el-icon :size="17"><ShoppingCart /></el-icon> 加入购物车
          </button>
          <button class="btn-buy" :disabled="!canBuy" @click="handleBuyNow">
            {{ buyHint || '立即购买' }}
          </button>
        </div>

        <!-- 服务保障 -->
        <div class="service-row">
          <div class="service-item"><span class="s-icon">✓</span> 正品保障</div>
          <div class="service-item"><span class="s-icon">✓</span> 极速发货</div>
          <div class="service-item"><span class="s-icon">✓</span> 七天退换</div>
          <div class="service-item"><span class="s-icon">✓</span> 售后无忧</div>
        </div>
        </div><!-- /buy-card-fixed -->
        </section>
        </div>
      </aside>
    </div>

    <!-- 写评价弹窗（teleport 到 body，弹窗内的槽元素仍带本组件作用域） -->
    <el-dialog v-model="reviewDialogVisible" title="写评价" width="520px" align-center destroy-on-close>
      <div class="review-write">
        <div class="rw-row">
          <span class="rw-label">评分</span>
          <el-rate v-model="reviewForm.rating" :max="5" :colors="ratingColor" size="large" />
        </div>
        <div class="rw-row rw-col">
          <span class="rw-label">评价</span>
          <el-input
            v-model="reviewForm.content"
            type="textarea"
            :rows="5"
            maxlength="500"
            show-word-limit
            placeholder="说说商品的使用感受，帮助其他买家参考~"
          />
        </div>
        <div class="rw-row rw-col">
          <span class="rw-label">晒图</span>
          <el-upload
            v-model:file-list="reviewUploadList"
            :http-request="handleReviewUpload"
            :before-upload="beforeReviewUpload"
            :on-remove="handleReviewImageRemove"
            :limit="MAX_REVIEW_IMAGES"
            :on-exceed="handleReviewExceed"
            list-type="picture-card"
            accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
          >
            <el-icon v-if="reviewUploadList.length < MAX_REVIEW_IMAGES"><Plus /></el-icon>
          </el-upload>
        </div>
      </div>
      <template #footer>
        <el-button @click="reviewDialogVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="reviewSubmitting"
          :disabled="reviewSubmitting || reviewUploading"
          @click="submitReview"
        >
          提交评价
        </el-button>
      </template>
    </el-dialog>

    </div>
</template>

<style scoped>
.detail-page {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px 16px 72px;
  /* 整页等比放大：统一缩/放主内容区，图片、字号、间距、卡片同比例变化。
     要调倍数只改这一个变量（1 = 原尺寸）。 */
  zoom: var(--detail-zoom, 1.35);
}

/* ========== 面包屑 ========== */
.breadcrumb {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 2px 16px;
  font-size: 13px;
  color: var(--text-3);
}

.crumb {
  cursor: pointer;
  transition: color 0.2s;
}

.crumb:hover {
  color: var(--brand);
}

.arrow {
  color: var(--border-strong);
}

.crumb-current {
  max-width: 380px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
}

/* ========== 状态页 ========== */
.state-box {
  padding: 100px 0;
  text-align: center;
  color: var(--text-3);
}

.state-icon {
  font-size: 56px;
  margin-bottom: 16px;
}

.state-box p {
  margin-bottom: 20px;
  font-size: 16px;
}

.btn-back {
  padding: 10px 28px;
  border: 1px solid var(--brand);
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  color: var(--brand);
  font-size: 14px;
  cursor: pointer;
  transition: all 0.22s;
}

.btn-back:hover {
  background: var(--brand);
  color: #fff;
  box-shadow: 0 8px 20px var(--brand-glow);
}

/* ========== 分栏：左右两个独立列表模块 ========== */
.detail-grid {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 36px;
  /* 默认 stretch：右栏高度拉满到与左栏同高，购买卡才有吸顶滑动的空间。
     若用 align-items:start，右栏只等于卡片自身高度，sticky 就失效了 */
  animation: card-in 0.38s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

/* 左列：图册 / 介绍 / 评价 独立卡片依次排开 */
.column-left {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}

/* 右列：购买卡吸顶、下方套餐卡随页滚动 */
.column-right {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 20px;
  position: sticky;
  top: 48px;
  align-self: start;
}

/* 由右栏统一吸顶，购买卡不再嵌套吸顶 */
.buy-card-sticky {
  position: static;
}

/* 购买卡：取消内部限高与滚动，品种/套餐多时自然展开、随页面滚动 */
.buy-card {
  display: flex;
  flex-direction: column;
}

.buy-card-fixed {
  flex: none;
}

.buy-card-scroll {
  flex: 1;
  min-height: 0;
  overflow: visible;
}

/* 每个列表模块是各自独立的卡片 */
.module-card {
  position: relative;
  background: var(--bg-card-strong);
  border: 1px solid rgba(226, 232, 240, 0.9);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 24px 28px;
}

@keyframes card-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* ========== 快速跳转（左列模块锚点导航） ========== */
/* 吸在左列顶部：图册滚过去后它钉住不动，方便随时跳介绍 / 评价 */
.quick-nav {
  position: sticky;
  top: 48px;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--bg-card-strong);
  box-shadow: var(--shadow-card);
}

.qn-item {
  flex: 1;
  padding: 9px 14px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--text-2);
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}


.qn-item:hover:not(.is-active) {
  color: var(--brand);
  background: var(--brand-soft);
}

.qn-item.is-active {
  background: var(--brand);
  color: #fff;
  box-shadow: 0 4px 12px -4px var(--brand);
}

.qn-item:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

/* 锚点滚动时的落脚点：留出吸顶快速跳转条的高度，别让它压住模块标题 */
.sec-anchor {
  scroll-margin-top: 84px;
}

/* ========== 图册卡片 ========== */
/* 缩略图（左） + 主图（右） 一排 */
.img-box {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.main-img {
  position: relative;
  order: 1;
  flex: none;
  width: 450px;
  height: 450px;
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  /* 图片未加载完 / 透明 PNG 时有底纹兜着，不会白得发空 */
  background: linear-gradient(160deg, #f8fafc, #eef2f7);
}

html.dark .main-img {
  background: linear-gradient(160deg, #1f2937, #111827);
}

.main-img .main-img-inner {
  width: 100%;
  height: 100%;
}

/* el-image 内部的 <img> 属于子组件作用域，scoped 下必须用 :deep 才命中 */
.main-img :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  cursor: zoom-in;
  transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.main-img:hover :deep(img) {
  transform: scale(1.06);
}

/* 多图时的左右切换箭头 */
.img-nav {
  position: absolute;
  top: 50%;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  transform: translateY(-50%);
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.88);
  color: var(--text-1);
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.16);
  backdrop-filter: blur(4px);
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}

html.dark .img-nav {
  background: rgba(17, 24, 39, 0.88);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
}

.img-nav.is-prev {
  left: 10px;
}

.img-nav.is-next {
  right: 10px;
}

.img-nav:hover {
  background: var(--brand);
  color: #fff;
}

.img-nav:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.img-placeholder {
  font-size: 14px;
  color: var(--text-3);
}

.thumb-list {
  order: 2;
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 10px;
  /* 与主图同宽，多余缩略图自动换行 */
  max-width: 450px;
}

.thumb {
  flex: none;
  width: 64px;
  height: 64px;
  padding: 0;
  overflow: hidden;
  border: 2px solid transparent;
  border-radius: 10px;
  background: var(--bg-card-strong);
  cursor: pointer;
  transition: border-color 0.2s, transform 0.2s, box-shadow 0.2s;
}

.thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumb:hover {
  transform: translateX(-2px);
  border-color: var(--brand-hover);
}

.thumb.active {
  border-color: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-soft);
}

.thumb:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

/* ========== 信息区 ========== */
.info-header {
  margin-bottom: 16px;
}

.title {
  margin: 0 0 12px;
  font-size: clamp(20px, 2.2vw, 26px);
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: -0.2px;
  color: var(--text-1);
}

.tags {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.tag {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  font-size: 12px;
}

/* 品牌标签：与蓝色/灰色错开，用品牌色加深区分 */
.tag-brand {
  color: #b45309;
  background: rgba(245, 158, 11, 0.12);
  border-color: rgba(245, 158, 11, 0.24);
}

.tag-blue {
  color: var(--brand);
  background: var(--brand-soft);
  border-color: rgba(37, 99, 235, 0.18);
}

.tag-gray {
  color: var(--text-2);
  background: #f1f5f9;
  border-color: var(--border);
}

/* 库存状态：只表达「有 / 紧张 / 无」，不写具体数字 */
.tag-stock.ok {
  color: var(--success);
  background: rgba(16, 185, 129, 0.1);
  border-color: rgba(16, 185, 129, 0.22);
}

.tag-stock.low {
  color: var(--warning);
  background: rgba(245, 158, 11, 0.12);
  border-color: rgba(245, 158, 11, 0.24);
}

.tag-stock.out {
  color: var(--price);
  background: rgba(239, 68, 68, 0.1);
  border-color: rgba(239, 68, 68, 0.22);
}

/* 价格区：京东/淘宝式扁平红价，不堆渐变装饰，靠留白和字号突出 */
.price-box {
  padding: 14px 0 10px;
  margin: 4px 0 14px;
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
}

.price-row {
  display: flex;
  align-items: baseline;
  gap: 3px;
}

.price-symbol {
  font-size: 20px;
  font-weight: 700;
  color: var(--price);
  transform: translateY(2px);
}

.price-num {
  font-size: 38px;
  font-weight: 800;
  line-height: 1.05;
  letter-spacing: -0.5px;
  color: var(--price);
  font-variant-numeric: tabular-nums;
}

/* 划线价（原价）：售价旁灰色删除线，营造优惠感 */
.price-orig {
  align-self: flex-start;
  margin: 4px 0 0 8px;
  font-size: 16px;
  color: var(--text-3);
  font-weight: 400;
}
.price-orig del {
  text-decoration-line: line-through;
  text-decoration-color: var(--text-3);
}

.price-notes {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 8px;
}

.note-chip {
  padding: 1px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--bg-page);
  color: var(--text-2);
  font-size: 12px;
}

/* 限购提示：橙色强调「每人限购」，与普通备注区分 */
.note-limit {
  color: #b45309;
  border-color: rgba(245, 158, 11, 0.35);
  background: rgba(245, 158, 11, 0.08);
}

/* 描述 */
.desc-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
}

/* 小竖条，给「商品介绍 / 组合套餐」一个视觉锚点 */
.desc-title::before {
  content: '';
  width: 3px;
  height: 13px;
  border-radius: 2px;
  background: var(--brand);
}

.desc-text {
  margin: 0;
  /* 文字区独立收窄：主图保持 450px 不动，介绍文字在更窄的阅读栏内自动换行 */
  max-width: 360px;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--text-2);
  white-space: pre-wrap;
}

.description-gallery {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 14px;
}

.description-image {
  width: 100%;
  max-width: 450px;
  max-height: 640px;
  border-radius: var(--radius);
  background: var(--bg-page);
}

/* ========== 评价区 ==========
   放在左列最底部，与主图同宽，随左列下滑 */
.reviews-box {
  width: 450px;
  max-width: 100%;
  margin-top: 4px;
}

.reviews-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px;
  border: 1px solid rgba(37, 99, 235, 0.14);
  border-radius: var(--radius);
  background: linear-gradient(135deg, var(--brand-soft), rgba(245, 158, 11, 0.05) 70%);
}

html.dark .reviews-head {
  border-color: rgba(37, 99, 235, 0.28);
}

.reviews-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 700;
  color: var(--text-1);
}

.reviews-title::before {
  content: '';
  width: 4px;
  height: 15px;
  border-radius: 2px;
  background: linear-gradient(180deg, var(--brand), var(--brand-hover));
}

.reviews-sum {
  display: flex;
  align-items: center;
  gap: 10px;
}

.reviews-avg {
  font-size: 26px;
  font-weight: 800;
  line-height: 1;
  color: var(--price);
  font-variant-numeric: tabular-nums;
}

.reviews-stars {
  display: inline-flex;
  align-items: center;
}

/* 星星尺寸用 CSS 给，别用 el-rate 的 size prop —— 它只认 'large' | 'default' | 'small'，
   原先写的 :size="14"（数字）会被 EP 忽略，还会在控制台刷 Vue prop 类型告警，
   把「无控制台报错」那条回归断言长期染红。这里的 14px 就是当初想传的值。 */
.reviews-stars :deep(.el-rate__icon),
.review-user :deep(.el-rate__icon) {
  font-size: 14px;
}

.reviews-count {
  padding: 2px 9px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid var(--border);
  font-size: 12px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}

html.dark .reviews-count {
  background: rgba(17, 24, 39, 0.6);
}

.reviews-empty {
  padding: 34px 0 26px;
  text-align: center;
  color: var(--text-3);
  font-size: 13px;
}

.reviews-empty-icon {
  display: grid;
  place-items: center;
  width: 60px;
  height: 60px;
  margin: 0 auto 14px;
  border-radius: 50%;
  border: 1px dashed var(--border-strong);
  background: var(--bg-page);
  font-size: 26px;
}

.reviews-empty p {
  margin: 0;
}

.reviews-loading {
  color: var(--text-2);
}

.reviews-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

@keyframes review-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.review-item {
  padding: 14px 14px;
  margin: 0 -6px;
  border-radius: 12px;
  transition: background 0.22s, transform 0.22s, box-shadow 0.22s;
  animation: review-in 0.42s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.review-item:hover {
  background: var(--bg-page);
  transform: translateY(-1px);
  box-shadow: var(--shadow-card);
}

.review-item:nth-child(n + 2) {
  border-top: 1px solid var(--border);
}

.review-top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.review-avatar {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  overflow: hidden;
  display: grid;
  place-items: center;
  background: var(--brand-soft);
  border: 1px solid var(--border-strong);
  box-shadow: 0 0 0 2px var(--brand-soft);
  color: var(--text-3);
}

.review-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.review-avatar-fallback {
  font-size: 15px;
  font-weight: 700;
  color: var(--brand);
}

.review-user {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.review-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.review-time {
  flex: none;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  background: var(--bg-page);
  font-size: 11.5px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.review-content {
  margin: 10px 0 0 48px;
  /* 评价正文同样收窄到阅读栏宽度，行更短、换行更勤 */
  max-width: 360px;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--text-2);
  white-space: pre-wrap;
  overflow-wrap: break-word;
}

.review-imgs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 10px 0 0 48px;
}

.review-img {
  width: 72px;
  height: 72px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--border);
  cursor: zoom-in;
  display: block;
  background: var(--bg-page);
  transition: transform 0.2s, box-shadow 0.2s, border-color 0.2s;
}

.review-img:hover {
  transform: translateY(-2px);
  border-color: var(--brand);
  box-shadow: 0 6px 16px -6px rgba(15, 23, 42, 0.35);
}

/* 店铺小卡片 + 联系商家 同排容器：铺满左列，联系商家推到最右 */
.shop-entry-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  width: 100%;
  max-width: 100%;
  margin-bottom: 16px;
}

/* 店铺入口卡片：头像 + 店铺名 + 进店，位于图片区上方；
   卡片在行内撑满剩余宽度，进店按钮靠右、其余靠左 */
.merchant-bar {
  position: relative;
  overflow: hidden;
  flex: 1 1 280px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 11px;
  width: auto;
  max-width: 100%;
  padding: 9px 16px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background:
    radial-gradient(120% 130% at 100% 0%, var(--brand-soft), transparent 55%),
    linear-gradient(180deg, var(--bg-card-strong), var(--bg-card));
  color: var(--text-1);
  cursor: pointer;
  text-align: left;
  box-shadow: var(--shadow-card);
  transition: border-color 0.25s, transform 0.25s, box-shadow 0.25s;
}

/* 顶部一条品牌色高光描线，让卡片更有「层级」 */
.merchant-bar::before {
  content: '';
  position: absolute;
  left: 14px;
  top: 0;
  width: 52px;
  height: 3px;
  border-radius: 0 0 3px 3px;
  background: linear-gradient(90deg, var(--brand), transparent);
}

.merchant-bar:hover {
  border-color: var(--brand);
  transform: translateY(-2px);
  box-shadow: var(--shadow-hover);
}

.m-avatar {
  position: relative;
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  overflow: hidden;
  display: grid;
  place-items: center;
  background: var(--bg-page);
  border: 2px solid var(--brand);
  box-shadow: 0 0 0 3px var(--brand-soft);
}

/* 头像上部微光，提一档质感 */
.m-avatar::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.18), transparent 45%);
  pointer-events: none;
}

html.dark .m-avatar::after {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.1), transparent 45%);
}

.m-avatar .m-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.m-avatar-fallback {
  font-size: 20px;
  font-weight: 700;
  color: var(--brand);
}

.m-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  justify-content: center;
}

.m-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.m-name-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.m-badge {
  flex: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--brand);
  color: #fff;
}

.m-sub {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.m-actions {
  flex: none;
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.m-cta {
  flex: none;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 34px;
  padding: 0 15px;
  border-radius: 100px;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.2px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 0.25s,
    color 0.25s,
    border-color 0.25s,
    box-shadow 0.25s,
    transform 0.18s;
}

.m-cta:active {
  transform: scale(0.94);
}

.m-cta:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

/* 进店：实底主操作，收紧留白让按钮更短小 */
.m-cta.go {
  background: linear-gradient(135deg, var(--brand), #1d4ed8);
  color: #fff;
  box-shadow: 0 4px 12px -4px var(--brand);
  padding: 0 12px;
}

.m-cta.go:hover {
  box-shadow: 0 6px 16px -5px var(--brand);
  transform: translateY(-1px);
}

.m-cta .m-cta-icon {
  transition: transform 0.25s;
}

.m-cta.go:hover .m-cta-icon {
  transform: translateX(2px);
}

/* 「联系商家」作为独立次级操作，与进店主操作保持清晰区分 */
.btn-chat {
  display: inline-flex;
  flex-direction: column;
  flex: none;
  align-items: center;
  gap: 2px;
  margin-left: 16px;
  padding: 6px 8px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
  transition: color 0.2s ease, transform 0.15s ease;
}

.btn-chat-label {
  font-size: 12px;
  white-space: nowrap;
}

.btn-chat:hover {
  color: var(--brand);
  transform: translateY(-1px);
}

.btn-chat:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

/* 数量选择 */
.qty-box {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 16px;
}

.qty-label {
  min-width: 60px;
  font-size: 13.5px;
  color: var(--text-2);
}

.qty-control {
  display: inline-flex;
  align-items: center;
  overflow: hidden;
  border: 1px solid var(--border-strong);
  border-radius: 10px;
  background: var(--bg-card-strong);
}

.qty-btn {
  width: 36px;
  height: 36px;
  border: 0;
  background: transparent;
  color: var(--text-2);
  font-size: 17px;
  cursor: pointer;
  transition: background 0.18s, color 0.18s;
}

.qty-btn:hover:not(:disabled) {
  background: var(--brand-soft);
  color: var(--brand);
}

.qty-btn:disabled {
  color: var(--border-strong);
  cursor: not-allowed;
}

.qty-val {
  width: 52px;
  height: 36px;
  border-left: 1px solid var(--border);
  border-right: 1px solid var(--border);
  text-align: center;
  line-height: 36px;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
  font-variant-numeric: tabular-nums;
}

/* ========== 品种选择 ========== */
/* 版式对齐数量区：左侧 label 同宽（60px），右侧选项用圆角胶囊按钮 */
.spec-box {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  margin-bottom: 16px;
}

.spec-label {
  min-width: 60px;
  padding-top: 9px;
  font-size: 13.5px;
  color: var(--text-2);
}

.spec-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 品种/颜色分类：套餐风格 — 圆角胶囊 + 圆形色块缩略图，紧凑排布 */
.spec-opt {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px 3px 3px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.2s, box-shadow 0.2s, background 0.2s;
}

/* 品种缩略图：圆形色块（套餐风），无图则不显示 */
.spec-opt-img {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--bg-card-strong);
  border: 1px solid var(--border);
}

/* 名字与价格同一行排布，压低整颗胶囊的高度 */
.spec-opt-text {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.spec-opt .spec-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
}

.spec-opt:not(:disabled):hover {
  border-color: var(--brand);
}

.spec-opt.active {
  border-color: var(--brand);
  background: var(--brand-soft);
  box-shadow: 0 0 0 3px var(--brand-soft);
}

.spec-opt:disabled {
  opacity: 0.55;
  background: #f1f5f9;
  border-color: var(--border);
  color: var(--text-3);
  cursor: not-allowed;
}

html.dark .spec-opt:disabled {
  background: #111827;
}

.spec-opt:disabled .spec-name,
.spec-opt:disabled .spec-price {
  color: var(--text-3);
}

.spec-opt:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.spec-out {
  display: inline-flex;
  align-items: center;
  margin-top: 2px;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  background: rgba(239, 68, 68, 0.12);
  color: var(--price);
  font-size: 11px;
  line-height: 1.5;
}

/* 小计 */
.subtotal-box {
  display: flex;
  align-items: baseline;
  justify-content: flex-end;
  gap: 10px;
  padding: 12px 2px;
  margin-bottom: 18px;
  border-top: 1px dashed var(--border);
}

.subtotal-label {
  font-size: 13.5px;
  color: var(--text-3);
}

.subtotal-price {
  font-size: 26px;
  font-weight: 800;
  color: var(--price);
  font-variant-numeric: tabular-nums;
}

/* 下单选项区：品种 / 数量 / 小计，紧贴不堆盒子 */
.options-panel {
  margin: 0;
  padding: 0;
}

.options-panel .subtotal-box {
  margin-top: 6px;
  margin-bottom: 0;
}

/* 操作按钮 */
.action-row {
  display: flex;
  gap: 12px;
  margin-bottom: 20px;
}

.btn-cart,
.btn-buy {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 14px 0;
  /* 定住行盒与最小高度：两个按钮一个有图标一个没有，靠这个保证一样高 */
  min-height: 52px;
  line-height: 1;
  border: 0;
  border-radius: var(--radius-pill);
  font-size: 15.5px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.25s, background 0.25s;
}

.btn-cart {
  border: 1.5px solid var(--price);
  background: var(--bg-card-strong);
  color: var(--price);
}

.btn-cart:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: var(--price);
  background: rgba(239, 68, 68, 0.07);
  box-shadow: 0 10px 22px rgba(239, 68, 68, 0.18);
}

.btn-buy {
  background: var(--price);
  color: #fff;
  box-shadow: 0 6px 16px rgba(239, 68, 68, 0.25);
}

.btn-buy:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 10px 22px rgba(239, 68, 68, 0.32);
}

/* 按下时收一点，给一个「确实点到了」的反馈 */
.btn-cart:active:not(:disabled),
.btn-buy:active:not(:disabled) {
  transform: translateY(0) scale(0.985);
}

.btn-cart:focus-visible,
.btn-buy:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.btn-cart:disabled,
.btn-buy:disabled {
  border-color: var(--border);
  background: #f1f5f9;
  color: var(--text-3);
  box-shadow: none;
  cursor: not-allowed;
  transform: none;
}

html.dark .btn-cart:disabled,
html.dark .btn-buy:disabled {
  background: #1f2937;
  color: #6b7280;
}

/* 图标不参与撑高，两个按钮才会一样高 */
.btn-cart .el-icon,
.btn-buy .el-icon {
  flex: none;
}

/* 服务保障：简约文字行，绿色对勾，不套边框胶囊 */
.service-row {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.service-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  color: var(--text-3);
}

.s-icon {
  color: var(--success);
  font-size: 13px;
  font-weight: 700;
}

/* ========== 套餐类型（与「颜色分类」同款胶囊选择器） ========== */
/* 复用 .spec-box / .spec-label / .spec-list / .spec-opt 的版式与选中态 */
.bundle-box {
  margin-bottom: 16px;
}

/* 胶囊内文字：套餐名 + 套装价同行，压低调性（无缩略图，补回本应给图的左侧留白） */
.bundle-opt-text {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  padding: 2px 8px 2px 9px;
}

.bundle-opt-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
}

.bundle-opt-price {
  /* 宽度固定：价格随品种联动会变位数，若让它自由伸缩，
     flex 换行点会跟着变，套餐胶囊的排列就会「跳动」 */
  display: inline-block;
  min-width: 74px;
  text-align: right;
  font-size: 12px;
  color: var(--price);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* ========== 骨架 ========== */
.is-skeleton {
  pointer-events: none;
}

.sk-img,
.sk-chat,
.sk-line,
.sk-price,
.sk-btn {
  position: relative;
  overflow: hidden;
  border-radius: 10px;
  background: #eef2f7;
}

html.dark .sk-img,
html.dark .sk-chat,
html.dark .sk-line,
html.dark .sk-price,
html.dark .sk-btn {
  background: #1f2937;
}

.sk-img {
  flex: none;
  width: 450px;
  height: 450px;
  border-radius: var(--radius);
}

/* 与照片下方「联系商家」入口同尺寸同位置（64×52、左对齐），加载完成时不跳版 */
.sk-chat {
  align-self: flex-start;
  margin-left: 0;
  width: 64px;
  height: 52px;
  border-radius: 10px;
}

.sk-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 6px;
}

.sk-line {
  height: 14px;
}

.sk-line.w70 {
  width: 70%;
}

.sk-line.w60 {
  width: 60%;
}

.sk-line.w30 {
  width: 30%;
}

.sk-line.w90 {
  width: 90%;
}

.sk-line.w40 {
  width: 40%;
}

.sk-price {
  height: 76px;
  border-radius: var(--radius);
}

.sk-btn {
  height: 48px;
  margin-top: auto;
  border-radius: var(--radius-pill);
}

/* 扫光 */
.sk-img::after,
.sk-chat::after,
.sk-line::after,
.sk-price::after,
.sk-btn::after {
  content: '';
  position: absolute;
  inset: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.75), transparent);
  animation: sk-shimmer 1.4s infinite;
}

html.dark .sk-img::after,
html.dark .sk-chat::after,
html.dark .sk-line::after,
html.dark .sk-price::after,
html.dark .sk-btn::after {
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.06), transparent);
}

@keyframes sk-shimmer {
  100% {
    transform: translateX(100%);
  }
}

/* ========== 写评价 ========== */
.reviews-head {
  flex-wrap: wrap;
  row-gap: 10px;
}

/* 头部右侧：汇总 + 写评价按钮一组 */
.reviews-head-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

/* 档位筛选 tab 行 */
.review-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  /* 左缘与评价文字对齐：列表 item 自带 14px padding、外框又 -6px 外扩，净 8px */
  padding: 0 8px;
  margin-top: 14px;
}

.review-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.5;
  cursor: pointer;
  transition: color 0.2s, border-color 0.2s, background 0.2s;
}

.review-tab:hover {
  color: var(--brand);
  border-color: var(--brand);
  background: var(--brand-soft);
}

.review-tab:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.review-tab.is-active {
  border-color: var(--brand);
  background: var(--brand);
  color: #fff;
  font-weight: 600;
}

.review-tab.is-active:hover {
  background: var(--brand-hover);
}

/* 角标用等宽数字：切换档位时宽度不跳 */
.review-tab-count {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}

/* 空档位里的「查看全部 N 条」出口 */
.btn-reviews-reset {
  margin-top: 10px;
  padding: 6px 14px;
  border: 1px solid var(--brand);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--brand);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}

.btn-reviews-reset:hover {
  background: var(--brand);
  color: #fff;
}

.btn-reviews-reset:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.btn-review-write {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 15px;
  border: 1px solid var(--brand);
  border-radius: var(--radius-pill);
  background: var(--brand);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s, box-shadow 0.2s, transform 0.18s;
}

.btn-review-write:hover {
  background: #1d4ed8;
  box-shadow: 0 6px 16px -6px var(--brand);
  transform: translateY(-1px);
}

.btn-review-write:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

/* 「查看全部 / 收起」评价 */
.btn-reviews-more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  margin-top: 14px;
  padding: 10px 0;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card);
  color: var(--text-2);
  font-size: 13px;
  cursor: pointer;
  transition: color 0.2s, border-color 0.2s, background 0.2s;
}

.btn-reviews-more:hover {
  color: var(--brand);
  border-color: var(--brand);
  background: var(--brand-soft);
}

.btn-reviews-more:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.btn-reviews-more:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-reviews-more-icon {
  transition: transform 0.25s ease;
}

.btn-reviews-more.is-open .btn-reviews-more-icon {
  transform: rotate(180deg);
}

/* 评价弹窗内容（teleport 到 body，但槽内元素仍带本组件 scoped 作用域） */
.review-write {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.rw-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.rw-row.rw-col {
  align-items: flex-start;
  flex-direction: column;
  gap: 8px;
}

.rw-label {
  flex: none;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
}

/* ========== 响应式 ========== */
@media (max-width: 1100px) {
  .detail-grid {
    gap: 24px;
  }

  .module-card {
    padding: 20px;
  }
}

@media (max-width: 900px) {
  .main-img,
  .sk-img,
  .reviews-box {
    width: 100%;
  }
}

@media (max-width: 768px) {
  .detail-grid {
    grid-template-columns: 1fr;
    gap: 16px;
    padding: 0;
  }

  .column-left {
    gap: 16px;
  }

  .column-right {
    position: static;
    height: auto;
  }

  .buy-card-sticky {
    position: static;
    top: auto;
  }

  /* 移动端整页纵向滚动，不玩吸顶+内滚，恢复自然流式 */
  .buy-card {
    display: block;
    max-height: none;
  }

  .buy-card-scroll {
    overflow: visible;
  }

  .module-card {
    padding: 16px;
  }

  .main-img {
    height: auto;
    aspect-ratio: 4 / 3;
  }

  .title {
    font-size: 20px;
  }

  .action-row {
    flex-direction: column;
  }

  .btn-cart,
  .btn-buy {
    width: 100%;
  }

  .service-row {
    justify-content: center;
    gap: 8px;
  }
}

@media (max-width: 480px) {
  .detail-page {
    padding: 12px 12px 56px;
  }

  .price-box {
    padding: 14px 16px;
  }

  .qty-label {
    min-width: 48px;
  }
}

/* 系统开了「减少动效」就别抖别闪 */
@media (prefers-reduced-motion: reduce) {
  .detail-grid,
  .sk-img::after,
  .sk-chat::after,
  .sk-line::after,
  .sk-price::after,
  .sk-btn::after {
    animation: none;
  }

  .main-img:hover :deep(img),
  .thumb:hover,
  .btn-cart:hover:not(:disabled),
  .btn-buy:hover:not(:disabled),
  .btn-chat:hover {
    transform: none;
  }
}
</style>
