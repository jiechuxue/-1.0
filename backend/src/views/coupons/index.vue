<script setup>
import { ref, reactive, computed, onMounted, watch, nextTick } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search, Refresh, Edit, Delete, Ticket, View } from '@element-plus/icons-vue'
import {
  getCouponList,
  createCoupon,
  updateCoupon,
  updateCouponStatus,
  deleteCoupon
} from '@/api/coupon'
import { categoryNames } from '@/config/categories'
import SubPage from '@/components/SubPage.vue'
import { useSubPage } from '@/composables/useSubPage'

// 表单 / 详情是同一路由下的一层页面（?panel=form|detail&id=xx），不再是弹窗
const { panel, panelId, openPanel, closePanel } = useSubPage()

const loading = ref(false)
const tableData = ref([])
const total = ref(0)

/**
 * 归属：页面顶部 tabs（全部 / 平台券 / 商家券）收口，不再走路由 query。
 * 这个是页面唯一的数据来源口径：全部 → 不传 origin；平台券 → mall；商家券 → shop。
 */
const tabOptions = [
  { label: '全部', value: 'all' },
  { label: '平台券', value: 'mall' },
  { label: '商家券', value: 'shop' }
]
const activeTab = ref('all')
const origin = computed(() => (activeTab.value === 'all' ? '' : activeTab.value))

const pageTitle = '优惠券'
const pageDesc = '商城平台发放的优惠券可在这里发布与管理；商家券由商家自行发放，管理端可统一查看与管理'

const query = reactive({
  page: 1,
  pageSize: 10,
  keyword: '',
  status: ''
})

const statusOptions = [
  { label: '全部', value: '' },
  { label: '上架', value: 'on' },
  { label: '下架', value: 'off' }
]

