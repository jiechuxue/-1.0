<!-- src/views/checkout/index.vue
     确认订单页：购物车结算 / 立即购买 统一在此核对收货地址、商品清单、备注与金额后提交下单。 -->
<script lang="ts" setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useCheckoutStore } from '@/stores/checkout'
import { createOrder } from '@/api/order'
import { getProductList, PRODUCT_PAGE_SIZE } from '@/api/good'
import { removeCartItem } from '@/api/cart'
import { createAddress, getAddressList } from '@/api/address'
import { getMyCoupons } from '@/api/coupon'
import { getUserId } from '@/utils/auth'
import AddressMapField from '@/components/AddressMapField.vue'
import { Coin, GoldMedal, RefreshLeft, Van } from '@element-plus/icons-vue'

const router = useRouter()
const checkout = useCheckoutStore()

const userId = getUserId()

/* ========== 优惠券 ========== */
const coupons = ref<any[]>([])
const couponSheet = ref(false)
const selectedCouponId = ref<number | null>(null)

/** 折扣额计算，与后端 coupons.service.ts 的 calcDiscount 同口径（仅展示预估，后端为准） */
const calcDiscount = (coupon: any, amount: number) => {
  const base = Math.max(0, Number(amount) || 0)
  if (coupon?.type === 'percent') {
    const rate = Math.min(10, Math.max(0, Number(coupon.value) || 0)) / 10
    return Math.round(base * (1 - rate) * 100) / 100
  }
  return Math.round(Math.min(base, Number(coupon?.value) || 0) * 100) / 100
}

const loadCoupons = async () => {
  if (!userId) return
  try {
    const res = await getMyCoupons('usable')
    coupons.value = Array.isArray(res.data?.list) ? res.data.list : []
    if (
      selectedCouponId.value &&
      !coupons.value.some((c) => c.id === selectedCouponId.value)
    ) {
      selectedCouponId.value = null
    }
  } catch {
    coupons.value = []
  }
}

const selectedCoupon = computed(
  () => coupons.value.find((c) => c.id === selectedCouponId.value) || null
)

/**
 * 结算清单按商家分组：同一商家勾选的商品（含套餐展开出来的多个产品）
 * 合并成一笔订单（后端按 items 明细落库）；不同商家各自一笔 ——
 * 订单表只有一个 merchantId 列，跨商家混进一笔会把别的商家商品划到第一家。
 */
const checkoutGroups = computed(() => {
  const groups = new Map<string, any[]>()
  for (const item of checkout.items) {
    const key = String(item.merchantId ?? '')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(item)
  }
  return [...groups.values()]
})

/**
 * 优惠券的作用基数 = **第一组订单**的商品金额。
 *
 * 后端一张券只能在**一笔订单**的创建事务内核销（同一个 couponId 传给第二笔会 400），
 * 所以提交时券只挂在第一组订单上（见 submitOrder 里的 `index === 0`）。
 * 既然只有第一组能享受，门槛与抵扣额就必须按这一组算，不能按全部商品的总额算：
 *   · 两件各 100 元 + 8 折券 —— 按总额算显示「优惠 40 / 应付 160」，
 *     实际第一组只减 20、第二组原价，实付 180，凭空多收 20 元；
 *   · 满 200 减 20 的券 —— 总额够门槛、第一组只有 100，后端直接拒。
 * 套餐（同一商家的一笔订单）里的多个产品全部计入这一组，券照常抵扣整笔订单。
 */
const couponBaseAmount = computed(() => {
  const group = checkoutGroups.value[0]
  if (!group) return 0
  const amount = group.reduce(
    (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0),
    0
  )
  return Math.round(amount * 100) / 100
})

/** 券是否达到门槛（按第一笔金额判，与提交时的核销口径完全一致） */
const couponUsable = (c: any) => !!c && couponBaseAmount.value >= (Number(c.minAmount) || 0)

const discount = computed(() => {
  const c = selectedCoupon.value
  if (!couponUsable(c)) return 0
  return calcDiscount(c, couponBaseAmount.value)
})

/** 应付总额 = 商品总额 − 优惠抵扣（运费 0） */
const payable = computed(() => Math.max(0, checkout.totalAmount - discount.value))

/** 把券字段翻译成展示文案，模板里只处理高亮/选中态 */
const couponView = (c: any) => {
  const isPercent = c?.type === 'percent'
  const value = Number(c?.value) || 0
  const min = Number(c?.minAmount) || 0
  const fmt = (d: string) => {
    if (!d) return ''
    const dt = new Date(d)
    if (Number.isNaN(dt.getTime())) return ''
    const p = (n: number) => String(n).padStart(2, '0')
    return `${dt.getFullYear()}.${p(dt.getMonth() + 1)}.${p(dt.getDate())}`
  }
  const end = fmt(c?.endAt)
  return {
    value: isPercent ? String(value) : value.toFixed(2),
    threshold: min > 0 ? `满 ￥${min.toFixed(0)} 可用` : '无门槛',
    badge: isPercent ? '折扣券' : '满减券',
    scope: c?.scope === 'category' && c?.category ? `仅限「${c.category}」类目` : '全场通用',
    valid: end ? `有效期至 ${end}` : '长期有效',
  }
}

