<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Search, Refresh, Van, Document, Location } from '@element-plus/icons-vue'
import { getOrderList, getOrderDetail, updateOrderStatus } from '@/api/order'
import { getProductList } from '@/api/product'
import { isOwner } from '@/config/permissions'
import { fontSizeScale } from '@/utils/fontSize'
import { getMerchantId } from '@/utils/storage'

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

// 「已退款」由售后流程写入（商家同意退款 → 订单置为已退款），不是人工流转出来的状态
const statusOptions = ['待付款', '待发货', '待收货', '已完成', '已取消', '已退款']

const statusTagType = (status) => {
  const map = {
    待付款: 'warning',
    待发货: 'danger',
    待收货: 'primary',
    已完成: 'success',
    已取消: 'info',
    已退款: 'info'
  }
  return map[status] || 'info'
}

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
const CARRIER_OPTIONS = [
  '顺丰速运',
  '京东物流',
  '中通快递',
  '圆通速递',
  '韵达快递',
  '申通快递',
  '邮政EMS',
  '极兔速递',
  '德邦快递',
  '其他'
]

// 各快递公司单号的常用前缀（用于自动生成一个形似真实单号的运单号）
const CARRIER_PREFIX = {
  顺丰速运: 'SF',
  京东物流: 'JD',
  中通快递: 'ZT',
  圆通速递: 'YT',
  韵达快递: 'YD',
  申通快递: 'ST',
  邮政EMS: 'EMS',
  极兔速递: 'JT',
  德邦快递: 'DB',
}
/** 自动生成运单号：随承运商取前缀 + 一串数字（EMS 13 位、其余 12 位），
    商家确认发货时不用手填，保存前仍可修改或清空重填 */
const genTrackingNo = (carrier = '') => {
  const prefix = CARRIER_PREFIX[carrier] || 'YD'
  const len = prefix === 'EMS' ? 13 : 12
  let digits = ''
  for (let i = 0; i < len; i++) digits += Math.floor(Math.random() * 10)
  return prefix + digits
}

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
    // 抽屉正开着同一单就刷新，别让详情还停在「待发货」
    if (drawerVisible.value && currentOrder.value?.id === id) {
      const fresh = await getOrderDetail(id).catch(() => null)
      if (fresh) currentOrder.value = fresh
    }
  } catch (e) {
    // 拦截器已提示
  } finally {
    shippingId.value = null
  }
}

