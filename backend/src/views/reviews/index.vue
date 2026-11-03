<script lang="js" setup>
import { ref, reactive, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getAdminReviewList, handleAdminReview } from '@/api/review'
import { Search, Refresh, View, ChatLineSquare, CircleCheck } from '@element-plus/icons-vue'
import { formatTime } from '@/utils/format'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'

/* ========== 档位字典（口径与后端 review-tiers.ts 一致） ========== */
const TIER_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'good', label: '好评 (4~5星)' },
  { value: 'mid', label: '中评 (3星)' },
  { value: 'bad', label: '差评 (1~2星)' }
]

/* ========== 状态字典 ========== */
const STATUS_LABEL = { visible: '展示中', hidden: '已隐藏' }
const STATUS_TAG = { visible: 'success', hidden: 'info' }
const statusLabel = (s) => STATUS_LABEL[s] || s || '—'
const statusTag = (s) => STATUS_TAG[s] || 'info'

/* ========== 查询参数 ========== */
const queryParams = reactive({
  keyword: '',
  tier: 'all',
  status: '',
  page: 1,
  pageSize: loadPageSize()
})

/* ========== 表格数据 ========== */
const tableData = ref([])
const total = ref(0)
const loading = ref(false)

const fetchList = async () => {
  loading.value = true
  try {
    // 空筛选整条剔除，别把空串发给后端
    const params = { ...queryParams }
    if (!params.keyword) delete params.keyword
    if (!params.status) delete params.status
    const res = await getAdminReviewList(params)
    tableData.value = res?.list || []
    total.value = res?.total || 0
  } catch (e) {
    // 错误提示已由响应拦截器统一处理
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  queryParams.page = 1
  fetchList()
}

const handleReset = () => {
  queryParams.keyword = ''
  queryParams.tier = 'all'
  queryParams.status = ''
  queryParams.page = 1
  fetchList()
}

const handleSizeChange = (size) => {
  queryParams.pageSize = size
  queryParams.page = 1
  savePageSize(size)
  fetchList()
}

const handleCurrentChange = (page) => {
  queryParams.page = page
  fetchList()
}

/* ========== 星级展示 ========== */
const starsOf = (rating) => Number(rating) || 0

/* ========== 详情 ========== */
const detailVisible = ref(false)
const detailData = ref(null)

const handleView = (row) => {
  detailData.value = { ...row }
  detailVisible.value = true
}

/* ========== 处置（隐藏 / 恢复） ========== */
const handling = ref(false)

/**
 * 隐藏 / 恢复。
 *
 * 隐藏是**不可逆感知**的操作（买家端与商家端立刻看不到这条评价），
 * 所以必须二次确认，并把处置说明写清楚 —— 说明会随评价留档。
 */
const doHandle = async (row, action) => {
  const isHide = action === 'hide'
  let remark = ''
  if (isHide) {
    try {
      const { value } = await ElMessageBox.prompt(
        '隐藏后该评价在买家端与商家端立即不可见（不删除数据，可随时恢复）。请填写处置说明：',
        '隐藏评价',
        {
          confirmButtonText: '确认隐藏',
          cancelButtonText: '取消',
          inputType: 'textarea',
          inputPlaceholder: '如：含广告/辱骂等违规内容',
          inputValidator: (v) => {
            if (!String(v || '').trim()) return '请填写处置说明'
            return true
          }
        }
      )
      remark = value
    } catch (e) {
      // 用户取消
      return
    }
  } else {
    try {
      await ElMessageBox.confirm(
        '恢复后该评价重新在买家端与商家端展示，确定恢复吗？',
        '恢复评价',
        { confirmButtonText: '确认恢复', cancelButtonText: '取消', type: 'warning' }
      )
    } catch (e) {
      return
    }
  }

  handling.value = true
  try {
    await handleAdminReview(row.id, {
      action,
      remark: isHide ? remark.trim() : undefined
    })
    ElMessage.success(isHide ? '已隐藏该评价' : '已恢复该评价的展示')
    await fetchList()
    // 详情弹窗开着的话同步刷新，免得还显示旧状态
    if (detailVisible.value && detailData.value?.id === row.id) {
      detailData.value = {
        ...detailData.value,
        status: isHide ? 'hidden' : 'visible',
        handleRemark: isHide ? remark.trim() : detailData.value?.handleRemark
      }
    }
  } catch (e) {
    // 错误提示已由响应拦截器统一处理
  } finally {
    handling.value = false
  }
}

onMounted(() => {
  fetchList()
})
</script>

<template>
  <div class="reviews-page">
    <!-- 搜索筛选栏 -->
    <div class="search-bar">
      <el-form :inline="true" class="search-form">
        <el-form-item label="关键词">
          <el-input
            v-model="queryParams.keyword"
            placeholder="商品名称 / 评价内容 / 评价者"
            clearable
            style="width: 240px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="档位">
          <el-select v-model="queryParams.tier" style="width: 140px">
            <el-option
              v-for="opt in TIER_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="queryParams.status" placeholder="全部" clearable style="width: 130px">
            <el-option label="展示中" value="visible" />
            <el-option label="已隐藏" value="hidden" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :icon="Search" @click="handleSearch">搜索</el-button>
          <el-button :icon="Refresh" @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 数据表格 -->
    <div class="table-panel">
      <div class="panel-header">
        <span class="panel-title">评价管理</span>
        <div class="total-chip">评价总数 <b>{{ total }}</b> 条</div>
      </div>
      <el-table
        v-loading="loading"
        :data="tableData"
        stripe
        style="width: 100%"
        empty-text="暂无评价"
      >
        <el-table-column label="商品" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">
            <div class="product-cell">
              <img v-if="row.productImage" :src="row.productImage" class="p-thumb" alt="" />
              <span v-else class="p-thumb p-thumb-empty">无图</span>
              <span class="p-name">{{ row.productName || `商品#${row.productId}` }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="店铺" min-width="110" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.merchantName || (row.merchantId ? `商家#${row.merchantId}` : '—') }}
          </template>
        </el-table-column>
        <el-table-column label="评分" width="110" align="center">
          <template #default="{ row }">
            <el-rate :model-value="starsOf(row.rating)" disabled size="small" />
          </template>
        </el-table-column>
        <el-table-column label="评价内容" min-width="220" show-overflow-tooltip>
          <template #default="{ row }">
            <span v-if="row.content">{{ row.content }}</span>
            <span v-else class="muted-text">—（仅评分）</span>
          </template>
        </el-table-column>
        <el-table-column label="评价者" min-width="100" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.authorName || (row.userId ? `用户#${row.userId}` : '—') }}
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTag(row.status)" effect="light" size="small">
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="评价时间" min-width="140">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="160" fixed="right" align="center">
          <template #default="{ row }">
            <el-button type="primary" link :icon="View" @click="handleView(row)">详情</el-button>
            <el-button
              v-if="row.status !== 'hidden'"
              type="danger"
              link
              :icon="ChatLineSquare"
              @click="doHandle(row, 'hide')"
            >
              隐藏
            </el-button>
            <el-button
              v-else
              type="success"
              link
              :icon="CircleCheck"
              @click="doHandle(row, 'restore')"
            >
              恢复
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-wrap">
        <el-pagination
          v-model:current-page="queryParams.page"
          v-model:page-size="queryParams.pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>

    <!-- 评价详情弹窗 -->
    <el-dialog
      v-model="detailVisible"
      width="620px"
      align-center
      destroy-on-close
      class="review-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>评价详情</h3>
            <p>评价 #{{ detailData?.id || '—' }}</p>
          </div>
          <el-tag v-if="detailData" :type="statusTag(detailData.status)" effect="light" size="small">
            {{ statusLabel(detailData.status) }}
          </el-tag>
        </div>
      </template>

      <div v-if="detailData" class="detail-body">
        <!-- 被评价商品 -->
        <div class="detail-section-title">被评价商品</div>
        <el-descriptions :column="1" border class="detail-desc">
          <el-descriptions-item label="商品">
            <div class="product-cell is-detail">
              <img v-if="detailData.productImage" :src="detailData.productImage" class="p-thumb" alt="" />
              <span v-else class="p-thumb p-thumb-empty">无图</span>
              <div>
                <p class="pd-name">{{ detailData.productName || '—' }}</p>
                <p class="pd-sub">商品ID：{{ detailData.productId }}</p>
              </div>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="店铺">
            {{ detailData.merchantName || (detailData.merchantId ? `商家#${detailData.merchantId}` : '—') }}
          </el-descriptions-item>
        </el-descriptions>

        <!-- 评价内容 -->
        <div class="detail-section-title">评价内容</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="评分">
            <el-rate :model-value="starsOf(detailData.rating)" disabled size="small" />
          </el-descriptions-item>
          <el-descriptions-item label="评价时间">
            {{ formatTime(detailData.createdAt) }}
          </el-descriptions-item>
          <el-descriptions-item label="评价者">
            {{ detailData.authorName || (detailData.userId ? `用户#${detailData.userId}` : '—') }}
          </el-descriptions-item>
          <el-descriptions-item label="评价者ID">
            <span class="mono-text">{{ detailData.userId }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="内容" :span="2">
            <span v-if="detailData.content">{{ detailData.content }}</span>
            <span v-else class="muted-text">未填写（仅评分）</span>
          </el-descriptions-item>
          <el-descriptions-item label="配图" :span="2">
            <div v-if="detailData.images && detailData.images.length" class="img-list">
              <img
                v-for="(img, i) in detailData.images"
                :key="i"
                :src="img"
                class="review-img"
                alt=""
              />
            </div>
            <span v-else class="muted-text">无</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- 处置信息 -->
        <div class="detail-section-title">处置信息</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="状态">{{ statusLabel(detailData.status) }}</el-descriptions-item>
          <el-descriptions-item label="处置时间">
            {{ formatTime(detailData.handledAt) }}
          </el-descriptions-item>
          <el-descriptions-item label="处置人">
            <template v-if="detailData.handledBy">
              <span v-if="detailData.handlerName">{{ detailData.handlerName }}</span>
              <span v-else class="muted-text">ID {{ detailData.handledBy }}</span>
            </template>
            <span v-else class="muted-text">尚未处置</span>
          </el-descriptions-item>
          <el-descriptions-item label="处置说明">
            <span v-if="detailData.handleRemark">{{ detailData.handleRemark }}</span>
            <span v-else class="muted-text">{{ detailData.status === 'hidden' ? '无' : '—' }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <div class="review-tip">
          <el-icon class="review-icon"><ChatLineSquare /></el-icon>
          <div>
            <p class="review-main">隐藏不是删除：数据保留，可随时恢复展示。</p>
            <p class="review-sub">隐藏后该评价在买家端与商家端均不可见，商品均分与档位条数同步重算。</p>
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <el-button
          v-if="detailData && detailData.status !== 'hidden'"
          type="danger"
          plain
          :loading="handling"
          @click="doHandle(detailData, 'hide')"
        >
          隐藏
        </el-button>
        <el-button
          v-else-if="detailData"
          type="success"
          plain
          :loading="handling"
          @click="doHandle(detailData, 'restore')"
        >
          恢复展示
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.reviews-page {
  box-sizing: border-box;
}

.search-bar {
  background: #fff;
  border-radius: 12px;
  padding: 18px 20px 2px 20px;
  margin-bottom: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.search-form .el-form-item {
  margin-bottom: 16px;
}

.table-panel {
  background: #fff;
  border-radius: 12px;
  padding: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid #f0f0f0;
}

.panel-title {
  font-size: var(--app-fs-lg);
  font-weight: 600;
  color: #303133;
  position: relative;
  padding-left: 10px;
}

.panel-title::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 16px;
  border-radius: 2px;
  background: linear-gradient(180deg, #4facfe, #2f80ed);
}

:deep(.el-table) {
  border-radius: 8px;
  overflow: hidden;
}

:deep(.el-table th) {
  background: #fafafa;
  color: #606266;
  font-weight: 600;
}

.total-chip {
  color: #909399;
  font-size: var(--app-fs-xs);
}
.total-chip b {
  color: #2563eb;
  font-size: var(--app-fs-lg);
  font-variant-numeric: tabular-nums;
}

/* 商品单元格：缩略图 + 名 */
.product-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.p-thumb {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 6px;
  object-fit: cover;
  background: #f5f6f8;
  border: 1px solid #f0f0f0;
}
.p-thumb-empty {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  color: #a8abb2;
}
.p-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.product-cell.is-detail .p-thumb {
  width: 56px;
  height: 56px;
}
.pd-name {
  margin: 0;
  font-weight: 500;
  color: #303133;
}
.pd-sub {
  margin: 4px 0 0;
  font-size: var(--app-fs-xs);
  color: #909399;
}

.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

/* ===== 详情弹窗 ===== */
.detail-body {
  max-height: 62vh;
  overflow-y: auto;
  padding-right: 4px;
}

.dialog-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.dialog-bar {
  width: 4px;
  height: 34px;
  border-radius: 2px;
  background: linear-gradient(180deg, #409eff, #2563eb);
  flex-shrink: 0;
}

.dialog-titles {
  flex: 1;
  min-width: 0;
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
  line-height: 1.4;
}

.detail-section-title {
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: #303133;
  margin: 18px 0 12px;
  padding-left: 10px;
  border-left: 3px solid #409eff;
}

.detail-desc :deep(.el-descriptions__label) {
  width: 96px;
  color: #6b7280;
  font-weight: 500;
  background: #fafbfd;
}

.detail-desc :deep(.el-descriptions__content) {
  color: #303133;
}

/* 评价配图 */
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

.review-tip {
  display: flex;
  gap: 8px;
  margin-top: 18px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #fdf8ec;
  border: 1px solid #f5e6c8;
}

.review-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: #e6a23c;
}

.review-main {
  margin: 0;
  color: #8a6d3b;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.review-sub {
  margin: 4px 0 0;
  color: #a08b6a;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.muted-text {
  color: #a8abb2;
}

.mono-text {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
}
</style>
