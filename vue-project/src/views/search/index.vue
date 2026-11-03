<script setup>
// 搜索结果页 —— 列表渲染完全复用 ProductGrid（传 scope="search" 切到搜索语境）。
//
// 为什么要独立一页，而不是在首页原地过滤：
//   首页顶部有轮播 + 活动栏，结果混在下面既不专注、还得让用户自己往下滚。
//
// ⚠ 本页**不读地址栏**，关键词只从 store 取：
//   用户 2026-09-24 要求「搜索内容不要显示在除搜索框以外的任何地方」，
//   ?q= 会让地址栏也变成搜索词的展示位。代价是刷新浏览器 / 分享链接还原不了那次搜索
//   （store 重建后是空的）—— 这时直接退回首页，而不是把全站列表伪装成搜索结果。
//
// ⚠ 路由 name 必须是 'Search'：store 里 filteredList 用 matchCategory(route.name) 过滤，
//   非分类页的关键字表里没有 'Search' → keywordsOf 返回空 → 不按分类过滤。
//   于是本页拿到的是「全站 + 关键词 + 在架 + 有货」，正是搜索结果该有的样子。
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useSearchStore } from '@/stores/search'
import ProductGrid from '@/components/ProductGrid.vue'

const router = useRouter()
const searchStore = useSearchStore()

/**
 * 进入结果页时把窗口拉回顶部。
 *
 * ⚠ SPA 内部跳转**不会**自动重置滚动位置（浏览器只在整页导航时这么做），
 *   而搜索框在吸顶头部里 —— 用户可以在首页滚到很深处再点搜索。
 *   不拉回顶部的话，跳过来仍停在那个位置，而结果区在页面顶部，
 *   看起来就是「点了搜索什么都没发生」。
 *   （实测：结果只有一两件时页高骤降，浏览器会把位置钳到 0，看着像没问题；
 *    结果一多、页高够大，被保留的位置就真的暴露出来了 —— 别依赖那个巧合。）
 *
 * 用 scrollTop 直接赋值而不是 scrollTo({ behavior })：
 *   后者会受将来可能加上的 scroll-behavior: smooth 影响，变成一段可见的滚动动画。
 */
const toTop = () => {
  document.documentElement.scrollTop = 0
  document.body.scrollTop = 0
}

/* 没有关键词就退回首页：停在本页会看到一个「没有关键词的结果页」= 全部商品，
   看着像搜索结果其实是全站列表。刷新 / 手敲 URL / 分享链接进来都会走到这一支。
   只在挂载时判断 —— 用户在本页把输入框清空是想重新打字，不该被弹走。 */
onMounted(() => {
  if (!searchStore.keyword.trim()) {
    router.replace({ name: 'Home' })
    return
  }
  toTop()
})
</script>

<template>
  <ProductGrid scope="search" />
</template>
