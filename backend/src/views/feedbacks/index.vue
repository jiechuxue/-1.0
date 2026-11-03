<script lang="js" setup>
/**
 * 意见反馈 · 管理端
 *
 * 买家在移动端「我的 → 意见反馈」提交的建议 / 报障在这里处置：
 * 看内容与截图 → 标记处理中 / 回复并结案。
 *
 * 与「举报管理」的区别：举报针对某件商品，这里针对商城本身，所以没有商品列。
 * 回复内容（reply）会直接展示在买家端的「客服回复」卡片里，状态也共用一套
 * pending / processing / done（见后端 feedbacks 实体）。
 */
import { ref, reactive, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getFeedbackList,
  getFeedbackDetail,
  replyFeedback
} from '@/api/feedback'
import { Search, Refresh, View, InfoFilled, ChatDotRound } from '@element-plus/icons-vue'
import { formatTime } from '@/utils/format'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'
import { resolveImage } from '@/utils/image'

/* ========== 字典（与后端 FEEDBACK_TYPES / FEEDBACK_STATUS 一一对应） ========== */
const TYPE_LABEL = {
  bug: '功能异常',
  suggest: '产品建议',
  purchase: '购买问题',
  other: '其他'
}
const TYPE_ICON = {
  bug: '🐞',
  suggest: '💡',
  purchase: '🛒',
  other: '📝'
}

const STATUS_LABEL = {
  pending: '待处理',
  processing: '处理中',
  done: '已处理'
}
const STATUS_TAG = { pending: 'warning', processing: 'primary', done: 'success' }

const typeLabel = (t) => TYPE_LABEL[t] || t || '—'
const typeIcon = (t) => TYPE_ICON[t] || '📝'
const statusLabel = (s) => STATUS_LABEL[s] || s || '—'
const statusTag = (s) => STATUS_TAG[s] || 'info'

/* ========== 查询参数 ========== */
const queryParams = reactive({
  keyword: '',
  type: '',
  status: '',
  page: 1,
  pageSize: loadPageSize()
})

/* ========== 列表 ========== */
const tableData = ref([])
const total = ref(0)
const loading = ref(false)

const fetchList = async () => {
  loading.value = true
  try {
    // 空筛选整条剔除，别把空串发给后端
    const params = { ...queryParams }
    if (!params.keyword) delete params.keyword
    if (!params.type) delete params.type
    if (!params.status) delete params.status
    const res = await getFeedbackList(params)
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
  queryParams.type = ''
  queryParams.status = ''
  queryParams.page = 1
  fetchList()
}

/** 表格里「状态」那一列点击可快速筛，省得回顶部再选一次 */
const filterByStatus = (s) => {
  queryParams.status = queryParams.status === s ? '' : s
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
    const res = await getFeedbackDetail(row.id)
    if (res) detailData.value = { ...row, ...res }
  } catch (e) {
    // 详情拉取失败就沿用列表快照，不打断查看
  } finally {
    detailLoading.value = false
  }
}

/* ========== 处置（标记处理中 / 回复并结案） ========== */
const replyVisible = ref(false)
const replying = ref(false)
const replyFormRef = ref()
const replyForm = reactive({
  id: null,
  content: '',
  contact: '',
  status: 'done',
  reply: ''
})

const replyRules = {
  reply: [
    {
      // 标为「已处理」必须写回复（买家端会看到）；只标处理中时可以不写
      validator: (_rule, value, callback) => {
        if (replyForm.status === 'done' && !String(value || '').trim()) {
          return callback(new Error('结案时必须填写回复内容'))
        }
        return callback()
      }
    }
  ]
}

const openReply = (row, status = 'done') => {
  replyForm.id = row.id
  replyForm.content = row.content || ''
  replyForm.contact = row.contact || ''
  replyForm.status = status
  // 已有回复（processing 阶段留过话）就带出来，方便补充后结案
  replyForm.reply = row.reply || ''
  replyVisible.value = true
  // destroy-on-close 下规则里的 status 判断要等表单挂载后再清一次校验态
  replyFormRef.value?.clearValidate?.()
}

