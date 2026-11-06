<script setup>
/**
 * 顶栏「显示设置」弹层内容
 * ---------------------------------------------------------------------------
 * 从首页底部那块面板挪过来的（原来要滚到页面最下面才能改字号，入口太深）。
 * 现在挂在顶栏头像左边的齿轮按钮上，点开就能改：字体大小 + 菜单栏布局。
 * 两项都只写 localStorage，纯前端偏好，不落库、不影响其他设备。
 *
 * 视觉上按「小设置面板」来做：顶部一条带品牌渐变的题头（含重置入口），
 * 下面两节各带竖条小标题与当前值胶囊，底部一条存储说明。
 */
import { computed } from 'vue'
import { Setting, CircleCheck, Warning, RefreshLeft, Shop, ArrowRight } from '@element-plus/icons-vue'
import {
  FONT_SIZE_OPTIONS,
  fontSizeLevel,
  applyFontSize,
  DEFAULT_FONT_LEVEL
} from '@/utils/fontSize'
import { MENU_LAYOUT_OPTIONS, menuLayout, applyMenuLayout, DEFAULT_MENU_LAYOUT } from '@/utils/menuLayout'

// 店铺信息只对店主开放，入口放在设置面板里，由父组件负责关闭弹层并跳转
const props = defineProps({
  isOwner: { type: Boolean, default: false }
})
const emit = defineEmits(['open-shop-info'])

// 预览用固定示例文案：不跟真实数据走，免得数字滚动动画让预览内容跳来跳去
const previewRows = [
  { k: '在售商品', v: '128 件' },
  { k: '累计销售额', v: '¥121,120.00' }
]

const currentFontLabel = computed(
  () => FONT_SIZE_OPTIONS.find((o) => o.value === fontSizeLevel.value)?.label ?? '标准'
)

const currentLayoutLabel = computed(
  () => MENU_LAYOUT_OPTIONS.find((o) => o.value === menuLayout.value)?.label ?? '侧边菜单'
)

// 已经是默认值就没什么可重置的，按钮置灰
const isDefault = computed(
  () => fontSizeLevel.value === DEFAULT_FONT_LEVEL && menuLayout.value === DEFAULT_MENU_LAYOUT
)

const resetAll = () => {
  applyFontSize(DEFAULT_FONT_LEVEL)
  applyMenuLayout(DEFAULT_MENU_LAYOUT)
}
</script>

