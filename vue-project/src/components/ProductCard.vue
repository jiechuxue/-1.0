<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import iconImg from '@/assets/images/icon.jpg'
import { toggleFavorite } from '@/api/favorite'
import { isLoggedIn, loginTarget } from '@/utils/auth'
import { useRouter } from 'vue-router'

const props = defineProps({
  item: { type: Object, required: true },
  // 首屏图片立即加载，其余交给浏览器懒加载
  eager: { type: Boolean, default: false },
  // 收藏功能：只有需要展示收藏按钮的列表才传 true。
  // ⚠ 收藏要写库，游客点会直接失败，所以由父组件决定是否显示。
  showFavorite: { type: Boolean, default: false },
})

const emit = defineEmits(['select', 'favorite-change'])

const router = useRouter()

/* 收藏态：true = 已收藏。列表页不预取每张卡的收藏状态（那是 N 个请求），
   所以初始一律 false；点一下就翻转，后端返回的 favorited 才是真的。 */
const favorited = ref(false)
const favBusy = ref(false)

watch(
  () => props.item?.id,
  () => {
    favorited.value = false
  }
)

/**
 * 收藏 / 取消收藏。
 *
 * ⚠ 卡片整体是一个 <button>，**里面不能再放 <button>**（HTML 非法，
 *   点击事件也会串）。所以角标用 <span role="button"> 实现，
 *   并用 @click.stop 阻止冒泡到卡片的跳转事件。
 */
const onToggleFavorite = async (event) => {
  event.stopPropagation()
  event.preventDefault()

  if (!isLoggedIn()) {
    ElMessage.warning('请先登录后再收藏')
    router.push(loginTarget(router.currentRoute.value.fullPath))
    return
  }
  if (favBusy.value) return

  const item = props.item
  favBusy.value = true
  try {
    const res = await toggleFavorite({
      productId: item.id,
      merchantId: item.merchantId,
      productName: item.name,
      // 后端收藏表要存商品编号：商品主键是 id，业务编号是 productId 字段
      productNo: item.productId || String(item.id),
      price: Number(item.price) || 0,
      image: item.image || undefined,
    })
    favorited.value = !!res?.data?.favorited
    ElMessage.success(res?.message || (favorited.value ? '已收藏' : '已取消收藏'))
    emit('favorite-change', { id: item.id, favorited: favorited.value })
  } catch {
    // 业务错误由请求拦截器统一提示
  } finally {
    favBusy.value = false
  }
}

const image = computed(() => props.item.image || iconImg)

const priceText = computed(() => {
  const value = Number(props.item.price)
  return Number.isFinite(value) ? value.toFixed(2) : '--'
})

/* 划线价（原价）：仅当原价 > 售价时展示删除线。priceText 已是两位小数串，这里直接数字比较 */
const origPrice = computed(() => {
  const orig = Number(props.item.originalPrice)
  const cur = Number(props.item.price)
  return orig > 0 && cur > 0 && orig > cur ? orig : 0
})
const showOrigPrice = computed(() =>
  origPrice.value ? origPrice.value.toFixed(2) : ''
)

/* 库存：列表接口每条都带 stock，但**商品列表不展示库存数量**（2026-09-22 用户要求）。
   数量只在三个「买不买得成」的决策点出现：商品详情页、购物车、确认订单页。
   列表卡片是一屏十几张的扫视场景，每张都挂一行数字只是噪音。 */

/* 这里只保留「缺货」判定，作为兜底。
   ⚠ 当前调用方 ProductGrid 走不到这个分支 —— 列表已过滤掉缺货商品
   （stores/search.js 的 filteredList）。保留是有意的：它是一条
   「拿到缺货数据也不能伪装成有货」的兜底，卡片以后若被复用到别处
   （相关推荐 / 收藏夹）直接就是对的，不用重新想一遍。

   ⚠ stock 取不到（缺字段 / null / NaN）时返回 null，视为「有货」。
   绝不能当成 0：一次字段缺失就会把在售商品全标成售罄。 */
const stock = computed(() => {
  const value = Number(props.item?.stock)
  return Number.isFinite(value) ? value : null
})

const outOfStock = computed(() => stock.value !== null && stock.value <= 0)

/* 缺货商品的图片上会盖一层「缺货」角标，读屏用户看不到它，所以写进 aria-label */
const ariaLabel = computed(() => {
  const name = props.item.name || '未命名商品'
  return outOfStock.value ? `查看商品：${name}（缺货）` : `查看商品：${name}`
})
</script>

