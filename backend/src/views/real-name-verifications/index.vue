<script lang="js" setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getRealNameVerificationList,
  getRealNameVerificationDetail,
  reviewRealNameVerification
} from '@/api/realNameVerification'
import { Search, Refresh, View, InfoFilled } from '@element-plus/icons-vue'
import { formatTime } from '@/utils/format'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'

/* ========== 口径字典（与后端 real-name-verifications 的 status 一一对应） ========== */
const STATUS_LABEL = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回'
}
const STATUS_TAG = { pending: 'warning', approved: 'success', rejected: 'danger' }

const statusLabel = (s) => STATUS_LABEL[s] || s || '—'
const statusTag = (s) => STATUS_TAG[s] || 'info'

/* ========== 图片地址处理 ==========
   后端存的证件照是 /uploads/xxx 相对路径，需要补成可访问地址才能预览。
   与 products 页同一套写法：从 VITE_BASE_API 里剥掉结尾的 /api 得到服务端根。 */
const apiBase = import.meta.env.VITE_BASE_API || '/api'
const serverBase = apiBase.replace(/\/api\/?$/, '')
const resolveImage = (url) => {
  if (!url) return ''
  if (/^https?:\/\//.test(url)) return url
  return serverBase + (url.startsWith('/') ? url : '/' + url)
}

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
    // 空筛选整条剔除，别把空串发给后端（后端 @IsIn 会被空串挡成 400）
    const params = { ...queryParams }
    if (!params.keyword) delete params.keyword
    if (!params.status) delete params.status
    const res = await getRealNameVerificationList(params)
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

const handleView = async (row) => {
  detailData.value = { ...row }
  detailVisible.value = true
  detailLoading.value = true
  try {
    // ⚠ 详情接口是唯一返回**完整身份证号**的地方（管理员要拿它和证件照逐位核对）
    const res = await getRealNameVerificationDetail(row.id)
    if (res) detailData.value = { ...row, ...res }
  } catch (e) {
    // 详情拉取失败就沿用列表快照，不打断查看
  } finally {
    detailLoading.value = false
  }
}

/** 证件照预览（审核的核心动作就是看这两张） */
const previewList = computed(() => {
  const r = detailData.value
  if (!r) return []
  return [resolveImage(r.idCardFront), resolveImage(r.idCardBack)].filter(Boolean)
})

/** 操作日志动作 → 时间线标题 */
const LOG_TITLES = {
  submit: '提交实名认证',
  resubmit: '重新提交认证',
  reject: '审核驳回',
  approve: '审核通过 · 已实名'
}

/** 把一条操作日志转成时间线条目 */
const logToItem = (log) => {
  const parts = []
  // 姓名变更提示：被驳回后重新提交时，用户可能改了姓名
  if (log.realName) parts.push(`姓名：${log.realName}`)
  if (log.remark) {
    parts.push(`${log.action === 'reject' ? '驳回理由' : '审核备注'}：${log.remark}`)
  }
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
 * 优先照后端记的操作日志（logs）渲染：**驳回后重新提交是在同一条记录上改**，
 * 姓名、证件照都会被最新一次覆盖 —— 只有 logs 里留着历次提交与驳回的原文，
 * 所以管理端要看到完整轨迹就得走这条。
 */
const timeline = computed(() => {
  const r = detailData.value
  if (!r) return []

  const logs = Array.isArray(r.logs) ? r.logs : []
  const items = logs.map(logToItem)
  if (r.status === 'pending') {
    items.push({
      title: '等待管理员审核',
      time: '—',
      desc: '审核通过后用户即完成实名认证，无需再做其他操作',
      pending: true
    })
  }
  return items
})

/* ========== 审核 ========== */
const reviewVisible = ref(false)
const reviewing = ref(false)
const reviewFormRef = ref()
const reviewForm = reactive({
  id: null,
  realName: '',
  username: '',
  action: 'approve',
  remark: ''
})

const reviewRules = {
  remark: [
    {
      // 通过时备注选填（给用户的说明），驳回时是必填（用户得知道为什么、改哪儿）
      validator: (_rule, value, callback) => {
        if (reviewForm.action === 'reject' && !String(value || '').trim()) {
          return callback(new Error('驳回时必须填写理由，用户需要知道改哪里'))
        }
        return callback()
      }
    }
  ]
}

const openReview = (row, action) => {
  reviewForm.id = row.id
  reviewForm.realName = row.realName
  reviewForm.username = row.username || `用户#${row.userId}`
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
    await reviewRealNameVerification(reviewForm.id, {
      action: reviewForm.action,
      // 空串不发给后端：后端 @IsOptional + @Transform 已兜底，前端也保持干净
      remark: reviewForm.remark.trim() || undefined
    })
    ElMessage.success(
      reviewForm.action === 'approve'
        ? '已通过，真实姓名已同步到该用户的账号资料'
        : '已驳回该实名认证申请'
    )
    reviewVisible.value = false
    await fetchList()
    // 详情弹窗开着的话同步刷新，免得还显示「待审核」和旧按钮
    if (detailVisible.value && detailData.value?.id === reviewForm.id) {
      const fresh = await getRealNameVerificationDetail(reviewForm.id).catch(() => null)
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
  <div class="rn-page">
    <!-- 搜索筛选栏 -->
    <div class="search-bar">
      <el-form :inline="true" class="search-form">
        <el-form-item label="关键词">
          <el-input
            v-model="queryParams.keyword"
            placeholder="真实姓名 / 账号名"
            clearable
            style="width: 240px"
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
        <span class="panel-title">实名认证申请</span>
        <div class="total-chip">申请总数 <b>{{ total }}</b> 条</div>
      </div>
      <el-table
        v-loading="loading"
        :data="tableData"
        stripe
        style="width: 100%"
        empty-text="暂无实名认证申请"
      >
        <el-table-column label="申请人" min-width="130" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="mono-text">@{{ row.username || `用户#${row.userId}` }}</span>
          </template>
        </el-table-column>
        <el-table-column label="真实姓名" min-width="110" show-overflow-tooltip>
          <template #default="{ row }">
            <b class="name-text">{{ row.realName || '—' }}</b>
          </template>
        </el-table-column>
        <el-table-column label="人脸核验" min-width="95" align="center">
          <template #default="{ row }">
            <el-tag v-if="row.faceVerified" type="success" effect="light" size="small">已核验</el-tag>
            <el-tag v-else type="info" effect="light" size="small">未核验</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="提交次数" min-width="90" align="center">
          <template #default="{ row }">
            <span :class="{ 'muted-text': Number(row.submitCount) <= 1 }">
              {{ row.submitCount || 1 }} 次
            </span>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="80" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTag(row.status)" effect="light" size="small">
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="提交时间" min-width="150">
          <template #default="{ row }">{{ formatTime(row.lastSubmittedAt || row.createdAt) }}</template>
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

    <!-- 详情弹窗 -->
    <el-dialog
      v-model="detailVisible"
      width="720px"
      align-center
      destroy-on-close
      class="rn-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>实名认证详情</h3>
            <p>申请人：@{{ detailData?.username || `用户#${detailData?.userId ?? '—'}` }}</p>
          </div>
          <el-tag v-if="detailData" :type="statusTag(detailData.status)" effect="light" size="small">
            {{ statusLabel(detailData.status) }}
          </el-tag>
        </div>
      </template>

      <div v-if="detailData" v-loading="detailLoading" class="detail-body">
        <!-- 概览 -->
        <div class="hero-card">
          <div class="hero-left">
            <span class="hero-label">真实姓名</span>
            <span class="hero-status">{{ detailData.realName || '—' }}</span>
          </div>
          <div class="hero-amount">
            <span class="hero-amount-label">最近提交</span>
            <span class="hero-amount-value is-muted">
              {{ formatTime(detailData.lastSubmittedAt || detailData.createdAt) }}
            </span>
          </div>
        </div>

        <!-- ① 证件信息：审核的核心 —— 号码与证件照必须逐位对得上 -->
        <div class="detail-section-title">
          证件信息
          <span class="section-extra">请核对号码与证件照是否一致</span>
        </div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="真实姓名">{{ detailData.realName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="账号ID">{{ detailData.userId ?? '—' }}</el-descriptions-item>
          <el-descriptions-item label="身份证号" :span="2">
            <span class="id-text tnum">{{ detailData.idCardNo || '—' }}</span>
            <el-tag type="danger" effect="plain" size="small" class="sensitive-tag">敏感信息</el-tag>
          </el-descriptions-item>
        </el-descriptions>

        <div class="photo-row">
          <div v-for="(p, i) in ['idCardFront', 'idCardBack']" :key="p" class="photo-cell">
            <span class="photo-cap">{{ i === 0 ? '人像面' : '国徽面' }}</span>
            <el-image
              v-if="detailData[p]"
              class="photo-img"
              :src="resolveImage(detailData[p])"
              :preview-src-list="previewList"
              :initial-index="i"
              fit="cover"
              preview-teleported
            >
              <template #error>
                <div class="photo-err">加载失败</div>
              </template>
            </el-image>
            <div v-else class="photo-empty">未上传</div>
          </div>
        </div>

        <!-- ② 核验情况 -->
        <div class="detail-section-title">核验情况</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="人脸核验">
            <el-tag v-if="detailData.faceVerified" type="success" effect="light" size="small">
              已通过
            </el-tag>
            <el-tag v-else type="warning" effect="light" size="small">未核验</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="核验时间">
            {{ detailData.faceVerifiedAt ? formatTime(detailData.faceVerifiedAt) : '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="提交次数" :span="2">
            {{ detailData.submitCount || 1 }} 次
            <span v-if="Number(detailData.submitCount) > 1" class="muted-text">
              （曾被驳回后重新提交，历次记录见下方「处理进度」）
            </span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- ③ 审核信息 -->
        <div class="detail-section-title">审核信息</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="审核状态">{{ statusLabel(detailData.status) }}</el-descriptions-item>
          <el-descriptions-item label="审核时间">{{ formatTime(detailData.reviewedAt) }}</el-descriptions-item>
          <el-descriptions-item label="审核人ID">{{ detailData.reviewedBy ?? '—' }}</el-descriptions-item>
          <el-descriptions-item label="认证结果">
            <span v-if="detailData.status === 'approved'" class="ok-text">已实名</span>
            <span v-else class="muted-text">—</span>
          </el-descriptions-item>
          <el-descriptions-item label="审核备注" :span="2">
            <span v-if="detailData.reviewRemark">{{ detailData.reviewRemark }}</span>
            <span v-else class="muted-text">{{ detailData.status === 'pending' ? '尚未审核' : '无' }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- ④ 处理进度 -->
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
              审核通过后<strong>真实姓名会同步写入该用户的账号资料</strong>，用户端「我的信息 / 设置」随即显示「已认证」。
            </p>
            <p class="review-sub">驳回时请写明理由，用户会看到并据此修改后重新提交。</p>
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <template v-if="detailData?.status === 'pending'">
          <el-button type="danger" plain @click="openReview(detailData, 'reject')">驳回</el-button>
          <el-button type="primary" @click="openReview(detailData, 'approve')">通过认证</el-button>
        </template>
      </template>
    </el-dialog>

    <!-- 审核弹窗 -->
    <el-dialog
      v-model="reviewVisible"
      width="480px"
      align-center
      destroy-on-close
      class="rn-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>审核实名认证</h3>
            <p>{{ reviewForm.realName }} · @{{ reviewForm.username }}</p>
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
            maxlength="500"
            show-word-limit
            :placeholder="
              reviewForm.action === 'reject'
                ? '请填写驳回理由（会展示给用户，例如「证件照模糊，请重新上传」）'
                : '选填：给用户的说明'
            "
          />
        </el-form-item>
      </el-form>

      <div class="review-notice" :class="{ 'is-danger': reviewForm.action === 'reject' }">
        {{ reviewForm.action === 'reject'
          ? '驳回后用户可修改资料重新提交（同一条记录，提交次数 +1）；认证状态保持未认证。'
          : '通过后立即完成实名认证，并把真实姓名同步到该用户的账号资料；用户端随即显示「已认证」。' }}
      </div>

      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button
          :type="reviewForm.action === 'reject' ? 'danger' : 'primary'"
          :loading="reviewing"
          @click="submitReview"
        >
          {{ reviewForm.action === 'reject' ? '确认驳回' : '确认通过' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供 */
.rn-page {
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

.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

.name-text {
  color: #1f2937;
}

/* ===== 详情弹窗 ===== */
.detail-body {
  max-height: 66vh;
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

.section-extra {
  margin-left: 8px;
  font-weight: 400;
  font-size: var(--app-fs-xs);
  color: #8c939d;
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

/* 身份证号：等宽字体 + 字距，方便与证件照逐位比对 */
.id-text {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-weight: 600;
  letter-spacing: 0.5px;
  color: #1f2937;
}

.sensitive-tag {
  margin-left: 10px;
  vertical-align: middle;
}

/* ===== 证件照 ===== */
.photo-row {
  display: flex;
  gap: 16px;
  margin-top: 12px;
}

.photo-cell {
  flex: 1;
  min-width: 0;
}

.photo-cap {
  display: block;
  margin-bottom: 6px;
  font-size: var(--app-fs-xs);
  color: #6b7280;
}

.photo-img {
  width: 100%;
  height: 150px;
  border-radius: 8px;
  border: 1px solid #ebeef5;
  background: #fafafa;
  cursor: zoom-in;
}

.photo-empty,
.photo-err {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 150px;
  border-radius: 8px;
  border: 1px dashed #dcdfe6;
  background: #fafafa;
  color: #a8abb2;
  font-size: var(--app-fs-xs);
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

.ok-text {
  color: #67c23a;
  font-weight: 600;
}

.mono-text {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
}

/* 窄屏：概览条与证件照收成一列 */
@media (max-width: 768px) {
  .hero-card {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }

  .hero-amount {
    text-align: left;
  }

  .photo-row {
    flex-direction: column;
  }
}
</style>
