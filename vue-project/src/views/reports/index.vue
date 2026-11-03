<!-- src/views/reports/index.vue
     我的举报记录：买家查看自己提交过的商品举报及审核状态。
     与「我的售后」同构：顶层页面、自带头部，不走 MainLayout。

     这个页面补的是一处明显的半成品：api/productReport.js 里早就封装好了
     getMyProductReports，但全项目没有任何地方调用它 —— 用户在商品详情页提交举报后
     只弹一句「已提交」，之后就再也查不到这条记录了。 -->
<script lang="ts" setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { getMyProductReports } from '@/api/productReport'
import { getUserId } from '@/utils/auth'
import { formatDateTime } from '@/utils/format'

/* ========== 状态字典（与后端 product-reports.service.ts 的状态机一致） ==========
   pending   待处理
   approved  举报成立
   rejected  已驳回（带审核备注） */
const STATUS_META: Record<string, { text: string; cls: string; hint: string }> = {
  pending: { text: '待处理', cls: 'pending', hint: '举报已提交，平台正在核实' },
  approved: { text: '举报成立', cls: 'approved', hint: '平台已确认该商品违规，已做相应处理' },
  rejected: { text: '已驳回', cls: 'rejected', hint: '平台核查后认为举报不成立' },
}

const STATUS_TABS = [
  { key: '', label: '全部' },
  { key: 'pending', label: '待处理' },
  { key: 'approved', label: '举报成立' },
  { key: 'rejected', label: '已驳回' },
]

const list = ref<any[]>([])
const loading = ref(false)
const activeStatus = ref('')

const rowOf = (raw: any) => {
  const meta = STATUS_META[raw.status] || { text: raw.status || '未知', cls: 'pending', hint: '' }
  return {
    ...raw,
    statusText: meta.text,
    statusCls: meta.cls,
    statusHint: meta.hint,
    createTime: formatDateTime(raw.createdAt, ''),
    reviewTime: formatDateTime(raw.reviewedAt, ''),
  }
}

const total = computed(() => list.value.length)

/** 三个状态各有多少条 —— 做成页签上的角标，用户一眼知道有没有待处理的 */
const counts = computed(() => {
  const c = { pending: 0, approved: 0, rejected: 0 }
  list.value.forEach((r) => {
    if (c[r.status as keyof typeof c] !== undefined) c[r.status as keyof typeof c]++
  })
  return c
})

const loadList = async () => {
  loading.value = true
  try {
    const res: any = await getMyProductReports()
    const rows = Array.isArray(res.data?.list) ? res.data.list : []
    list.value = rows.map(rowOf)
  } catch {
    list.value = []
  } finally {
    loading.value = false
  }
}

const switchTab = (key: string) => {
  activeStatus.value = key
}

/** 页签是纯前端过滤：后端这个接口一次返回全部（不分页），没必要分页 */
const visibleList = computed(() =>
  activeStatus.value ? list.value.filter((r) => r.status === activeStatus.value) : list.value
)

onMounted(async () => {
  if (!getUserId()) {
    ElMessage.warning('请先登录')
    return
  }
  await loadList()
})
</script>

<template>
  <div class="rp-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">我的举报</h1>
        <p class="page-sub">共 {{ total }} 条举报记录</p>
      </div>
      <div class="head-actions">
        <button class="refresh-btn" :disabled="loading" @click="loadList">
          {{ loading ? '加载中...' : '刷新' }}
        </button>
        <button class="refresh-btn" @click="$router.push('/Main/home')">返回首页</button>
      </div>
    </header>

    <div class="tabs">
      <button
        v-for="tab in STATUS_TABS"
        :key="tab.key"
        type="button"
        class="tab-item"
        :class="{ active: activeStatus === tab.key }"
        @click="switchTab(tab.key)"
      >
        {{ tab.label }}
        <span v-if="tab.key && counts[tab.key as 'pending' | 'approved' | 'rejected']" class="tab-count">
          {{ counts[tab.key as 'pending' | 'approved' | 'rejected'] }}
        </span>
      </button>
    </div>

    <div v-if="loading" class="skeleton-wrap">
      <el-skeleton v-for="i in 3" :key="i" :rows="3" animated />
    </div>

    <div v-else-if="!visibleList.length" class="empty">
      <p class="empty-title">
        {{ activeStatus ? '该状态下没有举报记录' : '还没有举报记录' }}
      </p>
      <p class="empty-sub">在商品详情页点右下角的举报按钮，可以举报违规商品</p>
      <button class="btn primary" @click="$router.push('/Main/home')">去逛逛</button>
    </div>

    <div v-else class="rp-list">
      <article v-for="row in visibleList" :key="row.id" class="rp-card">
        <div class="rp-head">
          <span class="rp-product">{{ row.productName || '（商品已删除）' }}</span>
          <span class="rp-status" :class="row.statusCls">{{ row.statusText }}</span>
        </div>

        <div class="rp-body">
          <p class="rp-line">举报原因：{{ row.reason }}</p>
          <p v-if="row.detail" class="rp-line">补充说明：{{ row.detail }}</p>
          <p class="rp-line muted">{{ row.statusHint }}</p>
          <p v-if="row.reviewRemark" class="rp-reply">
            <b>平台处理说明：</b>{{ row.reviewRemark }}
          </p>
        </div>

        <div class="rp-foot">
          <span class="rp-time">提交于 {{ row.createTime }}</span>
          <span v-if="row.reviewTime" class="rp-time">处理于 {{ row.reviewTime }}</span>
          <button
            v-if="row.productId"
            class="btn default"
            @click="$router.push({ name: 'detail', query: { id: row.productId } })"
          >
            查看商品
          </button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.rp-page {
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

/* ===== 状态 Tab ===== */
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-width: 960px;
  margin: 0 auto 16px;
}

.tab-item {
  padding: 6px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  color: var(--text-2);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
}

.tab-item.active {
  color: #fff;
  background: var(--brand);
  border-color: var(--brand);
  font-weight: 600;
}

.tab-count {
  margin-left: 4px;
  font-size: 12px;
  opacity: 0.85;
}

.skeleton-wrap {
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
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

.rp-list {
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.rp-card {
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 16px 18px;
}

.rp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.rp-product {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rp-status {
  flex: none;
  padding: 3px 12px;
  border-radius: var(--radius-pill);
  font-size: 12px;
  font-weight: 600;
}

.rp-status.pending {
  background: rgba(245, 158, 11, 0.14);
  color: #b45309;
}

.rp-status.approved {
  background: rgba(34, 197, 94, 0.14);
  color: #15803d;
}

.rp-status.rejected {
  background: rgba(148, 163, 184, 0.18);
  color: var(--text-2);
}

.rp-line {
  margin: 0 0 4px;
  font-size: 14px;
  color: var(--text-2);
  line-height: 1.6;
}

.rp-line.muted {
  color: var(--text-3);
  font-size: 13px;
}

.rp-reply {
  margin: 8px 0 0;
  padding: 10px 12px;
  background: var(--bg-card-strong);
  border-radius: var(--radius-md, 8px);
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.6;
}

.rp-foot {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.rp-time {
  font-size: 12px;
  color: var(--text-3);
}

.rp-foot .btn {
  margin-left: auto;
}

.btn {
  padding: 6px 16px;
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
</style>