const formatMoney = (value) =>
  Number(value || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

const formatTime = (value) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// 已领占比（0~100），用于「发放 / 已领」列的迷你进度条
const claimPercent = (row) => {
  if (!row.totalCount) return 0
  return Math.min(100, Math.round((row.claimedCount || 0) / row.totalCount * 100))
}

// 快速切换 tab 时会有多个请求同时在飞，用序号丢弃过期响应，
// 免得慢的那次回来把已经切过去的列表盖掉
let reqSeq = 0

const load = async () => {
  const seq = ++reqSeq
  loading.value = true
  try {
    // origin 跟着页面顶部 tabs 走：全部不传、平台券传 mall、商家券传 shop
    const data = await getCouponList({ ...query, origin: origin.value })
    if (seq !== reqSeq) return
    tableData.value = data?.list || []
    total.value = data?.total || 0
  } catch {
    if (seq !== reqSeq) return
    tableData.value = []
    total.value = 0
  } finally {
    if (seq === reqSeq) loading.value = false
  }
}

const search = () => {
  query.page = 1
  load()
}
const reset = () => {
  query.keyword = ''
  query.status = ''
  query.page = 1
  load()
}

/* ---------- 新建（平台券） / 编辑 ---------- */
const formMode = ref('create')
const dialogTitle = computed(() => (formMode.value === 'edit' ? '编辑优惠券' : '发布平台优惠券'))
const formRef = ref(null)
const submitting = ref(false)

const timeRange = ref(null)

const form = reactive({
  id: null,
  title: '',
  type: 'fixed',
  value: 5.0,
  minAmount: 100,
  scope: 'all',
  category: '',
  totalCount: 0,
  perUserLimit: 1,
  code: '',
  remark: '',
  autoGrant: false
})

const isPercent = computed(() => form.type === 'percent')
const valueMin = computed(() => (isPercent.value ? 0.1 : 0.01))
const valueMax = computed(() => (isPercent.value ? 10 : 999999))
const valueStep = computed(() => (isPercent.value ? 0.1 : 0.01))

const rules = {
  title: [{ required: true, message: '请输入券名', trigger: 'blur' }],
  value: [{ required: true, message: '请输入面值/折扣', trigger: 'blur' }],
  scope: [{ required: true, message: '请选择适用范围', trigger: 'change' }],
  category: [
    {
      validator: (rule, value, callback) => {
        if (form.scope === 'category' && !value) return callback(new Error('请选择指定类目'))
        callback()
      },
      trigger: 'change'
    }
  ]
}

// 供「平台券 / 商家券」来源列展示
const originLabel = (row) => (row.origin === 'mall' ? '平台券' : '商家券')

const openCreate = () => {
  formMode.value = 'create'
  Object.assign(form, {
    id: null,
    title: '',
    type: 'fixed',
    value: 5.0,
    minAmount: 100,
    scope: 'all',
    category: '',
    totalCount: 0,
    perUserLimit: 1,
    code: '',
    remark: '',
    autoGrant: false
  })
  timeRange.value = null
  openPanel('form')
  nextTick(() => formRef.value?.clearValidate())
}

// 把一条券的数据灌进表单（编辑与「刷新后复原」共用）
const fillForm = (row) => {
  formMode.value = 'edit'
  Object.assign(form, {
    id: row.id,
    title: row.title,
    type: row.type,
    value: Number(row.value),
    minAmount: Number(row.minAmount),
    scope: row.scope || 'all',
    category: row.category || '',
    totalCount: Number(row.totalCount || 0),
    perUserLimit: Number(row.perUserLimit || 1),
    code: row.code || '',
    remark: row.remark || '',
    autoGrant: row.autoGrant === true
  })
  timeRange.value = row.startAt || row.endAt ? [new Date(row.startAt), new Date(row.endAt)] : null
}

const openEdit = (row) => {
  fillForm(row)
  openPanel('form', { id: row.id })
  nextTick(() => formRef.value?.clearValidate())
}

const submit = async () => {
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    const payload = {
      title: form.title,
      type: form.type,
      value: Number(form.value),
      minAmount: Number(form.minAmount),
      scope: form.scope,
      category: form.scope === 'category' ? form.category : '',
      totalCount: Number(form.totalCount || 0),
      perUserLimit: Number(form.perUserLimit || 1),
      code: form.code?.trim() || '',
      remark: form.remark?.trim() || '',
      // 新客自动发放开关
      autoGrant: form.autoGrant === true
    }
    if (Array.isArray(timeRange.value) && timeRange.value[0]) {
      payload.startAt = timeRange.value[0].toISOString()
    }
    if (Array.isArray(timeRange.value) && timeRange.value[1]) {
      payload.endAt = timeRange.value[1].toISOString()
    }

    if (form.id) {
      await updateCoupon(form.id, payload)
      ElMessage.success('优惠券已保存')
    } else {
      await createCoupon(payload)
      ElMessage.success('平台优惠券已发布')
    }
    await closePanel()
    load()
  } catch {
    /* 错误提示由 request() 统一弹 */
  } finally {
    submitting.value = false
  }
}

/* ---------- 状态 / 删除 ---------- */
const toggleStatus = (row) => {
  const toStatus = row.status === 'on' ? 'off' : 'on'
  const actionText = toStatus === 'on' ? '上架' : '下架'
  ElMessageBox.confirm(`确定${actionText}「${row.title}」吗？`, `${actionText}优惠券`, {
    type: 'warning',
    confirmButtonText: actionText,
    cancelButtonText: '取消'
  })
    .then(async () => {
      try {
        await updateCouponStatus(row.id, toStatus)
        ElMessage.success(`已${actionText}`)
        load()
      } catch {
        /* 错误提示由 request() 统一弹 */
      }
    })
    .catch(() => {})
}

const handleDelete = (row) => {
  ElMessageBox.confirm(
    `确定删除「${row.title}」吗？已被领取的券无法删除，请先下架。`,
    '删除优惠券',
    {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      confirmButtonClass: 'el-button--danger'
    }
  )
    .then(async () => {
      try {
        await deleteCoupon(row.id)
        ElMessage.success('已删除')
        if (tableData.value.length === 1 && query.page > 1) query.page -= 1
        load()
      } catch {
        /* 错误提示由 request() 统一弹 */
      }
    })
    .catch(() => {})
}

/* ---------- 详情（只读） ---------- */
const detailRow = ref(null)

const openDetail = (row) => {
  detailRow.value = row
  openPanel('detail', { id: row.id })
}

