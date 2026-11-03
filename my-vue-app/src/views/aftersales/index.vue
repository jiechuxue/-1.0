<script setup>
/**
 * 售后管理（商家端）
 * ---------------------------------------------------------------------------
 * 买家在用户端「申请售后」时，除了给商家发一条站内消息，还会落一条结构化售后单
 * （见后端 OrdersService.applyAfterSale → AfterSalesService.createFromOrder）。
 * 本页就是处理这些售后单：列表 / 筛选 / 详情 / 同意·打回·完成·关闭。
 */
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import {
  Search,
  Refresh,
  Document,
  Bell,
  Loading,
  CircleCheck,
  CircleClose,
  Remove,
  Check,
  Close,
  Service,
  Goods,
  Picture,
  Clock,
  CopyDocument,
  InfoFilled
} from '@element-plus/icons-vue'
import {
  getAfterSaleList,
  getAfterSaleDetail,
  processAfterSale
} from '@/api/afterSale'
import { fontSizeScale } from '@/utils/fontSize'

// 列宽随界面字号等比放大：否则字号调大后金额、时间这些单元格会被挤到换行
const colW = (px) => Math.round(px * fontSizeScale.value)
// 字号放大后表格总宽会超出容器，此时取消「操作」列固定，避免浮层压掉数据列
const pinAction = computed(() => fontSizeScale.value <= 1)

const loading = ref(false)
const tableData = ref([])
const total = ref(0)

const query = reactive({
  page: 1,
  pageSize: 10,
  keyword: '',
  type: '',
  status: ''
})

// ---------- 口径映射（与后端 after-sales 的 type/status 取值一一对应） ----------
const TYPE_OPTIONS = [
  { value: 'refund', label: '仅退款' },
  { value: 'return', label: '退货退款' },
  { value: 'exchange', label: '换货' }
]
const STATUS_OPTIONS = ['pending', 'processing', 'completed', 'rejected', 'closed']

const TYPE_LABEL = Object.fromEntries(TYPE_OPTIONS.map((t) => [t.value, t.label]))
const typeLabel = (type) => TYPE_LABEL[type] || type || '-'

const STATUS_LABEL = {
  pending: '待处理',
  processing: '处理中',
  completed: '已完成',
  // 「打回」而不是「已拒绝」：商家驳回后买家能改完重新申请，这是一条活路而不是终点
  rejected: '已打回',
  closed: '已关闭'
}
const statusLabel = (status) => STATUS_LABEL[status] || status || '-'

// 每个状态各自的主题色 / 图标，供状态概览卡片使用
// （颜色值写死是为了不依赖 color-mix，兼容性更稳）
const statusMeta = {
  pending: { color: '#e6a23c', soft: '#fdf6ec', deep: '#b88230', ring: 'rgba(230, 162, 60, .5)', glow: 'rgba(230, 162, 60, .16)', icon: Bell },
  processing: { color: '#409eff', soft: '#ecf5ff', deep: '#337ecc', ring: 'rgba(64, 158, 255, .5)', glow: 'rgba(64, 158, 255, .16)', icon: Loading },
  completed: { color: '#67c23a', soft: '#f0f9eb', deep: '#529b2e', ring: 'rgba(103, 194, 58, .5)', glow: 'rgba(103, 194, 58, .16)', icon: CircleCheck },
  rejected: { color: '#f56c6c', soft: '#fef0f0', deep: '#c45656', ring: 'rgba(245, 108, 108, .5)', glow: 'rgba(245, 108, 108, .16)', icon: CircleClose },
  closed: { color: '#909399', soft: '#f4f4f5', deep: '#73767a', ring: 'rgba(144, 147, 153, .5)', glow: 'rgba(144, 147, 153, .16)', icon: Remove }
}

const chipStyle = (status) => {
  const meta = statusMeta[status]
  return {
    '--c': meta.color,
    '--c-soft': meta.soft,
    '--c-deep': meta.deep,
    '--c-ring': meta.ring,
    '--c-glow': meta.glow
  }
}

const statusTagType = (status) => {
  const map = {
    pending: 'warning',
    processing: 'primary',
    completed: 'success',
    rejected: 'danger',
    closed: 'info'
  }
  return map[status] || 'info'
}