const pickCoupon = (c: any) => {
  if (!c) {
    selectedCouponId.value = null
    couponSheet.value = false
    return
  }
  if (!couponUsable(c)) return
  selectedCouponId.value = c.id
  couponSheet.value = false
}

/* ========== 收货地址 ========== */
const addresses = ref<any[]>([])
const addressLoading = ref(false)
const selectedAddressId = ref<number | null>(null)

const loadAddresses = async () => {
  if (!userId) return
  addressLoading.value = true
  try {
    const res = await getAddressList({ userId, page: 1, pageSize: 100 })
    addresses.value = Array.isArray(res.data?.list) ? res.data.list : []
    // 默认地址优先，其次第一条
    const preferred = addresses.value.find((a) => a.isDefault) || addresses.value[0]
    selectedAddressId.value = preferred?.id ?? null
  } catch (err: any) {
    ElMessage.error(err?.message || '获取收货地址失败')
  } finally {
    addressLoading.value = false
  }
}

const selectedAddress = computed(
  () => addresses.value.find((a) => a.id === selectedAddressId.value) || null
)

/* 新增地址 */
const addrDialogVisible = ref(false)
const addrSubmitting = ref(false)
const addrFormRef = ref()
const emptyAddrForm = () => ({
  name: '',
  phone: '',
  province: '',
  city: '',
  district: '',
  detail: '',
  isDefault: false,
})
const addrForm = reactive(emptyAddrForm())
const addrRules = {
  name: [{ required: true, message: '请输入收货人姓名', trigger: 'blur' }],
  phone: [
    { required: true, message: '请输入联系电话', trigger: 'blur' },
    { pattern: /^1[3-9]\d{9}$/, message: '请输入正确的手机号', trigger: 'blur' },
  ],
  province: [{ required: true, message: '请输入省份', trigger: 'blur' }],
  city: [{ required: true, message: '请输入城市', trigger: 'blur' }],
  district: [{ required: true, message: '请输入区/县', trigger: 'blur' }],
  detail: [{ required: true, message: '请输入详细地址', trigger: 'blur' }],
}

const openAddrDialog = () => {
  Object.assign(addrForm, emptyAddrForm())
  addrDialogVisible.value = true
}

/**
 * 地图选点结果回填省/市/区/详细地址（与地址管理页同一套 AddressMapField）。
 * 高德直辖市 city 可能等于 province、少数 POI 拿不到区划 —— 只回填非空字段，
 * 缺的让用户手补，表单校验仍会把关。
 */
const onMapPick = (picked: any) => {
  if (picked?.province) addrForm.province = picked.province
  if (picked?.city) addrForm.city = picked.city
  if (picked?.district) addrForm.district = picked.district
  if (picked?.detail) addrForm.detail = picked.detail
}

const saveAddress = async () => {
  const valid = await addrFormRef.value?.validate().catch(() => false)
  if (!valid || addrSubmitting.value) return
  addrSubmitting.value = true
  try {
    const res = await createAddress({ ...addrForm, userId })
    addrDialogVisible.value = false
    ElMessage.success('地址添加成功')
    await loadAddresses()
    // 刚新增的地址自动选中
    if (res.data?.id) selectedAddressId.value = res.data.id
  } catch (err: any) {
    ElMessage.error(err?.message || '保存地址失败')
  } finally {
    addrSubmitting.value = false
  }
}

/* ========== 提交订单 ========== */
const submitting = ref(false)

/** 低库存阈值：与商品详情页、商品卡片、购物车同一口径 */
const LOW_STOCK = 10

/**
 * 结算行的库存文案。
 *
 * 以前只在 ≤10 件时才冒出来一行「仅剩 N 件」，库存充足时整行没有任何库存信息；
 * 现在恒定显示，只是把「紧张 / 售罄」用颜色挑出来 —— 用户在确认金额这一屏
 * 本来就需要知道货够不够，而不是等提交被拒才知道。
 */
const stockInfoOf = (item: any) => {
  const stock = Number(item?.stock)
  if (!Number.isFinite(stock)) return { text: '', level: '' }
  if (stock <= 0) return { text: '缺货', level: 'is-out' }
  if (stock <= LOW_STOCK) return { text: `仅剩 ${stock} 件`, level: 'is-low' }
  return { text: `库存 ${stock} 件`, level: 'is-ok' }
}

/**
 * 用真实库存校正结算清单。
 *
 * 购物车记录里的 stock 是加入购物车那一刻的快照，别人（或自己）下过单之后就已经过期：
 * 不校正的话这里会一直显示「仅剩 5 件」并允许选到 5 件，提交时才被后端按真实库存拒掉，
 * 而且数量上限卡在旧值上、用户连往回调都不方便。
 * 拿不到实时库存就不校正 —— 提交时后端仍会兜底拦截。
 */
