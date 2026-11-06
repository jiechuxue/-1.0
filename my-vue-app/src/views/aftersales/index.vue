<script setup>
/**
 * 售后管理（商家端）
 * ---------------------------------------------------------------------------
 * 买家在用户端「申请售后」时，除了给商家发一条站内消息，还会落一条结构化售后单
 * （见后端 OrdersService.applyAfterSale → AfterSalesService.createFromOrder）。
 * 本页只负责「找单」：列表 / 筛选 / 状态提示，处理动作全部收在详情页。
 *
 * 详情为什么是页面而不是弹窗：
 *   售后判断要同时看「买家诉求 + 商品 + 订单 + 物流 + 凭证图」，
 *   580px 的弹窗里这些只能挤成一列往下堆，凭证图一多就得滚很久；
 *   而商家处理时最常做的动作是「回头核对订单」，弹窗一关上下文就丢了。
 *   改成 /merchant/aftersales/:id 页面后可以主栏 + 侧栏铺开，也能直接开订单页对照。
 */
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import {
  Search,
  Refresh,
  Document,
  Service,
  Goods
} from '@element-plus/icons-vue'
import { getAfterSaleList } from '@/api/afterSale'
import { toDisplayUrl } from '@/utils/image'
import { fontSizeScale } from '@/utils/fontSize'
import {
  AS_TYPE_OPTIONS,
  AS_STATUS_OPTIONS,
  typeLabel,
  typeTagType,
  statusLabel,
  statusTagType,
  formatTime,
  amountText,
  elapsedText,
  urgencyLevel,
  isExchange
} from '@/config/afterSale'

const router = useRouter()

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

/** 详情：跳独立页面，列表只负责导航 */
const openDetail = (row) => {
  if (!row?.id) return
  router.push(`/merchant/aftersales/${row.id}`)
}

// ---------- 列表上的状态提示 ----------
/** 待处理且拖过 24 小时的单：给时间列加提醒色，翻页时不容易漏掉 */
const isOverdue = (row) =>
  row.status === 'pending' && urgencyLevel(row.createdAt) !== 'normal'

/** 待处理单的等待时长，挂在时间后面 */
const waitedOf = (row) =>
  row.status === 'pending' ? elapsedText(row.createdAt) : ''

/** 还有可执行动作的单：按钮文案从「详情」变成「去处理」，点进去就能直接操作 */
const isActionable = (row) => ['pending', 'processing'].includes(row.status)

// 是否处在筛选态：让「共 N 条」之外还能看出筛选确实生效了
const filtered = computed(() => !!(query.keyword || query.type || query.status))

onMounted(fetchList)
</script>

<template>
  <div class="aftersales-page">
    <!-- 页面头部 -->
    <div class="page-head">
      <div class="page-head__main">
        <div class="page-head__title">售后管理</div>
        <div class="page-head__desc">
          处理买家发起的退款、退货与换货申请；点击任意一行进入详情页处理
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
            v-for="t in AS_TYPE_OPTIONS"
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
            v-for="s in AS_STATUS_OPTIONS"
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

        <!-- 商品列带缩略图：售后争议常常靠「哪件货」判断，纯文字容易看串行 -->
        <el-table-column label="售后商品" :min-width="colW(230)">
          <template #default="{ row }">
            <div class="goods-cell">
              <el-image
                v-if="row.productImage"
                :src="toDisplayUrl(row.productImage)"
                fit="cover"
                class="goods-thumb"
              />
              <span v-else class="goods-thumb goods-thumb--empty">
                <el-icon><Goods /></el-icon>
              </span>
              <div class="goods-cell__main">
                <span class="goods-name" :title="row.productName">{{ row.productName || '-' }}</span>
                <span v-if="row.specName || row.spec" class="order-spec">
                  {{ row.specName || row.spec }}
                </span>
                <span v-else class="spec-empty">单一品种</span>
              </div>
            </div>
          </template>
        </el-table-column>

        <el-table-column prop="orderNo" label="订单号" :min-width="colW(176)" show-overflow-tooltip />
        <el-table-column prop="buyerName" label="买家" :min-width="colW(110)" show-overflow-tooltip />
        <el-table-column label="类型" :min-width="colW(100)" align="center">
          <template #default="{ row }">
            <el-tag :type="typeTagType(row.type)" effect="plain">{{ typeLabel(row.type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="退款金额" :min-width="colW(112)" align="right">
          <template #default="{ row }">
            <span :class="isExchange(row.type) ? 'amount-muted' : 'price'">{{ amountText(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" :min-width="colW(96)" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTagType(row.status)">{{ statusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="申请时间" :min-width="colW(180)">
          <template #default="{ row }">
            <span class="time-cell" :class="{ 'is-overdue': isOverdue(row) }">
              {{ formatTime(row.createdAt) }}
              <em v-if="waitedOf(row)" class="wait-tag" :title="`买家已等待 ${waitedOf(row)}`">
                等 {{ waitedOf(row) }}
              </em>
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" :width="colW(104)" align="center" :fixed="pinAction ? 'right' : false">
          <template #default="{ row }">
            <!-- 待处理 / 处理中两态给出「去处理」的动作语，其余状态没有可做的动作，只留「详情」 -->
            <el-button
              link
              type="primary"
              size="small"
              :icon="isActionable(row) ? Service : Document"
              @click.stop="openDetail(row)"
            >
              {{ isActionable(row) ? '去处理' : '详情' }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination">
        <span v-if="filtered && total" class="filter-hint">已按当前条件筛选</span>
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

/* ---------- 表格单元格 ---------- */
.price {
  color: var(--c-danger);
  font-weight: 600;
}

.amount-muted {
  color: var(--t-3);
}

.goods-cell {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.goods-thumb {
  width: calc(36px * var(--fs-scale));
  height: calc(36px * var(--fs-scale));
  border-radius: 8px;
  border: 1px solid var(--line);
  flex-shrink: 0;
  background: var(--bg-soft);
}

.goods-thumb--empty {
  display: grid;
  place-items: center;
  color: var(--t-4);
  font-size: calc(15px * var(--fs-scale));
}

.goods-cell__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.goods-name {
  color: var(--t-1);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 「品种」：有品种显示品种名，无品种显示占位 */
.order-spec {
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
}

.spec-empty {
  color: var(--t-4);
  font-size: calc(12px * var(--fs-scale));
}

.time-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-variant-numeric: tabular-nums;
}

/* 超 24 小时未处理的待办：时间列转提醒色，翻页时不容易漏 */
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

/* ---------- 分页 ---------- */
.pagination {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 16px;
}

.filter-hint {
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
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
    flex-direction: column;
    align-items: center;
    overflow-x: auto;
  }
}
</style>
