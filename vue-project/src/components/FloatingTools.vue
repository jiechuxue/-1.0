<script setup>
/**
 * 右下角悬浮工具组：举报（仅商品详情页，上）+ 客服（中）+ 一键至顶（下），整体常驻。
 * 客服点一下直达消息中心（/messages，与各商家的全部会话）——
 * 头部导航栏不再放客服入口，这件事只由这颗常驻按钮承担，见 CustomerService.vue。
 * 举报只在商品详情页（/Detail?id=...）出现，见 ProductReportButton.vue。
 *
 * 为什么挂在 App.vue 而不是 MainLayout：`/car`、`/order`、`/checkout`、`/set/*`
 * 全是顶层路由、各自渲染自己的页面，那套头部不参与渲染；只有挂根组件才全站一致。
 *
 * 为什么统一放在一个容器里，而不是让两个组件各自 position: fixed：
 * 两个 fixed 元素各算各的坐标，加一个就得手动挪另一个的 bottom（44 + 间距），
 * 改个尺寸就要回头改三处。交给 flex 排一次，以后插第三个按钮也只需加一行。
 */
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import BackToTop from '@/components/BackToTop.vue'
import CustomerService from '@/components/CustomerService.vue'
import ProductReportButton from '@/components/ProductReportButton.vue'

const route = useRoute()
// 举报只在商品详情页出现：那才是谈「这个商品违规要不要投诉」的语境
const isGoodsDetail = computed(() => route.path === '/Detail')

/** 让位时与购物车底栏之间留的空隙 */
const FOOTER_GAP = 8

const rootStyle = document.documentElement.style
/** 上一次量到的底栏高度，用来跳过无变化的写入 */
let footerHeight = -1
let rafId = 0

/**
 * 购物车页有一条 fixed 的底部结算栏（`.cart-footer`，横跨整行、最右侧就是「去结算」）。
 * 工具组固定在同一个右下角，不让位就会直接压在结算按钮上。
 *
 * 高度是**量出来的**而不是写死的：那条栏在窄屏会换行变高，写死迟早对不上。
 * 只有真的变了才写 CSS 变量 —— 否则每帧都写样式，白白触发一次样式重算。
 *
 * 变量名沿用 `--backtop-lift`（该名字先于一键至顶的常驻化存在），现在含义是整个
 * 工具组的让位量；CSS 里由 .floating-tools 消费。
 */
const syncFooterLift = () => {
  const footer = document.querySelector('.cart-footer')
  const height = footer ? Math.round(footer.getBoundingClientRect().height) : 0
  if (height === footerHeight) return
  footerHeight = height
  rootStyle.setProperty('--backtop-lift', height ? `${height + FOOTER_GAP}px` : '0px')
}

let observer = null

const scheduleSync = () => {
  if (rafId) return
  rafId = requestAnimationFrame(() => {
    rafId = 0
    syncFooterLift()
  })
}

onMounted(() => {
  syncFooterLift()
  // passive：只读不写，滚动不必等我们
  window.addEventListener('scroll', scheduleSync, { passive: true })
  window.addEventListener('resize', scheduleSync, { passive: true })

  /*
   * 只有 scroll/resize 这一条路会漏：那条结算栏是**购物车数据到位后才渲染**的，
   * 而用户打开购物车页往往一眼看完就点「去结算」，根本不滚动 —— 于是量到的永远是
   * 「没有底栏」，按钮就一直压在结算按钮上（实测漏了 1738px² 的重叠）。
   * 所以再挂一个 DOM 观察者，底栏一插进来就立刻重算。
   *
   * 只监听 childList（不看 attributes / characterData），并且回调里同样用 rAF 折叠、
   * syncFooterLift 还自带「高度没变就直接返回」的保护，所以列表渲染带来的密集回调
   * 不会变成密集的布局计算。
   */
  observer = new MutationObserver(scheduleSync)
  observer.observe(document.body, { childList: true, subtree: true })
})

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId)
  observer?.disconnect()
  window.removeEventListener('scroll', scheduleSync)
  window.removeEventListener('resize', scheduleSync)
})
</script>

<template>
  <div class="floating-tools">
    <!-- 举报（仅商品详情页）→ 客服 → 一键至顶，flex 竖向排 -->
    <ProductReportButton v-if="isGoodsDetail" />
    <CustomerService />
    <BackToTop />
  </div>
</template>

<style scoped>
.floating-tools {
  position: fixed;
  right: 32px;
  /* 底部再叠一个由 JS 量出来的「底栏让位量」，默认 0（见 syncFooterLift） */
  bottom: calc(32px + var(--backtop-lift, 0px));
  /* 高于购物车底部结算栏（100 / --z-header 100），低于 Element Plus 弹层（2000+）——
     弹窗打开时工具组会被压在下面，符合「弹窗优先」的直觉 */
  z-index: 120;

  display: flex;
  flex-direction: column;
  /* 面板比按钮宽，右对齐后从按钮左缘向左展开，视觉上才是「从这颗按钮长出来的」 */
  align-items: flex-end;
  gap: 12px;
}

/*
 * 两颗按钮共用的外观：圆形、白底、描边、居中格。
 * 写在这里而不是各自组件里，是为了避免同一套 14 行样式复制两份后慢慢长歪；
 * 用 :deep 是因为 button 在子组件的 scoped 作用域里。
 */
.floating-tools :deep(.tool-btn) {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--bg-card-strong);
  color: var(--text-2);
  box-shadow: var(--shadow-card);
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.2s ease, border-color 0.2s ease,
    color 0.2s ease;
}

.floating-tools :deep(.tool-btn:hover) {
  color: var(--brand);
  border-color: var(--brand);
  box-shadow: var(--shadow-hover);
  /* 悬停轻微上浮。按钮是独立圆形（不像搜索按钮那样有渐变底），浮起来不会露出接缝 */
  transform: translateY(-2px);
}

.floating-tools :deep(.tool-btn:active) {
  /* 按下时压回去，给一个「按到了」的即时反馈 */
  transform: translateY(0) scale(0.95);
}

/* 焦点环画在按钮外圈：默认 outline 已被全局 reset 清掉 */
.floating-tools :deep(.tool-btn:focus-visible) {
  outline: 2px solid var(--brand);
  outline-offset: 3px;
}

@media (max-width: 640px) {
  .floating-tools {
    right: 16px;
    bottom: calc(16px + var(--backtop-lift, 0px));
  }
}
</style>