const syncLiveStock = async () => {
  if (checkout.isEmpty) return
  try {
    // 必须是全量：原来写 100，第 101 件之后的商品拿不到实时库存，校正静默失效
    const res = await getProductList({ pageSize: PRODUCT_PAGE_SIZE })
    const live = new Map<number, any>(
      (Array.isArray(res.data?.list) ? res.data.list : []).map((p: any) => [p.id, p])
    )
    const changed = checkout.syncStock((productId) => {
      const p = live.get(Number(productId))
      return p && Number.isFinite(Number(p.stock)) ? Number(p.stock) : null
    })
    if (changed.length) ElMessage.warning(changed.join('；'))
  } catch {
    // 商品列表拉取失败不阻断结算，库存以提交时后端校验为准
  }
}

const submitOrder = async () => {
  if (submitting.value) return
  if (checkout.isEmpty) {
    ElMessage.warning('没有待结算的商品')
    return
  }
  if (!selectedAddressId.value) {
    ElMessage.warning('请先选择收货地址')
    return
  }

  const address = selectedAddress.value
  const addressText = address
    ? `${address.province}${address.city}${address.district}${address.detail}`
    : ''
  const addressSnapshot = address
    ? `${address.name} ${address.phone} ${addressText}`
    : ''

  try {
    await ElMessageBox.confirm(
      `应付金额 ￥${payable.value.toFixed(2)}，使用「${addressSnapshot}」收货，确认支付订单？`,
      '支付订单',
      { confirmButtonText: '去支付', cancelButtonText: '再想想', type: 'info' }
    )
  } catch {
    return
  }

  submitting.value = true
  const succeeded: { items: any[]; order: any }[] = []
  const failed: { items: any[]; reason: string }[] = []

  // 逐组串行创建：Promise.all 一旦某一组失败，成功那几组的购物车清理会连带失败，
  // 因此改为串行并精确记录成功项。
  //
  // 优惠券说明：后端一张券只能在**一笔订单**的创建事务内核销（标记 used），
  // 同一张 couponId 传给多笔单，第二笔会因券状态已变 400。所以券只挂到
  // **第一组**订单上（抵扣体现在那笔的 totalAmount），整体合计即「总价 − 抵扣」。
  for (const [index, list] of checkoutGroups.value.entries()) {
    const first = list[0]
    try {
      const res = await createOrder({
        userId,
        merchantId: first.merchantId,
        // 订单表的兼容列取第一条明细（后端同样用 items[0] 回填这几列）
        productId: first.productId,
        productName: first.productName,
        productNo: first.productNo,
        specName: first.specName || '',
        price: first.price,
        quantity: first.quantity,
        // 同一商家的整组商品（套餐展开的多个产品也在内）一起提交 → 落成一笔订单的多条明细
        items: list.map((item) => ({
          productId: item.productId,
          productName: item.productName,
          productNo: item.productNo,
          specName: item.specName || '',
          price: item.price,
          quantity: item.quantity,
        })),
        addressId: address.id,
        // 选中的优惠券（user_coupons.id）只在第一组订单上应用
        ...(index === 0 && selectedCoupon.value ? { couponId: selectedCoupon.value.id } : {}),
        // 后端订单表没有独立地址快照列，把地址写进备注，避免地址被改后订单无处可查
        remark: [checkout.remark.trim(), `收货：${addressSnapshot}`].filter(Boolean).join(' | '),
      })
      succeeded.push({ items: list, order: res.data })
    } catch (err: any) {
      failed.push({
        items: list,
        reason: err?.message || err?.response?.data?.message || '下单失败',
      })
    }
  }

  // 只清理「下单成功」的购物车项，失败的留在购物车等用户重试
  if (checkout.source === 'cart' && succeeded.length) {
    const cartIds = succeeded
      .flatMap((s) => s.items.map((item) => item.cartId))
      .filter((id): id is number => id != null)
    const results = await Promise.allSettled(cartIds.map((id) => removeCartItem(id)))
    const cartFailCount = results.filter((r) => r.status === 'rejected').length
    if (cartFailCount) {
      ElMessage.warning(`有 ${cartFailCount} 件商品未能从购物车移除，请稍后在购物车手动清理`)
    }
  }

  submitting.value = false

  if (!succeeded.length) {
    ElMessage.error(failed[0]?.reason || '订单提交失败，请稍后重试')
    return
  }

  if (failed.length) {
    // 部分失败：保留失败项继续编辑，不跳转，用户可直接重试
    checkout.replaceItems(failed.flatMap((f) => f.items))
    ElMessage.warning(
      `已成功提交 ${succeeded.length} 笔订单，${failed.length} 笔失败（${failed[0].reason}），请重试`
    )
    return
  }

  checkout.clear()
  ElMessage.success(
    succeeded.length === 1
      ? '下单成功，即将前往支付'
      : `下单成功，共 ${succeeded.length} 笔订单，即将前往支付`
  )
  // 落进支付的收银台，而不是直接甩回订单列表：ids 逗号分隔，由支付页逐笔拉取
  const ids = succeeded.map((s) => s.order?.id).filter((id): id is number => id != null)
  router.replace({ path: '/payment', query: { ids: ids.join(',') } })
}

