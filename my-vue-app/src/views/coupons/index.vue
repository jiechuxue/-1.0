<script setup>
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search, Refresh, Edit, Delete } from '@element-plus/icons-vue'
import {
  getCoupons,
  createCoupon,
  updateCoupon,
  changeCouponStatus,
  removeCoupon
} from '@/api/coupon'
import { PRODUCT_CATEGORIES } from '@/config/categories'

const loading = ref(false)
const tableData = ref([])
const total = ref(0)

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

const load = async () => {
  loading.value = true
  try {
    const data = await getCoupons(query)
    tableData.value = data?.list || []
    total.value = data?.total || 0
  } catch {
    tableData.value = []
    total.value = 0
  } finally {
    loading.value = false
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

/* ---------- 新建 / 编辑 ---------- */
const dialogVisible = ref(false)
const dialogTitle = ref('新建优惠券')
const formRef = ref(null)
const submitting = ref(false)

const timeRange = ref(null) // el-date-picker datetimerange 的绑定值
const defaultTimeValue = () => [new Date(), null]

const form = reactive({
  id: null,
  title: '',
  type: 'fixed', // fixed 满减 | percent 折扣
  value: 5.0,
  minAmount: 100,
  scope: 'all', // all 全场 | category 指定类目
  category: '',
  totalCount: 0, // 0 = 不限量
  perUserLimit: 1,
  code: '',
  remark: ''
})

const isPercent = computed(() => form.type === 'percent')

// 面值输入框的极值随类型变：满减 >0，折扣 0<value<=10
const valueMin = computed(() => (isPercent.value ? 0.1 : 0.01))
const valueMax = computed(() => (isPercent.value ? 10 : 999999))
const valueStep = computed(() => (isPercent.value ? 0.1 : 0.01))

const rules = {
  title: [{ required: true, message: '请输入券名', trigger: 'blur' }],
  value: [{ required: true, message: '请输入面值/折扣', trigger: 'blur' }],
  scope: [{ required: true, message: '请选择适用范围', trigger: 'change' }],
  category: [
    {
      required: true,
      message: '请选择指定类目',
      trigger: 'change',
      validator: (rule, value, callback) => {
        if (form.scope === 'category' && !value) return callback(new Error('请选择指定类目'))
        callback()
      }
    }
  ]
}

const openCreate = () => {
  dialogTitle.value = '新建优惠券'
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
    remark: ''
  })
  timeRange.value = null
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

const openEdit = (row) => {
  dialogTitle.value = '编辑优惠券'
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
    remark: row.remark || ''
  })
  // 单边为空时别直接 new Date(null)（= 1970-01-01，选择器里会显示 1970）
  timeRange.value =
    row.startAt || row.endAt
      ? [
          row.startAt ? new Date(row.startAt) : null,
          row.endAt ? new Date(row.endAt) : null
        ]
      : null
  dialogVisible.value = true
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
      remark: form.remark?.trim() || ''
    }
    // ⚠ 有效期必须**显式**传，清空时传 null：
    //   后端把「字段缺失」当作「不修改」，以前清空时间范围就不带字段 →
    //   旧有效期永远删不掉（保存成功、刷新还在）。
    const [startAt, endAt] = Array.isArray(timeRange.value) ? timeRange.value : []
    payload.startAt = startAt ? startAt.toISOString() : null
    payload.endAt = endAt ? endAt.toISOString() : null

    if (form.id) {
      await updateCoupon(form.id, payload)
      ElMessage.success('优惠券已保存')
    } else {
      await createCoupon(payload)
      ElMessage.success('优惠券创建成功')
    }
    dialogVisible.value = false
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
        await changeCouponStatus(row.id, toStatus)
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
        await removeCoupon(row.id)
        ElMessage.success('已删除')
        if (tableData.value.length === 1 && query.page > 1) query.page -= 1
        load()
      } catch {
        /* 错误提示由 request() 统一弹 */
      }
    })
    .catch(() => {})
}

// 进页面即拉一次列表。⚠ 少了这一行页面会「空表格」，只有点查询/重置才出数据
// （其它列表页都是这个写法：orders/products/aftersales/staff）。
onMounted(load)
</script>

