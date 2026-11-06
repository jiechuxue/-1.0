<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Search, Refresh, Van, Document } from '@element-plus/icons-vue'
import { getOrderList, updateOrderStatus } from '@/api/order'
import { getProductList } from '@/api/product'
import { isOwner } from '@/config/permissions'
import { fontSizeScale } from '@/utils/fontSize'
import { getMerchantId } from '@/utils/storage'
import { CARRIER_OPTIONS, genTrackingNo } from '@/utils/shipping'
import {
  ORDER_STATUS_OPTIONS,
  orderStatusType,
  formatTime as formatOrderTime,
  money,
  elapsedText,
  urgencyLevel
} from '@/config/order'

const router = useRouter()

// 列宽随界面字号等比放大：否则字号调大后金额、时间这些单元格会被挤到换行
const colW = (px) => Math.round(px * fontSizeScale.value)

// 字号放大后表格总宽会超出容器、出现横向滚动。这时取消「操作」列的固定：
// 固定列浮在滚动层之上，会把右侧数据列压掉一大块（金额只露一半时容易被误读成截断的数据）
const pinAction = computed(() => fontSizeScale.value <= 1)

// 商家身份取「有效商家 id」（员工账号 = 所属店主），不能直接用账号自己的 id
const userId = getMerchantId()

const loading = ref(false)
const shippingId = ref(null)
const tableData = ref([])
const total = ref(0)

// 商品 id → 毛利率 映射，用于给每笔订单折算纯利（订单不下发毛利快照，需现查商品表）
const marginByProduct = ref({})