onMounted(async () => {
  if (!userId) {
    ElMessage.warning('请先登录')
    router.replace({ path: '/login', query: { redirect: '/checkout' } })
    return
  }
  // 地址、实时库存、可用券并行拉取，库存用于校正过期快照
  await Promise.all([loadAddresses(), syncLiveStock(), loadCoupons()])
})
</script>

<template>
  <div class="checkout-page">
    <!-- 步骤条 -->
    <ol class="steps">
      <li class="step done">
        <span class="dot">1</span>
        <span class="txt">我的购物车</span>
      </li>
      <li class="line" />
      <li class="step active">
        <span class="dot">2</span>
        <span class="txt">确认订单</span>
      </li>
      <li class="line" />
      <li class="step">
        <span class="dot">3</span>
        <span class="txt">付款完成</span>
      </li>
    </ol>

    <!-- 无待结算商品 -->
    <div v-if="checkout.isEmpty" class="state-box">
      <div class="state-icon">🧾</div>
      <p>没有待结算的商品</p>
      <div class="state-actions">
        <button class="btn ghost" @click="router.push('/car')">返回购物车</button>
        <button class="btn primary" @click="router.push('/Main/home')">去逛逛</button>
      </div>
    </div>

    <div v-else class="checkout-grid">
      <!-- 左侧主体 -->
      <div class="main-col">
        <!-- 收货地址 -->
        <section class="card">
          <header class="card-head">
            <h2>收货地址</h2>
            <button class="link" @click="openAddrDialog">+ 使用新地址</button>
          </header>

          <el-skeleton v-if="addressLoading" :rows="3" animated />

          <template v-else>
            <div v-if="!addresses.length" class="addr-empty">
              <p>还没有收货地址，添加后才能下单</p>
              <button class="btn primary" @click="openAddrDialog">添加收货地址</button>
            </div>

            <div v-else class="addr-grid">
              <button
                v-for="addr in addresses"
                :key="addr.id"
                type="button"
                class="addr-item"
                :class="{ active: addr.id === selectedAddressId }"
                @click="selectedAddressId = addr.id"
              >
                <span class="addr-check" aria-hidden="true">✓</span>
                <span class="addr-top">
                  <strong>{{ addr.name }}</strong>
                  <span class="addr-phone">{{ addr.phone }}</span>
                  <em v-if="addr.isDefault" class="addr-badge">默认</em>
                </span>
                <span class="addr-text">
                  {{ addr.province }}{{ addr.city }}{{ addr.district }}{{ addr.detail }}
                </span>
              </button>
            </div>

            <div class="addr-manage">
              地址有误？前往
              <button class="link" @click="router.push('/set/address')">地址管理</button>
            </div>
          </template>
        </section>

        <!-- 服务保障 -->
        <section class="card service-card">
          <header class="card-head">
            <h2>服务保障</h2>
          </header>
          <ul class="service-list">
            <li>
              <span class="service-ico"><el-icon><GoldMedal /></el-icon></span>
              <span class="service-txt">
                <strong>正品保障</strong>
                <em>平台严选商家，假一赔十</em>
              </span>
            </li>
            <li>
              <span class="service-ico"><el-icon><Coin /></el-icon></span>
              <span class="service-txt">
                <strong>先行赔付</strong>
                <em>售后纠纷，平台介入极速处理</em>
              </span>
            </li>
            <li>
              <span class="service-ico"><el-icon><Van /></el-icon></span>
              <span class="service-txt">
                <strong>极速发货</strong>
                <em>付款后 24 小时内发货</em>
              </span>
            </li>
            <li>
              <span class="service-ico"><el-icon><RefreshLeft /></el-icon></span>
              <span class="service-txt">
                <strong>7 天无理由退换</strong>
                <em>不影响二次销售，随时退换</em>
              </span>
            </li>
          </ul>
        </section>

        <!-- 商品清单 -->
        <section class="card">
          <header class="card-head">
            <h2>商品清单</h2>
            <span class="muted">共 {{ checkout.totalCount }} 件</span>
          </header>

          <div class="goods-table">
            <div class="goods-row head">
              <span class="col-goods">商品信息</span>
              <span class="col-price">单价</span>
              <span class="col-qty">数量</span>
              <span class="col-sub">小计</span>
            </div>

            <div v-for="(item, index) in checkout.items" :key="index" class="goods-row">
              <div class="col-goods">
                <div class="goods-img">
                  <img v-if="item.image" :src="item.image" :alt="item.productName" />
                  <span v-else class="img-fallback">{{ item.productName?.[0] || '商' }}</span>
                </div>
                <div class="goods-meta">
                  <div class="goods-name">{{ item.productName }}</div>
                  <div v-if="item.specName" class="goods-spec">品种：{{ item.specName }}</div>
                  <div v-if="item.productNo" class="goods-no">编号：{{ item.productNo }}</div>
                  <div
                    v-if="stockInfoOf(item).text"
                    class="goods-stock"
                    :class="stockInfoOf(item).level"
                  >
                    {{ stockInfoOf(item).text }}
                  </div>
                </div>
              </div>

              <span class="col-price">￥{{ item.price }}</span>

              <div class="col-qty">
                <div class="qty-control">
                  <button
                    class="qty-btn"
                    :disabled="item.quantity <= 1"
                    @click="checkout.updateQuantity(index, item.quantity - 1)"
                  >
                    −
                  </button>
                  <span class="qty-val">{{ item.quantity }}</span>
                  <button
                    class="qty-btn"
                    :disabled="item.stock != null && item.stock > 0 && item.quantity >= item.stock"
                    @click="checkout.updateQuantity(index, item.quantity + 1)"
                  >
                    +
                  </button>
                </div>
              </div>

              <span class="col-sub">￥{{ (item.price * item.quantity).toFixed(2) }}</span>
            </div>
          </div>
        </section>

        <!-- 备注 -->
        <section class="card">
          <header class="card-head">
            <h2>订单备注</h2>
            <span class="muted">选填</span>
          </header>
          <el-input
            v-model="checkout.remark"
            type="textarea"
            :rows="3"
            maxlength="120"
            show-word-limit
            placeholder="如对配送时间、发票等有特殊要求，可在此说明"
          />
        </section>
      </div>

      <!-- 右侧金额汇总 -->
      <aside class="summary-col">
        <div class="summary">
          <h2>订单结算</h2>

          <dl class="summary-list">
            <div class="summary-row">
              <dt>商品总额</dt>
              <dd>￥{{ checkout.totalAmount.toFixed(2) }}</dd>
            </div>
            <div class="summary-row">
              <dt>运费</dt>
              <dd class="free">包邮</dd>
            </div>
            <button
              type="button"
              class="summary-row coupon-row"
              :class="{ 'has-coupon': !!selectedCoupon }"
              @click="couponSheet = true"
            >
              <dt>优惠券</dt>
              <dd v-if="selectedCoupon && discount > 0">
                <span class="coupon-am">−￥{{ discount.toFixed(2) }}</span>
                <span class="coupon-tip">可更换 ›</span>
              </dd>
              <dd v-else-if="selectedCoupon" class="coupon-choose">
                未达使用门槛 ›
              </dd>
              <dd v-else-if="coupons.length" class="coupon-choose">
                {{ coupons.length }} 张可用 ›
              </dd>
              <dd v-else class="coupon-choose">无可用</dd>
            </button>
            <!-- 券只能核销在一笔订单上；跨商家会拆成多笔，只抵扣第一笔 ——
                 不说清楚，用户会以为「选了券却没减够」是系统吞了钱 -->
            <p v-if="selectedCoupon && discount > 0 && checkoutGroups.length > 1" class="coupon-note">
              优惠券仅抵扣第一笔订单（本单共 {{ checkoutGroups.length }} 笔）
            </p>
            <div v-if="discount > 0" class="summary-row">
              <dt>优惠抵扣</dt>
              <dd class="coupon-am">-￥{{ discount.toFixed(2) }}</dd>
            </div>
            <div class="summary-row total">
              <dt>应付总额</dt>
              <dd class="amount">￥{{ payable.toFixed(2) }}</dd>
            </div>
          </dl>

          <div class="summary-addr">
            <span class="label">寄送至</span>
            <span v-if="selectedAddress" class="value">
              {{ selectedAddress.province }}{{ selectedAddress.city
              }}{{ selectedAddress.district }}{{ selectedAddress.detail }}
              <em>{{ selectedAddress.name }} {{ selectedAddress.phone }}</em>
            </span>
            <span v-else class="value warn">尚未选择收货地址</span>
          </div>

          <button class="submit-btn" :disabled="submitting || !selectedAddressId" @click="submitOrder">
            {{ submitting ? '正在支付...' : '支付订单' }}
          </button>
          <p class="summary-tip">
            点击支付订单生成订单并进入收银台完成付款
          </p>
        </div>
      </aside>
    </div>

    <!-- 新增地址 -->
    <el-dialog v-model="addrDialogVisible" title="新增收货地址" width="640px" destroy-on-close>
      <el-form ref="addrFormRef" :model="addrForm" :rules="addrRules" label-width="82px">
        <el-form-item label="收货人" prop="name">
          <el-input v-model="addrForm.name" maxlength="50" />
        </el-form-item>
        <el-form-item label="联系电话" prop="phone">
          <el-input v-model="addrForm.phone" maxlength="20" />
        </el-form-item>
        <el-form-item label="省份" prop="province">
          <el-input v-model="addrForm.province" maxlength="50" />
        </el-form-item>
        <el-form-item label="城市" prop="city">
          <el-input v-model="addrForm.city" maxlength="50" />
        </el-form-item>
        <el-form-item label="区/县" prop="district">
          <el-input v-model="addrForm.district" maxlength="50" />
        </el-form-item>
        <el-form-item label="详细地址" prop="detail">
          <el-input v-model="addrForm.detail" type="textarea" maxlength="255" show-word-limit />
        </el-form-item>

        <!-- 高德地图选点：选中即回填省/市/区/详细地址（未配 Key 时优雅降级为手填引导） -->
        <el-form-item label="地图定位">
          <AddressMapField @pick="onMapPick" />
        </el-form-item>

        <el-form-item label="设为默认">
          <el-switch v-model="addrForm.isDefault" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="addrDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="addrSubmitting" @click="saveAddress">保存并使用</el-button>
      </template>
    </el-dialog>

    <!-- 选择优惠券 -->
    <el-dialog v-model="couponSheet" title="选择优惠券" width="520px" destroy-on-close>
      <div v-if="!coupons.length" class="coupon-empty">暂无可用优惠券</div>
      <div class="coupon-list">
        <button
          v-for="c in coupons"
          :key="c.id"
          type="button"
          class="coupon-item"
          :class="[
            { active: selectedCouponId === c.id },
            { off: !couponUsable(c) },
          ]"
          @click="pickCoupon(c)"
        >
          <span class="c-left">
            <template v-if="c.type !== 'percent'">¥</template>
            <b>{{ couponView(c).value }}</b>
            <template v-if="c.type === 'percent'">折</template>
          </span>
          <span class="c-body">
            <span class="c-head">
              <em class="c-name">{{ c.title }}</em>
              <em class="c-badge">{{ couponView(c).badge }}</em>
            </span>
            <span class="c-meta">{{ couponView(c).threshold }} · {{ couponView(c).scope }}</span>
            <span class="c-meta">{{ couponView(c).valid }}</span>
          </span>
          <span v-if="selectedCouponId === c.id" class="c-check">✓</span>
          <span v-else-if="!couponUsable(c)" class="c-off">门槛不足</span>
        </button>
      </div>
      <template #footer>
        <el-button @click="couponSheet = false">取消</el-button>
        <el-button v-if="selectedCoupon" @click="pickCoupon(null)">不使用优惠券</el-button>
        <el-button type="primary" @click="couponSheet = false">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.checkout-page {
  max-width: 1240px;
  margin: 0 auto;
  padding: 24px 16px 64px;
}

