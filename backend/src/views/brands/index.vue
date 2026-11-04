<script lang="js" setup>
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { listAllBrands, reviewBrand } from '@/api/brand'
import { CircleCheck, CloseBold, Search, Refresh } from '@element-plus/icons-vue'
import { formatTime } from '@/utils/format'
import { resolveUserNames } from '@/utils/userNames'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'

/* ========== 状态字典 ========== */
const STATUS_LABEL = { pending: '待审核', approved: '已通过', rejected: '已驳回' }
const STATUS_TAG = { pending: 'warning', approved: 'success', rejected: 'danger' }
const statusLabel = (s) => STATUS_LABEL[s] || s || '—'
const statusTag = (s) => STATUS_TAG[s] || 'info'

/* ========== 筛选 ========== */
const activeTab = ref('all')
const keyword = ref('')
const TAB_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已驳回' }
]

/* ========== 数据 ========== */
const all = ref([])
const loading = ref(false)
const nameMap = ref(new Map())

const fetchList = async () => {
  loading.value = true
  try {
    all.value = await listAllBrands(activeTab.value)
    // 提交人只存了 id，批量解析一次名字
    nameMap.value = await resolveUserNames(all.value.map((b) => b.createdBy))
  } catch (e) {
    // 错误提示已由响应拦截器统一处理
  } finally {
    loading.value = false
  }
}

const creatorName = (row) => {
  if (!row.createdBy) return '系统'
  return nameMap.value.get(Number(row.createdBy)) || `用户#${row.createdBy}`
}

// 关键词：精确搜品牌名 / 提交人 id
const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return all.value
  return all.value.filter(
    (b) =>
      (b.name || '').toLowerCase().includes(kw) ||
      String(b.createdBy || '').includes(kw)
  )
})

watch(activeTab, () => {
  fetchList()
})

const page = ref(1)
const pageSize = ref(loadPageSize())
const paged = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return filtered.value.slice(start, start + pageSize.value)
})
const handleSizeChange = (size) => {
  pageSize.value = size
  page.value = 1
  savePageSize(size)
}
const handleCurrentChange = (p) => {
  page.value = p
}

/* ========== 审核 ========== */
const reviewing = ref(false)

const doReview = async (row, status) => {
  const isApprove = status === 'approved'
  const targetLabel = STATUS_LABEL[status]
  let apply = true
  if (isApprove) {
    try {
      await ElMessageBox.confirm(
        `通过后该品牌将出现在所有商家的品牌选择列表里，确定通过「${row.name}」吗？`,
        '通过品牌',
        { confirmButtonText: '确认通过', cancelButtonText: '取消', type: 'success' }
      )
    } catch (e) {
      apply = false
    }
  } else {
    try {
      await ElMessageBox.confirm(
        `驳回后该品牌不再出现在商家可选列表（不删数据，可重新提交），确定驳回「${row.name}」吗？`,
        '驳回品牌',
        { confirmButtonText: '确认驳回', cancelButtonText: '取消', type: 'warning' }
      )
    } catch (e) {
      apply = false
    }
  }
  if (!apply) return

  reviewing.value = true
  try {
    await reviewBrand(row.id, status)
    ElMessage.success(`已${targetLabel}`)
    // 改成功后刷新列表
    await fetchList()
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
  <div class="brands-page">
    <!-- 筛选：状态 tabs + 关键词 -->
    <div class="search-bar">
      <el-tabs v-model="activeTab" class="status-tabs">
        <el-tab-pane
          v-for="t in TAB_OPTIONS"
          :key="t.value"
          :label="t.label"
          :name="t.value"
        />
      </el-tabs>
      <el-form :inline="true" class="search-form">
        <el-form-item label="品牌名 / 提交人ID">
          <el-input
            v-model="keyword"
            placeholder="搜索"
            clearable
            style="width: 220px"
            @keyup.enter="page = 1"
          />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :icon="Search" @click="page = 1">搜索</el-button>
          <el-button :icon="Refresh" @click="keyword = ''; page = 1">重置</el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 数据表格 -->
    <div class="table-panel">
      <div class="panel-header">
        <span class="panel-title">品牌管理</span>
        <div class="total-chip">品牌数 <b>{{ filtered.length }}</b> 个</div>
      </div>
      <el-table
        v-loading="loading"
        :data="paged"
        stripe
        style="width: 100%"
        empty-text="暂无品牌"
      >
        <el-table-column prop="id" label="ID" width="70" />
        <el-table-column prop="name" label="品牌名" min-width="160" show-overflow-tooltip />
        <el-table-column label="授权图" width="120" align="center">
          <template #default="{ row }">
            <el-image
              v-if="row.authImage"
              :src="row.authImage"
              :preview-src-list="[row.authImage]"
              preview-teleported
              class="auth-thumb"
              fit="cover"
            />
            <span v-else class="muted-text">未提供</span>
          </template>
        </el-table-column>
        <el-table-column label="提交人" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">{{ creatorName(row) }}</template>
        </el-table-column>
        <el-table-column label="状态" min-width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTag(row.status)" effect="light" size="small">
              {{ statusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="提交时间" min-width="150">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="150" fixed="right" align="center">
          <template #default="{ row }">
            <template v-if="row.status === 'pending'">
              <el-button
                type="success"
                link
                :icon="CircleCheck"
                :loading="reviewing"
                @click="doReview(row, 'approved')"
              >
                通过
              </el-button>
              <el-button
                type="danger"
                link
                :icon="CloseBold"
                :loading="reviewing"
                @click="doReview(row, 'rejected')"
              >
                驳回
              </el-button>
            </template>
            <span v-else class="muted-text">—</span>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-wrap">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="filtered.length"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.brands-page {
  box-sizing: border-box;
}

.search-bar {
  background: #fff;
  border-radius: 12px;
  padding: 10px 20px 2px 20px;
  margin-bottom: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.status-tabs {
  /* 去掉 tabs 底部内边距，跟下方筛选栏紧凑贴合 */
  margin-bottom: 0;
}
.status-tabs :deep(.el-tabs__header) {
  margin-bottom: 8px;
}
.status-tabs :deep(.el-tabs__nav-wrap::after) {
  height: 1px;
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

.auth-thumb {
  width: 44px;
  height: 44px;
  border-radius: 6px;
  border: 1px solid #f0f0f0;
}

.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

.muted-text {
  color: #a8abb2;
}
</style>