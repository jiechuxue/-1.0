<script setup>
/**
 * 一键至顶 —— 悬浮工具组里最下面那颗（客服按钮在它上方）。
 *
 * 「常驻」是这个组件的既定前提：按钮进页面就在右下角待着，不再等滚动超过某个阈值才出现。
 * 所以这里没有 visible / 隐藏态相关的逻辑 —— 一个「时隐时现的按钮」用户永远记不住它在哪，
 * 而常驻的位置会变成肌肉记忆。定位与购物车底栏让位都由 FloatingTools 统一负责。
 *
 * 外圈那条环是滚动进度：单看一个向上的箭头，用户不知道「上面还有多少」；
 * 进度环顺手把「你在这页的哪个位置」也交代了，成本只是两个 circle。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Top } from '@element-plus/icons-vue'

/** 进度环半径与周长（viewBox 44×44 内的圆，直径 40） */
const RING_R = 20
const RING = 2 * Math.PI * RING_R

/** 0~1，本页滚动进度，用来画外圈 */
const progress = ref(0)

let rafId = 0

const readScroll = () => {
  const max = document.documentElement.scrollHeight - window.innerHeight
  // max <= 0 说明这一页根本不需要滚动，进度按 0 处理（环是空的，按钮仍在）
  progress.value = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
}

/**
 * 读 scrollHeight 会触发布局计算，滚动事件一秒能派发上百次，
 * 所以用 rAF 折叠成「一帧最多算一次」。
 */
const onScroll = () => {
  if (rafId) return
  rafId = requestAnimationFrame(() => {
    rafId = 0
    readScroll()
  })
}

onMounted(() => {
  readScroll()
  // passive：这两个监听只读不写，明确告诉浏览器不要等我们，滚动不卡
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll, { passive: true })
})

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId)
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onScroll)
})

const backToTop = () => {
  // 系统开了「减少动效」就别做平滑滚动 —— 全局 CSS 只能砍 CSS transition，
  // scrollTo 的平滑是浏览器行为，得在这里自己判断
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
}

const dashOffset = computed(() => RING * (1 - progress.value))
</script>

<template>
  <button
    type="button"
    class="tool-btn back-to-top"
    aria-label="回到顶部"
    title="回到顶部"
    @click="backToTop"
  >
    <svg class="ring" viewBox="0 0 44 44" aria-hidden="true" focusable="false">
      <!-- 起点转到 12 点方向，进度才是从正上方开始长 -->
      <circle class="ring-track" cx="22" cy="22" :r="RING_R" />
      <circle
        class="ring-value"
        cx="22"
        cy="22"
        :r="RING_R"
        transform="rotate(-90 22 22)"
        :stroke-dasharray="RING"
        :stroke-dashoffset="dashOffset"
      />
    </svg>
    <el-icon :size="18" class="arrow"><Top /></el-icon>
  </button>
</template>

<style scoped>
/* 注意：width/height/圆形外观/悬停反馈等「工具按钮」的公共部分
   写在 FloatingTools.vue 的 .tool-btn 里（两个按钮共用一份），
   这里只放进度环与箭头这些只有至顶按钮才有的东西 */

/* 环与箭头叠在同一格：不用 absolute，省得再去算括号盒（按钮有 1px 边框，
   absolute 的 inset 参照的是 padding box，尺寸会差 2px 对不齐） */
.ring,
.arrow {
  grid-area: 1 / 1;
}

.ring {
  width: 42px;
  height: 42px;
  /* 环本身不接收点击，否则会在按钮内部制造一个「点了没反应」的区域 */
  pointer-events: none;
}

.ring-track,
.ring-value {
  fill: none;
  stroke-width: 2;
}

.ring-track {
  stroke: var(--border);
}

.ring-value {
  stroke: var(--brand);
  stroke-linecap: round;
  /* 进度回退时也要顺滑，别一跳一跳的 */
  transition: stroke-dashoffset 0.15s linear;
}

.arrow {
  /* 箭头上移 1px：视觉重心比几何中心略高，对齐上去才显得居中 */
  transform: translateY(-1px);
}
</style>
