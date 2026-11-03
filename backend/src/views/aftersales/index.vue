<script lang="js" setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { getAfterSaleList, getAfterSaleDetail } from '@/api/afterSale'
import { getUserList } from '@/api/user'
import { Search, Refresh, View, InfoFilled } from '@element-plus/icons-vue'
import { formatTime } from '@/utils/format'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'
import { resolveImage } from '@/utils/image'

/* ========== 口径字典（与后端 after-sales 的 type / status 一一对应） ========== */
const TYPE_LABEL = { refund: '仅退款', return: '退货退款', exchange: '换货' }
const STATUS_LABEL = {
  pending: '待处理',
  processing: '处理中',
  completed: '已完成',
  // 「打回」而不是「已拒绝」：商家驳回后买家能改完重新申请，这是一条活路而不是终点
  rejected: '已打回',
  closed: '已关闭'
}
const STATUS_TAG = { pending: 'warning', processing: 'primary', completed: 'success', rejected: 'danger', closed: 'info' }
const TYPE_TAG = { refund: 'danger', return: 'warning', exchange: 'primary' }

const typeLabel = (t) => TYPE_LABEL[t] || t || '—'
const statusLabel = (s) => STATUS_LABEL[s] || s || '—'
const typeTag = (t) => TYPE_TAG[t] || 'info'
const statusTag = (s) => STATUS_TAG[s] || 'info'

const route = useRoute()

/* ========== 查询参数 ========== */
const queryParams = reactive({
  keyword: '',
  type: '',
  status: '',
  merchantId: '',
  page: 1,
  pageSize: loadPageSize()
})

/* ========== 商家列表：下拉筛选用 + 店铺名映射用 ==========
   售后单只存 merchantId 不存店铺名，管理后台是跨商家视角，得再拉一次商家列表，
   把「商家ID」翻译成可读的店铺名（昵称优先，回退用户名）。 */
const merchantOptions = ref([])
const merchantMap = computed(() => {
  const map = new Map()
  merchantOptions.value.forEach((m) => {
    map.set(Number(m.id), m.nickname || m.username || `商家#${m.id}`)
  })
  return map
})

const loadMerchants = async () => {
  try {
    const res = await getUserList({ role: 'merchant', page: 1, pageSize: 100 })
    merchantOptions.value = res?.list || []
  } catch (e) {
    // 商家列表拉不到不阻断售后列表；店铺名列回退成「商家#id」
    merchantOptions.value = []
  }
}

const merchantName = (row) => merchantMap.value.get(Number(row.merchantId)) || `商家#${row.merchantId}`

/* ========== 表格数据 ========== */
const tableData = ref([])
const total = ref(0)
const loading = ref(false)

