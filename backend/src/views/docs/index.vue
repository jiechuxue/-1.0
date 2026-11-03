<script lang="js" setup>
/**
 * 系统文档 · 字段说明
 *
 * 侧边栏「系统文档 → 字段说明 → 各内容分组」，独立路由 /admin/docs。
 * 当前展示哪个分组由路由 ?group= 决定（点侧边栏三级菜单写入），
 * 这里只负责把它透传给面板组件 —— 面板会自己兜底非法值。
 *
 * 面板结构复用 components/DocsPanel.vue（与「系统日志」页同构）。
 */
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import DocsPanel from '@/components/DocsPanel.vue'
import { DOC_GROUPS, DEFAULT_DOC_KEY } from '@/config/fieldDocs'

const route = useRoute()

const activeGroup = computed(() =>
  typeof route.query.group === 'string' ? route.query.group : ''
)
</script>

<template>
  <div class="docs-page">
    <DocsPanel
      :groups="DOC_GROUPS"
      :default-key="DEFAULT_DOC_KEY"
      :active-key="activeGroup"
      search-placeholder="输入字段名 / 接口字段 / 关键词，如 库存、createdAt、快照"
      source-label="来源"
    />
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供 */
.docs-page {
  box-sizing: border-box;
}
</style>