// 刷新 / 外部链接进来时按 id 复原。优惠券没有单条详情接口，
// 用一页大列表把这条找回来（后台券总量有限，且不跨归属混查）
const restorePanel = async () => {
  if (!panelId.value) return
  const id = Number(panelId.value)
  try {
    const res = await getCouponList({ page: 1, pageSize: 500, origin: origin.value })
    const hit = (res?.list || []).find((c) => Number(c.id) === id)
    if (!hit) return
    if (panel.value === 'detail') detailRow.value = hit
    else if (panel.value === 'form') fillForm(hit)
  } catch (e) {
    /* 拉不到就停在空页面，返回列表重进即可 */
  }
}

// 详情里「优惠方式」/「归属」/「有效期」等按需格式化的展示辅助
// 归属胶囊口径独立成「平台券 / 商家券」，店铺名单独一行展示（见 couponShopText）
const couponOriginText = (row) => (row?.origin === 'shop' ? '商家券' : '平台券')
const couponShopText = (row) =>
  row?.origin === 'shop' ? (row.merchantName ? row.merchantName : '—') : '—'
const couponValueText = (row) =>
  row?.type === 'percent' ? `${row.value} 折` : `减 ￥${formatMoney(row.value)}`
const couponScopeText = (row) =>
  row?.scope === 'category' && row.category ? `仅「${row.category}」` : '全场通用'
const couponRangeText = (row) =>
  row?.startAt || row?.endAt ? `${formatTime(row.startAt)} ~ ${formatTime(row.endAt)}` : '长期有效'

// 进页面即拉一次列表。⚠ 少了这一行页面会「空表格」，只有点查询/重置才出数据
// （其它列表页都是这个写法：orders/products/aftersales/users）
onMounted(() => {
  load()
  restorePanel()
})

// 切 tabs（全部 / 平台券 / 商家券）时清掉当前归属里的筛选条件再重拉，
// 免得某个 tab 里搜的关键词/状态带到另一个 tab
watch(activeTab, () => {
  query.keyword = ''
  query.status = ''
  query.page = 1
  load()
})
</script>

