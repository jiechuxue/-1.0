<script lang="ts" setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useRouter } from 'vue-router'
import {
  getCartList,
  updateCartQuantity,
  updateCartChecked,
  updateAllChecked,
  removeCartItem,
  removeCheckedItems,
  clearCart,
} from '@/api/cart'
import { getProductList, PRODUCT_PAGE_SIZE } from '@/api/good'
import { getUserId } from '@/utils/auth'
import { useCheckoutStore } from '@/stores/checkout'

const router = useRouter()
const checkoutStore = useCheckoutStore()

/* ========== 购物车数据 ========== */
const cartList = ref<any[]>([])
const loading = ref(false)
const userId = getUserId()

/* ========== 加载购物车 ========== */
const loadCart = async () => {
  if (!userId) {
    ElMessage.warning('请先登录')
    return
  }
  loading.value = true
  try {
    const res = await getCartList({ userId })
    cartList.value = res.data?.list ?? []
  } catch (err: any) {
    ElMessage.error(err?.message || '获取购物车失败')
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await loadCart()
  await syncLiveStock()
})

/**
 * 用商品接口的实时库存覆盖购物车里的 stock 快照。
 *
 * 购物车记录里的 stock 是「加入购物车那一刻」抄下来的，别人下过单之后就已经过期；
 * 不刷新就会出现「+ 号还能点、结算也放行，提交时才被后端按真实库存拒掉」。
 * 拉不到就沿用快照值，不阻断购物车渲染。
 */
const syncLiveStock = async () => {
  if (!cartList.value.length) return
  try {
    // pageSize 必须是全量：原来写 100，第 101 件之后的商品拿不到实时库存，
    // 校正静默失效，用户要到提交时才被后端拒（口径见 api/good.js 的 PRODUCT_PAGE_SIZE）
    const res = await getProductList({ pageSize: PRODUCT_PAGE_SIZE })
    const live = new Map((res.data?.list || []).map((p: any) => [p.id, p]))
    cartList.value.forEach((item) => {
      const p = live.get(item.productId)
      if (p && Number.isFinite(Number(p.stock))) item.stock = Number(p.stock)
    })
  } catch {
    // 实时库存拿不到时保持原样，结算与提交时后端仍会校验
  }
}

/** 低库存阈值：与商品详情页、商品卡片同一口径 */
const LOW_STOCK = 10

/**
 * 购物车行要显示的库存文案。
 *
 * 判定口径刻意与下面的 `hasInvalidStock`（决定能否结算）**完全一致**：
 * 否则会出现「行上没任何提示，但结算被拦下」这种用户无从下手的状态。
 * 字段彻底缺失（undefined → NaN）时两边都放过 —— 那属于数据问题，不臆测成缺货，
 * 也不拿它拦结算（真缺货后端一定给 0）。
 */
const stockInfoOf = (item: any) => {
  const stock = Number(item?.stock)
  if (!Number.isFinite(stock)) return { text: '', level: '' }
  if (stock <= 0) return { text: '缺货', level: 'is-out' }
  if (stock <= LOW_STOCK) return { text: `仅剩 ${stock} 件`, level: 'is-low' }
  return { text: `库存 ${stock} 件`, level: 'is-ok' }
}

/* ========== 全选 ========== */
const allChecked = computed({
  get: () => cartList.value.length > 0 && cartList.value.every(i => i.checked),
  set: async (val) => {
    cartList.value.forEach(i => i.checked = val)
    try {
      await updateAllChecked(val)
    } catch (err: any) {
      ElMessage.error('全选状态同步失败')
    }
  },
})

/* ========== 选中列表 ========== */
const checkedList = computed(() => cartList.value.filter(i => i.checked))

/* ========== 统计 ========== */
const totalCount = computed(() => checkedList.value.reduce((s, i) => s + i.quantity, 0))
const totalPrice = computed(() => checkedList.value.reduce((s, i) => s + i.price * i.quantity, 0))

/* ========== 数量加减 ========== */
const changeCount = async (item: any, type: 'add' | 'sub') => {
  const quantity = Number(item.quantity)
  const stock = Number(item.stock)
  const newQty = type === 'add'
    ? Math.min(quantity + 1, Number.isFinite(stock) ? stock : quantity)
    : Math.max(quantity - 1, 1)
  if (newQty === quantity || newQty < 1) return

  item.quantity = newQty
  try {
    await updateCartQuantity(item.id, newQty)
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || '数量更新失败')
    await loadCart()
  }
}