const formatMoney = (n) =>
  `¥${Number(n || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
// 换货不涉及退款，金额记 0，列表里用文案顶替数字
const amountText = (row) => (row.type === 'exchange' ? '不涉及退款' : formatMoney(row.amount))

const fetchList = async () => {
  loading.value = true
  try {
    // 空筛选参数整条剔除，别把空串发给后端（后端 @Transform 兜底，前端也保持干净）
    const params = { ...queryParams }
    if (!params.keyword) delete params.keyword
    if (!params.type) delete params.type
    if (!params.status) delete params.status
    if (!params.merchantId) delete params.merchantId
    const res = await getAfterSaleList(params)
    tableData.value = res?.list || []
    total.value = res?.total || 0
  } catch (e) {
    // 错误已由响应拦截器统一处理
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
  queryParams.merchantId = ''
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

/* ========== 详情（只读） ========== */
const detailVisible = ref(false)
const detailData = ref(null)
const detailLoading = ref(false)

// 处理人：processedBy 存的是商家侧账号 id（店主或店员）。
// 页面本来就为了显示店铺名加载了 role=merchant 的列表，直接在同一个 map 里翻译，
// 不用再额外请求；列表里查不到（超出一页 / 账号已删）就退回显示 ID。
const processedName = computed(() =>
  detailData.value?.processedBy
    ? merchantMap.value.get(Number(detailData.value.processedBy)) || ''
    : ''
)

// 凭证图存的是 JSON 数组字符串；解析失败按「无图」处理，不让脏数据把详情页整页打崩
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

const detailImages = computed(() => parseImages(detailData.value?.images).map(resolveImage))

// 点开先用手上的列表数据立刻渲染，再拉一次详情补全（列表与详情字段一致，仍以后端详情为准）
const handleView = async (row) => {
  detailData.value = { ...row }
  detailVisible.value = true
  detailLoading.value = true
  try {
    const res = await getAfterSaleDetail(row.id)
    if (res) detailData.value = { ...row, ...res }
  } catch (e) {
    // 详情拉取失败就沿用列表数据，不打断查看
  } finally {
    detailLoading.value = false
  }
}

/* ========== 待商家执行的动作（仅作状态说明，管理后台不提供操作入口） ==========
   动作口径与后端 resolveNextStatus 一致；管理员只读，处理一律由对应商家在商家端完成。 */
const ACTION_LABEL = { approve: '同意申请', reject: '打回申请', finish: '确认完成', close: '关闭售后单' }

const pendingActionHint = computed(() => {
  const status = detailData.value?.status
  const actions =
    status === 'pending' ? ['approve', 'reject', 'close'] : status === 'processing' ? ['finish', 'close'] : []
  if (!actions.length) return '该售后单已结束，无待办动作。'
  return `待商家处理，可执行：${actions.map((a) => ACTION_LABEL[a]).join(' / ')}`
})

/* ========== 处理进度时间线 ========== */
const timeline = computed(() => {
  const r = detailData.value
  if (!r) return []
  const items = [
    { title: '买家提交申请', time: formatTime(r.createdAt), desc: r.reason ? `售后原因：${r.reason}` : '' }
  ]
  if (r.status === 'pending') {
    items.push({ title: '等待商家处理', time: '—', desc: '处理动作由商家在商家端完成', pending: true })
  } else {
    items.push({ title: statusLabel(r.status), time: formatTime(r.processedAt), desc: r.reply || '' })
  }
  return items
})

onMounted(() => {
  // 从订单详情「去售后管理」跳过来时会带 ?keyword=订单号 —— 售后列表的 keyword
  // 同时匹配「售后单号 / 订单号 / 买家名」，落到页面就已经筛好，不用手再搜一次
  const kw = String(route.query.keyword || '').trim()
  if (kw) queryParams.keyword = kw
  loadMerchants()
  fetchList()
})
</script>

<template>
  <div class="aftersales-page">
    <!-- 搜索筛选栏 -->
    <div class="search-bar">
      <el-form :inline="true" class="search-form">
        <el-form-item label="关键词">
          <el-input
            v-model="queryParams.keyword"
            placeholder="售后单号 / 订单号 / 买家"
            clearable
            style="width: 220px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="queryParams.type" placeholder="全部" clearable style="width: 140px">
            <el-option label="仅退款" value="refund" />
            <el-option label="退货退款" value="return" />
            <el-option label="换货" value="exchange" />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="queryParams.status" placeholder="全部" clearable style="width: 140px">
            <el-option label="待处理" value="pending" />
            <el-option label="处理中" value="processing" />
            <el-option label="已完成" value="completed" />
            <el-option label="已打回" value="rejected" />
            <el-option label="已关闭" value="closed" />
          </el-select>
        </el-form-item>
        <el-form-item label="商家">
          <el-select v-model="queryParams.merchantId" placeholder="全部商家" clearable style="width: 160px">
            <el-option
              v-for="m in merchantOptions"
              :key="m.id"
              :label="m.nickname || m.username || `商家#${m.id}`"
              :value="m.id"
            />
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
        <span class="panel-title">售后单列表</span>
        <div class="total-chip">售后单总数 <b>{{ total }}</b> 笔</div>
      </div>
      <el-table
        v-loading="loading"
        :data="tableData"
        stripe
        style="width: 100%"
        empty-text="暂无售后单数据"
      >
        <el-table-column prop="afterSaleNo" label="售后单号" min-width="150" show-overflow-tooltip />
        <el-table-column prop="orderNo" label="订单号" min-width="150" show-overflow-tooltip />
        <el-table-column prop="productName" label="商品" min-width="120" show-overflow-tooltip />
        <el-table-column prop="buyerName" label="买家" min-width="95" show-overflow-tooltip />
        <el-table-column label="商家" min-width="110" show-overflow-tooltip>
          <template #default="{ row }">{{ merchantName(row) }}</template>
        </el-table-column>
        <el-table-column label="类型" min-width="88" align="center">
          <template #default="{ row }">
            <el-tag :type="typeTag(row.type)" effect="plain" size="small">{{ typeLabel(row.type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="退款金额" min-width="100" align="right">
          <template #default="{ row }">
            <span :class="row.type === 'exchange' ? 'muted-text' : 'amount-text'">{{ amountText(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="80" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTag(row.status)" effect="light" size="small">{{ statusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="申请时间" min-width="170">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right" align="center">
          <template #default="{ row }">
            <el-button type="primary" link :icon="View" @click="handleView(row)">详情</el-button>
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

    <!-- 售后详情弹窗（只读） -->
    <el-dialog
      v-model="detailVisible"
      width="680px"
      align-center
      destroy-on-close
      class="app-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>售后详情</h3>
            <p>售后单号：{{ detailData?.afterSaleNo || '—' }}</p>
          </div>
          <el-tag v-if="detailData" :type="statusTag(detailData.status)" effect="light" size="small">
            {{ statusLabel(detailData.status) }}
          </el-tag>
        </div>
      </template>

      <div v-if="detailData" v-loading="detailLoading" class="detail-body">
        <!-- 状态 + 金额概览 -->
        <div class="hero-card">
          <div class="hero-left">
            <span class="hero-label">当前状态</span>
            <span class="hero-status">{{ statusLabel(detailData.status) }}</span>
            <el-tag :type="typeTag(detailData.type)" effect="plain" size="small">{{ typeLabel(detailData.type) }}</el-tag>
          </div>
          <div class="hero-amount">
            <span class="hero-amount-label">{{ detailData.type === 'exchange' ? '换货处理' : '申请退款' }}</span>
            <span class="hero-amount-value" :class="{ 'is-muted': detailData.type === 'exchange' }">
              {{ amountText(detailData) }}
            </span>
          </div>
        </div>

        <!-- ① 售后商品 -->
        <div class="detail-section-title">售后商品</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="商品名称" :span="2">{{ detailData.productName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="商品品种">
            <el-tag v-if="detailData.specName" type="info" effect="plain" size="small">{{ detailData.specName }}</el-tag>
            <span v-else class="muted-text">无品种</span>
          </el-descriptions-item>
          <el-descriptions-item label="商品ID">{{ detailData.productId ?? '—' }}</el-descriptions-item>
          <el-descriptions-item label="关联订单" :span="2">
            <span class="mono-text">{{ detailData.orderNo || '—' }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- ② 申请信息 -->
        <div class="detail-section-title">申请信息</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="买家">{{ detailData.buyerName || `买家#${detailData.buyerId}` }}</el-descriptions-item>
          <el-descriptions-item label="商家">{{ merchantName(detailData) }}</el-descriptions-item>
          <el-descriptions-item label="售后原因" :span="2">{{ detailData.reason || '未填写' }}</el-descriptions-item>
          <el-descriptions-item label="申请时间">{{ formatTime(detailData.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="处理时间">{{ formatTime(detailData.processedAt) }}</el-descriptions-item>
          <el-descriptions-item label="处理人" :span="2">
            <template v-if="detailData.processedBy">
              <span v-if="processedName">{{ processedName }}</span>
              <span v-else class="muted-text">ID {{ detailData.processedBy }}</span>
            </template>
            <span v-else class="muted-text">尚未处理（处理动作归商家）</span>
          </el-descriptions-item>
          <el-descriptions-item v-if="detailData.detail" label="补充说明" :span="2">
            {{ detailData.detail }}
          </el-descriptions-item>
        </el-descriptions>

        <!-- ③ 凭证图片 -->
        <div v-if="detailImages.length" class="detail-section-title">凭证图片</div>
        <div v-if="detailImages.length" class="detail-images">
          <el-image
            v-for="(img, i) in detailImages"
            :key="i"
            :src="img"
            :preview-src-list="detailImages"
            :initial-index="i"
            fit="cover"
            class="detail-image"
            preview-teleported
          />
        </div>

        <!-- ④ 商家处理意见 -->
        <div v-if="detailData.reply" class="reply-block">
          <span class="reply-label">商家处理意见</span>
          <p class="reply-text">{{ detailData.reply }}</p>
        </div>

        <!-- ⑤ 处理进度 -->
        <div class="detail-section-title">处理进度</div>
        <ul class="timeline">
          <li v-for="(item, i) in timeline" :key="i" :class="{ waiting: item.pending }">
            <span class="tl-dot"></span>
            <div class="tl-main">
              <span class="tl-title">{{ item.title }}</span>
              <span class="tl-time">{{ item.time }}</span>
              <p v-if="item.desc" class="tl-desc">{{ item.desc }}</p>
            </div>
          </li>
        </ul>

        <!-- 只读说明：管理员没有处理入口，动作归商家 -->
        <div class="readonly-tip">
          <el-icon class="readonly-icon"><InfoFilled /></el-icon>
          <div class="readonly-text">
            <p class="readonly-main">管理员仅可查看售后信息，处理动作由对应商家在商家端完成。</p>
            <p class="readonly-sub">{{ pendingActionHint }}</p>
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供，这里不再重复设置 */
.aftersales-page {
  box-sizing: border-box;
}

/* 搜索筛选栏 */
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

/* 表格面板 */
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

/* 金额文本 */
.amount-text {
  color: #fa8c16;
  font-weight: 600;
}

/* 表格圆角美化 */
:deep(.el-table) {
  border-radius: 8px;
  overflow: hidden;
}

:deep(.el-table th) {
  background: #fafafa;
  color: #606266;
  font-weight: 600;
}

/* 分页 */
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

/* 状态 + 金额概览条 */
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
  font-variant-numeric: tabular-nums;
}

.hero-amount-value.is-muted {
  color: #606266;
  font-size: var(--app-fs-md);
}

/* 分区标题 */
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

/* 凭证图 */
.detail-images {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.detail-image {
  width: 84px;
  height: 84px;
  border-radius: 8px;
  border: 1px solid #e8e8e8;
  cursor: zoom-in;
}

/* 商家处理意见 */
.reply-block {
  margin-top: 16px;
  padding: 10px 14px;
  border-radius: 10px;
  background: #f6f9ff;
  border-left: 3px solid #409eff;
}

.reply-label {
  color: #909399;
  font-size: var(--app-fs-xs);
}

.reply-text {
  margin: 4px 0 0;
  color: #4b5563;
  font-size: var(--app-fs-sm);
  line-height: 1.7;
  word-break: break-all;
}

/* 处理进度时间线 */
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

/* 只读说明 */
.readonly-tip {
  display: flex;
  gap: 8px;
  margin-top: 18px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #fdf8ec;
  border: 1px solid #f5e6c8;
}

.readonly-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: #e6a23c;
}

.readonly-text {
  min-width: 0;
}

.readonly-main {
  margin: 0;
  color: #8a6d3b;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.readonly-sub {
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
  font-variant-numeric: tabular-nums;
}

/* 窄屏：描述表收成一列 */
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