<template>
  <div class="coupon-page">
    <div v-show="!panel" class="page-hero">
      <div class="head-left">
        <div class="head-badge">
          <el-icon :size="22"><Ticket /></el-icon>
        </div>
        <div class="head-text">
          <h2 class="page-title">{{ pageTitle }}</h2>
          <p class="page-desc">{{ pageDesc }}</p>
        </div>
      </div>
      <div class="head-right">
        <div class="stat-pill">
          <span class="stat-num">{{ total }}</span>
          <span class="stat-label">张券</span>
        </div>
        <!-- 平台券由管理端发布；商家券由商家在商家端自己发，管理端只看 -->
        <el-button type="primary" :icon="Plus" class="create-btn" @click="openCreate">
          发布平台券
        </el-button>
      </div>
    </div>

    <div v-show="!panel" class="tabs-wrap">
      <el-tabs v-model="activeTab" class="coupon-tabs">
        <el-tab-pane
          v-for="tab in tabOptions"
          :key="tab.value"
          :label="tab.label"
          :name="tab.value"
        />
      </el-tabs>
    </div>

    <div v-show="!panel" class="toolbar-card">
      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="按券名搜索"
          clearable
          class="toolbar-search"
          :prefix-icon="Search"
          @keyup.enter="search"
        />
        <el-select
          v-model="query.status"
          placeholder="全部状态"
          clearable
          class="toolbar-select"
          @change="search"
        >
          <el-option
            v-for="opt in statusOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
        <el-button type="primary" :icon="Search" class="toolbar-btn" @click="search">查询</el-button>
        <el-button :icon="Refresh" class="toolbar-btn" @click="reset">重置</el-button>
      </div>
    </div>

    <el-card v-show="!panel" shadow="never" class="table-card">
      <el-table v-loading="loading" :data="tableData" class="coupon-table">
        <el-table-column label="来源" width="96">
          <template #default="{ row }">
            <span class="origin-tag" :class="row.origin === 'mall' ? 'is-mall' : 'is-shop'">
              {{ originLabel(row) }}
            </span>
          </template>
        </el-table-column>

        <el-table-column label="券名" min-width="150">
          <template #default="{ row }">
            <div class="cell-title">{{ row.title }}</div>
            <!-- 新客自动发放：平台给新注册用户的拉新券，会直接进他的券包 -->
            <el-tag
              v-if="row.autoGrant"
              type="warning"
              size="small"
              effect="plain"
              class="auto-grant-tag"
            >
              新客自动发放
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column label="优惠方式" min-width="130">
          <template #default="{ row }">
            <span v-if="row.type === 'percent'" class="value-cell">
              <span class="value-main is-discount">{{ row.value }}<small>折</small></span>
            </span>
            <span v-else class="value-cell">
              <span class="value-main is-cut"><small>￥</small>{{ formatMoney(row.value) }}</span>
            </span>
          </template>
        </el-table-column>

        <el-table-column label="使用门槛" min-width="112">
          <template #default="{ row }">
            <span class="gate">满 <b>￥{{ formatMoney(row.minAmount) }}</b></span>
          </template>
        </el-table-column>

        <el-table-column label="适用范围" min-width="132">
          <template #default="{ row }">
            <span v-if="row.scope === 'category' && row.category" class="scope-cat">
              仅「{{ row.category }}」
            </span>
            <el-tag v-else class="scope-all" effect="plain" round>全场通用</el-tag>
          </template>
        </el-table-column>

        <el-table-column label="发放 / 已领" min-width="132">
          <template #default="{ row }">
            <div class="claim">
              <span class="claim-text" :class="{ 'is-unlimited': row.totalCount === 0 }">
                {{ row.totalCount > 0 ? `${row.claimedCount} / ${row.totalCount}` : '不限量' }}
              </span>
              <el-progress
                v-if="row.totalCount > 0"
                :percentage="claimPercent(row)"
                :stroke-width="5"
                :show-text="false"
                class="claim-bar"
              />
            </div>
          </template>
        </el-table-column>

        <el-table-column label="每人限领" min-width="82" align="center">
          <template #default="{ row }">{{ row.perUserLimit }} 张</template>
        </el-table-column>

        <el-table-column label="有效期" min-width="190">
          <template #default="{ row }">
            <span v-if="row.startAt || row.endAt" class="date-range">
              {{ formatTime(row.startAt) }} ~ {{ formatTime(row.endAt) }}
            </span>
            <el-tag v-else class="forever-tag" effect="plain" type="success" round>长期有效</el-tag>
          </template>
        </el-table-column>

        <el-table-column label="状态" width="84" align="center">
          <template #default="{ row }">
            <span class="status-dot" :class="row.status === 'on' ? 'is-on' : 'is-off'">
              {{ row.status === 'on' ? '上架' : '下架' }}
            </span>
          </template>
        </el-table-column>

        <el-table-column label="兑换码" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">
            <span v-if="row.code" class="cell-code">{{ row.code }}</span>
            <span v-else class="cell-empty">—</span>
          </template>
        </el-table-column>

        <el-table-column label="操作" width="300" align="center" fixed="right">
          <template #default="{ row }">
            <div class="cell-actions">
              <el-button link type="primary" :icon="View" @click="openDetail(row)">详情</el-button>
              <el-button link type="primary" :icon="Edit" @click="openEdit(row)">编辑</el-button>
              <el-button
                link
                :type="row.status === 'on' ? 'warning' : 'success'"
                @click="toggleStatus(row)"
              >
                {{ row.status === 'on' ? '下架' : '上架' }}
              </el-button>
              <el-button link type="danger" :icon="Delete" @click="handleDelete(row)">删除</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="total > 0" class="pager">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.pageSize"
          :total="total"
          layout="total, prev, pager, next"
          background
          @current-change="load"
        />
      </div>
    </el-card>

    <!-- 新建 / 编辑（整页，不再是弹窗） -->
    <SubPage
      v-if="panel === 'form'"
      :title="dialogTitle"
      :subtitle="formMode === 'edit' ? `正在编辑券 #${form.id}` : '填写后立即发布到全商城'"
      @back="closePanel"
    >
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-width="100px"
        label-position="left"
        class="coupon-form"
      >
        <el-form-item label="券名" prop="title">
          <el-input v-model="form.title" placeholder="如：全商城通用券" maxlength="100" show-word-limit />
        </el-form-item>

        <el-form-item label="优惠方式" prop="type">
          <el-radio-group v-model="form.type">
            <el-radio value="fixed">满减</el-radio>
            <el-radio value="percent">折扣</el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item :label="isPercent ? '折扣(几折)' : '面值(元)'" prop="value">
          <el-input-number
            v-model="form.value"
            :min="valueMin"
            :max="valueMax"
            :step="valueStep"
            :precision="isPercent ? 1 : 2"
            class="field-value"
          />
          <span class="field-hint">{{ isPercent ? '如 8.5 = 8.5 折' : '满减金额' }}</span>
        </el-form-item>

        <el-form-item label="使用门槛" prop="minAmount">
          <el-input-number v-model="form.minAmount" :min="0" :precision="2" class="field-value" />
          <span class="field-hint">订单金额需满该值(元)</span>
        </el-form-item>

        <el-form-item label="适用范围" prop="scope">
          <el-radio-group v-model="form.scope">
            <el-radio value="all">全场通用</el-radio>
            <el-radio value="category">指定类目</el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item v-if="form.scope === 'category'" label="指定类目" prop="category">
          <el-select v-model="form.category" placeholder="选择类目" clearable filterable class="field-value">
            <el-option v-for="c in categoryNames" :key="c" :label="c" :value="c" />
          </el-select>
        </el-form-item>

        <el-form-item label="发放总量" prop="totalCount">
          <el-input-number v-model="form.totalCount" :min="0" :step="10" class="field-value" />
          <span class="field-hint">0 = 不限量</span>
        </el-form-item>

        <el-form-item label="每人限领" prop="perUserLimit">
          <el-input-number v-model="form.perUserLimit" :min="1" :step="1" class="field-value" />
          <span class="field-hint">每名买家最多领几张</span>
        </el-form-item>

        <el-form-item label="新客自动发放">
          <el-switch v-model="form.autoGrant" />
          <span class="field-hint">
            开启后，新注册的用户注册成功即自动把这张券放进券包，无需自行领取
          </span>
        </el-form-item>

        <el-form-item label="兑换码" prop="code">
          <el-input v-model="form.code" placeholder="留空则仅可领取、不可兑换" maxlength="30" />
        </el-form-item>

        <el-form-item label="有效期">
          <el-date-picker
            v-model="timeRange"
            type="datetimerange"
            start-placeholder="开始时间"
            end-placeholder="结束时间"
            class="field-value"
          />
          <span class="field-hint">不选则长期有效</span>
        </el-form-item>

        <el-form-item label="备注" prop="remark">
          <el-input v-model="form.remark" type="textarea" :rows="2" maxlength="200" show-word-limit />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="closePanel">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">确定</el-button>
      </template>
    </SubPage>

    <!-- 优惠券详情（整页） -->
    <SubPage
      v-if="panel === 'detail'"
      title="优惠券详情"
      :subtitle="detailRow?.title || '—'"
      @back="closePanel"
    >
      <template v-if="detailRow">
        <div class="detail-head">
          <span
            class="detail-origin"
            :class="detailRow.origin === 'mall' ? 'is-mall' : 'is-shop'"
          >
            {{ couponOriginText(detailRow) }}
          </span>
          <span class="detail-title">{{ detailRow.title }}</span>
        </div>

        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="所属店铺" :span="2">
            {{ couponShopText(detailRow) }}
          </el-descriptions-item>
          <el-descriptions-item label="优惠方式" :span="2">
            <b :class="detailRow.type === 'percent' ? 'text-discount' : 'text-cut'">
              {{ couponValueText(detailRow) }}
            </b>
          </el-descriptions-item>
          <el-descriptions-item label="使用门槛">
            {{ detailRow.minAmount > 0 ? `满 ￥${formatMoney(detailRow.minAmount)}` : '无门槛' }}
          </el-descriptions-item>
          <el-descriptions-item label="适用范围">{{ couponScopeText(detailRow) }}</el-descriptions-item>
          <el-descriptions-item label="发放总量">
            {{ detailRow.totalCount > 0 ? `${detailRow.totalCount} 张` : '不限量' }}
          </el-descriptions-item>
          <el-descriptions-item label="已领取">{{ detailRow.claimedCount }} 张</el-descriptions-item>
          <el-descriptions-item label="每人限领">{{ detailRow.perUserLimit }} 张</el-descriptions-item>
          <el-descriptions-item label="新客自动发放">
            <span v-if="detailRow.autoGrant" class="text-auto-grant">是</span>
            <span v-else class="text-muted">否</span>
          </el-descriptions-item>
          <el-descriptions-item label="有效期" :span="2">{{ couponRangeText(detailRow) }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <span :class="detailRow.status === 'on' ? 'text-on' : 'text-off'">
              {{ detailRow.status === 'on' ? '上架' : '下架' }}
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="兑换码">
            {{ detailRow.code || '—' }}
          </el-descriptions-item>
          <el-descriptions-item v-if="detailRow.remark" label="备注" :span="2">
            {{ detailRow.remark }}
          </el-descriptions-item>
        </el-descriptions>
      </template>

      <template #footer>
        <el-button @click="closePanel">返回列表</el-button>
      </template>
    </SubPage>
  </div>
</template>

<style scoped>
.coupon-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* ===== 页头 Hero ===== */
.page-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 22px;
  border-radius: 16px;
  background:
    radial-gradient(120% 160% at 0% 0%, rgba(96, 165, 250, 0.10), transparent 55%),
    linear-gradient(180deg, #ffffff, #fbfdff);
  border: 1px solid rgba(226, 232, 240, 0.9);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.05);
}
.head-left {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}
.head-badge {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  flex-shrink: 0;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #60a5fa, #2563eb);
  box-shadow: 0 10px 22px rgba(37, 99, 235, 0.32);
}
.head-text {
  min-width: 0;
}
.page-title {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
  color: var(--t-1);
  letter-spacing: 0.01em;
}
.page-desc {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--t-3);
}
.head-right {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-shrink: 0;
}
.stat-pill {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 99px;
  background: rgba(96, 165, 250, 0.10);
  border: 1px solid rgba(96, 165, 250, 0.18);
}
.stat-num {
  font-size: 18px;
  font-weight: 800;
  color: #2563eb;
  font-variant-numeric: tabular-nums;
}
.stat-label {
  font-size: 12px;
  color: var(--t-3);
}
.create-btn {
  border-radius: 10px;
  padding: 12px 18px;
  font-weight: 600;
  background: linear-gradient(135deg, #60a5fa, #2563eb);
  border: none;
  box-shadow: 0 8px 18px rgba(37, 99, 235, 0.28);
}

/* ===== 归属 Tabs ===== */
.tabs-wrap {
  padding: 0 22px;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid rgba(226, 232, 240, 0.9);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.04);
}
.coupon-tabs :deep(.el-tabs__header) {
  margin-bottom: 0;
}
.coupon-tabs :deep(.el-tabs__nav-wrap::after) {
  height: 1px;
  background: rgba(226, 232, 240, 0.6);
}
.coupon-tabs :deep(.el-tabs__item) {
  height: 52px;
  line-height: 52px;
  font-size: 14px;
  font-weight: 500;
  color: #64748b;
  padding: 0 20px;
  transition: color 0.22s ease;
}
.coupon-tabs :deep(.el-tabs__item:hover) {
  color: #2563eb;
}
.coupon-tabs :deep(.el-tabs__item.is-active) {
  font-weight: 700;
  color: #2563eb;
}
.coupon-tabs :deep(.el-tabs__active-bar) {
  height: 3px;
  border-radius: 3px 3px 0 0;
  background: linear-gradient(90deg, #60a5fa, #2563eb);
}

/* ===== 工具栏 ===== */
.toolbar-card {
  display: flex;
  align-items: center;
  padding: 14px 18px;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid rgba(226, 232, 240, 0.9);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.04);
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  width: 100%;
}
.toolbar-search {
  width: 224px;
}
.toolbar-select {
  width: 140px;
}
.toolbar-btn {
  border-radius: 8px;
  font-weight: 500;
}