/* ========== 勾选单个 ========== */
const toggleChecked = async (item: any) => {
  try {
    await updateCartChecked(item.id, item.checked)
  } catch (err: any) {
    ElMessage.error('勾选状态更新失败')
    item.checked = !item.checked
  }
}

/* ========== 删除商品 ========== */
const removeItem = async (item: any) => {
  try {
    await ElMessageBox.confirm(`确定要删除「${item.productName}」吗？`, '提示', {
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
    await removeCartItem(item.id)
    cartList.value = cartList.value.filter(i => i.id !== item.id)
    ElMessage.success('删除成功')
  } catch (err: any) {
    if (err !== 'cancel') {
      ElMessage.error(err?.response?.data?.message || '删除失败')
    }
  }
}

/* ========== 批量删除 / 清空 ==========
   以前购物车只能一件一件删（每次还弹一次确认框），买 30 件想清空得点 30 次。
   这里接后端早就封装好却没人调用的两个接口：
   · 删除选中  DELETE /cart/checked  —— 只删勾选的
   · 清空购物车 DELETE /cart/clear     —— 整个清掉
   ⚠ 这两个接口的 userId 现在由后端按登录态取，前端不传（原来的
     `DELETE /cart/checked/:userId` 把 userId 放在路径里且不校验归属，
     换个 userId 就能清别人的购物车，已在后端修掉）。 */
const removeChecked = async () => {
  if (!checkedList.value.length) {
    ElMessage.warning('请先勾选要删除的商品')
    return
  }
  try {
    await ElMessageBox.confirm(
      `确定要删除选中的 ${checkedList.value.length} 件商品吗？`,
      '删除选中',
      { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' }
    )
    await removeCheckedItems()
    ElMessage.success('已删除选中商品')
    await loadCart()
  } catch (err: any) {
    if (err !== 'cancel') {
      ElMessage.error(err?.response?.data?.message || '删除失败')
    }
  }
}

const clearAll = async () => {
  try {
    await ElMessageBox.confirm(
      `确定要清空购物车吗？将删除全部 ${cartList.value.length} 件商品`,
      '清空购物车',
      { confirmButtonText: '确定清空', cancelButtonText: '取消', type: 'warning' }
    )
    await clearCart()
    ElMessage.success('购物车已清空')
    await loadCart()
  } catch (err: any) {
    if (err !== 'cancel') {
      ElMessage.error(err?.response?.data?.message || '清空失败')
    }
  }
}

/* ========== 结算 ========== */
const goCheckout = () => {
  if (!checkedList.value.length) return

  const hasInvalidStock = checkedList.value.some(item => {
    const stock = Number(item.stock)
    // 字段彻底缺失（undefined → NaN）时**不**当作缺货：行上按 stockInfoOf 的口径
    // 不会显示任何库存提示，这里要是拦下来，用户看到的就是「没提示、点结算却说库存不足」。
    // 这种数据问题交给提交时后端兜底，前端不制造无从下手的死路。
    if (!Number.isFinite(stock)) return false
    return stock <= 0 || Number(item.quantity) > stock
  })
  if (hasInvalidStock) {
    ElMessage.warning('部分商品库存不足，请调整数量后再结算')
    // 重新拉一次购物车 + 实时库存，让用户看到到底剩多少
    loadCart().then(syncLiveStock)
    return
  }

  // 只做数据搬运，不再在此处直接下单：
  // 下单需要收货地址与备注，统一在 /checkout 确认页收集，也避免批量请求半成功产生脏数据
  checkoutStore.setFromCart(checkedList.value)
  router.push('/checkout')
}
</script>

<template>
  <div class="cart-page">
    <h1 class="page-title">🛒 购物车</h1>

    <!-- 空状态 -->
    <div v-if="!cartList.length && !loading" class="empty">
      <div class="empty-icon">🛒</div>
      <p>购物车是空的</p>
      <button class="btn primary" @click="router.push('/Main/home')">去逛逛</button>
    </div>

    <!-- 加载中 -->
    <div v-if="loading" class="empty">
      <div class="empty-icon">⏳</div>
      <p>加载中...</p>
    </div>

    <div v-else-if="cartList.length" class="cart-body">
      <!-- 商品列表 -->
      <div class="cart-list">
        <div v-for="item in cartList" :key="item.id" class="cart-card">
          <!-- 勾选框 -->
          <div class="checkbox-wrap">
            <input type="checkbox" v-model="item.checked" class="checkbox" @change="toggleChecked(item)" />
          </div>

          <!-- 商品图 -->
          <div class="product-img">
            <img v-if="item.image" :src="item.image" :alt="item.productName" />
            <span v-else class="img-placeholder">{{ item.productName?.split(' ')[0] }}</span>
          </div>

          <!-- 商品信息 -->
          <div class="product-info">
            <div class="product-name">{{ item.productName }}</div>
            <div v-if="item.specName" class="product-spec">{{ item.specName }}</div>
            <div class="product-sub">{{ item.productNo }}</div>
            <div class="product-price">¥{{ item.price }}</div>
            <!-- 库存：让「+ 号点不动」「结算被拦下」有个看得见的原因 -->
            <div
              v-if="stockInfoOf(item).text"
              class="product-stock"
              :class="stockInfoOf(item).level"
            >
              {{ stockInfoOf(item).text }}
            </div>
          </div>

          <!-- 数量操作 -->
          <div class="count-wrap">
            <button class="count-btn" @click="changeCount(item, 'sub')" :disabled="item.quantity <= 1">−</button>
            <span class="count-num">{{ item.quantity }}</span>
            <button class="count-btn" @click="changeCount(item, 'add')" :disabled="!item.stock || item.quantity >= item.stock">+</button>
          </div>

          <!-- 小计 -->
          <div class="subtotal">
            ¥{{ (Number(item.price) * Number(item.quantity)).toFixed(2) }}
          </div>

          <!-- 删除 -->
          <button class="delete-btn" @click="removeItem(item)" title="删除">🗑</button>
        </div>
      </div>
    </div>

    <!-- 底部结算栏 -->
    <div class="cart-footer" v-if="cartList.length">
      <div class="footer-left">
        <label class="select-all">
          <input type="checkbox" v-model="allChecked" /> 全选
        </label>
        <!-- 批量操作：以前只能一件件删，这里一次处理掉 -->
        <button
          class="btn bulk-btn"
          :disabled="!checkedList.length"
          @click="removeChecked"
        >
          删除选中{{ checkedList.length ? ` (${checkedList.length})` : '' }}
        </button>
        <button class="btn bulk-btn danger" @click="clearAll">清空购物车</button>
      </div>

      <div class="footer-info">
        <span>已选 <b>{{ totalCount }}</b> 件</span>
        <span class="footer-total">
          合计：<span class="total-price">¥{{ totalPrice.toFixed(2) }}</span>
        </span>
      </div>

      <button class="btn checkout-btn" :disabled="!checkedList.length" @click="goCheckout">
        去结算 ({{ totalCount }})
      </button>
    </div>
  </div>
</template>

<style scoped>
/* ========== 页面容器 ========== */
.cart-page {
  max-width: 1000px;
  margin: 0 auto;
  padding: 24px 16px 100px;
}

.page-title {
  font-size: 24px;
  font-weight: 700;
  color: #222;
  margin-bottom: 20px;
}

/* ========== 空状态 ========== */
.empty {
  text-align: center;
  padding: 80px 0;
  color: #bbb;
  background: var(--bg-card-strong);
  border-radius: 12px;
}
.empty-icon { font-size: 56px; margin-bottom: 12px; }
.empty p { font-size: 15px; margin-bottom: 20px; }

/* 底部栏左侧：全选 + 两个批量操作 */
.footer-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.bulk-btn {
  padding: 7px 14px;
  border: 1px solid var(--border, #e0e3e9);
  border-radius: var(--radius-pill, 999px);
  background: transparent;
  color: var(--text-2, #555);
  font-size: 13px;
  cursor: pointer;
  transition: all .2s;
}

.bulk-btn:hover:not(:disabled) {
  border-color: var(--brand, #2563eb);
  color: var(--brand, #2563eb);
}

.bulk-btn.danger:hover:not(:disabled) {
  border-color: #ef4444;
  color: #ef4444;
}

.bulk-btn:disabled {
  opacity: .5;
  cursor: not-allowed;
}

/* ========== 商品列表 ========== */
.cart-list {
  margin-bottom: 24px;
}

.cart-card {
  display: flex;
  align-items: center;
  gap: 14px;
  background: var(--bg-card-strong);
  border-radius: 12px;
  padding: 14px 18px;
  margin-bottom: 12px;
  box-shadow: 0 2px 12px rgba(0,0,0,.05);
  transition: box-shadow .25s, transform .25s;
}
.cart-card:hover {
  box-shadow: 0 6px 24px rgba(22,119,255,.08);
  transform: translateY(-1px);
}

/* 勾选框 */
.checkbox-wrap {
  display: flex;
  align-items: center;
}
.checkbox {
  width: 18px;
  height: 18px;
  accent-color: #1677ff;
  cursor: pointer;
}

/* 商品图 */
.product-img {
  width: 80px;
  height: 80px;
  border-radius: 10px;
  background: #f5f5f5;
  border: 1px solid #f0f0f0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}
.product-img img { width: 100%; height: 100%; object-fit: cover; }
.img-placeholder { font-size: 12px; color: #bbb; }

/* 商品信息 */
.product-info { flex: 1; min-width: 0; }
.product-name {
  font-size: 15px;
  font-weight: 600;
  color: #222;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.product-sub {
  font-size: 12px;
  color: #999;
  margin-top: 4px;
}
.product-spec {
  font-size: 12px;
  color: #2563eb;
  margin-top: 4px;
}
.product-price {
  font-size: 16px;
  font-weight: 700;
  color: #ff4d4f;
  margin-top: 6px;
}
/* 库存：跟在价格下面，字号小一档，不跟价格抢注意力 */
.product-stock {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-3);
}
.product-stock.is-low {
  color: var(--warning);
  font-weight: 600;
}
.product-stock.is-out {
  color: var(--price);
  font-weight: 600;
}

/* 数量操作 */
.count-wrap {
  display: flex;
  align-items: center;
  gap: 0;
  border: 1.5px solid #e8e8e8;
  border-radius: 8px;
  overflow: hidden;
}
.count-btn {
  width: 32px;
  height: 32px;
  border: none;
  background: #fafafa;
  font-size: 16px;
  cursor: pointer;
  color: #555;
  transition: all .2s;
}
.count-btn:hover:not(:disabled) { background: #e6f4ff; color: #1677ff; }
.count-btn:disabled { color: #d9d9d9; cursor: not-allowed; }
.count-num {
  width: 40px;
  text-align: center;
  font-size: 14px;
  font-weight: 500;
  border-left: 1.5px solid #e8e8e8;
  border-right: 1.5px solid #e8e8e8;
  height: 32px;
  line-height: 32px;
}

/* 小计 */
.subtotal {
  font-size: 16px;
  font-weight: 700;
  color: #ff4d4f;
  min-width: 80px;
  text-align: right;
}

/* 删除按钮 */
.delete-btn {
  background: none;
  border: none;
  font-size: 18px;
  cursor: pointer;
  padding: 6px;
  opacity: .4;
  transition: opacity .2s;
}
.delete-btn:hover { opacity: 1; }

/* ========== 底部结算栏 ========== */
.cart-footer {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  background: var(--bg-card-strong);
  border-top: 1px solid #f0f0f0;
  padding: 12px 24px;
  display: flex;
  align-items: center;
  gap: 20px;
  box-shadow: 0 -2px 12px rgba(0,0,0,.05);
  z-index: 100;
}

.select-all {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: #555;
  cursor: pointer;
}

.footer-info {
  flex: 1;
  display: flex;
  align-items: baseline;
  gap: 16px;
  font-size: 14px;
  color: #555;
}
.footer-info b { color: #1677ff; }
.footer-total { font-size: 15px; }

.total-price {
  font-size: 22px;
  font-weight: 700;
  color: #ff4d4f;
}

/* 按钮 */
.btn {
  padding: 10px 28px;
  border-radius: 24px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  border: 1.5px solid #d9d9d9;
  background: var(--bg-card-strong);
  color: #555;
  transition: all .25s;
}
.btn:hover { border-color: #1677ff; color: #1677ff; }

.btn.primary {
  background: linear-gradient(135deg, #1677ff, #4096ff);
  border: none;
  color: #fff;
  box-shadow: 0 2px 8px rgba(22,119,255,.25);
}
.btn.primary:hover { opacity: .9; color: #fff; }

.checkout-btn {
  background: linear-gradient(135deg, #ff4d4f, #ff7875);
  border: none;
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  padding: 12px 32px;
  box-shadow: 0 2px 10px rgba(255,77,79,.3);
}
.checkout-btn:disabled {
  background: #d9d9d9;
  box-shadow: none;
  cursor: not-allowed;
}
.checkout-btn:not(:disabled):hover { opacity: .9; }

/* ========== 响应式 ========== */
@media (max-width: 768px) {
  .cart-card {
    flex-wrap: wrap;
    gap: 10px;
  }
  .subtotal { min-width: auto; }
  .delete-btn { margin-left: auto; }
  .cart-footer {
    padding: 10px 14px;
    gap: 10px;
  }
  .footer-info { flex-direction: column; gap: 4px; }
  .checkout-btn { padding: 10px 20px; font-size: 14px; }
}

@media (max-width: 480px) {
  .product-sub { display: none; }
  .count-wrap { order: 3; }
}
</style>