/* ========== 步骤条 ========== */
.steps {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 20px;
  padding: 16px 20px;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.step {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--text-3);
}

.step .dot {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--border);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
}

.step.done .dot {
  background: var(--success);
}

.step.active {
  color: var(--brand);
  font-weight: 600;
}

.step.active .dot {
  background: var(--brand);
}

.steps .line {
  flex: 1;
  height: 2px;
  background: var(--border);
  border-radius: 2px;
}

/* ========== 布局 ========== */
.checkout-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 20px;
  align-items: start;
}

.main-col {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.card {
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 18px 20px;
}

.card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid #f2f3f5;
}

.card-head h2 {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-1);
}

.muted {
  font-size: 13px;
  color: var(--text-3);
}

.link {
  font-size: 13px;
  color: var(--brand);
  font-weight: 500;
}

.link:hover {
  color: var(--brand-hover);
  text-decoration: underline;
}

/* ========== 收货地址 ========== */
.addr-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}

.addr-item {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  text-align: left;
  border: 1.5px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card-strong);
  transition: border-color 0.2s, box-shadow 0.2s, background 0.2s;
}

.addr-item:hover {
  border-color: #b9d4ff;
}

.addr-item.active {
  border-color: var(--brand);
  background: var(--brand-soft);
  box-shadow: 0 2px 10px rgba(0, 102, 255, 0.12);
}

