<script setup>
import FloatingTools from '@/components/FloatingTools.vue'
</script>

<template>
  <router-view />
  <!-- 悬浮工具组（客服 + 一键至顶）：挂在根组件上，全站（含不经过 MainLayout 的 /car、/order、/set/*）都有 -->
  <FloatingTools />
</template>
