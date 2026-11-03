<script lang="js" setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getProductReportList,
  getProductReportDetail,
  reviewProductReport
} from '@/api/productReport'
import { Search, Refresh, View, InfoFilled } from '@element-plus/icons-vue'
import { formatTime } from '@/utils/format'
import { resolveUserNames } from '@/utils/userNames'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'
import { resolveImage } from '@/utils/image'

/* ========== 状态字典（与后端 product-reports 的 status 一一对应） ========== */
const STATUS_LABEL = {
  pending: '待处理',
  approved: '举报成立',
  rejected: '已驳回'
}
const STATUS_TAG = { pending: 'warning', approved: 'success', rejected: 'danger' }

const statusLabel = (s) => STATUS_LABEL[s] || s || '—'
const statusTag = (s) => STATUS_TAG[s] || 'info'

/* ========== 查询参数 ========== */
const queryParams = reactive({
  keyword: '',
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
    const res = await getProductReportList(params)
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

/* ========== 详情 ========== */
const detailVisible = ref(false)
const detailData = ref(null)
const detailLoading = ref(false)
/** 审核人姓名（实体只存 reviewedBy，名字要现查） */
const reviewerName = ref('')

const handleView = async (row) => {
  detailData.value = { ...row }
  detailVisible.value = true
  detailLoading.value = true
  try {
    const res = await getProductReportDetail(row.id)
    if (res) detailData.value = { ...row, ...res }
  } catch (e) {
    // 详情拉取失败就沿用列表快照，不打断查看
  } finally {
    detailLoading.value = false
  }
  // 审核人只存了 id，补一次名字解析（查不到就由模板退回显示 ID）
  reviewerName.value = ''
  const map = await resolveUserNames([detailData.value?.reviewedBy])
  reviewerName.value = map.get(Number(detailData.value?.reviewedBy)) || ''
}

/* ========== 审核 ========== */
const reviewVisible = ref(false)
const reviewing = ref(false)
const reviewFormRef = ref()
const reviewForm = reactive({
  id: null,
  productName: '',
  action: 'approve',
  remark: ''
})

const reviewRules = {
  remark: [
    {
      // 通过时备注选填（留档说明），驳回时是必填（得写清楚为什么不成立）
      validator: (_rule, value, callback) => {
        if (reviewForm.action === 'reject' && !String(value || '').trim()) {
          return callback(new Error('驳回时必须填写理由'))
        }
        return callback()
      }
    }
  ]
}

const openReview = (row, action) => {
  reviewForm.id = row.id
  reviewForm.productName = row.productName
  reviewForm.action = action
  reviewForm.remark = ''
  reviewVisible.value = true
  // destroy-on-close 下规则里的 action 判断要等表单挂载后再清一次校验态
  reviewFormRef.value?.clearValidate?.()
}

/** 弹窗里切换「通过 / 驳回」时，校验提示要跟着换，重新校验一次备注框 */
const onActionChange = () => {
  reviewFormRef.value?.validateField?.('remark').catch(() => {})
}

const submitReview = async () => {
  const valid = await reviewFormRef.value?.validate().catch(() => false)
  if (!valid || reviewing.value) return

  reviewing.value = true
  try {
    const res = await reviewProductReport(reviewForm.id, {
      action: reviewForm.action,
      // 空串不发给后端：后端 @IsOptional + @Transform 已兜底，前端也保持干净
      remark: reviewForm.remark.trim() || undefined
    })
    ElMessage.success(
      reviewForm.action === 'approve' ? '已确认举报成立' : '已驳回该举报'
    )
    reviewVisible.value = false
    await fetchList()
    // 详情弹窗开着的话同步刷新，免得还显示「待处理」和旧按钮
    if (detailVisible.value && detailData.value?.id === reviewForm.id) {
      const fresh = await getProductReportDetail(reviewForm.id).catch(() => null)
      if (fresh) detailData.value = { ...detailData.value, ...fresh }
    }
  } catch (e) {
    // 错误提示已由响应拦截器统一处理
  } finally {
    reviewing.value = false
  }
}

onMounted(() => {
  fetchList()
})
</script>

<template>
  <div class="reports-page">
    <!-- 搜索筛选栏 -->
    <div class="search-bar">
      <el-form :inline="true" class="search-form">
        <el-form-item label="关键词">
          <el-input
            v-model="queryParams.keyword"
            placeholder="商品名称 / 举报人 / 举报类型"
            clearable
            style="width: 220px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="queryParams.status" placeholder="全部" clearable style="width: 140px">
            <el-option label="待处理" value="pending" />
            <el-option label="举报成立" value="approved" />
            <el-option label="已驳回" value="rejected" />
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
        <span class="panel-title">商品举报</span>
        <div class="total-chip">举报总数 <b>{{ total }}</b> 条</div>
      </div>
      <el-table
        v-loading="loading"
        :data="tableData"
        stripe
        style="width: 100%"
        empty-text="暂无举报"
      >
        <el-table-column label="商品" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">
            <div class="product-cell">
              <img v-if="row.productImage" :src="resolveImage(row.productImage)" class="p-thumb" alt="" />
              <span v-else class="p-thumb p-thumb-empty">无图</span>
              <span class="p-name">{{ row.productName || `商品#${row.productId}` }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="商家" min-width="110" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.merchantName || (row.merchantId ? `商家#${row.merchantId}` : '—') }}
          </template>
        </el-table-column>
        <el-table-column prop="reason" label="举报类型" min-width="120" show-overflow-tooltip />
        <el-table-column label="举报人" min-width="100" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.reporterName || row.username || `用户#${row.userId}` }}
          </template>
        </el-table-column>
        <el-table-column label="补充说明" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">
            <span v-if="row.detail">{{ row.detail }}</span>
            <span v-else class="muted-text">—</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTag(row.status)" effect="light" size="small">
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="举报时间" min-width="140">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right" align="center">
          <template #default="{ row }">
            <el-button type="primary" link :icon="View" @click="handleView(row)">详情</el-button>
            <el-button
              v-if="row.status === 'pending'"
              type="success"
              link
              @click="openReview(row, 'approve')"
            >
              审核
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

    <!-- 举报详情弹窗 -->
    <el-dialog
      v-model="detailVisible"
      width="620px"
      align-center
      destroy-on-close
      class="report-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>举报详情</h3>
            <p>举报 #{{ detailData?.id || '—' }}</p>
          </div>
          <el-tag v-if="detailData" :type="statusTag(detailData.status)" effect="light" size="small">
            {{ statusLabel(detailData.status) }}
          </el-tag>
        </div>
      </template>

      <div v-if="detailData" v-loading="detailLoading" class="detail-body">
        <!-- 被举报商品 -->
        <div class="detail-section-title">被举报商品</div>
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
          <el-descriptions-item label="商家">
            {{ detailData.merchantName || (detailData.merchantId ? `商家#${detailData.merchantId}` : '—') }}
          </el-descriptions-item>
        </el-descriptions>

        <!-- 举报信息 -->
        <div class="detail-section-title">举报信息</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="举报类型">{{ detailData.reason || '—' }}</el-descriptions-item>
          <el-descriptions-item label="举报时间">{{ formatTime(detailData.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="举报人">
            {{ detailData.reporterName || detailData.username || `用户#${detailData.userId}` }}
          </el-descriptions-item>
          <el-descriptions-item label="账号">
            <span class="mono-text">@{{ detailData.username || '—' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="补充说明" :span="2">
            <span v-if="detailData.detail">{{ detailData.detail }}</span>
            <span v-else class="muted-text">未填写</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- 审核信息 -->
        <div class="detail-section-title">审核信息</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="审核状态">{{ statusLabel(detailData.status) }}</el-descriptions-item>
          <el-descriptions-item label="审核时间">{{ formatTime(detailData.reviewedAt) }}</el-descriptions-item>
          <el-descriptions-item label="审核人">
            <template v-if="detailData.reviewedBy">
              <span v-if="reviewerName">{{ reviewerName }}</span>
              <span v-else class="muted-text">ID {{ detailData.reviewedBy }}</span>
            </template>
            <span v-else class="muted-text">{{ detailData.status === 'pending' ? '尚未审核' : '未记录' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="审核备注">
            <span v-if="detailData.reviewRemark">{{ detailData.reviewRemark }}</span>
            <span v-else class="muted-text">{{ detailData.status === 'pending' ? '尚未审核' : '无' }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <div v-if="detailData.status === 'pending'" class="review-tip">
          <el-icon class="review-icon"><InfoFilled /></el-icon>
          <div>
            <p class="review-main">审核仅记录结论（举报成立 / 驳回），不会自动下架商品。</p>
            <p class="review-sub">如需处理商品，请在商品管理中另行操作。</p>
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <template v-if="detailData?.status === 'pending'">
          <el-button type="danger" plain @click="openReview(detailData, 'reject')">驳回</el-button>
          <el-button type="primary" @click="openReview(detailData, 'approve')">举报成立</el-button>
        </template>
      </template>
    </el-dialog>

    <!-- 审核弹窗 -->
    <el-dialog
      v-model="reviewVisible"
      width="460px"
      align-center
      destroy-on-close
      class="report-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>审核举报</h3>
            <p>{{ reviewForm.productName || `举报 #${reviewForm.id}` }}</p>
          </div>
        </div>
      </template>

      <el-form ref="reviewFormRef" :model="reviewForm" :rules="reviewRules" label-width="88px">
        <el-form-item label="审核结果">
          <el-radio-group v-model="reviewForm.action" @change="onActionChange">
            <el-radio-button value="approve">举报成立</el-radio-button>
            <el-radio-button value="reject">驳回</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="审核备注" prop="remark">
          <el-input
            v-model="reviewForm.remark"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            :placeholder="
              reviewForm.action === 'reject'
                ? '请填写驳回理由（会留档）'
                : '选填：审核说明'
            "
          />
        </el-form-item>
      </el-form>

      <div class="review-notice" :class="{ 'is-danger': reviewForm.action === 'reject' }">
        {{ reviewForm.action === 'reject'
          ? '驳回后本条举报关闭，不再受理。'
          : '确认举报成立后仅记录审核结论，不自动下架商品。' }}
      </div>

      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button
          :type="reviewForm.action === 'reject' ? 'danger' : 'primary'"
          :loading="reviewing"
          @click="submitReview"
        >
          {{ reviewForm.action === 'reject' ? '确认驳回' : '确认成立' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.reports-page {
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

/* 审核弹窗提示条 */
.review-notice {
  margin-top: 4px;
  padding: 9px 12px;
  border-radius: 8px;
  background: #f6f9ff;
  border: 1px solid #dbe8ff;
  color: #3b6ea5;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.review-notice.is-danger {
  background: #fef0f0;
  border-color: #fbd6d6;
  color: #b4534f;
}

.muted-text {
  color: #a8abb2;
}

.mono-text {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
}
</style>