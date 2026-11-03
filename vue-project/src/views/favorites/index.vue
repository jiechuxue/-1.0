<!-- src/views/favorites/index.vue
     我的收藏：展示当前账号收藏过的商品。
     顶层页面、自带头部，不走 MainLayout。

     收藏数据存在后端 favorites 表里，字段是提交那一刻的**快照**
     （商品名 / 单价 / 封面图 / 商品编号），所以这里不需要联查商品表 ——
     商品下架或改名后，这条收藏仍然可读（点进去若商品已下架，详情页会提示）。 -->
<script lang="ts" setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { getFavoriteList, removeFavorite } from '@/api/favorite'
import { getUserId } from '@/utils/auth'
import { formatDate } from '@/utils/format'
import iconImg from '@/assets/images/icon.jpg'

const list = ref<any[]>([])
const loading = ref(false)
const removingId = ref<number | null>(null)

const total = computed(() => list.value.length)

const loadList = async () => {
  loading.value = true
  try {
    const res: any = await getFavoriteList()
    list.value = Array.isArray(res.data?.list) ? res.data.list : []
  } catch {
    list.value = []
  } finally {
    loading.value = false
  }
}

const onRemove = async (row: any) => {
  removingId.value = row.id
  try {
    await removeFavorite(row.productId)
    ElMessage.success('已取消收藏')
    await loadList()
  } catch {
    // 错误由拦截器提示
  } finally {
    removingId.value = null
  }
}

const goDetail = (row: any) => {
  if (!row.productId) return
  // 收藏记录里存的是商品主键 productId，详情页路由参数也用它
  window.location.href = `/Detail?id=${row.productId}`
}

onMounted(async () => {
  if (!getUserId()) {
    ElMessage.warning('请先登录')
    return
  }
  await loadList()
})
</script>

<template>
  <div class="fv-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">我的收藏</h1>
        <p class="page-sub">共 {{ total }} 件收藏商品</p>
      </div>
      <div class="head-actions">
        <button class="refresh-btn" :disabled="loading" @click="loadList">
          {{ loading ? '加载中...' : '刷新' }}
        </button>
        <button class="refresh-btn" @click="$router.push('/Main/home')">返回首页</button>
      </div>
    </header>

    <div v-if="loading" class="skeleton-wrap">
      <el-skeleton v-for="i in 3" :key="i" animated>
        <template #template>
          <div class="skeleton-card">
            <el-skeleton-item variant="image" class="skeleton-thumb" />
            <div class="skeleton-body">
              <el-skeleton-item variant="text" style="width: 82%" />
              <el-skeleton-item variant="text" style="width: 38%" />
            </div>
          </div>
        </template>
      </el-skeleton>
    </div>

    <div v-else-if="!list.length" class="empty">
      <p class="empty-title">还没有收藏任何商品</p>
      <p class="empty-sub">在商品列表把鼠标移到卡片上，点右上角的星标即可收藏</p>
      <button class="btn primary" @click="$router.push('/Main/home')">去逛逛</button>
    </div>

    <div v-else class="fv-grid">
      <article v-for="row in list" :key="row.id" class="fv-card">
        <button type="button" class="fv-thumb" @click="goDetail(row)">
          <img :src="row.image || iconImg" :alt="row.productName || '商品图片'" loading="lazy" />
        </button>
        <div class="fv-info">
          <p class="fv-name" :title="row.productName">{{ row.productName || '未命名商品' }}</p>
          <p v-if="row.specName" class="fv-spec">{{ row.specName }}</p>
          <p class="fv-price">
            <span class="symbol">￥</span>{{ (Number(row.price) || 0).toFixed(2) }}
          </p>
          <p class="fv-time">收藏于 {{ formatDate(row.createdAt) }}</p>
        </div>
        <div class="fv-actions">
          <button class="btn default" @click="goDetail(row)">查看详情</button>
          <button
            class="btn danger"
            :disabled="removingId === row.id"
            @click="onRemove(row)"
          >
            {{ removingId === row.id ? '取消中' : '取消收藏' }}
          </button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.fv-page {
  min-height: 100vh;
  padding: 28px 24px 60px;
  background: var(--bg-page);
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  max-width: 1000px;
  margin: 0 auto 18px;
}

.page-title {
  margin: 0;
  font-size: 24px;
  color: var(--text-1);
}

.page-sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--text-3);
}

.head-actions {
  display: flex;
  gap: 8px;
}

.refresh-btn {
  padding: 7px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  color: var(--text-2);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
}

.refresh-btn:hover:not(:disabled) {
  border-color: var(--brand);
  color: var(--brand);
}

.refresh-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.skeleton-wrap {
  max-width: 1000px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}

.skeleton-card {
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

.skeleton-thumb {
  width: 100%;
  aspect-ratio: 4 / 3;
  height: auto;
}

.skeleton-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.empty {
  max-width: 1000px;
  margin: 0 auto;
  padding: 60px 20px;
  text-align: center;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
}

.empty-title {
  margin: 0 0 6px;
  font-size: 16px;
  color: var(--text-1);
}

.empty-sub {
  margin: 0 0 18px;
  font-size: 13px;
  color: var(--text-3);
}

.fv-grid {
  max-width: 1000px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}

.fv-card {
  display: flex;
  flex-direction: column;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

.fv-thumb {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  padding: 0;
  border: none;
  background: linear-gradient(135deg, #f7f9fc, #eef2f7);
  cursor: pointer;
}

.fv-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.fv-info {
  padding: 12px 14px 0;
  flex: 1;
}

.fv-name {
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 500;
  color: var(--text-1);
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 39px;
}

.fv-spec {
  margin: 0 0 4px;
  font-size: 12px;
  color: var(--text-3);
}

.fv-price {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: var(--price);
}

.fv-price .symbol {
  font-size: 13px;
  margin-right: 1px;
}

.fv-time {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--text-3);
}

.fv-actions {
  display: flex;
  gap: 8px;
  padding: 12px 14px 14px;
}

.btn {
  flex: 1;
  padding: 7px 12px;
  border-radius: var(--radius-pill);
  font-size: 13px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.2s;
}

.btn.primary {
  background: var(--brand);
  color: #fff;
}

.btn.default {
  border-color: var(--border);
  background: transparent;
  color: var(--text-2);
}

.btn.default:hover {
  border-color: var(--brand);
  color: var(--brand);
}

.btn.danger {
  border-color: rgba(239, 68, 68, 0.4);
  background: transparent;
  color: #ef4444;
}

.btn.danger:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.08);
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
