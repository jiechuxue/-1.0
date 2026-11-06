<script lang="js" setup>
/**
 * 子页面外壳（替代弹窗）
 *
 * 后台里原来用 el-dialog 承载的「详情 / 编辑 / 审核」类内容，一律改成铺在内容区里的整页，
 * 这个组件负责统一那层壳：返回按钮 + 标题 + 副标题 + 右上操作 + 内容卡 + 底部操作条。
 *
 * 为什么不做成独立路由页：
 *   - 列表与详情同处一个组件，靠 URL 的 ?panel= 切换，返回时列表的筛选 / 分页 / 滚动位置原样还在，
 *     不用重新拉一遍列表；刷新页面也能靠 query 里的 id 复原（各页面在 onMounted 里自己处理）。
 *
 * 用法：
 *   <SubPage v-if="panel === 'detail'" title="售后详情" :subtitle="..." @back="closePanel">
 *     <template #badge>...</template>
 *     <template #actions>...</template>
 *     ...内容...
 *     <template #footer><el-button>关闭</el-button></template>
 *   </SubPage>
 */
import { onMounted } from 'vue'
import { ArrowLeft } from '@element-plus/icons-vue'

defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  backText: { type: String, default: '返回' },
  loading: { type: Boolean, default: false },
  // 子页面统一不再显示页头卡片（返回/返回列表按钮由各页面页脚提供），
  // 个别页面需要页头时显式传 :hide-head="false" 打开
  hideHead: { type: Boolean, default: true }
})

const emit = defineEmits(['back'])

// 打开子页时内容区可能还停在列表中部，先把滚动条拉回顶部
onMounted(() => {
  const scroller = document.querySelector('.admin-main')
  if (scroller) scroller.scrollTop = 0
})
</script>

<template>
  <div class="subpage">
    <div v-if="!hideHead" class="subpage-head">
      <button class="back-btn" type="button" @click="emit('back')">
        <el-icon><ArrowLeft /></el-icon>
        <span>{{ backText }}</span>
      </button>

      <div class="head-titles">
        <div class="head-title-row">
          <h2 class="head-title">{{ title }}</h2>
          <slot name="badge" />
        </div>
        <p v-if="subtitle" class="head-sub">{{ subtitle }}</p>
      </div>

      <div class="head-actions">
        <slot name="actions" />
      </div>
    </div>

    <div v-loading="loading" class="subpage-body">
      <slot />
    </div>

    <div v-if="$slots.footer" class="subpage-foot">
      <slot name="footer" />
    </div>
  </div>
</template>

<style scoped>
.subpage {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 100%;
}

/* ===== 页头 ===== */
.subpage-head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 18px;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-lg);
  box-shadow: var(--app-card-shadow);
}

.back-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 34px;
  padding: 0 12px 0 10px;
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-sm);
  background: var(--app-surface);
  color: var(--app-text-regular);
  font-family: inherit;
  font-size: var(--app-fs-sm);
  line-height: 1;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.back-btn:hover {
  background: var(--app-primary-soft);
  border-color: #d8e5ff;
  color: var(--app-primary);
}

.back-btn .el-icon {
  font-size: 15px;
}

.head-titles {
  flex: 1;
  min-width: 0;
}

.head-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.head-title {
  margin: 0;
  font-size: var(--app-fs-xl);
  font-weight: 600;
  color: var(--app-text);
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.head-sub {
  margin: 3px 0 0;
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
  line-height: 1.4;
}

.head-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
}

/* ===== 内容卡 ===== */
.subpage-body {
  flex: 1;
  min-width: 0;
  padding: 22px 24px;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-lg);
  box-shadow: var(--app-card-shadow);
}

/* ===== 底部操作条：贴在内容区底部，长表单不用滚回去找按钮 ===== */
.subpage-foot {
  position: sticky;
  bottom: -24px;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 12px 20px;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-lg);
  box-shadow: 0 -2px 12px rgba(20, 30, 50, 0.05);
}

/* 插槽内容里最常用的「分区标题」，样式收在这里，各页面不用再各写一份 */
.subpage-body :deep(.sp-section) {
  margin: 22px 0 12px;
  padding-left: 10px;
  border-left: 3px solid var(--app-primary);
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: var(--app-text);
  line-height: 1.4;
}

.subpage-body :deep(.sp-section:first-child) {
  margin-top: 0;
}

.subpage-body :deep(.sp-desc .el-descriptions__label) {
  width: 96px;
  color: var(--app-text-muted);
  font-weight: 500;
  background: #fafbfd;
}

.subpage-body :deep(.sp-desc .el-descriptions__content) {
  color: var(--app-text);
}

@media screen and (max-width: 768px) {
  .subpage-head {
    flex-wrap: wrap;
    gap: 10px;
    padding: 12px 14px;
  }

  .head-title {
    font-size: var(--app-fs-lg);
  }

  .head-actions {
    width: 100%;
    justify-content: flex-end;
  }

  .subpage-body {
    padding: 16px 14px;
  }

  .subpage-foot {
    bottom: -16px;
    padding: 10px 12px;
  }
}
</style>
