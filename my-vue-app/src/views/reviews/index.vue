<script setup>
/**
 * 评价管理（商家端）
 * ---------------------------------------------------------------------------
 * 买家在商品详情页评价后，评价按**商品归属**落到本店（后端按 products.merchantId 过滤，
 * 而不是评价表上的 merchantId 快照 —— 老数据那个字段可能为空）。
 *
 * 本页提供：评分概览（均分 / 好评 / 中评 / 差评）+ 档位筛选 + 关键词搜索 + 列表。
 *
 * ⚠ 被平台管理员隐藏的评价不在本页出现（后端两个接口都过滤了 status=hidden）——
 *   商家看到的就是买家真正能看到的那部分，不会出现「后台有、前台没有」的对不上。
 */
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Search, Refresh, ChatLineSquare, Star } from '@element-plus/icons-vue'
import { getMerchantReviews } from '@/api/review'
import { fontSizeScale } from '@/utils/fontSize'

const colW = (px) => Math.round(px * fontSizeScale.value)
const pinAction = computed(() => fontSizeScale.value <= 1)

const loading = ref(false)
const tableData = ref([])
const total = ref(0)
const summary = ref({ totalCount: 0, avgRating: 0, good: 0, mid: 0, bad: 0 })

const query = reactive({
  page: 1,
  pageSize: 10,
  keyword: '',
  tier: 'all'
})

/* ---------- 档位（口径与后端 review-tiers.ts 一致） ---------- */
const TIER_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'good', label: '好评 (4~5星)' },
  { value: 'mid', label: '中评 (3星)' },
  { value: 'bad', label: '差评 (1~2星)' }
]

const formatTime = (t) => {
  if (!t) return '-'
  const date = new Date(t)
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('zh-CN')
}

const fetchList = async () => {
  loading.value = true
  try {
    const params = { page: query.page, pageSize: query.pageSize, tier: query.tier }
    // 空关键词不发给后端（后端也做了归一化，但前端保持干净）
    if (query.keyword) params.keyword = query.keyword
    const res = await getMerchantReviews(params)
    tableData.value = res?.list || []
    total.value = res?.total || 0
    if (res?.summary) summary.value = res.summary
  } catch (e) {
    // 错误提示已由 request 拦截器统一处理
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  query.page = 1
  fetchList()
}

const handleReset = () => {
  query.keyword = ''
  query.tier = 'all'
  query.page = 1
  fetchList()
}

const handleSizeChange = (size) => {
  query.pageSize = size
  query.page = 1
  fetchList()
}

const handleCurrentChange = (page) => {
  query.page = page
  fetchList()
}

/* ---------- 评分概览 ---------- */
// 好评率：好评数 / 总数（总数为 0 时显示 --，不写 0% 骗人）
const goodRate = computed(() => {
  const totalCount = Number(summary.value.totalCount) || 0
  if (!totalCount) return '--'
  return Math.round((Number(summary.value.good) || 0) / totalCount * 100) + '%'
})

// 差评率：需要重点关注的口径
const badRate = computed(() => {
  const totalCount = Number(summary.value.totalCount) || 0
  if (!totalCount) return '--'
  return Math.round((Number(summary.value.bad) || 0) / totalCount * 100) + '%'
})

/* ---------- 详情 ---------- */
const detailVisible = ref(false)
const detailData = ref(null)

const handleView = (row) => {
  detailData.value = { ...row }
  detailVisible.value = true
}

onMounted(() => {
  fetchList()
})
</script>

<template>
  <div class="reviews-page">
    <!-- 评分概览 -->
    <div class="stat-cards">
      <div class="stat-card">
        <div class="sc-label">评价总数</div>
        <div class="sc-value">{{ summary.totalCount || 0 }}<span class="sc-unit">条</span></div>
      </div>
      <div class="stat-card">
        <div class="sc-label">平均评分</div>
        <div class="sc-value">
          {{ summary.avgRating ? Number(summary.avgRating).toFixed(1) : '0.0' }}<span class="sc-unit">分</span>
        </div>
        <el-rate
          v-if="summary.avgRating"
          :model-value="Number(summary.avgRating)"
          disabled
          size="small"
          class="sc-rate"
        />
      </div>
      <div class="stat-card is-good">
        <div class="sc-label">好评率</div>
        <div class="sc-value">{{ goodRate }}</div>
        <div class="sc-sub">好评 {{ summary.good || 0 }} 条</div>
      </div>
      <div class="stat-card is-bad">
        <div class="sc-label">差评率</div>
        <div class="sc-value">{{ badRate }}</div>
        <div class="sc-sub">差评 {{ summary.bad || 0 }} 条</div>
      </div>
    </div>

    <!-- 筛选栏 -->
    <div class="search-bar">
      <el-form :inline="true" class="search-form">
        <el-form-item label="商品">
          <el-input
            v-model="query.keyword"
            placeholder="按商品名称搜索"
            clearable
            :style="{ width: colW(220) + 'px' }"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="档位">
          <el-select v-model="query.tier" :style="{ width: colW(140) + 'px' }" @change="handleSearch">
            <el-option
              v-for="opt in TIER_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :icon="Search" @click="handleSearch">搜索</el-button>
          <el-button :icon="Refresh" @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 列表 -->
    <div class="table-panel">
      <el-table
        v-loading="loading"
        :data="tableData"
        stripe
        style="width: 100%"
        empty-text="暂无评价"
      >
        <el-table-column label="商品" :min-width="colW(200)" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.productName || `商品#${row.productId}` }}
          </template>
        </el-table-column>
        <el-table-column label="评分" :width="colW(120)" align="center">
          <template #default="{ row }">
            <el-rate :model-value="Number(row.rating) || 0" disabled size="small" />
          </template>
        </el-table-column>
        <el-table-column label="评价内容" :min-width="colW(220)" show-overflow-tooltip>
          <template #default="{ row }">
            <span v-if="row.content">{{ row.content }}</span>
            <span v-else class="muted">—（仅评分）</span>
          </template>
        </el-table-column>
        <el-table-column label="评价者" :min-width="colW(100)" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.user?.nickname || row.user?.username || `用户#${row.userId}` }}
          </template>
        </el-table-column>
        <el-table-column label="评价时间" :min-width="colW(140)">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" :width="colW(90)" align="center" :fixed="pinAction ? 'right' : false">
          <template #default="{ row }">
            <el-button type="primary" link :icon="ChatLineSquare" @click="handleView(row)">详情</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="pagination-wrap">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>

    <!-- 详情弹窗 -->
    <el-dialog v-model="detailVisible" width="560px" align-center destroy-on-close class="review-dialog">
      <template #header>
        <div class="dialog-header">
          <el-icon class="dh-icon"><Star /></el-icon>
          <div class="dialog-titles">
            <h3>评价详情</h3>
            <p>{{ detailData?.productName || '评价' }}</p>
          </div>
        </div>
      </template>

      <div v-if="detailData" class="detail-body">
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="商品" :span="2">
            {{ detailData.productName || `商品#${detailData.productId}` }}
          </el-descriptions-item>
          <el-descriptions-item label="评分">
            <el-rate :model-value="Number(detailData.rating) || 0" disabled size="small" />
          </el-descriptions-item>
          <el-descriptions-item label="评价时间">
            {{ formatTime(detailData.createdAt) }}
          </el-descriptions-item>
          <el-descriptions-item label="评价者">
            {{ detailData.user?.nickname || detailData.user?.username || `用户#${detailData.userId}` }}
          </el-descriptions-item>
          <el-descriptions-item label="评价内容" :span="2">
            <span v-if="detailData.content">{{ detailData.content }}</span>
            <span v-else class="muted">未填写（仅评分）</span>
          </el-descriptions-item>
          <el-descriptions-item label="配图" :span="2">
            <div v-if="detailData.images && detailData.images.length" class="img-list">
              <img v-for="(img, i) in detailData.images" :key="i" :src="img" class="review-img" alt="" />
            </div>
            <span v-else class="muted">无</span>
          </el-descriptions-item>
        </el-descriptions>
      </div>

      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.reviews-page {
  box-sizing: border-box;
}