<template>
  <div class="ds">
    <header class="ds-header">
      <span class="ds-badge">
        <el-icon><Setting /></el-icon>
      </span>
      <span class="ds-header-text">
        <span class="ds-header-title">设置</span>
        <span class="ds-header-sub">外观与店铺资料</span>
      </span>
      <button
        class="ds-reset"
        type="button"
        :disabled="isDefault"
        :title="isDefault ? '当前已是默认设置' : '恢复标准字号 + 侧边菜单'"
        @click="resetAll"
      >
        <el-icon><RefreshLeft /></el-icon>
        <span>重置</span>
      </button>
    </header>

    <div class="ds-body">
      <section class="ds-section">
        <div class="ds-head">
          <span class="ds-title"><i class="ds-bar"></i>字体大小</span>
          <span class="ds-current">{{ currentFontLabel }}</span>
        </div>

        <div class="ds-seg" role="group" aria-label="界面字体大小">
          <button
            v-for="opt in FONT_SIZE_OPTIONS"
            :key="opt.value"
            type="button"
            class="ds-seg-btn"
            :class="{ active: fontSizeLevel === opt.value }"
            :title="opt.hint"
            :aria-pressed="fontSizeLevel === opt.value"
            @click="applyFontSize(opt.value)"
          >
            <!-- 每个选项用各自级别的字号渲染，选之前就能看出差别 -->
            <span class="ds-seg-label" :style="{ fontSize: (13.5 * opt.scale).toFixed(1) + 'px' }">
              {{ opt.label }}
            </span>
          </button>
        </div>

        <div class="ds-preview">
          <span class="ds-preview-caption">预览</span>
          <div v-for="row in previewRows" :key="row.k" class="ds-preview-row">
            <span class="ds-preview-k">{{ row.k }}</span>
            <span class="ds-preview-v">{{ row.v }}</span>
          </div>
        </div>
      </section>

      <section class="ds-section">
        <div class="ds-head">
          <span class="ds-title"><i class="ds-bar"></i>菜单栏布局</span>
          <span class="ds-current">{{ currentLayoutLabel }}</span>
        </div>

        <div class="ds-layouts" role="group" aria-label="菜单栏布局方式">
          <button
            v-for="opt in MENU_LAYOUT_OPTIONS"
            :key="opt.value"
            type="button"
            class="ds-layout"
            :class="{ active: menuLayout === opt.value }"
            :aria-pressed="menuLayout === opt.value"
            @click="applyMenuLayout(opt.value)"
          >
            <!-- 缩略图用纯 CSS 画的示意图，比图标更能说明「菜单位置」 -->
            <span class="lt" :class="`lt--${opt.value}`">
              <span class="lt-menu"></span>
              <span class="lt-line"></span>
              <span class="lt-line lt-line--2"></span>
            </span>
            <span class="ds-layout-text">
              <span class="ds-layout-name">{{ opt.label }}</span>
              <span class="ds-layout-desc">{{ opt.desc }}</span>
            </span>
            <span class="ds-layout-check">
              <el-icon><CircleCheck /></el-icon>
            </span>
          </button>
        </div>
      </section>

      <section v-if="props.isOwner" class="ds-section">
        <div class="ds-head">
          <span class="ds-title"><i class="ds-bar"></i>店铺资料</span>
        </div>

        <button class="ds-shop" type="button" @click="emit('open-shop-info')">
          <el-icon class="ds-shop-icon"><Shop /></el-icon>
          <span class="ds-shop-text">
            <span class="ds-shop-name">店铺信息</span>
            <span class="ds-shop-desc">名称、地址、联系方式与经营资料</span>
          </span>
          <el-icon class="ds-shop-arrow"><ArrowRight /></el-icon>
        </button>
      </section>

      <div class="ds-foot">
        <el-icon class="ds-foot-icon"><Warning /></el-icon>
        <p class="ds-foot-text">
          只保存在本机浏览器，换设备或清缓存后回到默认值；移动端固定使用抽屉菜单。
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ds {
  /* 字号跟着全站缩放，弹层里的文字才不会和页面脱节 */
  display: flex;
  flex-direction: column;
  /* 顶栏弹层贴视口上沿，留出上下余量后内部滚动，特大字号下也不会顶出屏幕 */
  max-height: calc(100vh - 108px);
  font-size: calc(13px * var(--fs-scale));
  color: var(--t-1);
}

/* ---------- 题头 ---------- */
.ds-header {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: calc(13px * var(--fs-scale)) 14px;
  background: linear-gradient(135deg, #f6faff 0%, #ecf4ff 100%);
  border-bottom: 1px solid var(--line);
}

.ds-badge {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: calc(30px * var(--fs-scale));
  height: calc(30px * var(--fs-scale));
  color: var(--c-brand);
  font-size: calc(21px * var(--fs-scale));
}

.ds-header-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.ds-header-title {
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 700;
  letter-spacing: 0.2px;
  color: var(--c-ink);
}

.ds-header-sub {
  font-size: calc(11px * var(--fs-scale));
  color: var(--t-3);
  white-space: nowrap;
}

.ds-reset {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
  padding: 4px 9px;
  appearance: none;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--c-brand);
  font: inherit;
  font-size: calc(11.5px * var(--fs-scale));
  font-weight: 600;
  cursor: pointer;
  transition: background-color var(--dur) var(--ease), border-color var(--dur) var(--ease),
    color var(--dur) var(--ease);
}

