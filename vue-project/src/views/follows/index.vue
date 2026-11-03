<!-- src/views/follows/index.vue
     我关注的店铺：列出当前账号关注的店铺，可直接跳店铺页。
     顶层页面、自带头部，不走 MainLayout。

     后端 shop-follows 的 mine 接口直接返回店名 / 头像 / 简介，
     不需要联查 users —— 后端已经把商家信息快照进返回值了。 -->
<script lang="ts" setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useRouter } from 'vue-router'
import { getFollowedShops, unfollowShop } from '@/api/shopFollow'
import { getUserId } from '@/utils/auth'
import { formatDate } from '@/utils/format'
import { toDisplayUrl } from '@/utils/image'

const router = useRouter()

const list = ref<any[]>([])
const loading = ref(false)
const busyId = ref<number | null>(null)

const total = computed(() => list.value.length)

const loadList = async () => {
  loading.value = true
  try {
    const res: any = await getFollowedShops()
    list.value = Array.isArray(res.data) ? res.data : []
  } catch {
    list.value = []
  } finally {
    loading.value = false
  }
}

const onUnfollow = async (row: any) => {
  busyId.value = row.merchantId
  try {
    const res: any = await unfollowShop(row.merchantId)
    ElMessage.success(res?.message || '已取消关注')
    await loadList()
  } catch {
    // 错误由拦截器提示
  } finally {
    busyId.value = null
  }
}

const goShop = (row: any) => {
  router.push({ path: '/Shop', query: { id: row.merchantId } })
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
  <div class="fl-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">关注的店铺</h1>
        <p class="page-sub">共 {{ total }} 家店铺</p>
      </div>
      <div class="head-actions">
        <button class="refresh-btn" :disabled="loading" @click="loadList">
          {{ loading ? '加载中...' : '刷新' }}
        </button>
        <button class="refresh-btn" @click="$router.push('/Main/home')">返回首页</button>
      </div>
    </header>

    <div v-if="loading" class="skeleton-wrap">
      <el-skeleton v-for="i in 3" :key="i" :rows="2" animated />
    </div>

    <div v-else-if="!list.length" class="empty">
      <p class="empty-title">还没有关注任何店铺</p>
      <p class="empty-sub">在店铺页点「关注」，就能在这里快速找到它</p>
      <button class="btn primary" @click="$router.push('/Main/home')">去逛逛</button>
    </div>

    <div v-else class="fl-list">
      <article v-for="row in list" :key="row.merchantId" class="fl-card">
        <button type="button" class="fl-avatar" @click="goShop(row)">
          <img v-if="row.avatar" :src="toDisplayUrl(row.avatar)" :alt="row.name || '店铺头像'" />
          <span v-else class="fl-avatar-fallback">{{ (row.name || '店')[0] }}</span>
        </button>

        <div class="fl-info">
          <p class="fl-name" :title="row.name">{{ row.name || '未命名店铺' }}</p>
          <p v-if="row.bio" class="fl-bio">{{ row.bio }}</p>
          <p class="fl-time">关注于 {{ formatDate(row.followedAt) }}</p>
        </div>

        <div class="fl-actions">
          <button class="btn default" @click="goShop(row)">进入店铺</button>
          <button
            class="btn danger"
            :disabled="busyId === row.merchantId"
            @click="onUnfollow(row)"
          >
            {{ busyId === row.merchantId ? '处理中' : '取消关注' }}
          </button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.fl-page {
  min-height: 100vh;
  padding: 28px 24px 60px;
  background: var(--bg-page);
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  max-width: 960px;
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
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.empty {
  max-width: 960px;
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

.fl-list {
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.fl-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 18px;
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.fl-avatar {
  flex: none;
  width: 54px;
  height: 54px;
  padding: 0;
  border: none;
  border-radius: 50%;
  overflow: hidden;
  background: var(--bg-card-strong);
  cursor: pointer;
}

.fl-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.fl-avatar-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: 20px;
  color: var(--text-3);
}

.fl-info {
  flex: 1;
  min-width: 0;
}

.fl-name {
  margin: 0 0 3px;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
}

.fl-bio {
  margin: 0 0 4px;
  font-size: 13px;
  color: var(--text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fl-time {
  margin: 0;
  font-size: 12px;
  color: var(--text-3);
}

.fl-actions {
  flex: none;
  display: flex;
  gap: 8px;
}

.btn {
  padding: 7px 16px;
  border-radius: var(--radius-pill);
  font-size: 13px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.2s;
  white-space: nowrap;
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

@media (max-width: 640px) {
  .fl-page {
    padding: 20px 14px 48px;
  }

  .fl-card {
    flex-wrap: wrap;
  }

  .fl-actions {
    width: 100%;
  }
}
</style>
