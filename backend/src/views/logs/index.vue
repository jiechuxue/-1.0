<script lang="js" setup>
/**
 * 系统文档 · 系统日志
 *
 * 侧边栏「系统文档 → 系统日志 → 各内容分组」，独立路由 /admin/logs。
 *
 * ⚠ 后端没有日志存储（无 logs 表、不落库、不写文件），只有
 *   LoggingInterceptor 往控制台打印。所以这一页是「日志说明 + 排查手册」，
 *   不是日志列表 —— 想做成真正的日志查看器，得先在后端建表 + 拦截器落库 + 查询接口。
 *
 * 注意区分：后端的 `log_notes` 表存的是本页「日志说明」组里人工新增的说明条目，
 * 跟「请求日志」是两回事，别把它当成日志存储。
 *
 * 面板结构复用 components/DocsPanel.vue（与「字段说明」页同构）。
 */
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import DocsPanel from '@/components/DocsPanel.vue'
import { LOG_GROUPS, DEFAULT_LOG_KEY } from '@/config/logDocs'

const route = useRoute()

const activeGroup = computed(() =>
  typeof route.query.group === 'string' ? route.query.group : ''
)
</script>

<template>
  <div class="docs-page">
    <DocsPanel
      :groups="LOG_GROUPS"
      :default-key="DEFAULT_LOG_KEY"
      :active-key="activeGroup"
      notes-api
      search-placeholder="输入日志关键词，如 耗时、401、1002、synchronize"
      source-label="位置"
    />
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供 */
.docs-page {
  box-sizing: border-box;
}
</style>
