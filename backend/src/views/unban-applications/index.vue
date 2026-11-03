<script lang="js" setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getUnbanApplicationList,
  getUnbanApplicationDetail,
  reviewUnbanApplication
} from '@/api/unbanApplication'
import { Search, Refresh, View, InfoFilled } from '@element-plus/icons-vue'
import { formatTime } from '@/utils/format'
import { resolveUserNames } from '@/utils/userNames'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'

/* ========== 口径字典（与后端 unban-applications 的 status 一一对应） ========== */
const STATUS_LABEL = {
  pending: '待审核',
  approved: '已通过',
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
    const res = await getUnbanApplicationList(params)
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
    const res = await getUnbanApplicationDetail(row.id)
    if (res) detailData.value = { ...row, ...res }
  } catch (e) {
    // 详情拉取失败就沿用列表快照，不打断查看
  } finally {
    detailLoading.value = false
  }
  // 审核人原来只显示裸 ID，这里补成名字（查不到就退回 ID）
  reviewerName.value = ''
  const map = await resolveUserNames([detailData.value?.reviewedBy])
  reviewerName.value = map.get(Number(detailData.value?.reviewedBy)) || ''
}

/** 操作日志动作 → 时间线标题 */
const LOG_TITLES = {
  submit: '提交解禁申请',
  resubmit: '重新提交申请',
  reject: '审核驳回',
  approve: '审核通过 · 账号已解封'
}

/** 把一条操作日志转成时间线条目 */
const logToItem = (log) => {
  const isSubmit = log.action === 'submit' || log.action === 'resubmit'
  const parts = []
  if (log.note) parts.push(log.note)
  if (log.reason) parts.push(`申请说明：${log.reason}`)
  if (log.remark) {
    parts.push(`${log.action === 'reject' ? '驳回理由' : '审核备注'}：${log.remark}`)
  }
  if (Number(log.restoredCount) > 0) {
    parts.push(`已恢复 ${log.restoredCount} 件封禁时下架的商品`)
  }
  if (isSubmit && log.phone) parts.push(`联系电话：${log.phone}`)
  return {
    title: LOG_TITLES[log.action] || '操作记录',
    time: formatTime(log.at),
    desc: parts.join('；'),
    operator: log.actorName ? `@${log.actorName}` : ''
  }
}

/**
 * 处理进度时间线。
 *
 * 优先照后端记的操作日志（logs）渲染：**驳回后重新提交是在同一条单子上改**，
 * 申请说明、审核备注都会被最新一次覆盖 —— 只有 logs 里留着历次提交与驳回的原文，
 * 所以管理端要看到完整轨迹就得走这条。
 * logs 为空的是本次加列之前的老数据，回退到「按 status 拼两三条」的旧逻辑。
 */
const timeline = computed(() => {
  const r = detailData.value
  if (!r) return []

  const logs = Array.isArray(r.logs) ? r.logs : []
  if (logs.length) {
    const items = logs.map(logToItem)
    if (r.status === 'pending') {
      items.push({
        title: '等待管理员审核',
        time: '—',
        desc: '审核通过后账号立即解除封禁，无需再走其他流程',
        pending: true
      })
    }
    return items
  }

  // ---- 回退：没有日志的历史数据 ----
  const items = [
    {
      title: '提交解禁申请',
      time: formatTime(r.createdAt),
      desc: `${r.merchantName || r.username || '商家'}（@${r.username || '—'}）提交了申诉`
    }
  ]
  if (r.status === 'pending') {
    items.push({
      title: '等待管理员审核',
      time: '—',
      desc: '审核通过后账号立即解除封禁，无需再走其他流程',
      pending: true
    })
    return items
  }
  if (r.status === 'approved') {
    items.push({
      title: '审核通过 · 账号已解封',
      time: formatTime(r.reviewedAt),
      desc:
        (r.reviewRemark ? r.reviewRemark + '；' : '') +
        (Number(r.restoredCount) > 0
          ? `已恢复 ${r.restoredCount} 件封禁时下架的商品`
          : '该商家没有需要恢复上架的商品')
    })
    return items
  }
  items.push({
    title: '已驳回',
    time: formatTime(r.reviewedAt),
    desc: r.reviewRemark || ''
  })
  return items
})

/* ========== 审核 ========== */
const reviewVisible = ref(false)
const reviewing = ref(false)
const reviewFormRef = ref()
const reviewForm = reactive({
  id: null,
  applicationNo: '',
  merchantName: '',
  action: 'approve',
  remark: ''
})

const reviewRules = {
  remark: [
    {
      // 通过时备注选填（给商家的说明），驳回时是必填（商家得知道为什么）
      validator: (_rule, value, callback) => {
        if (reviewForm.action === 'reject' && !String(value || '').trim()) {
          return callback(new Error('驳回时必须填写理由，商家需要知道原因'))
        }
        return callback()
      }
    }
  ]
}