.ds-reset:hover:not(:disabled) {
  background: #fff;
  border-color: var(--c-brand-200);
}

.ds-reset:disabled {
  color: var(--t-4);
  cursor: default;
}

/* ---------- 内容区 ---------- */
.ds-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 14px;
  scrollbar-width: thin;
  scrollbar-color: #d3dcea transparent;
}

.ds-section + .ds-section {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--line-soft);
}

.ds-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 9px;
}

.ds-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

/* 与首页各面板的标题竖条同一语言 */
.ds-bar {
  width: 3px;
  height: calc(12px * var(--fs-scale));
  border-radius: 2px;
  background: linear-gradient(180deg, #4facfe, #2f80ed);
}

.ds-current {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--c-brand-50);
  color: var(--c-brand);
  font-size: calc(11.5px * var(--fs-scale));
  font-weight: 600;
  white-space: nowrap;
}

/* ---------- 字号分段控件 ---------- */
.ds-seg {
  display: flex;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--bg);
}

.ds-seg-btn {
  flex: 1;
  appearance: none;
  border: none;
  background: transparent;
  color: var(--t-3);
  font: inherit;
  cursor: pointer;
  border-radius: 7px;
  padding: calc(5px * var(--fs-scale)) 4px;
  text-align: center;
  transition: background-color var(--dur) var(--ease), color var(--dur) var(--ease),
    box-shadow var(--dur) var(--ease);
}

.ds-seg-btn:hover {
  background: var(--c-brand-50);
  color: var(--c-brand);
}

.ds-seg-btn.active {
  background: var(--surface);
  color: var(--c-brand);
  box-shadow: var(--sh-xs), 0 0 0 1px var(--c-brand-200);
}

.ds-seg-label {
  display: inline-block;
  line-height: 1.35;
  font-weight: 600;
  white-space: nowrap;
}

/* ---------- 预览 ---------- */
.ds-preview {
  margin-top: 11px;
  padding: calc(9px * var(--fs-scale)) 11px calc(10px * var(--fs-scale));
  border: 1px dashed var(--line);
  border-radius: var(--r-sm);
  background: var(--bg-soft);
}

.ds-preview-caption {
  display: block;
  margin-bottom: calc(6px * var(--fs-scale));
  font-size: calc(11px * var(--fs-scale));
  font-weight: 600;
  letter-spacing: 0.4px;
  color: var(--t-4);
}

.ds-preview-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.ds-preview-row + .ds-preview-row {
  margin-top: calc(5px * var(--fs-scale));
}

.ds-preview-k {
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
}