// 单笔订单纯利 = 订单金额 × 对应商品毛利率（缺失/已删商品按 0）
const orderProfit = (row) => {
  const amount = Number(row.totalAmount || row.price * row.quantity || 0)
  const margin = Number(marginByProduct.value[Number(row.productId)]) || 0
  return (amount * margin / 100).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

const query = reactive({
  page: 1,
  pageSize: 10,
  orderNo: '',
  status: '',
  merchantId: userId
})

// 「已退款」由售后流程写入（商家同意退款 → 订单置为已退款），
// 「待售后」由买家申请售后时写入 —— 两个状态都不是人工流转出来的，
// 但都得能筛到，否则这些单只能靠翻页碰见。清单统一在 @/config/order。
const statusOptions = ORDER_STATUS_OPTIONS

const statusTagType = orderStatusType

const fetchList = async () => {
  loading.value = true
  try {
    // 订单列表与「利润」列共用一次拉取：订单现查商品表取毛利率
    const [res, products] = await Promise.all([
      getOrderList(query),
      getProductList({ page: 1, pageSize: 1000, merchantId: userId })
    ])
    tableData.value = res?.list ?? []
    total.value = res?.total ?? 0
    marginByProduct.value = Object.fromEntries(
      (products?.list ?? []).map((p) => [Number(p.id), Number(p.margin) || 0])
    )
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
  query.orderNo = ''
  query.status = ''
  query.page = 1
  fetchList()
}

/* ========== 发货：填快递公司与运单号 ==========
   原来只改状态（→ 待收货）不记单号，买家端因此只能写「暂未接入快递接口」。
   现在发货时把物流一起写进订单，买家在「待收货 → 订单详情」就能看到。 */

const shipVisible = ref(false)
const shipTarget = ref(null)
const shipForm = reactive({ carrier: '', trackingNo: '' })

// 商家发货：待发货 → 待收货（先弹窗填物流，两个字段都允许留空）
const handleShip = (row) => {
  if (shippingId.value) return
  shipTarget.value = row
  shipForm.carrier = row.carrier || ''
  shipForm.trackingNo = row.trackingNo || ''
  // 有承运商但没单号 → 立即按该承运商生成一个；两者都空则先留空，选了承运商由下方 watch 自动补
  if (shipForm.carrier && !shipForm.trackingNo) {
    shipForm.trackingNo = genTrackingNo(shipForm.carrier)
  }
  shipVisible.value = true
}

// 换快递公司时，只要运单号还是空的就按新承运商自动生成；
// 商家已填过单号（或已生成）就不再覆盖，尊重手填值
watch(
  () => shipForm.carrier,
  (newCarrier, oldCarrier) => {
    if (newCarrier && newCarrier !== oldCarrier && !shipForm.trackingNo) {
      shipForm.trackingNo = genTrackingNo(newCarrier)
    }
  }
)

const submitShip = async () => {
  if (shippingId.value || !shipTarget.value) return
  const id = shipTarget.value.id
  shippingId.value = id
  try {
    await updateOrderStatus(id, '待收货', {
      carrier: shipForm.carrier.trim() || undefined,
      trackingNo: shipForm.trackingNo.trim() || undefined
    })
    ElMessage.success('发货成功')
    shipVisible.value = false
    await fetchList()
  } catch (e) {
    // 拦截器已提示
  } finally {
    shippingId.value = null
  }
}

// 订单详情：独立页面展示，列表只负责跳转
const openDetail = (row) => {
  router.push(`/merchant/orders/${row.id}`)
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

// 时间 / 金额格式统一走 @/config/order，列表与详情不会出现两套写法
const formatTime = formatOrderTime

const formatAmount = (order) =>
  money(Number(order.totalAmount || order.price * order.quantity || 0))

/** 待发货单压了多久：与详情页同一套阈值（24h 提醒、48h 加重） */
const waitedOf = (row) =>
  row.status === '待发货' ? elapsedText(row.createdAt) : ''
const isOverdue = (row) =>
  row.status === '待发货' && urgencyLevel(row.createdAt) !== 'normal'

onMounted(fetchList)
</script>

<template>
  <div class="orders-page">
    <!-- 页面头部：标题 + 主操作 -->
    <div class="page-head">
      <div class="page-head__main">
        <div class="page-head__title">订单列表</div>
        <div class="page-head__desc">
          处理发货、查看买家收货地址与订单明细
        </div>
      </div>
      <div class="page-head__actions">
        <span class="order-total">共 {{ total }} 笔订单</span>
      </div>
    </div>

    <div class="panel">
      <!-- 搜索栏 -->
      <div class="search-bar">
        <el-input
          v-model="query.orderNo"
          placeholder="订单号"
          clearable
          style="width: 200px"
          @keyup.enter="handleSearch"
        />
        <el-select
          v-model="query.status"
          placeholder="订单状态"
          clearable
          style="width: 140px"
        >
          <el-option
            v-for="s in statusOptions"
            :key="s"
            :label="s"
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
        empty-text="暂无订单数据，买家下单后会自动出现在这里"
        class="data-table"
        @row-click="openDetail"
      >
        <el-table-column type="index" label="#" :width="colW(56)" align="center" />
        <el-table-column prop="orderNo" label="订单号" :min-width="colW(186)" show-overflow-tooltip />
        <el-table-column label="商品名" :min-width="colW(180)" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="order-name">{{ row.productName || row.name || '-' }}</span>
            <span v-if="row.specName || row.spec" class="order-spec">
              {{ row.specName || row.spec }}
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="productId" label="商品ID" :min-width="colW(88)" align="center" />
        <el-table-column prop="quantity" label="数量" :min-width="colW(76)" align="center" />
        <el-table-column label="金额" :min-width="colW(116)" align="right">
          <template #default="{ row }">
            <span class="price">¥{{ formatAmount(row) }}</span>
          </template>
        </el-table-column>
        <!-- 利润：纯利 ≈ 金额 × 毛利率，仅店主（非员工账号）可见 -->
        <el-table-column v-if="isOwner" label="利润" :min-width="colW(104)" align="right">
          <template #default="{ row }">
            <span class="profit">¥{{ orderProfit(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" :min-width="colW(100)" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTagType(row.status)">{{ row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="userId" label="买家ID" :min-width="colW(88)" align="center" />
        <el-table-column label="下单时间" :min-width="colW(180)">
          <template #default="{ row }">
            <span class="time-cell" :class="{ 'is-overdue': isOverdue(row) }">
              {{ formatTime(row.createdAt) }}
              <em v-if="waitedOf(row)" class="wait-tag" :title="`已等待 ${waitedOf(row)}`">
                等 {{ waitedOf(row) }}
              </em>
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" :width="colW(176)" align="center" :fixed="pinAction ? 'right' : false">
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
            <el-button
              v-if="row.status === '待发货'"
              type="primary"
              size="small"
              :icon="Van"
              :loading="shippingId === row.id"
              @click.stop="handleShip(row)"
            >
              发货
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

    <!-- 发货弹窗：快递公司 + 运单号 -->
    <el-dialog v-model="shipVisible" width="440px" align-center destroy-on-close>
      <template #header>
        <div class="ship-head">订单发货</div>
      </template>
      <div class="ship-order">订单号：{{ shipTarget?.orderNo || '-' }}</div>
      <el-form label-width="84px">
        <el-form-item label="快递公司">
          <el-select
            v-model="shipForm.carrier"
            placeholder="请选择（可留空）"
            clearable
            filterable
            allow-create
            default-first-option
            style="width: 100%"
          >
            <el-option v-for="c in CARRIER_OPTIONS" :key="c" :label="c" :value="c" />
          </el-select>
        </el-form-item>
        <el-form-item label="运单号">
          <el-input
            v-model="shipForm.trackingNo"
            placeholder="已自动生成，可修改或清空"
            maxlength="60"
            clearable
          />
        </el-form-item>
      </el-form>
      <div class="ship-tip">
        运单号已按所选快递公司自动生成，确认发货前可手动修改或清空；填了单号买家才能在「我的 → 待收货 → 订单详情」查到物流。
      </div>
      <template #footer>
        <el-button @click="shipVisible = false">取消</el-button>
        <el-button type="primary" :loading="!!shippingId" @click="submitShip">确认发货</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.orders-page {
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

.order-total {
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

/* 与商品页保持一致：不加倍宽数字字形，避免大额金额被挤换行 */
.price {
  color: var(--c-danger);
  font-weight: 600;
}

/* ---------- 下单时间列：待发货超期提醒 ---------- */
.time-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-variant-numeric: tabular-nums;
}

/* 待发货超 24 小时：时间列转提醒色，翻页时不容易漏 */
.time-cell.is-overdue {
  color: var(--c-warning);
  font-weight: 600;
}

.wait-tag {
  padding: 0 6px;
  border-radius: 999px;
  background: #fdf6ec;
  color: #b88230;
  border: 1px solid rgba(230, 162, 60, 0.35);
  font-size: calc(11px * var(--fs-scale));
  font-style: normal;
  font-weight: 600;
  white-space: nowrap;
}

.profit {
  color: #2fa86a;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* 「商品名」列：名称为主、品种为次要小字 */
.order-name {
  color: var(--t-1);
  font-weight: 600;
}

.order-name + .order-spec {
  margin-left: 6px;
}

.order-spec {
  color: var(--t-3);
  font-size: calc(12.5px * var(--fs-scale));
  white-space: nowrap;
}

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.data-table {
  width: 100%;
}

/* 表格行 hover：本页整行可点开详情，所以给手型光标 */
:deep(.el-table__row:hover > td.el-table__cell) {
  background: var(--c-brand-50) !important;
  cursor: pointer;
}

:deep(.el-table .current-row > td.el-table__cell) {
  background: var(--c-brand-100) !important;
}

@media (max-width: 768px) {
  .panel {
    padding: 14px;
  }

  .search-bar {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .search-bar .el-input,
  .search-bar .el-select {
    width: 100% !important;
  }

  .search-bar .el-button {
    width: 100%;
  }

  .pagination {
    justify-content: center;
    overflow-x: auto;
  }
}

/* ===== 发货弹窗 ===== */
.ship-head {
  font-size: var(--app-fs-lg);
  font-weight: 600;
  color: #1f2937;
}

.ship-order {
  margin-bottom: 14px;
  padding: 8px 12px;
  border-radius: 8px;
  background: #f7f9fc;
  color: #6b7280;
  font-size: var(--app-fs-xs);
  font-variant-numeric: tabular-nums;
}

.ship-tip {
  padding: 9px 12px;
  border-radius: 8px;
  background: #f6f9ff;
  border: 1px solid #dbe8ff;
  color: #3b6ea5;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}
</style>