const openReview = (row, action) => {
  reviewForm.id = row.id
  reviewForm.applicationNo = row.applicationNo
  reviewForm.merchantName = row.merchantName || row.username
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
    const res = await reviewUnbanApplication(reviewForm.id, {
      action: reviewForm.action,
      // 空串不发给后端：后端 @IsOptional + @Transform 已兜底，前端也保持干净
      remark: reviewForm.remark.trim() || undefined
    })
    if (reviewForm.action === 'approve') {
      const count = Number(res?.restoredCount) || 0
      ElMessage.success(
        count > 0
          ? `已通过，账号已解封，并恢复 ${count} 件下架商品`
          : '已通过，账号已解封'
      )
    } else {
      ElMessage.success('已驳回该申请')
    }
    reviewVisible.value = false
    await fetchList()
    // 详情弹窗开着的话同步刷新，免得还显示「待审核」和旧按钮
    if (detailVisible.value && detailData.value?.id === reviewForm.id) {
      const fresh = await getUnbanApplicationDetail(reviewForm.id).catch(() => null)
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
  <div class="unban-page">
    <!-- 搜索筛选栏 -->
    <div class="search-bar">
      <el-form :inline="true" class="search-form">
        <el-form-item label="关键词">
          <el-input
            v-model="queryParams.keyword"
            placeholder="申请单号 / 商家账号 / 店铺名 / 电话"
            clearable
            style="width: 260px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="queryParams.status" placeholder="全部" clearable style="width: 140px">
            <el-option label="待审核" value="pending" />
            <el-option label="已通过" value="approved" />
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
        <span class="panel-title">商家解禁申请</span>
        <div class="total-chip">申请总数 <b>{{ total }}</b> 条</div>
      </div>
      <el-table
        v-loading="loading"
        :data="tableData"
        stripe
        style="width: 100%"
        empty-text="暂无解禁申请"
      >
        <el-table-column prop="applicationNo" label="申请单号" min-width="140" show-overflow-tooltip />
        <el-table-column label="店铺名称" min-width="130" show-overflow-tooltip>
          <template #default="{ row }">{{ row.merchantName || '—' }}</template>
        </el-table-column>
        <el-table-column label="商家账号" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="mono-text">@{{ row.username || `用户#${row.userId}` }}</span>
          </template>
        </el-table-column>
        <el-table-column label="联系电话" min-width="115" show-overflow-tooltip>
          <template #default="{ row }">{{ row.phone || '—' }}</template>
        </el-table-column>
        <el-table-column label="封禁理由" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">
            <span :class="{ 'muted-text': !row.banReason }">{{ row.banReason || '未记录' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="80" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTag(row.status)" effect="light" size="small">
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="申请时间" min-width="150">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right" align="center">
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

    <!-- 申请详情弹窗 -->
    <el-dialog
      v-model="detailVisible"
      width="680px"
      align-center
      destroy-on-close
      class="unban-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>解禁申请详情</h3>
            <p>申请单号：{{ detailData?.applicationNo || '—' }}</p>
          </div>
          <el-tag v-if="detailData" :type="statusTag(detailData.status)" effect="light" size="small">
            {{ statusLabel(detailData.status) }}
          </el-tag>
        </div>
      </template>

      <div v-if="detailData" v-loading="detailLoading" class="detail-body">
        <!-- 店铺 + 状态概览 -->
        <div class="hero-card">
          <div class="hero-left">
            <span class="hero-label">申请商家</span>
            <span class="hero-status">{{ detailData.merchantName || detailData.username || '—' }}</span>
          </div>
          <div class="hero-amount">
            <span class="hero-amount-label">提交时间</span>
            <span class="hero-amount-value is-muted">{{ formatTime(detailData.createdAt) }}</span>
          </div>
        </div>

        <!-- ① 账号信息 -->
        <div class="detail-section-title">账号信息</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="商家账号">
            <span class="mono-text">@{{ detailData.username || '—' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="账号ID">{{ detailData.userId ?? '—' }}</el-descriptions-item>
          <el-descriptions-item label="店铺名称">{{ detailData.merchantName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="所属店主">
            <span v-if="detailData.shopOwnerId">
              #{{ detailData.shopOwnerId }}
              <span v-if="Number(detailData.shopOwnerId) === Number(detailData.userId)" class="muted-text">
                （本账号即店主）
              </span>
              <span v-else class="muted-text">（员工账号）</span>
            </span>
            <span v-else class="muted-text">—</span>
          </el-descriptions-item>
          <el-descriptions-item label="联系电话" :span="2">
            <span v-if="detailData.phone">{{ detailData.phone }}</span>
            <span v-else class="muted-text">未填写</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- ② 封禁信息（提交当刻的快照） -->
        <div class="detail-section-title">封禁信息</div>
        <div class="ban-block">
          <p class="ban-block-reason">
            <span class="ban-block-label">封禁理由</span>
            {{ detailData.banReason || '未记录' }}
          </p>
          <p class="ban-block-time">封禁时间：{{ formatTime(detailData.bannedAt) }}</p>
          <p class="ban-block-hint">
            此为该商家提交申请时的记录。审核通过后账号会被解封，原有的封禁理由与时间一并清空，因此这里保留一份快照。
          </p>
        </div>

        <!-- ③ 申请说明（当前生效的这一版；历次版本见下方「处理进度」） -->
        <div class="detail-section-title">
          申请说明
          <span v-if="Number(detailData.submitCount) > 1" class="section-extra">
            第 {{ detailData.submitCount }} 次提交
          </span>
        </div>
        <div class="reason-block">{{ detailData.reason || '—' }}</div>
        <p v-if="Number(detailData.submitCount) > 1" class="section-hint">
          该商家被驳回后仍在原单上重新提交（单号不变），历次申请说明与驳回理由见下方「处理进度」。
        </p>

        <!-- ④ 审核信息 -->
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
          <el-descriptions-item label="恢复商品数">
            <span v-if="detailData.status === 'approved'">{{ detailData.restoredCount ?? 0 }} 件</span>
            <span v-else class="muted-text">—</span>
          </el-descriptions-item>
          <el-descriptions-item label="审核备注" :span="2">
            <span v-if="detailData.reviewRemark">{{ detailData.reviewRemark }}</span>
            <span v-else class="muted-text">{{ detailData.status === 'pending' ? '尚未审核' : '无' }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- ⑤ 处理进度：后端记录的操作日志（首次提交 / 每次重新提交 / 每次审核） -->
        <div class="detail-section-title">
          处理进度
          <span v-if="Number(detailData.submitCount) > 1" class="section-extra">
            共提交 {{ detailData.submitCount }} 次
          </span>
        </div>
        <ul class="timeline">
          <li v-for="(item, i) in timeline" :key="i" :class="{ waiting: item.pending }">
            <span class="tl-dot"></span>
            <div class="tl-main">
              <span class="tl-title">{{ item.title }}</span>
              <span v-if="item.operator" class="tl-operator">{{ item.operator }}</span>
              <span class="tl-time">{{ item.time }}</span>
              <p v-if="item.desc" class="tl-desc">{{ item.desc }}</p>
            </div>
          </li>
        </ul>

        <div v-if="detailData.status === 'pending'" class="review-tip">
          <el-icon class="review-icon"><InfoFilled /></el-icon>
          <div>
            <p class="review-main">
              审核通过会<strong>立即解除该商家账号的封禁</strong>，商家不必再做其他操作。
            </p>
            <p class="review-sub">封禁时被牵连下架的商品会一并恢复上架（库存为 0 的除外）。</p>
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <template v-if="detailData?.status === 'pending'">
          <el-button type="danger" plain @click="openReview(detailData, 'reject')">驳回</el-button>
          <el-button type="primary" @click="openReview(detailData, 'approve')">通过并解封</el-button>
        </template>
      </template>
    </el-dialog>

    <!-- 审核弹窗 -->
    <el-dialog
      v-model="reviewVisible"
      width="480px"
      align-center
      destroy-on-close
      class="unban-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>审核解禁申请</h3>
            <p>{{ reviewForm.merchantName }} · {{ reviewForm.applicationNo }}</p>
          </div>
        </div>
      </template>

      <el-form ref="reviewFormRef" :model="reviewForm" :rules="reviewRules" label-width="88px">
        <el-form-item label="审核结果">
          <el-radio-group v-model="reviewForm.action" @change="onActionChange">
            <el-radio-button value="approve">通过</el-radio-button>
            <el-radio-button value="reject">驳回</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="审核备注" prop="remark">
          <el-input
            v-model="reviewForm.remark"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            :placeholder="
              reviewForm.action === 'reject'
                ? '请填写驳回理由（会展示给商家）'
                : '选填：给商家的说明'
            "
          />
        </el-form-item>
      </el-form>

      <div class="review-notice" :class="{ 'is-danger': reviewForm.action === 'reject' }">
        {{ reviewForm.action === 'reject'
          ? '驳回后商家可修改说明重新提交；本条申请不再受理，账号保持封禁。'
          : '通过后立即解除该商家账号的封禁，并恢复封禁时下架的商品（库存为 0 的除外）。' }}
      </div>

      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button
          :type="reviewForm.action === 'reject' ? 'danger' : 'primary'"
          :loading="reviewing"
          @click="submitReview"
        >
          {{ reviewForm.action === 'reject' ? '确认驳回' : '确认通过并解封' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供 */
.unban-page {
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
  word-break: break-all;
}

.hero-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 18px;
  margin-bottom: 16px;
  border-radius: 10px;
  background: #f7f9fd;
  border: 1px solid #e8eefb;
}

.hero-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.hero-label {
  color: #909399;
  font-size: var(--app-fs-xs);
}

.hero-status {
  font-size: var(--app-fs-xl);
  font-weight: 700;
  color: #1f2937;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hero-amount {
  text-align: right;
  flex-shrink: 0;
}

.hero-amount-label {
  display: block;
  color: #909399;
  font-size: var(--app-fs-xs);
}

.hero-amount-value {
  margin-top: 2px;
  color: #fa8c16;
  font-size: var(--app-fs-xl);
  font-weight: 700;
}

.hero-amount-value.is-muted {
  color: #606266;
  font-size: var(--app-fs-md);
}

.detail-section-title {
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: #303133;
  margin: 18px 0 12px;
  padding-left: 10px;
  border-left: 3px solid #409eff;
}

/* 区块标题右侧的小补充（如「共提交 3 次」） */
.section-extra {
  margin-left: 8px;
  font-weight: 400;
  font-size: var(--app-fs-xs);
  color: #8c939d;
}

/* 区块下的灰色说明文字 */
.section-hint {
  margin: 8px 0 0;
  color: #909399;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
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

/* 封禁信息块：红调，和「申请说明」的蓝调区分开 */
.ban-block {
  padding: 13px 16px;
  border-radius: 10px;
  background: #fef5f4;
  border: 1px solid #fbdcd8;
}

.ban-block-reason {
  margin: 0;
  color: #b4534f;
  font-size: var(--app-fs-sm);
  line-height: 1.6;
  word-break: break-word;
}

.ban-block-label {
  font-weight: 700;
  margin-right: 6px;
}

.ban-block-time {
  margin: 6px 0 0;
  color: #a1797a;
  font-size: var(--app-fs-xs);
  font-variant-numeric: tabular-nums;
}

.ban-block-hint {
  margin: 8px 0 0;
  color: #b09192;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.reason-block {
  padding: 13px 16px;
  border-radius: 10px;
  background: #f6f9ff;
  border: 1px solid #dbe8ff;
  color: #37474f;
  font-size: var(--app-fs-sm);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

/* 时间线 */
.timeline {
  margin: 0;
  padding: 0;
  list-style: none;
}

.timeline li {
  position: relative;
  display: flex;
  gap: 12px;
  padding: 0 0 18px 4px;
}

.timeline li:last-child {
  padding-bottom: 0;
}

.timeline li::before {
  content: '';
  position: absolute;
  left: 7px;
  top: 16px;
  bottom: -2px;
  width: 2px;
  background: #eceef1;
}

.timeline li:last-child::before {
  display: none;
}

.tl-dot {
  flex-shrink: 0;
  width: 12px;
  height: 12px;
  margin-top: 4px;
  border-radius: 50%;
  background: #409eff;
  border: 2px solid #fff;
  box-shadow: 0 0 0 2px rgba(64, 158, 255, 0.25);
  z-index: 1;
}

.timeline li.waiting .tl-dot {
  background: #e6a23c;
  box-shadow: 0 0 0 2px rgba(230, 162, 60, 0.25);
}

.tl-main {
  min-width: 0;
}

.tl-title {
  font-size: var(--app-fs-sm);
  font-weight: 600;
  color: #303133;
}

.timeline li.waiting .tl-title {
  color: #e6a23c;
}

/* 操作人（@账号名）：夹在标题与时间之间的小标签 */
.tl-operator {
  display: inline-block;
  margin-left: 8px;
  padding: 0 6px;
  border-radius: 4px;
  background: #f2f3f5;
  color: #6b7280;
  font-size: var(--app-fs-xxs);
}

.tl-time {
  margin-left: 8px;
  font-size: var(--app-fs-xs);
  color: #a8abb2;
  font-variant-numeric: tabular-nums;
}

.tl-desc {
  margin: 6px 0 0;
  padding: 8px 11px;
  border-radius: 8px;
  background: #fafafa;
  color: #4b5563;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
  word-break: break-all;
}

/* 待审核说明 */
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

/* 窄屏：概览条收成一列 */
@media (max-width: 768px) {
  .detail-desc :deep(.el-descriptions__body .el-descriptions__table) {
    table-layout: auto;
  }

  .hero-card {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }

  .hero-amount {
    text-align: left;
  }
}
</style>