.addr-check {
  position: absolute;
  top: 10px;
  right: 12px;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--brand);
  color: #fff;
  font-size: 11px;
  opacity: 0;
  transition: opacity 0.2s;
}

.addr-item.active .addr-check {
  opacity: 1;
}

.addr-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.addr-top strong {
  font-size: 15px;
  color: var(--text-1);
}

.addr-phone {
  font-size: 13px;
  color: var(--text-2);
}

.addr-badge {
  padding: 1px 7px;
  border-radius: var(--radius-sm);
  background: #fff1f0;
  color: var(--price);
  font-size: 11px;
  font-style: normal;
}

.addr-text {
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-2);
  word-break: break-all;
}

.addr-empty {
  text-align: center;
  padding: 24px 0 8px;
  color: var(--text-3);
}

.addr-empty p {
  margin-bottom: 14px;
  font-size: 14px;
}

.addr-manage {
  margin-top: 12px;
  font-size: 13px;
  color: var(--text-3);
}

/* ========== 服务保障 ========== */
.service-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.service-list li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: var(--bg-card-strong);
}

.service-ico {
  flex: none;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: var(--radius-pill);
  background: linear-gradient(135deg, #2fd7bb, #12b3a4);
  color: #fff;
  font-size: 18px;
}
.service-ico .el-icon {
  display: grid;
  place-items: center;
}

.service-txt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.service-txt strong {
  font-size: 13px;
  color: var(--text-1);
}

.service-txt em {
  font-style: normal;
  font-size: 12px;
  color: var(--text-3);
}

/* ========== 商品清单 ========== */
.goods-table {
  display: flex;
  flex-direction: column;
}

.goods-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 100px 132px 110px;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
  border-bottom: 1px solid #f7f8fa;
}

