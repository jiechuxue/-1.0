<script lang="js" setup>
/**
 * 递归菜单渲染：把 menuItems 这种嵌套数组渲染成 el-menu 的菜单项。
 *
 * 侧边栏 / 移动端抽屉 / 顶部菜单三处 <el-menu> 都复用它 ——
 * 否则每加一层菜单（如「系统文档 → 字段说明 → 订单字段」三级）
 * 都要在三个地方各写一遍嵌套结构。
 *
 * 说明两点：
 * 1. 递归时组件靠 SFC 文件名自引用（<script setup> 特性），不用手动 import 自己。
 * 2. el-menu-item / el-sub-menu 仍处在 <el-menu> 的组件树里，
 *    Element Plus 靠 provide/inject 传递菜单上下文，中间夹一层递归组件不影响。
 *
 * 文本统一写在 #title 插槽：Element Plus 在「顶层菜单项 + 折叠模式」时
 * 会把 default 放进 tooltip 触发器、title 作为 tooltip 文案；非折叠时两者都渲染。
 * 所以 default 里只放图标、不放文字，避免重复。
 */
defineProps({
  /** 菜单树，形如 [{ index, label, icon?, children? }] */
  items: { type: Array, required: true },
  /**
   * 父级深度，顶层为 0。渲染出来的每个菜单项会被打上 menu-lv-N 类名，
   * 供样式按下标微调缩进/字号 —— 比用 `.el-sub-menu .el-menu .el-menu-item`
   * 这种深层后代选择器可靠得多（后者会连上一级一起命中）。
   */
  level: { type: Number, default: 0 },
  /**
   * 红点映射：index → 数量（如 '/admin/messages' → 未读总数）。
   * 叶子菜单项会在标题右侧渲染一个小红点，只在有值时显示，其余项不受影响。
   */
  badges: { type: Object, default: () => ({}) }
})
</script>

<template>
  <template v-for="item in items" :key="item.index">
    <!-- 叶子节点：可点击跳转 -->
    <el-menu-item v-if="!item.children" :index="item.index" :class="`menu-lv-${level + 1}`">
      <el-icon v-if="item.icon"><component :is="item.icon" /></el-icon>
      <template #title>
        {{ item.label }}
        <span v-if="badges[item.index]" class="menu-badge">
          {{ badges[item.index] > 99 ? '99+' : badges[item.index] }}
        </span>
      </template>
    </el-menu-item>

    <!-- 有子项：可展开的分组 -->
    <el-sub-menu v-else :index="item.index" :class="`menu-lv-${level + 1}`">
      <template #title>
        <el-icon v-if="item.icon"><component :is="item.icon" /></el-icon>
        <span>{{ item.label }}</span>
      </template>
      <MenuTree :items="item.children" :level="level + 1" :badges="badges" />
    </el-sub-menu>
  </template>
</template>

<style scoped>
.menu-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  margin-left: 8px;
  padding: 0 5px;
  border-radius: 999px;
  background: #f03e3e;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  vertical-align: middle;
}
</style>