const typeTagType = (type) => {
  const map = { refund: 'danger', return: 'warning', exchange: 'primary' }
  return map[type] || 'info'
}

const fetchList = async () => {
  loading.value = true
  try {
    const res = await getAfterSaleList(query)
    tableData.value = res?.list ?? []
    total.value = res?.total ?? 0
  } catch (e) {
    // 拦截器已提示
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
  query.type = ''
  query.status = ''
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

// ---------- 详情 ----------
const detailVisible = ref(false)
const currentRecord = ref(null)
const detailLoading = ref(false)
let detailRequestId = 0

const openDetail = async (row) => {
  const requestId = ++detailRequestId
  currentRecord.value = row
  detailVisible.value = true
  detailLoading.value = true
  try {
    const detail = await getAfterSaleDetail(row.id)
    const record = detail?.afterSale ?? detail
    if (requestId === detailRequestId && record && typeof record === 'object') {
      currentRecord.value = { ...row, ...record }
    }
  } catch (e) {
    // 详情接口失败时保留列表数据，拦截器已提示
  } finally {
    if (requestId === detailRequestId) detailLoading.value = false
  }
}

// ---------- 处理动作 ----------
const processVisible = ref(false)
const processAction = ref('')
const processReply = ref('')
const submitting = ref(false)
const processTarget = ref(null)

// 当前状态下可选的动作（与后端 resolveNextStatus 的规则保持一致）
const availableActions = (status) => {
  if (status === 'pending') return ['approve', 'reject', 'close']
  if (status === 'processing') return ['finish', 'close']
  return []
}

const actionText = (action) => {
  return { approve: '同意', reject: '打回申请', finish: '确认完成', close: '关闭' }[action] || action
}

const ACTION_META = {
  approve: { title: '同意售后申请', label: '处理意见', placeholder: '可填写给买家的说明（选填）', required: false },
  reject: { title: '打回售后申请', label: '打回理由', placeholder: '请说明打回原因，买家会看到并可修改后重新申请', required: true },
  finish: { title: '确认完成售后', label: '处理说明', placeholder: '如：已收到退回商品 / 换货已寄出（选填）', required: false },
  close: { title: '关闭售后单', label: '关闭原因', placeholder: '如：买家已撤销申请（选填）', required: false }
}

const actionTip = computed(() => {
  const record = processTarget.value
  if (!record) return ''
  if (processAction.value === 'approve') {
    return record.type === 'refund'
      ? '同意后该售后单直接转为「已完成」（退款处理）。'
      : '同意后转为「处理中」，等待买家寄回商品，收到后再点「确认完成」。'
  }
  if (processAction.value === 'reject') {
    return '打回后本单进入终态、不再处理，但买家可以修改原因后重新提交申请。'
  }
  if (processAction.value === 'finish') return '确认后售后单转为「已完成」。'
  if (processAction.value === 'close') return '关闭后售后单进入终态，不可再处理。'
  return ''
})

const openProcess = (action) => {
  processTarget.value = currentRecord.value
  processAction.value = action
  processReply.value = ''
  processVisible.value = true
}

const ACTION_SUCCESS = {
  approve: '已同意售后申请',
  reject: '已打回，买家可修改原因后重新申请',
  finish: '售后单已完成',
  close: '售后单已关闭'
}

const submitProcess = async () => {
  const record = processTarget.value
  if (!record) return
  const meta = ACTION_META[processAction.value]
  const reply = processReply.value.trim()
  if (meta.required && !reply) {
    ElMessage.warning(`请填写${meta.label}`)
    return
  }
  submitting.value = true
  try {
    const res = await processAfterSale(record.id, { action: processAction.value, reply })
    // 后端在退款类售后走到「已完成」时会顺手把订单置为「已退款」，
    // 这个联动对商家是隐形的，必须显式说一声，否则他不知道订单列表里那单变了
    const suffix = res?.orderRefunded ? '，订单已标记为「已退款」' : ''
    ElMessage.success((ACTION_SUCCESS[processAction.value] || '处理成功') + suffix)
    processVisible.value = false
    detailVisible.value = false
    fetchList()
  } catch (e) {
    // 拦截器已提示
  } finally {
    submitting.value = false
  }
}

// ---------- 展示辅助 ----------
const formatTime = (t) => {
  if (!t) return '-'
  const date = new Date(t)
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('zh-CN')
}

const amountText = (record) => {
  if (!record) return '-'
  if (record.type === 'exchange') return '无需退款'
  return `¥${Number(record.amount || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`
}

// 凭证图存的是 JSON 数组字符串，解析失败按「无图」处理，不让脏数据把详情页整页打崩
const parseImages = (images) => {
  if (!images) return []
  if (Array.isArray(images)) return images
  try {
    const arr = JSON.parse(images)
    return Array.isArray(arr) ? arr : []
  } catch (e) {
    return []
  }
}

// ---------- 详情弹窗派生数据 ----------
// 弹窗头部与概览区共用的状态主题（currentRecord 为空时兜底成「待处理」，避免关闭瞬间取值报错）
const heroStatus = computed(() => currentRecord.value?.status || 'pending')
const heroMeta = computed(() => statusMeta[heroStatus.value] || statusMeta.pending)

// 当前状态可执行的动作，模板里多处判断，收成一个计算属性
const actionList = computed(() => availableActions(currentRecord.value?.status))

/**
 * 处理进度时间线：把「提交申请」和「商家处理」两段拼成一条纵向时间线。
 * 还在待处理时补一个虚位节点，让商家一眼看到「卡在自己这一步」。
 */
const timeline = computed(() => {
  const r = currentRecord.value
  if (!r) return []
  const items = [
    {
      title: '买家提交申请',
      time: formatTime(r.createdAt),
      desc: r.reason ? `售后原因：${r.reason}` : '',
      color: '#409eff'
    }
  ]
  if (r.status === 'pending') {
    items.push({
      title: '等待商家处理',
      time: '',
      desc: '请尽快处理该售后申请',
      color: '#e6a23c',
      pending: true
    })
  } else {
    items.push({
      title: statusLabel(r.status),
      time: formatTime(r.processedAt),
      desc: r.reply || '',
      color: statusMeta[r.status]?.color || '#909399'
    })
  }
  return items
})

// 单号复制：剪贴板在非安全上下文会抛错，兜底提示手动复制，不影响其它交互
const copyText = async (text, label) => {
  if (!text) return
  try {
    await navigator.clipboard.writeText(String(text))
    ElMessage.success(`${label || '内容'}已复制`)
  } catch (e) {
    ElMessage.warning('复制失败，请手动选择复制')
  }
}

onMounted(fetchList)
</script>

<template>
  <div class="aftersales-page">
    <!-- 页面头部 -->
    <div class="page-head">
      <div class="page-head__main">
        <div class="page-head__title">售后管理</div>
        <div class="page-head__desc">
          处理买家发起的退款、退货与换货申请
        </div>
      </div>
      <div class="page-head__actions">
        <span class="record-total">共 {{ total }} 条售后单</span>
      </div>
    </div>

    <div class="panel">
      <!-- 搜索栏 -->
      <div class="search-bar">
        <el-input
          v-model="query.keyword"
          placeholder="售后单号 / 订单号 / 买家"
          clearable
          class="kw-input"
          @keyup.enter="handleSearch"
        />
        <el-select
          v-model="query.type"
          placeholder="售后类型"
          clearable
          class="filter-select"
        >
          <el-option
            v-for="t in TYPE_OPTIONS"
            :key="t.value"
            :label="t.label"
            :value="t.value"
          />
        </el-select>
        <el-select
          v-model="query.status"
          placeholder="售后状态"
          clearable
          class="filter-select"
        >
          <el-option
            v-for="s in STATUS_OPTIONS"
            :key="s"
            :label="statusLabel(s)"
            :value="s"
          />
        </el-select>
        <el-button type="primary" :icon="Search" @click="handleSearch">
          查询
        </el-button>
        <el-button :icon="Refresh" @click="handleReset">重置</el-button>
      </div>

      <!-- 表格 -->
      <el-table
        v-loading="loading"
        :data="tableData"
        highlight-current-row
        empty-text="暂无售后单，买家申请售后后会出现在这里"
        class="data-table"
        @row-click="openDetail"
      >
        <el-table-column prop="afterSaleNo" label="售后单号" :min-width="colW(176)" show-overflow-tooltip />
        <el-table-column prop="orderNo" label="订单号" :min-width="colW(176)" show-overflow-tooltip />
        <el-table-column prop="productName" label="商品" :min-width="colW(180)" show-overflow-tooltip />
        <el-table-column label="品种" :min-width="colW(120)" show-overflow-tooltip>
          <template #default="{ row }">
            <span v-if="row.specName || row.spec" class="order-spec">{{ row.specName || row.spec }}</span>
            <span v-else class="spec-empty">-</span>
          </template>
        </el-table-column>
        <el-table-column prop="buyerName" label="买家" :min-width="colW(110)" show-overflow-tooltip />
        <el-table-column label="类型" :min-width="colW(96)" align="center">
          <template #default="{ row }">
            <el-tag :type="typeTagType(row.type)" effect="plain">{{ typeLabel(row.type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="退款金额" :min-width="colW(108)" align="right">
          <template #default="{ row }">
            <span :class="row.type === 'exchange' ? 'amount-muted' : 'price'">{{ amountText(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" :min-width="colW(96)" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTagType(row.status)">{{ statusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="申请时间" :min-width="colW(164)">
          <template #default="{ row }">
            {{ formatTime(row.createdAt) }}
          </template>
        </el-table-column>
        <el-table-column label="操作" :width="colW(120)" align="center" :fixed="pinAction ? 'right' : false">
          <template #default="{ row }">
            <el-button
              link
              type="primary"
              size="small"
              :icon="Document"
              @click.stop="openDetail(row)"
            >
              详情
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.pageSize"
          :page-sizes="[10, 20, 50]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>

    <!-- 售后详情弹窗（居中） -->
    <el-dialog
      v-model="detailVisible"
      width="580px"
      align-center
      class="detail-dialog"
    >
      <!-- 头部：状态徽标 + 售后单号（可复制） -->
      <template #header>
        <div class="dd-head">
          <span class="dd-head__badge" :style="chipStyle(heroStatus)">
            <el-icon><component :is="heroMeta.icon" /></el-icon>
          </span>
          <div class="dd-head__text">
            <div class="dd-head__title">售后详情</div>
            <div class="dd-head__sub">
              <span>{{ currentRecord?.afterSaleNo || '—' }}</span>
              <el-icon
                v-if="currentRecord?.afterSaleNo"
                class="dd-copy"
                title="复制售后单号"
                @click="copyText(currentRecord.afterSaleNo, '售后单号')"
              >
                <CopyDocument />
              </el-icon>
            </div>
          </div>
        </div>
      </template>

      <div v-if="currentRecord" v-loading="detailLoading" class="detail-content">
        <!-- 状态 + 金额概览 -->
        <div class="dd-hero" :style="chipStyle(heroStatus)">
          <div class="dd-hero__left">
            <div class="dd-hero__label">当前状态</div>
            <div class="dd-hero__status">{{ statusLabel(heroStatus) }}</div>
            <span class="dd-hero__type">{{ typeLabel(currentRecord.type) }}</span>
          </div>
          <div class="dd-hero__amount">
            <div class="dd-hero__amount-label">
              {{ currentRecord.type === 'exchange' ? '换货处理' : '申请退款' }}
            </div>
            <div
              class="dd-hero__amount-value"
              :class="{ 'is-muted': currentRecord.type === 'exchange' }"
            >
              {{ amountText(currentRecord) }}
            </div>
          </div>
        </div>

        <!-- 售后商品 -->
        <div class="dd-card">
          <div class="dd-card__title">
            <el-icon><Goods /></el-icon>
            <span>售后商品</span>
          </div>
          <div class="dd-row">
            <span class="dd-row__label">商品名称</span>
            <span class="dd-row__value">{{ currentRecord.productName || '-' }}</span>
          </div>
          <div v-if="currentRecord.specName" class="dd-row">
            <span class="dd-row__label">商品品种</span>
            <span class="dd-row__value">{{ currentRecord.specName }}</span>
          </div>
          <div class="dd-row">
            <span class="dd-row__label">关联订单</span>
            <span class="dd-row__value">
              {{ currentRecord.orderNo || '-' }}
              <el-icon
                v-if="currentRecord.orderNo"
                class="dd-copy"
                title="复制订单号"
                @click="copyText(currentRecord.orderNo, '订单号')"
              >
                <CopyDocument />
              </el-icon>
            </span>
          </div>
        </div>

        <!-- 申请信息 -->
        <div class="dd-card">
          <div class="dd-card__title">
            <el-icon><Service /></el-icon>
            <span>申请信息</span>
          </div>
          <div class="dd-row">
            <span class="dd-row__label">买家</span>
            <span class="dd-row__value">{{ currentRecord.buyerName || `买家#${currentRecord.buyerId}` }}</span>
          </div>
          <div class="dd-row">
            <span class="dd-row__label">售后原因</span>
            <span class="dd-row__value">
              <span class="dd-reason">{{ currentRecord.reason || '未填写' }}</span>
            </span>
          </div>
          <div class="dd-row">
            <span class="dd-row__label">申请时间</span>
            <span class="dd-row__value">{{ formatTime(currentRecord.createdAt) }}</span>
          </div>
          <div v-if="currentRecord.detail" class="dd-row dd-row--block">
            <span class="dd-row__label">补充说明</span>
            <span class="dd-quote">{{ currentRecord.detail }}</span>
          </div>
        </div>

        <!-- 凭证图片 -->
        <div v-if="parseImages(currentRecord.images).length" class="dd-card">
          <div class="dd-card__title">
            <el-icon><Picture /></el-icon>
            <span>凭证图片</span>
          </div>
          <div class="detail-images">
            <el-image
              v-for="(img, i) in parseImages(currentRecord.images)"
              :key="i"
              :src="img"
              :preview-src-list="parseImages(currentRecord.images)"
              :initial-index="i"
              fit="cover"
              class="detail-image"
              preview-teleported
            />
          </div>
        </div>

        <!-- 处理进度 -->
        <div class="dd-card">
          <div class="dd-card__title">
            <el-icon><Clock /></el-icon>
            <span>处理进度</span>
          </div>
          <div class="dd-timeline">
            <div v-for="(item, i) in timeline" :key="i" class="dd-tl-item">
              <span
                class="dd-tl-dot"
                :style="{ background: item.color, boxShadow: `0 0 0 3px ${item.color}22` }"
              ></span>
              <div class="dd-tl-title" :class="{ 'is-waiting': item.pending }">
                {{ item.title }}
              </div>
              <div v-if="item.time" class="dd-tl-time">{{ item.time }}</div>
              <div v-if="item.desc" class="dd-tl-desc">{{ item.desc }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- 处理动作 -->
      <template v-if="actionList.length" #footer>
        <div class="dd-actions">
          <el-button
            v-if="actionList.includes('close')"
            plain
            @click="openProcess('close')"
          >
            关闭售后单
          </el-button>
          <el-button
            v-if="actionList.includes('reject')"
            type="danger"
            plain
            :icon="Close"
            @click="openProcess('reject')"
          >
            打回申请
          </el-button>
          <el-button
            v-if="actionList.includes('finish')"
            type="success"
            :icon="Check"
            @click="openProcess('finish')"
          >
            确认完成
          </el-button>
          <el-button
            v-if="actionList.includes('approve')"
            type="primary"
            :icon="Check"
            @click="openProcess('approve')"
          >
            同意申请
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 处理弹窗 -->
    <el-dialog
      v-model="processVisible"
      :title="ACTION_META[processAction]?.title"
      width="440px"
      align-center
      class="process-dialog"
    >
      <div v-if="actionTip" class="process-tip">
        <el-icon class="process-tip__icon"><InfoFilled /></el-icon>
        <span>{{ actionTip }}</span>
      </div>
      <el-form label-position="top">
        <el-form-item :label="ACTION_META[processAction]?.label">
          <el-input
            v-model="processReply"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            :placeholder="ACTION_META[processAction]?.placeholder"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="processVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitProcess">
          确定
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.aftersales-page {
  width: 100%;
}

/* ---------- 面板 ---------- */
.panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  padding: 20px;
  box-shadow: var(--sh-sm);
}

.record-total {
  display: inline-flex;
  align-items: center;
  height: 34px;
  padding: 0 14px;
  border-radius: var(--r-sm);
  background: var(--surface);
  border: 1px solid var(--line);
  color: var(--t-2);
  font-size: calc(12.5px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
}

/* ---------- 搜索栏 ---------- */
.search-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 14px 16px;
  margin-bottom: 16px;
  border-radius: var(--r-md);
  background: var(--bg-soft);
  border: 1px solid var(--line-soft);
}

.kw-input {
  width: 240px;
}

.filter-select {
  width: 140px;
}

.price {
  color: var(--c-danger);
  font-weight: 600;
}

.amount-muted {
  color: var(--t-3);
}

/* 「品种」列：有品种显示品种名，无品种显示占位 */
.order-spec {
  color: var(--t-2);
  font-weight: 500;
}

.spec-empty {
  color: var(--t-4);
}

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.data-table {
  width: 100%;
}

:deep(.el-table__row:hover > td.el-table__cell) {
  background: var(--c-brand-50) !important;
  cursor: pointer;
}

:deep(.el-table .current-row > td.el-table__cell) {
  background: var(--c-brand-100) !important;
}

/* ---------- 详情弹窗 ---------- */
.detail-content {
  padding: 0;
  /* 按视口高度留出头部/底部操作栏的空间，内容再长也在弹窗内滚动，不会把弹窗顶出屏幕 */
  max-height: calc(100vh - 210px);
  overflow-y: auto;
  /* 预留滚动条位置，出现滚动条时内容不会左右跳动 */
  scrollbar-gutter: stable;
}

/* 弹窗头部：状态徽标 + 标题 + 可复制的售后单号 */
.dd-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.dd-head__badge {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: var(--c-soft);
  color: var(--c);
  font-size: calc(20px * var(--fs-scale));
}

.dd-head__text {
  min-width: 0;
}

.dd-head__title {
  font-size: calc(16px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
  line-height: 1.3;
}

.dd-head__sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
  color: var(--t-3);
  font-size: calc(12.5px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
}

.dd-copy {
  cursor: pointer;
  color: var(--t-4);
  font-size: calc(14px * var(--fs-scale));
  transition: color 0.18s var(--ease);
}

.dd-copy:hover {
  color: var(--c-brand);
}

/* 状态 + 金额概览条 */
.dd-hero {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 18px;
  margin-bottom: 14px;
  border-radius: var(--r-md);
  background: var(--c-soft);
  overflow: hidden;
}

/* 右上角装饰圆：让色块不那么平，纯装饰、不参与布局 */
.dd-hero::after {
  content: '';
  position: absolute;
  right: -30px;
  top: -36px;
  width: 112px;
  height: 112px;
  border-radius: 50%;
  background: var(--c);
  opacity: 0.09;
  pointer-events: none;
}

.dd-hero__left {
  position: relative;
  min-width: 0;
}

.dd-hero__label {
  color: var(--c-deep);
  font-size: calc(12px * var(--fs-scale));
  letter-spacing: 0.4px;
  opacity: 0.8;
}

.dd-hero__status {
  margin-top: 2px;
  color: var(--c-deep);
  font-size: calc(20px * var(--fs-scale));
  font-weight: 700;
  line-height: 1.25;
}

.dd-hero__type {
  display: inline-flex;
  align-items: center;
  margin-top: 6px;
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid var(--c-ring);
  color: var(--c-deep);
  font-size: calc(12px * var(--fs-scale));
  font-weight: 600;
}

.dd-hero__amount {
  position: relative;
  flex-shrink: 0;
  text-align: right;
}

.dd-hero__amount-label {
  color: var(--c-deep);
  font-size: calc(12px * var(--fs-scale));
  opacity: 0.8;
}

.dd-hero__amount-value {
  margin-top: 2px;
  color: var(--c-danger);
  font-size: calc(26px * var(--fs-scale));
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.5px;
  font-variant-numeric: tabular-nums;
}

.dd-hero__amount-value.is-muted {
  color: var(--t-2);
  font-size: calc(17px * var(--fs-scale));
  letter-spacing: 0;
}

/* 信息卡片 */
.dd-card {
  padding: 14px 16px;
  margin-bottom: 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface);
}

.dd-card:last-child {
  margin-bottom: 0;
}

.dd-card__title {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 6px;
  color: var(--t-1);
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 600;
}

.dd-card__title .el-icon {
  color: var(--c-brand);
  font-size: calc(15px * var(--fs-scale));
}

.dd-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 9px 0;
}

/* 虚线分隔比实线轻，不会把卡片切得很碎 */
.dd-row + .dd-row {
  border-top: 1px dashed var(--line-soft);
}

.dd-row--block {
  flex-direction: column;
  align-items: stretch;
  gap: 7px;
}

.dd-row__label {
  flex-shrink: 0;
  color: var(--t-3);
  font-size: calc(13px * var(--fs-scale));
}

.dd-row__value {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--t-1);
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 500;
  text-align: right;
  word-break: break-all;
}

/* 售后原因做成胶囊标签，从一堆灰色字段里跳出来 */
.dd-reason {
  display: inline-flex;
  align-items: center;
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--c-brand-50);
  color: var(--c-brand);
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 600;
}

/* 补充说明：独立引用块，和普通字段拉开层次 */
.dd-quote {
  padding: 10px 12px;
  border-radius: var(--r-sm);
  background: var(--bg-soft);
  border: 1px solid var(--line-soft);
  color: var(--t-2);
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.65;
  word-break: break-all;
}

.detail-images {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 6px;
}

.detail-image {
  width: 84px;
  height: 84px;
  border-radius: var(--r-md);
  border: 1px solid var(--line);
  cursor: zoom-in;
  transition: transform 0.2s var(--ease), box-shadow 0.2s var(--ease);
}

.detail-image:hover {
  transform: translateY(-2px);
  box-shadow: var(--sh-sm);
}

/* 处理进度时间线 */
.dd-timeline {
  position: relative;
  margin-top: 4px;
  padding-left: 20px;
}

.dd-timeline::before {
  content: '';
  position: absolute;
  left: 5px;
  top: 7px;
  bottom: 14px;
  width: 2px;
  border-radius: 2px;
  background: var(--line);
}

.dd-tl-item {
  position: relative;
  padding-bottom: 16px;
}

.dd-tl-item:last-child {
  padding-bottom: 0;
}

.dd-tl-dot {
  position: absolute;
  left: -19px;
  top: 5px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.dd-tl-title {
  color: var(--t-1);
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 600;
}

.dd-tl-title.is-waiting {
  color: #e6a23c;
}

.dd-tl-time {
  margin-top: 2px;
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
}

.dd-tl-desc {
  margin-top: 7px;
  padding: 8px 11px;
  border-radius: var(--r-sm);
  background: var(--bg-soft);
  border: 1px solid var(--line-soft);
  color: var(--t-2);
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.65;
  word-break: break-all;
}

/* 弹窗底部动作 */
.dd-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
}

/* ---------- 处理弹窗 ---------- */
.process-tip {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 16px;
  padding: 10px 12px;
  border-radius: var(--r-sm);
  background: var(--c-brand-50);
  color: var(--t-2);
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.6;
}

.process-tip__icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--c-brand);
  font-size: calc(15px * var(--fs-scale));
}

@media (max-width: 768px) {
  .panel {
    padding: 14px;
  }

  .search-bar {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .search-bar .kw-input,
  .search-bar .filter-select {
    width: 100% !important;
  }

  .search-bar .el-button {
    width: 100%;
  }

  .pagination {
    justify-content: center;
    overflow-x: auto;
  }

  /* 窄屏下概览条改为上下堆叠，金额靠左，避免长金额把状态挤扁 */
  .dd-hero {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 14px 15px;
  }

  .dd-hero__amount {
    text-align: left;
  }

  .dd-actions {
    justify-content: stretch;
  }

  .dd-actions .el-button {
    flex: 1;
    margin-left: 0;
  }
}
</style>