.goods-row:last-child {
  border-bottom: none;
}

.goods-row.head {
  padding: 0 0 10px;
  border-bottom: 1px solid #f2f3f5;
  font-size: 13px;
  color: var(--text-3);
}

.goods-row.head .col-price,
.goods-row.head .col-sub {
  text-align: right;
}

.goods-row.head .col-qty {
  text-align: center;
}

.col-goods {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.goods-img {
  flex-shrink: 0;
  width: 64px;
  height: 64px;
  border: 1px solid #f0f0f0;
  border-radius: var(--radius);
  background: #f7f8fa;
  display: grid;
  place-items: center;
  overflow: hidden;
}

.goods-img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.img-fallback {
  font-size: 20px;
  color: #c9cdd4;
}

.goods-meta {
  min-width: 0;
}

.goods-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.goods-no {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-3);
}

.goods-spec {
  margin-top: 4px;
  font-size: 12px;
  color: var(--brand);
}

.goods-stock {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-3);
}

/* 紧张 / 售罄才上色加粗，充足时保持灰色不抢戏 */
.goods-stock.is-low {
  color: var(--warning);
  font-weight: 600;
}

.goods-stock.is-out {
  color: var(--price);
  font-weight: 600;
}

.col-price,
.col-sub {
  text-align: right;
  font-size: 14px;
  color: var(--text-2);
}

.col-sub {
  font-weight: 700;
  color: var(--price);
}

.col-qty {
  display: flex;
  justify-content: center;
}

.qty-control {
  display: flex;
  align-items: center;
  border: 1.5px solid var(--border);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.qty-btn {
  width: 28px;
  height: 28px;
  background: #fafafa;
  color: var(--text-2);
  font-size: 15px;
  transition: background 0.15s, color 0.15s;
}

.qty-btn:hover:not(:disabled) {
  background: #e8f1ff;
  color: var(--brand);
}

.qty-btn:disabled {
  color: #d9d9d9;
  cursor: not-allowed;
}

.qty-val {
  min-width: 38px;
  height: 28px;
  line-height: 28px;
  text-align: center;
  font-size: 13px;
  font-weight: 600;
  border-left: 1.5px solid var(--border);
  border-right: 1.5px solid var(--border);
}

/* ========== 金额汇总 ========== */
.summary-col {
  position: sticky;
  top: 88px;
}

.summary {
  padding: 18px 20px 20px;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.summary h2 {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-1);
  padding-bottom: 12px;
  border-bottom: 1px solid #f2f3f5;
}

.summary-list {
  margin: 0;
  padding: 12px 0;
}

.summary-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 0;
  font-size: 14px;
}

.summary-row dt {
  color: var(--text-2);
}

.summary-row dd {
  margin: 0;
  color: var(--text-1);
}

.summary-row dd.free {
  color: var(--success);
}

/* 优惠券那一行本身就是按钮：重置 button 默认样式再复用 summary-row 布局 */
.coupon-row {
  width: 100%;
  border: none;
  background: none;
  font: inherit;
  cursor: pointer;
  border-radius: var(--radius-sm);
  padding: 7px 8px;
  margin: 2px -8px;
  transition: background 0.2s;
}

.coupon-row:hover {
  background: var(--bg-card-strong);
}

.coupon-row .coupon-choose {
  color: var(--brand);
  font-weight: 600;
}

.coupon-row .coupon-am {
  color: var(--price);
  font-weight: 700;
}

.coupon-row .coupon-tip {
  margin-left: 6px;
  font-size: 12px;
  color: var(--text-3);
}

/* 「券只抵扣第一笔」的说明：紧贴优惠券行，用弱化文案，不抢应付金额的视觉重心 */
.coupon-note {
  margin: -2px 0 8px;
  padding-left: 2px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-3);
}

.summary-row .coupon-am {
  color: var(--price);
  font-weight: 700;
}

.summary-row.total {
  padding-top: 12px;
  border-top: 1px dashed var(--border);
}

.summary-row.total dt {
  color: var(--text-1);
  font-weight: 600;
}