/* ===== 概览卡片 ===== */
.stat-cards {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 20px;
}

.stat-card {
  background: #fff;
  border-radius: 12px;
  padding: 18px 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.sc-label {
  font-size: var(--app-fs-xs);
  color: #909399;
  margin-bottom: 8px;
}

.sc-value {
  font-size: 26px;
  font-weight: 600;
  color: #303133;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.sc-unit {
  font-size: var(--app-fs-sm);
  font-weight: 400;
  color: #909399;
  margin-left: 4px;
}

.sc-rate {
  margin-top: 6px;
}

.sc-sub {
  margin-top: 6px;
  font-size: var(--app-fs-xs);
  color: #a8abb2;
}

.stat-card.is-good .sc-value {
  color: #67c23a;
}

.stat-card.is-bad .sc-value {
  color: #f56c6c;
}

/* ===== 筛选栏 ===== */
.search-bar {
  background: #fff;
  border-radius: 12px;
  padding: 18px 20px 2px 20px;
  margin-bottom: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.search-form :deep(.el-form-item) {
  margin-bottom: 16px;
}

/* ===== 表格 ===== */
.table-panel {
  background: #fff;
  border-radius: 12px;
  padding: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

:deep(.el-table th) {
  background: #fafafa;
  color: #606266;
  font-weight: 600;
}

.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

/* ===== 详情弹窗 ===== */
.detail-body {
  max-height: 60vh;
  overflow-y: auto;
  padding-right: 4px;
}

.dialog-header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.dh-icon {
  font-size: 22px;
  color: #e6a23c;
}

.dialog-titles h3 {
  margin: 0 0 4px;
  font-size: var(--app-fs-lg);
  font-weight: 600;
  color: #1f2937;
}

.dialog-titles p {
  margin: 0;
  font-size: var(--app-fs-xs);
  color: #909399;
}

.detail-desc :deep(.el-descriptions__label) {
  width: 88px;
  color: #6b7280;
  font-weight: 500;
  background: #fafbfd;
}

.img-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.review-img {
  width: 72px;
  height: 72px;
  border-radius: 6px;
  object-fit: cover;
  border: 1px solid #f0f0f0;
}

.muted {
  color: #a8abb2;
}
</style>