/** 弹窗里切换「处理中 / 已处理」时，校验提示要跟着换 */
const onStatusChange = () => {
  replyFormRef.value?.validateField?.('reply').catch(() => {})
}

const submitReply = async () => {
  const valid = await replyFormRef.value?.validate().catch(() => false)
  if (!valid || replying.value) return

  replying.value = true
  try {
    const id = replyForm.id
    await replyFeedback(id, {
      status: replyForm.status,
      // 空串不发给后端：后端 @IsOptional 已兜底，前端也保持干净
      reply: replyForm.reply.trim() || undefined
    })
    ElMessage.success(
      replyForm.status === 'done' ? '已回复并结案' : '已标记为处理中'
    )
    replyVisible.value = false
    await fetchList()
    // 详情弹窗开着的话同步刷新，免得还显示旧状态
    if (detailVisible.value && detailData.value?.id === id) {
      const fresh = await getFeedbackDetail(id).catch(() => null)
      if (fresh) detailData.value = { ...detailData.value, ...fresh }
    }
  } catch (e) {
    // 错误提示已由响应拦截器统一处理
  } finally {
    replying.value = false
  }
}

onMounted(() => {
  fetchList()
})
</script>

<template>
  <div class="feedback-page">
    <!-- 搜索筛选栏 -->
    <div class="search-bar">
      <el-form :inline="true" class="search-form">
        <el-form-item label="关键词">
          <el-input
            v-model="queryParams.keyword"
            placeholder="反馈内容 / 联系方式 / 提交人"
            clearable
            style="width: 240px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="queryParams.type" placeholder="全部" clearable style="width: 140px">
            <el-option label="功能异常" value="bug" />
            <el-option label="产品建议" value="suggest" />
            <el-option label="购买问题" value="purchase" />
            <el-option label="其他" value="other" />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="queryParams.status" placeholder="全部" clearable style="width: 130px">
            <el-option label="待处理" value="pending" />
            <el-option label="处理中" value="processing" />
            <el-option label="已处理" value="done" />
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
        <span class="panel-title">意见反馈</span>
        <div class="total-chip">反馈总数 <b>{{ total }}</b> 条</div>
      </div>
      <el-table
        v-loading="loading"
        :data="tableData"
        stripe
        style="width: 100%"
        empty-text="暂无反馈"
      >
        <el-table-column label="提交人" min-width="150" show-overflow-tooltip>
          <template #default="{ row }">
            <div class="user-cell">
              <img v-if="row.avatar" :src="resolveImage(row.avatar)" class="u-avatar" alt="" />
              <span v-else class="u-avatar u-avatar-empty">
                {{ (row.submitterName || '用').charAt(0) }}
              </span>
              <div class="u-info">
                <p class="u-name">{{ row.submitterName || `用户#${row.userId}` }}</p>
                <p class="u-sub">@{{ row.username || '—' }}</p>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="110" align="center">
          <template #default="{ row }">
            <span class="type-chip">{{ typeIcon(row.type) }} {{ typeLabel(row.type) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="反馈内容" min-width="240" show-overflow-tooltip>
          <template #default="{ row }">{{ row.content || '—' }}</template>
        </el-table-column>
        <el-table-column label="联系方式" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">
            <span v-if="row.contact" class="mono-text">{{ row.contact }}</span>
            <span v-else class="muted-text">未留</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100" align="center">
          <template #default="{ row }">
            <el-tag
              :type="statusTag(row.status)"
              effect="light"
              size="small"
              class="status-tag"
              @click="filterByStatus(row.status)"
            >
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="提交时间" min-width="150">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="150" fixed="right" align="center">
          <template #default="{ row }">
            <el-button type="primary" link :icon="View" @click="handleView(row)">详情</el-button>
            <el-button
              v-if="row.status !== 'done'"
              type="success"
              link
              :icon="ChatDotRound"
              @click="openReply(row, 'done')"
            >
              回复
            </el-button>
            <span v-else class="muted-text">已结案</span>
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
      width="640px"
      align-center
      destroy-on-close
      class="fb-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>反馈详情</h3>
            <p>反馈 #{{ detailData?.id || '—' }}</p>
          </div>
          <el-tag v-if="detailData" :type="statusTag(detailData.status)" effect="light" size="small">
            {{ statusLabel(detailData.status) }}
          </el-tag>
        </div>
      </template>

      <div v-if="detailData" v-loading="detailLoading" class="detail-body">
        <!-- 提交人 -->
        <div class="detail-section-title">提交人</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="账号">
            <span class="mono-text">@{{ detailData.username || '—' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="昵称">
            {{ detailData.nickname || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="手机号">
            <span v-if="detailData.phone" class="mono-text">{{ detailData.phone }}</span>
            <span v-else class="muted-text">未绑定</span>
          </el-descriptions-item>
          <el-descriptions-item label="身份">
            {{ detailData.role === 'merchant' ? '商家' : detailData.role === 'admin' ? '管理员' : '普通用户' }}
          </el-descriptions-item>
        </el-descriptions>

        <!-- 反馈内容 -->
        <div class="detail-section-title">反馈内容</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="类型">{{ typeLabel(detailData.type) }}</el-descriptions-item>
          <el-descriptions-item label="提交时间">{{ formatTime(detailData.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="联系方式">
            <span v-if="detailData.contact" class="mono-text">{{ detailData.contact }}</span>
            <span v-else class="muted-text">未留</span>
          </el-descriptions-item>
          <el-descriptions-item label="图片">
            {{ (detailData.images || []).length ? `${detailData.images.length} 张` : '无' }}
          </el-descriptions-item>
          <el-descriptions-item label="描述" :span="2">
            <p class="fb-content">{{ detailData.content || '—' }}</p>
          </el-descriptions-item>
        </el-descriptions>

        <!-- 截图 -->
        <template v-if="(detailData.images || []).length">
          <div class="detail-section-title">补充截图</div>
          <div class="img-list">
            <el-image
              v-for="(img, i) in detailData.images"
              :key="img"
              :src="img"
              :preview-src-list="detailData.images"
              :initial-index="i"
              fit="cover"
              class="fb-img"
              preview-teleported
            />
          </div>
        </template>

        <!-- 处置信息 -->
        <div class="detail-section-title">处置信息</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="处理状态">{{ statusLabel(detailData.status) }}</el-descriptions-item>
          <el-descriptions-item label="处理人">
            {{ detailData.processedName || (detailData.processedBy ? `#${detailData.processedBy}` : '—') }}
          </el-descriptions-item>
          <el-descriptions-item label="回复时间">{{ formatTime(detailData.repliedAt) }}</el-descriptions-item>
          <el-descriptions-item label="回复内容" :span="2">
            <span v-if="detailData.reply">{{ detailData.reply }}</span>
            <span v-else class="muted-text">尚未回复</span>
          </el-descriptions-item>
        </el-descriptions>

        <div v-if="detailData.status !== 'done'" class="reply-tip">
          <el-icon class="tip-icon"><InfoFilled /></el-icon>
          <div>
            <p class="tip-main">回复内容会展示在买家端「我的 → 意见反馈」的客服回复卡片里。</p>
            <p class="tip-sub">只想先占个坑、稍后再回复，就标记为「处理中」并留空回复。</p>
          </div>
        </div>
        <div v-else class="reply-tip is-done">
          <el-icon class="tip-icon"><InfoFilled /></el-icon>
          <div>
            <p class="tip-main">该反馈已结案，不能再重复处置。</p>
            <p class="tip-sub">如需追加说明，请通过「消息中心 · 通知公告」单独联系该用户。</p>
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <template v-if="detailData?.status !== 'done'">
          <el-button plain @click="openReply(detailData, 'processing')">标记处理中</el-button>
          <el-button type="primary" :icon="ChatDotRound" @click="openReply(detailData, 'done')">
            回复并结案
          </el-button>
        </template>
      </template>
    </el-dialog>

    <!-- 处置弹窗 -->
    <el-dialog
      v-model="replyVisible"
      width="500px"
      align-center
      destroy-on-close
      class="fb-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>处置反馈</h3>
            <p>反馈 #{{ replyForm.id || '—' }}</p>
          </div>
        </div>
      </template>

      <div class="quote-box">
        <p class="quote-label">买家反馈</p>
        <p class="quote-text">{{ replyForm.content || '—' }}</p>
        <p v-if="replyForm.contact" class="quote-meta">联系方式：{{ replyForm.contact }}</p>
      </div>

      <el-form ref="replyFormRef" :model="replyForm" :rules="replyRules" label-width="88px">
        <el-form-item label="处置结果">
          <el-radio-group v-model="replyForm.status" @change="onStatusChange">
            <el-radio-button value="processing">标记处理中</el-radio-button>
            <el-radio-button value="done">回复并结案</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="回复内容" prop="reply">
          <el-input
            v-model="replyForm.reply"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
            :placeholder="
              replyForm.status === 'done'
                ? '请填写回复内容（会展示给买家）'
                : '选填：可以先回一句进展，买家端会看到'
            "
          />
        </el-form-item>
      </el-form>

      <div class="reply-notice" :class="{ 'is-done': replyForm.status === 'done' }">
        {{ replyForm.status === 'done'
          ? '提交后本条反馈结案，状态变为「已处理」，买家端会看到这条回复。'
          : '标记为处理中，买家端状态变为「处理中」；结案前还能再改。' }}
      </div>

      <template #footer>
        <el-button @click="replyVisible = false">取消</el-button>
        <el-button type="primary" :loading="replying" @click="submitReply">
          {{ replyForm.status === 'done' ? '确认回复并结案' : '确认标记处理中' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.feedback-page {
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

/* 提交人单元格 */
.user-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.u-avatar {
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
  background: #f5f6f8;
  border: 1px solid #f0f0f0;
}
.u-avatar-empty {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 600;
  color: #4a6ff5;
  background: rgba(74, 111, 245, 0.1);
  border-color: transparent;
}
.u-info {
  min-width: 0;
}
.u-name {
  margin: 0;
  color: #303133;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.u-sub {
  margin: 2px 0 0;
  font-size: var(--app-fs-xs);
  color: #909399;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.type-chip {
  font-size: var(--app-fs-xs);
  color: #4b5563;
}

/* 状态标签可点，点了按该状态筛 */
.status-tag {
  cursor: pointer;
  user-select: none;
}

.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

/* ===== 弹窗通用 ===== */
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
  width: 92px;
  color: #6b7280;
  font-weight: 500;
  background: #fafbfd;
}

.detail-desc :deep(.el-descriptions__content) {
  color: #303133;
}

.fb-content {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.7;
}

/* 截图 */
.img-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.fb-img {
  width: 96px;
  height: 96px;
  border-radius: 8px;
  border: 1px solid #f0f0f0;
  background: #f5f6f8;
  cursor: zoom-in;
}

/* 处置提示条 */
.reply-tip {
  display: flex;
  gap: 8px;
  margin-top: 18px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #fdf8ec;
  border: 1px solid #f5e6c8;
}
.reply-tip.is-done {
  background: #f2f8f3;
  border-color: #d7e9da;
}
.tip-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: #e6a23c;
}
.reply-tip.is-done .tip-icon {
  color: #529b5b;
}
.tip-main {
  margin: 0;
  color: #8a6d3b;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}
.reply-tip.is-done .tip-main {
  color: #3f6b45;
}
.tip-sub {
  margin: 4px 0 0;
  color: #a08b6a;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}
.reply-tip.is-done .tip-sub {
  color: #6b8a70;
}

/* 处置弹窗里的买家原文引用 */
.quote-box {
  margin-bottom: 16px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #f7f9fc;
  border: 1px solid #e8eef7;
}
.quote-label {
  margin: 0 0 6px;
  font-size: var(--app-fs-xs);
  color: #909399;
}
.quote-text {
  margin: 0;
  color: #303133;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}
.quote-meta {
  margin: 6px 0 0;
  font-size: var(--app-fs-xs);
  color: #909399;
}

.reply-notice {
  margin-top: 4px;
  padding: 9px 12px;
  border-radius: 8px;
  background: #f6f9ff;
  border: 1px solid #dbe8ff;
  color: #3b6ea5;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}
.reply-notice.is-done {
  background: #f2f8f3;
  border-color: #d7e9da;
  color: #3f6b45;
}

.muted-text {
  color: #a8abb2;
}

.mono-text {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
}
</style>
