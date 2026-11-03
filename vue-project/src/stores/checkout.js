// src/stores/checkout.js
// 承载「待结算商品」：购物车多选结算 与 商品详情立即购买 都汇入这里，
// 统一由 /checkout 确认订单页消费。用 sessionStorage 兜住刷新，避免用户刷新页面后清单丢失。
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

const STORAGE_KEY = 'checkout-draft'

/** 读取草稿。sessionStorage 可能被禁用、内容可能被改坏，全部兜住 */
const readDraft = () => {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null')
    if (!parsed || !Array.isArray(parsed.items) || !parsed.items.length) return null
    return {
      source: parsed.source === 'buy-now' ? 'buy-now' : 'cart',
      items: parsed.items.filter((i) => i && i.productId != null && Number(i.quantity) > 0),
    }
  } catch {
    return null
  }
}

/**
 * 把不同来源的商品统一成结算项。
 * - 购物车项带 cartId（下单成功后据此从购物车移除）
 * - 立即购买项没有 cartId
 */
const toCheckoutItem = (item) => ({
  cartId: item.cartId ?? item.id ?? null,
  productId: item.productId ?? item.id,
  merchantId: item.merchantId ?? null,
  productName: item.productName ?? item.name ?? '',
  productNo: item.productNo ?? '',
  specName: item.specName || '',
  price: Number(item.price) || 0,
  quantity: Number(item.quantity) || 1,
  stock: Number.isFinite(Number(item.stock)) ? Number(item.stock) : null,
  image: item.image || '',
})

export const useCheckoutStore = defineStore('checkout', () => {
  const draft = readDraft()

  const source = ref(draft?.source || 'cart')
  const items = ref(draft?.items || [])
  const remark = ref('')

  const isEmpty = computed(() => items.value.length === 0)
  const totalCount = computed(() => items.value.reduce((s, i) => s + i.quantity, 0))
  const totalAmount = computed(() =>
    Number(items.value.reduce((s, i) => s + i.price * i.quantity, 0).toFixed(2))
  )

  const persist = () => {
    try {
      if (!items.value.length) {
        sessionStorage.removeItem(STORAGE_KEY)
        return
      }
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ source: source.value, items: items.value })
      )
    } catch {
      // 隐私模式写入会抛错，忽略即可，不影响本次会话内的结算
    }
  }

  /** 从购物车结算：保留 cartId，下单成功后回删购物车 */
  const setFromCart = (list) => {
    source.value = 'cart'
    items.value = (Array.isArray(list) ? list : []).map(toCheckoutItem)
    persist()
  }

  /**
   * 立即购买（多件）：套餐 / 组合商品走这里。
   *
   * 之前只有 setBuyNow（单品），套餐在详情页选好后点「立即购买」，
   * 结算页只拿到主商品那一件 —— 页面上小计写着「套餐价 × 数量」，
   * 实际应付却只有单品价，两边对不上。套餐必须整套进入结算草稿。
   *
   * source 仍是 'buy-now'：这些商品不是从购物车来的，下单成功后
   * 不该去删购物车（见 checkout 页的 `source === 'cart'` 判断）。
   */
  const setBuyNowItems = (list) => {
    const rows = (Array.isArray(list) ? list : []).map(toCheckoutItem)
    source.value = 'buy-now'
    items.value = rows
    persist()
  }

  /** 立即购买（单品）：等价于「只有一件的立即购买」 */
  const setBuyNow = (item) => setBuyNowItems([item])

  /** 数量在确认页也可微调，需同步回草稿与合计 */
  const updateQuantity = (index, quantity) => {
    const target = items.value[index]
    if (!target) return
    const upper = target.stock && target.stock > 0 ? target.stock : 99
    target.quantity = Math.min(Math.max(1, Number(quantity) || 1), upper)
    persist()
  }

  const removeItem = (index) => {
    items.value.splice(index, 1)
    persist()
  }

  /**
   * 用实时库存校正草稿。
   *
   * 草稿里的 stock 是「加入购物车 / 立即购买」那一刻抄下来的快照，
   * 一旦有别的下单把库存减掉，这份快照就过期了：确认页会显示旧库存、
   * 数量上限也卡在旧值上，用户只能等到提交时才被后端拒掉。
   * 所以进页面时用真实库存覆盖一次。
   *
   * @param {(productId: number|string) => number|null} resolveStock 取实时库存，取不到返回 null（不校正该项）
   * @returns {string[]} 被自动调整或已售罄的商品说明，交给调用方提示用户
   */
  const syncStock = (resolveStock) => {
    const changed = []
    items.value.forEach((item) => {
      const live = resolveStock(item.productId)
      if (live == null) return
      item.stock = live
      if (live <= 0) {
        changed.push(`「${item.productName}」已售罄`)
      } else if (item.quantity > live) {
        changed.push(`「${item.productName}」库存仅剩 ${live} 件，数量已调整为 ${live}`)
        item.quantity = live
      }
    })
    if (changed.length) persist()
    return changed
  }

  /** 部分下单失败时，用剩余项覆盖草稿，保留重试能力（source 不变） */
  const replaceItems = (list) => {
    items.value = (Array.isArray(list) ? list : []).map((i) => ({ ...i }))
    persist()
  }

  const clear = () => {
    items.value = []
    remark.value = ''
    source.value = 'cart'
    try {
      sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      /* 忽略 */
    }
  }

  return {
    source,
    items,
    remark,
    isEmpty,
    totalCount,
    totalAmount,
    setFromCart,
    setBuyNow,
    setBuyNowItems,
    updateQuantity,
    removeItem,
    replaceItems,
    syncStock,
    clear,
  }
})