.summary-row.total .amount {
  font-size: 22px;
  font-weight: 800;
  color: var(--price);
}

.summary-addr {
  padding: 12px 0;
  border-top: 1px solid #f2f3f5;
  font-size: 12px;
  line-height: 1.6;
}

.summary-addr .label {
  display: block;
  color: var(--text-3);
  margin-bottom: 4px;
}

.summary-addr .value {
  color: var(--text-2);
  word-break: break-all;
}

.summary-addr .value em {
  display: block;
  margin-top: 2px;
  font-style: normal;
  color: var(--text-3);
}

.summary-addr .value.warn {
  color: var(--warning);
}

.submit-btn {
  width: 100%;
  margin-top: 14px;
  padding: 13px 0;
  border: none;
  border-radius: var(--radius-pill);
  background: linear-gradient(135deg, #4090ff, #1677ff);
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  box-shadow: 0 4px 14px rgba(22, 119, 255, 0.3);
  transition: opacity 0.2s, transform 0.2s;
}

.submit-btn:hover:not(:disabled) {
  opacity: 0.92;
  transform: translateY(-1px);
}

.submit-btn:disabled {
  background: #d9d9d9;
  box-shadow: none;
  cursor: not-allowed;
}

.summary-tip {
  margin-top: 10px;
  font-size: 12px;
  color: var(--text-3);
  text-align: center;
}

/* ========== 空状态 ========== */
.state-box {
  text-align: center;
  padding: 80px 0;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  color: var(--text-3);
}

.state-icon {
  font-size: 52px;
  margin-bottom: 12px;
}

.state-box p {
  font-size: 15px;
  margin-bottom: 20px;
}

.state-actions {
  display: flex;
  justify-content: center;
  gap: 12px;
}

/* ========== 按钮 ========== */
.btn {
  padding: 9px 24px;
  border-radius: var(--radius-pill);
  font-size: 14px;
  font-weight: 500;
  border: 1.5px solid var(--border-strong);
  background: var(--bg-card-strong);
  color: var(--text-2);
  transition: all 0.2s;
}

.btn:hover {
  border-color: var(--brand);
  color: var(--brand);
}

.btn.primary {
  border: none;
  background: linear-gradient(135deg, #1677ff, #4096ff);
  color: #fff;
  box-shadow: 0 2px 8px rgba(22, 119, 255, 0.25);
}

.btn.primary:hover {
  opacity: 0.9;
  color: #fff;
}

/* ========== 响应式 ========== */
@media (max-width: 1024px) {
  .checkout-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .summary-col {
    position: static;
  }
}

@media (max-width: 700px) {
  .steps .txt {
    display: none;
  }

  .goods-row {
    grid-template-columns: minmax(0, 1fr) 90px;
    row-gap: 8px;
  }

  .goods-row.head {
    display: none;
  }

  .goods-row .col-qty,
  .goods-row .col-sub {
    grid-column: 2;
    justify-content: flex-end;
    text-align: right;
  }

  .goods-row .col-price {
    display: none;
  }
}
</style>

<!-- 优惠券弹窗内容会被 el-dialog 传送到 body，scoped 样式匹配不到，故用非 scoped 块 -->
<style>
.coupon-empty {
  padding: 40px 0;
  text-align: center;
  color: var(--text-3);
  font-size: 14px;
}

.coupon-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.coupon-item {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  padding: 14px 16px;
  border: 1.5px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card-strong);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s, opacity 0.2s;
}

.coupon-item:hover {
  border-color: #b9d4ff;
}

.coupon-item.active {
  border-color: var(--brand);
  background: var(--brand-soft);
}

.coupon-item.off {
  opacity: 0.5;
  cursor: not-allowed;
}

.coupon-item .c-left {
  flex: none;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 2px;
  width: 120px;
  padding: 14px 6px;
  border-radius: var(--radius);
  background: linear-gradient(135deg, #7b6cf6, #5b6ff5);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
}

.coupon-item.off .c-left {
  background: linear-gradient(135deg, #b9c1d0, #9aa3b5);
}

.coupon-item .c-left b {
  font-size: 30px;
  line-height: 1;
}

.coupon-item .c-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.coupon-item .c-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.coupon-item .c-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-style: normal;
  font-size: 14px;
  font-weight: 700;
  color: var(--text-1);
}

.coupon-item .c-badge {
  padding: 1px 7px;
  border-radius: var(--radius-sm);
  background: linear-gradient(135deg, #ffc247, #ff8a1f);
  color: #fff;
  font-style: normal;
  font-size: 11px;
  font-weight: 600;
}

.coupon-item .c-meta {
  font-size: 12px;
  color: var(--text-3);
}

.coupon-item .c-check {
  flex: none;
  font-size: 18px;
  font-weight: 700;
  color: var(--brand);
}

.coupon-item .c-off {
  flex: none;
  font-size: 12px;
  color: var(--text-3);
}
</style>