<template>
  <button
    type="button"
    class="product-card"
    :class="{ 'is-out': outOfStock }"
    :aria-label="ariaLabel"
    @click="$emit('select', item)"
  >
    <span class="thumb">
      <img
        :src="image"
        :alt="item.name || '商品图片'"
        :loading="eager ? 'eager' : 'lazy'"
        decoding="async"
      />
      <!-- 缺货角标：图上压一层最直白，扫视时一眼就能看出「不可买」 -->
      <span v-if="outOfStock" class="sold-out">缺货</span>

      <!-- 收藏角标：用 span + role=button（卡片本身就是 button，不能再嵌 button） -->
      <span
        v-if="showFavorite"
        class="fav-btn"
        :class="{ 'is-on': favorited }"
        role="button"
        :tabindex="0"
        :aria-label="favorited ? `取消收藏 ${item.name || '商品'}` : `收藏 ${item.name || '商品'}`"
        @click="onToggleFavorite"
        @keydown.enter.prevent="onToggleFavorite"
        @keydown.space.prevent="onToggleFavorite"
      >
        {{ favorited ? '★' : '☆' }}
      </span>
    </span>
    <span class="name" :title="item.name">{{ item.name || '未命名商品' }}</span>
    <span class="price">
      <span class="symbol">￥</span>{{ priceText }}
      <!-- 划线价：仅当原价 > 售价时展示删除线（营造优惠感，平台规则已由后端校验） -->
      <span v-if="origPrice" class="price-orig"><del>￥{{ showOrigPrice }}</del></span>
    </span>
  </button>
</template>

<style scoped>
.product-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  width: 100%;
  min-width: 0;
  text-align: left;
  background: var(--bg-card);
  border: 1px solid transparent;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  overflow: hidden;
  cursor: pointer;
  transition: transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease;
}

.product-card:hover {
  transform: translateY(-4px);
  box-shadow: var(--shadow-hover);
  border-color: rgba(37, 99, 235, 0.14);
}

.product-card:focus-visible {
  outline: 3px solid rgba(37, 99, 235, 0.22);
  outline-offset: 3px;
}

.thumb {
  position: relative;
  display: block;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: linear-gradient(135deg, #f7f9fc, #eef2f7);
}

html.dark .thumb {
  background: linear-gradient(135deg, #1f2937, #0f172a);
}

.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.4s ease;
}

.product-card:hover .thumb img {
  transform: scale(1.06);
}

/* 缺货：图片去饱和压暗，让「不可买」在没有阅读文字前就能看出来 */
.product-card.is-out .thumb img {
  filter: grayscale(0.9);
  opacity: 0.55;
}

/* 收藏角标：右上角压一层，hover 才显形（已收藏则常亮） */
.fav-btn {
  position: absolute;
  right: 8px;
  top: 8px;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.92);
  color: #94a3b8;
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.2s, color 0.2s, transform 0.2s;
  z-index: 2;
}

.product-card:hover .fav-btn,
.fav-btn:focus-visible,
.fav-btn.is-on {
  opacity: 1;
}

.fav-btn.is-on {
  color: #f59e0b;
}

.fav-btn:hover {
  transform: scale(1.12);
}

.sold-out {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  padding: 5px 16px;
  border-radius: var(--radius-pill);
  background: rgba(17, 24, 39, 0.72);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.5px;
  pointer-events: none;
}

.name {
  padding: 14px 14px 4px;
  font-size: 14px;
  font-weight: 500;
  color: var(--text-1);
  line-height: 1.4;
  /* 固定两行，避免长短标题把卡片高度撑得参差不齐 */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 53px;
  max-height: 53px;
}

.price {
  /* 价格吸到卡片底部：margin-top:auto 吃掉名字下方的剩余空间 */
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 4px 14px 0;
  margin-top: auto;
  font-size: 19px;
  font-weight: 700;
  color: var(--price);
}

/* 划线价（原价）：灰色小号删除线，弱于当前售价 */
.price-orig {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-3);
}
.price-orig del {
  text-decoration-line: line-through;
  text-decoration-color: var(--text-3);
}

/* 价格现在恒为卡片最后一行（库存行已去掉），靠这条兜住底部留白 */
.price:last-child {
  padding-bottom: 15px;
}

.price .symbol {
  font-size: 13px;
  font-weight: 600;
  margin-right: 1px;
}
</style>