.ds-preview-v {
  font-size: calc(14px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
  /* 数字跟着字号一起变，预览才有参考价值 */
  white-space: nowrap;
}

/* ---------- 布局卡片 ---------- */
.ds-layouts {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.ds-layout {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  appearance: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  transition: background-color var(--dur) var(--ease), border-color var(--dur) var(--ease),
    box-shadow var(--dur) var(--ease);
}

.ds-layout:hover {
  background: var(--c-brand-50);
  border-color: var(--c-brand-200);
}

.ds-layout.active {
  border-color: var(--c-brand);
  background: linear-gradient(135deg, #f8fbff, #ecf4ff);
  box-shadow: 0 0 0 2px var(--c-brand-ring);
}

.ds-layout-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ds-layout-name {
  font-size: calc(13px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.ds-layout.active .ds-layout-name {
  color: var(--c-brand);
}

.ds-layout-desc {
  font-size: calc(11.5px * var(--fs-scale));
  color: var(--t-3);
}

/* 选中打勾：贴在卡片右端，只在选中项出现 */
.ds-layout-check {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  margin-left: auto;
  color: var(--c-brand);
  font-size: calc(15px * var(--fs-scale));
  opacity: 0;
  transform: scale(0.7);
  transition: opacity var(--dur) var(--ease), transform var(--dur) var(--ease);
}

.ds-layout.active .ds-layout-check {
  opacity: 1;
  transform: scale(1);
}

/* ---------- 布局示意图（纯 CSS） ---------- */
.lt {
  position: relative;
  flex-shrink: 0;
  /* 缩略图内是固定像素的示意图，整体不跟字号缩放，免得内部元素错位 */
  width: 46px;
  height: 34px;
  border-radius: 7px;
  background: linear-gradient(180deg, #ffffff, #f1f6fd);
  border: 1px solid var(--line);
  box-shadow: inset 0 1px 2px rgba(16, 42, 74, 0.05);
  overflow: hidden;
  transition: border-color var(--dur) var(--ease), box-shadow var(--dur) var(--ease);
}

.ds-layout.active .lt {
  border-color: var(--c-brand-200);
  box-shadow: inset 0 1px 2px rgba(37, 99, 235, 0.1), 0 2px 6px rgba(37, 99, 235, 0.14);
}

.lt-menu {
  position: absolute;
  background: linear-gradient(135deg, #4facfe, #2f80ed);
}

.lt-line {
  position: absolute;
  border-radius: 2px;
  background: #dbe4f0;
  transition: background-color var(--dur) var(--ease);
}

.ds-layout.active .lt-line {
  background: #bfd7f6;
}

/* 侧边：左侧整条菜单栏 */
.lt--side .lt-menu {
  left: 0;
  top: 0;
  bottom: 0;
  width: 15px;
}

.lt--side .lt-line {
  left: 21px;
  top: 12px;
  width: 18px;
  height: 4px;
}

.lt--side .lt-line--2 {
  top: 21px;
  width: 12px;
}

/* 顶部：菜单横贯顶栏 */
.lt--top .lt-menu {
  left: 0;
  top: 0;
  right: 0;
  height: 10px;
}

.lt--top .lt-line {
  left: 6px;
  top: 17px;
  width: 32px;
  height: 4px;
}

.lt--top .lt-line--2 {
  top: 25px;
  width: 22px;
}

/* 紧凑：只剩图标宽度的窄栏 */
.lt--compact .lt-menu {
  left: 0;
  top: 0;
  bottom: 0;
  width: 8px;
}

.lt--compact .lt-line {
  left: 14px;
  top: 12px;
  width: 25px;
  height: 4px;
}

.lt--compact .lt-line--2 {
  top: 21px;
  width: 17px;
}

/* ---------- 店铺信息入口 ---------- */
.ds-shop {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  appearance: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  transition: background-color var(--dur) var(--ease), border-color var(--dur) var(--ease);
}

.ds-shop:hover {
  background: var(--c-brand-50);
  border-color: var(--c-brand-200);
}

.ds-shop-icon {
  flex-shrink: 0;
  color: var(--c-brand);
  font-size: calc(19px * var(--fs-scale));
}

.ds-shop-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ds-shop-name {
  font-size: calc(13px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.ds-shop-desc {
  font-size: calc(11.5px * var(--fs-scale));
  color: var(--t-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ds-shop-arrow {
  flex-shrink: 0;
  color: #b9c7db;
  font-size: calc(14px * var(--fs-scale));
  transition: transform var(--dur) var(--ease), color var(--dur) var(--ease);
}

.ds-shop:hover .ds-shop-arrow {
  color: var(--c-brand);
  transform: translateX(2px);
}

/* ---------- 底部说明 ---------- */
.ds-foot {
  display: flex;
  gap: 7px;
  margin-top: 14px;
  padding: calc(9px * var(--fs-scale)) 10px;
  border: 1px solid var(--line-soft);
  border-radius: var(--r-sm);
  background: var(--bg-soft);
}

.ds-foot-icon {
  flex-shrink: 0;
  margin-top: 1px;
  color: var(--t-4);
  font-size: calc(13px * var(--fs-scale));
}

.ds-foot-text {
  margin: 0;
  font-size: calc(11px * var(--fs-scale));
  line-height: 1.55;
  color: var(--t-3);
}
</style>