/* ===== 表格卡片 ===== */
.table-card {
  border-radius: 14px;
  border: 1px solid rgba(226, 232, 240, 0.9);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.05);
  overflow: hidden;
}
.table-card :deep(.el-card__body) {
  padding: 4px 16px 18px;
}
.coupon-table {
  --el-table-border-color: #eef2f7;
  --el-table-header-bg-color: rgba(248, 250, 252, 0.7);
  --el-table-row-hover-bg-color: #f6faff;
  border-radius: 10px;
}
.coupon-table :deep(.el-table__header th.el-table__cell) {
  height: 52px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  background: linear-gradient(180deg, #fafbff, #f4f7fb);
}
.coupon-table :deep(.el-table__row td.el-table__cell) {
  height: 58px;
}
.coupon-table :deep(.el-table__row) {
  transition: background 0.16s ease;
}

/* 来源 */
.origin-tag {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}
.origin-tag.is-mall {
  color: #2563eb;
  background: rgba(37, 99, 235, 0.10);
  border: 1px solid rgba(37, 99, 235, 0.16);
}
.origin-tag.is-shop {
  color: #d97706;
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.20);
}

/* 券名 */
.cell-title {
  font-weight: 600;
  color: var(--t-1);
}

/* 新客自动发放标记：紧跟券名，让管理员一眼看出这是拉新券 */
.auto-grant-tag {
  margin-top: 4px;
}