<template>
  <div class="coupon-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">优惠券</h2>
        <p class="page-desc">创建、上架/下架本店发放给买家的券</p>
      </div>
      <el-button type="primary" :icon="Plus" @click="openCreate">新建优惠券</el-button>
    </div>

    <el-card shadow="never" class="toolbar-card">
      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="按券名搜索"
          clearable
          class="toolbar-search"
          :prefix-icon="Search"
          @keyup.enter="search"
        />
        <el-select v-model="query.status" placeholder="全部状态" clearable class="toolbar-select" @change="search">
          <el-option
            v-for="opt in statusOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
        <el-button type="primary" :icon="Search" @click="search">查询</el-button>
        <el-button :icon="Refresh" @click="reset">重置</el-button>
      </div>
    </el-card>

    <el-card shadow="never" class="table-card">
      <el-table v-loading="loading" :data="tableData" border>
        <el-table-column label="券名" min-width="160">
          <template #default="{ row }">
            <div class="cell-title">{{ row.title }}</div>
            <div v-if="row.code" class="cell-code">兑换码：{{ row.code }}</div>
          </template>
        </el-table-column>

        <el-table-column label="优惠方式" min-width="130">
          <template #default="{ row }">
            <el-tag v-if="row.type === 'percent'" type="warning" effect="plain">
              {{ row.value }}折
            </el-tag>
            <el-tag v-else type="danger" effect="plain">￥{{ formatMoney(row.value) }}</el-tag>
          </template>
        </el-table-column>

        <el-table-column label="使用门槛" min-width="110">
          <template #default="{ row }">
            <span>满 ￥{{ formatMoney(row.minAmount) }}</span>
          </template>
        </el-table-column>

        <el-table-column label="适用范围" min-width="140">
          <template #default="{ row }">
            <template v-if="row.scope === 'category' && row.category">仅「{{ row.category }}」</template>
            <template v-else>全场通用</template>
          </template>
        </el-table-column>

        <el-table-column label="发放/已领" min-width="120">
          <template #default="{ row }">
            <template v-if="row.totalCount > 0">
              {{ row.claimedCount }} / {{ row.totalCount }}
            </template>
            <template v-else>不限量</template>
          </template>
        </el-table-column>

        <el-table-column label="每人限领" min-width="90" align="center">
          <template #default="{ row }">{{ row.perUserLimit }} 张</template>
        </el-table-column>

        <el-table-column label="有效期" min-width="200">
          <template #default="{ row }">
            <template v-if="row.startAt || row.endAt">
              {{ row.startAt ? formatTime(row.startAt) : '立即生效' }} ~
              {{ row.endAt ? formatTime(row.endAt) : '长期有效' }}
            </template>
            <template v-else>长期有效</template>
          </template>
        </el-table-column>

        <el-table-column label="状态" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="row.status === 'on' ? 'success' : 'info'">
              {{ row.status === 'on' ? '上架' : '下架' }}
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column label="操作" width="200" align="center" fixed="right">
          <template #default="{ row }">
            <el-button
              link
              :type="row.status === 'on' ? 'warning' : 'success'"
              @click="toggleStatus(row)"
            >
              {{ row.status === 'on' ? '下架' : '上架' }}
            </el-button>
            <el-button link type="primary" :icon="Edit" @click="openEdit(row)">编辑</el-button>
            <el-button link type="danger" :icon="Delete" @click="handleDelete(row)">删除</el-button>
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

    <el-dialog
      v-model="dialogVisible"
      :title="dialogTitle"
      width="560px"
      :close-on-click-modal="false"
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
          <el-input v-model="form.title" placeholder="如：新人立减券" maxlength="100" show-word-limit />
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
            <el-option v-for="c in PRODUCT_CATEGORIES" :key="c" :label="c" :value="c" />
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
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.coupon-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}
.page-title {
  margin: 0;
  font-size: calc(21px * var(--fs-scale));
  font-weight: 700;
  color: var(--t-1);
}
.page-desc {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--t-3);
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.toolbar-search {
  width: 220px;
}
.toolbar-select {
  width: 140px;
}
.table-card :deep(.el-card__body) {
  padding: 4px 16px 16px;
}
.cell-title {
  font-weight: 600;
  color: var(--t-1);
}
.cell-code {
  margin-top: 2px;
  font-size: 12px;
  color: var(--t-3);
}
.pager {
  display: flex;
  justify-content: flex-end;
  padding-top: 16px;
}
.coupon-form .field-value {
  width: 220px;
}
.coupon-form .field-hint {
  margin-left: 10px;
  font-size: 12px;
  color: var(--t-3);
}
</style>