// 订单详情抽屉
const drawerVisible = ref(false)
const currentOrder = ref(null)
const detailLoading = ref(false)
let detailRequestId = 0
const openDetail = async (row) => {
  const requestId = ++detailRequestId
  currentOrder.value = row
  drawerVisible.value = true
  detailLoading.value = true
  try {
    const detail = await getOrderDetail(row.id)
    const order = detail?.order ?? detail
    if (requestId === detailRequestId && order && typeof order === 'object') {
      currentOrder.value = { ...row, ...order }
    }
  } catch (e) {
    // 详情接口失败时保留列表数据，拦截器已提示
  } finally {
    if (requestId === detailRequestId) detailLoading.value = false
  }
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

const formatTime = (t) => {
  if (!t) return '-'
  const date = new Date(t)
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('zh-CN')
}

const formatAmount = (order) => {
  return Number(order.totalAmount || order.price * order.quantity || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

// 把省市区和详细地址拼成一行完整收货地址
const addressText = (addr) => {
  if (!addr) return '-'
  return [addr.province, addr.city, addr.district, addr.detail]
    .filter(Boolean)
    .join(' ')
}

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
        <el-table-column label="下单时间" :min-width="colW(164)">
          <template #default="{ row }">
            {{ formatTime(row.createdAt) }}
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

    <!-- 订单详情抽屉 -->
    <el-drawer
      v-model="drawerVisible"
      title="订单详情"
      size="440px"
    >
      <div v-if="currentOrder" v-loading="detailLoading" class="detail-content">
        <div class="detail-status">
          <el-tag :type="statusTagType(currentOrder.status)" size="large">
            {{ currentOrder.status }}
          </el-tag>
        </div>
        <div class="detail-amount">
          ¥{{ formatAmount(currentOrder) }}
        </div>
        <el-divider />
        <div class="detail-section-title">商品信息</div>
        <!-- 商品图：随订单快照，商品改图/删除后这里仍是下单时的样子 -->
        <div v-if="currentOrder.image" class="detail-goods">
          <el-image
            :src="currentOrder.image"
            :preview-src-list="[currentOrder.image]"
            fit="cover"
            class="detail-goods__img"
            preview-teleported
          />
          <div class="detail-goods__main">
            <div class="detail-goods__name">
              {{ currentOrder.productName || currentOrder.name || '商品信息暂不可用' }}
            </div>
            <div class="detail-goods__meta">
              <span v-if="currentOrder.specName || currentOrder.spec">
                {{ currentOrder.specName || currentOrder.spec }}
              </span>
              <span>¥{{ Number(currentOrder.price || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }} × {{ currentOrder.quantity ?? 1 }}</span>
            </div>
          </div>
        </div>
        <div class="detail-row">
          <span class="detail-label">商品名称</span>
          <span class="detail-value">{{ currentOrder.productName || currentOrder.name || '商品信息暂不可用' }}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">商品编号</span>
          <span class="detail-value">{{ currentOrder.productNo || currentOrder.productId || '-' }}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">订单号</span>
          <span class="detail-value">{{ currentOrder.orderNo || `#${currentOrder.id}` }}</span>
        </div>
        <div v-if="currentOrder.specName || currentOrder.spec" class="detail-row">
          <span class="detail-label">商品品种</span>
          <span class="detail-value">{{ currentOrder.specName || currentOrder.spec }}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">单价</span>
          <span class="detail-value">¥{{ Number(currentOrder.price || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">购买数量</span>
          <span class="detail-value">{{ currentOrder.quantity ?? '-' }}</span>
        </div>
        <el-divider />
        <div class="detail-section-title">订单信息</div>
        <div class="detail-row">
          <span class="detail-label">买家ID</span>
          <span class="detail-value">{{ currentOrder.userId ?? '-' }}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">下单时间</span>
          <span class="detail-value">{{ formatTime(currentOrder.createdAt) }}</span>
        </div>
        <div v-if="currentOrder.updatedAt" class="detail-row">
          <span class="detail-label">更新时间</span>
          <span class="detail-value">{{ formatTime(currentOrder.updatedAt) }}</span>
        </div>
        <div v-if="currentOrder.paymentMethod" class="detail-row">
          <span class="detail-label">支付方式</span>
          <span class="detail-value">{{ currentOrder.paymentMethod }}</span>
        </div>
        <div v-if="currentOrder.paymentNo" class="detail-row">
          <span class="detail-label">支付单号</span>
          <span class="detail-value">{{ currentOrder.paymentNo }}</span>
        </div>
        <div v-if="currentOrder.remark" class="detail-row">
          <span class="detail-label">订单备注</span>
          <span class="detail-value">{{ currentOrder.remark }}</span>
        </div>

        <!-- 物流：发过货才有，没填就明说没填，不编轨迹 -->
        <template v-if="currentOrder.carrier || currentOrder.trackingNo || currentOrder.shippedAt">
          <div class="detail-row">
            <span class="detail-label">快递公司</span>
            <span class="detail-value">{{ currentOrder.carrier || '未填' }}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">运单号</span>
            <span class="detail-value">{{ currentOrder.trackingNo || '未填' }}</span>
          </div>
          <div v-if="currentOrder.shippedAt" class="detail-row">
            <span class="detail-label">发货时间</span>
            <span class="detail-value">{{ formatTime(currentOrder.shippedAt) }}</span>
          </div>
          <div v-if="currentOrder.receivedAt" class="detail-row">
            <span class="detail-label">确认收货</span>
            <span class="detail-value">{{ formatTime(currentOrder.receivedAt) }}</span>
          </div>
        </template>

        <!-- 买家收货地址 -->
        <div class="detail-address">
          <div class="address-title">
            <el-icon><Location /></el-icon>
            收货地址
          </div>
          <template v-if="currentOrder.address">
            <div class="address-person">
              <span class="address-name">{{ currentOrder.address.name }}</span>
              <span class="address-phone">{{ currentOrder.address.phone }}</span>
            </div>
            <div class="address-line">{{ addressText(currentOrder.address) }}</div>
          </template>
          <div v-else class="address-empty">该订单未填写收货地址</div>
        </div>

        <el-divider />
        <div v-if="currentOrder.status === '待发货'" class="detail-action">
          <el-button
            type="primary"
            :icon="Van"
            :loading="shippingId === currentOrder.id"
            @click="handleShip(currentOrder); drawerVisible = false"
          >
            确认发货
          </el-button>
        </div>
      </div>
    </el-drawer>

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

/* ---------- 订单详情 ---------- */
.detail-content {
  padding: 0;
}

.detail-status {
  text-align: center;
  margin-bottom: 10px;
}

.detail-amount {
  text-align: center;
  font-size: calc(32px * var(--fs-scale));
  font-weight: 700;
  color: var(--c-danger);
  letter-spacing: -0.5px;
  font-variant-numeric: tabular-nums;
  margin-bottom: 16px;
}

.detail-row {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 11px 0;
  border-bottom: 1px solid var(--line-soft);
}

/* 商品图 + 名称/规格/单价的一体化货品卡 */
.detail-goods {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  margin-bottom: 4px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg-soft);
}

.detail-goods__img {
  width: calc(56px * var(--fs-scale));
  height: calc(56px * var(--fs-scale));
  border-radius: 8px;
  border: 1px solid var(--line);
  flex-shrink: 0;
  cursor: zoom-in;
}

.detail-goods__main {
  min-width: 0;
}

.detail-goods__name {
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-goods__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 4px;
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--t-3);
}

.detail-label {
  color: var(--t-3);
  font-size: calc(14px * var(--fs-scale));
  flex-shrink: 0;
}

.detail-value {
  color: var(--t-1);
  font-size: calc(14px * var(--fs-scale));
  font-weight: 500;
  text-align: right;
  word-break: break-all;
}

/* 买家收货地址 */
.detail-address {
  margin-top: 14px;
  padding: 13px 15px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--bg-soft);
}

.address-title {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 8px;
  font-size: calc(13px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.address-title .el-icon {
  font-size: calc(15px * var(--fs-scale));
  color: var(--c-brand);
}

.address-person {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 4px;
}

.address-name {
  font-size: calc(14px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.address-phone {
  font-size: calc(13px * var(--fs-scale));
  color: var(--t-2);
  font-variant-numeric: tabular-nums;
}

.address-line {
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.6;
  color: var(--t-2);
  word-break: break-all;
}

.address-empty {
  font-size: calc(13px * var(--fs-scale));
  color: var(--t-3);
}

.detail-action {
  text-align: center;
  margin-top: 20px;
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