/* 优惠方式 */
.value-cell {
  display: inline-flex;
}
.value-main {
  display: inline-flex;
  align-items: baseline;
  font-size: 17px;
  font-weight: 800;
  line-height: 1;
}
.value-main small {
  font-size: 12px;
  font-weight: 600;
  margin-left: 2px;
}
.value-main.is-cut {
  color: #dc2626;
}
.value-main.is-discount {
  color: #d97706;
}

/* 门槛 */
.gate {
  font-size: 13px;
  color: var(--t-3);
}
.gate b {
  color: var(--t-1);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* 适用范围 */
.scope-cat {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 8px;
  font-size: 12px;
  color: #475569;
  background: #f1f5f9;
}
.scope-all {
  font-size: 12px;
}

/* 发放 / 已领 */
.claim {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 104px;
}
.claim-text {
  font-size: 13px;
  color: var(--t-1);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.claim-text.is-unlimited {
  color: #64748b;
}
.claim-bar {
  width: 104px;
}

/* 有效期 */
.date-range {
  font-size: 13px;
  color: var(--t-2);
  font-variant-numeric: tabular-nums;
}
.forever-tag {
  font-size: 12px;
}

/* 状态 */
.status-dot {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
}
.status-dot::before {
  content: '';
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.status-dot.is-on {
  color: #16a34a;
}
.status-dot.is-on::before {
  background: #22c55e;
  box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.16);
}
.status-dot.is-off {
  color: #94a3b8;
}
.status-dot.is-off::before {
  background: #cbd5e1;
}

/* 兑换码 */
.cell-code {
  font-size: 12px;
  color: var(--t-3);
  letter-spacing: 0.04em;
  font-family: Consolas, Monaco, monospace;
}
.cell-empty {
  color: var(--app-text-muted);
}

/* 操作按钮：并排一行、不换行、紧凑排布 */
.cell-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  white-space: nowrap;
}
.cell-actions :deep(.el-button) {
  margin-left: 0;
  padding: 0 6px;
}

/* 分页 */
.pager {
  display: flex;
  justify-content: flex-end;
  padding-top: 16px;
}

/* 表单：原本在 560px 弹窗里，改成整页后收窄居中偏左，别把输入框拉成一整条 */
.coupon-form {
  max-width: 720px;
}

.coupon-form .field-value {
  width: 220px;
}
.coupon-form .field-hint {
  margin-left: 10px;
  font-size: 12px;
  color: var(--t-3);
}

/* ===== 详情弹窗 ===== */
.detail-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
}
.detail-origin {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}
.detail-origin.is-mall {
  color: #2563eb;
  background: rgba(37, 99, 235, 0.10);
  border: 1px solid rgba(37, 99, 235, 0.16);
}
.detail-origin.is-shop {
  color: #d97706;
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.20);
}
.detail-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--t-1);
}
.detail-desc :deep(.el-descriptions__label) {
  width: 96px;
  color: var(--t-3);
  font-weight: 500;
}
.detail-desc :deep(.el-descriptions__content) {
  color: var(--t-1);
}
.text-cut {
  color: #dc2626;
}
.text-discount {
  color: #d97706;
}
.text-on {
  color: #16a34a;
  font-weight: 600;
}
.text-off {
  color: #94a3b8;
  font-weight: 600;
}
/* 新客自动发放 = 是 */
.text-auto-grant {
  color: #d97706;
  font-weight: 600;
}
.text-muted {
  color: #94a3b8;
}
</style>