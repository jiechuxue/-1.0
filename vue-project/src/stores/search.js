// src/stores/search.js
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { getProductList, PRODUCT_PAGE_SIZE } from '@/api/good'
import { matchCategory, keywordsOf } from '@/config/categories'

const HISTORY_KEY = 'search-history'
const HISTORY_MAX = 8

/** 读取本地搜索历史。localStorage 可能被禁用、内容可能被改坏，全部兜住 */
const readHistory = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter((s) => typeof s === 'string' && s.trim()).slice(0, HISTORY_MAX)
  } catch {
    return []
  }
}

/**
 * 把商品上「可被搜到」的文本拼成一个串。
 * 只匹配 name 的话，搜商品编号（productId）、描述里的词、或分类词（如「电子」）都搜不到，
 * 所以这几列一并纳入。
 */
export const searchableText = (product) =>
  [
    product?.name,
    product?.productId,
    product?.description,
    product?.category,
    ...(Array.isArray(product?.categories) ? product.categories : []),
  ]
    .filter((v) => typeof v === 'string' && v)
    .join(' ')
    .toLowerCase()

/** 商品是否命中搜索关键词；关键词为空视为全部命中 */
export const matchesKeyword = (product, keyword) => {
  const normalized = String(keyword || '').trim().toLowerCase()
  if (!normalized) return true
  return searchableText(product).includes(normalized)
}

/**
 * 商品是否还有货。**取不到 stock 时按「有货」处理** —— 数据缺字段不该把在售商品藏起来，
 * 真缺货时后端一定给 0。
 */
export const isInStock = (product) => {
  const value = Number(product?.stock)
  if (!Number.isFinite(value)) return true
  return value > 0
}

/**
 * 商品是否在售（上架）。
 *
 * ⚠ `/products` 是**公开接口**，商家后台也用同一个接口列自家的商品 ——
 * 但商家必须看得到已下架的商品才能重新上架，所以后端不能一刀切只回 status=on。
 * 于是「只把在架商品给买家看」这件事只能在前台收口（2026-09-24 实测：库里 47 件在架、
 * 7 件下架，接口 54 件全回，下架商品直接排在了首页最前面）。
 *
 * 取不到 status 时按「在架」处理，理由同 isInStock：数据缺字段不该让商品凭空消失。
 */
export const isOnShelf = (product) => {
  const status = product?.status
  if (typeof status !== 'string') return true
  return status === 'on'
}

export const useSearchStore = defineStore('search', () => {
  const route = useRoute()

  const keyword = ref('')
  const productList = ref([])
  const loading = ref(false)
  const error = ref('')
  // 是否已经成功加载过一次，避免每次进入分类页都重新全量拉取
  const loaded = ref(false)
  // 最近搜索（本地持久化，点搜索按钮 / 回车时记录）
  const history = ref(readHistory())

  /**
   * 加载商品列表
   * @param {boolean} force 为 true 时忽略缓存强制重新请求（用于失败重试 / 手动刷新）
   */
  const fetchProducts = async (force = false) => {
    if (loading.value) return
    if (loaded.value && !force) return

    loading.value = true
    error.value = ''
    try {
      /* ⚠ 商品列表已取消前端分页（商品全部一次展示，见 components/ProductGrid.vue），
         所以这里必须一次把全量拉回来 —— 否则前端不再翻页，第 101 件之后的商品就永远看不到了。
         pageSize 统一取 api/good.js 的 PRODUCT_PAGE_SIZE：购物车 / 确认订单页的库存校正
         用的是同一个常量，避免两处口径再次漂移（曾经一处 1000、一处 100）。 */
      const res = await getProductList({ pageSize: PRODUCT_PAGE_SIZE })
      productList.value = Array.isArray(res.data?.list) ? res.data.list : []
      loaded.value = true
    } catch (err) {
      error.value = err?.message || '获取商品列表失败'
      productList.value = []
    } finally {
      loading.value = false
    }
  }

  /** 清空搜索关键词 */
  const clearKeyword = () => {
    keyword.value = ''
  }

  const persistHistory = () => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value))
    } catch {
      // 隐私模式下写入会抛错，忽略即可，不影响本次会话内的搜索
    }
  }

  /** 记录一次搜索：去重、置顶、最多保留 HISTORY_MAX 条 */
  const recordSearch = (value) => {
    const word = String(value || '').trim()
    if (!word) return
    history.value = [word, ...history.value.filter((item) => item !== word)].slice(0, HISTORY_MAX)
    persistHistory()
  }

  const removeSearch = (value) => {
    history.value = history.value.filter((item) => item !== value)
    persistHistory()
  }

  const clearHistory = () => {
    history.value = []
    try {
      localStorage.removeItem(HISTORY_KEY)
    } catch {
      /* 同上，忽略 */
    }
  }

  // 当前路由对应的分类关键字（首页 / 非分类页为空数组，表示不过滤）
  const currentCategory = computed(() => keywordsOf(route.name))

  // 按「当前分类 + 搜索关键词」过滤商品。
  // 分类匹配规则见 @/config/categories：label 拆出的子类目 + 别名，
  // 同时看后端的 category 与 categories 两列，避免自由文本写法和前端对不上。
  const matchedList = computed(() =>
    productList.value.filter(
      (item) => matchCategory(item, route.name) && matchesKeyword(item, keyword.value)
    )
  )

  // 先剔掉已下架的商品（买家不该看到），再剔掉缺货的
  const onShelfList = computed(() => matchedList.value.filter(isOnShelf))

  /**
   * 买家可见的**全部**商品：在架 + 有货，**不带分类与关键词过滤**。
   *
   * 单独留这个出口，是因为它和 filteredList 解决的是两个问题：
   *   filteredList —— 「当前这一屏该显示哪几件」（分类 + 关键词 + 可见性）
   *   visibleList  —— 「买家在站内搜得到哪些东西」（只有可见性）
   * 搜索联想和热门词必须走后者：建在 filteredList 上的话，在「图书 / 运动」分类页打字
   * 只会联想出本分类的商品，搜不到别的分类 —— 那是 bug 不是特性。
   */
  const visibleList = computed(() => productList.value.filter(isOnShelf).filter(isInStock))

  // 商品列表**不展示缺货商品**（2026-09-22 用户要求「缺货直接不显示」）。
  // 只在这里过滤：购物车 / 确认订单页要让人看见缺货的那件并自己删掉，不能一起藏。
  // 商品详情页读的是 productList（未过滤），所以缺货商品的直链照常能打开。
  const filteredList = computed(() => onShelfList.value.filter(isInStock))

  // 被藏起来的缺货件数：用于空列表时给出「不是没商品、是都没货」的正确解释，
  // 否则用户会以为商品凭空消失。**只数在架的** —— 下架商品本来就不该出现在买家视野里，
  // 把它算进「缺货」会让提示文案说反话。
  const soldOutCount = computed(() => onShelfList.value.length - filteredList.value.length)

  return {
    keyword,
    productList,
    filteredList,
    visibleList,
    soldOutCount,
    loading,
    error,
    loaded,
    history,
    currentCategory,
    fetchProducts,
    clearKeyword,
    recordSearch,
    removeSearch,
    clearHistory,
  }
})
