<script setup>
/**
 * 店员管理（仅店主）
 * ---------------------------------------------------------------------------
 * 员工在商家端注册时填入本店「商家码」即成为本店店员，看的是与店主同一份数据。
 * 这一页给店主两件事：看清本店有哪些人、决定每个人能用哪些模块。
 *
 * ⚠ 权限只做**界面级**控制（侧边菜单可见 + 路由拦截），后端接口层不校验 ——
 *   这是当前约定的口径；真要收口到接口层，得在 products / orders /
 *   after-sales / messages 四个 service 里各加一道判定。
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Search,
  CopyDocument,
  Ticket,
  Setting,
  Edit,
  View,
  CircleClose,
  CircleCheck
} from '@element-plus/icons-vue'
import staffApi from '@/api/staff'
import {
  STAFF_PERMISSIONS,
  ALL_PERMISSION_KEYS,
  isOwner,
  permissionLabel
} from '@/config/permissions'

const router = useRouter()

const loading = ref(false)
const list = ref([])
const merchantCode = ref('')
const saving = ref(false)

const permVisible = ref(false)
const permRow = ref(null)
const permDraft = ref([])

const detailVisible = ref(false)
const detailRow = ref(null)
// 详情弹窗里的经营明细（最近上架商品 / 处理订单 / 处理售后）
const detailLoading = ref(false)
const detailWork = ref({ products: [], orders: [], aftersales: [] })

const keyword = ref('')

const editVisible = ref(false)
const editRow = ref(null)
const editForm = ref({ nickname: '', phone: '' })
const savingProfile = ref(false)
const togglingActive = ref(false)

// 搜索过滤（前端过滤即可，清单量小）：按昵称 / 用户名 / 手机号
const filteredList = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return list.value
  return list.value.filter(
    (row) =>
      (row.nickname || '').toLowerCase().includes(kw) ||
      (row.username || '').toLowerCase().includes(kw) ||
      (row.phone || '').toLowerCase().includes(kw)
  )
})

const load = async () => {
  loading.value = true
  try {
    const res = await staffApi.list()
    list.value = res?.list || []
    merchantCode.value = res?.merchantCode || ''
  } catch {
    // 错误已由响应拦截器统一提示（员工账号进来是 1003「仅店主可以管理店员」）
  } finally {
    loading.value = false
  }
}

const openEdit = (row) => {
  editRow.value = row
  editForm.value = {
    nickname: row.nickname || '',
    phone: row.phone || ''
  }
  editVisible.value = true
}

const saveProfile = async () => {
  if (!editRow.value) return
  if (!editForm.value.nickname.trim()) {
    ElMessage.warning('请输入昵称')
    return
  }
  savingProfile.value = true
  try {
    const res = await staffApi.updateProfile(editRow.value.id, {
      nickname: editForm.value.nickname.trim(),
      phone: editForm.value.phone.trim()
    })
    const row = list.value.find((r) => r.id === editRow.value.id)
    if (row) {
      row.nickname = res?.nickname ?? row.nickname
      row.phone = res?.phone ?? row.phone
    }
    ElMessage.success(res?.message || '资料已更新')
    editVisible.value = false
  } catch {
    // 拦截器已提示
  } finally {
    savingProfile.value = false
  }
}

const toggleActive = async (row) => {
  if (togglingActive.value) return
  const disable = !!row.isActive
  try {
    await ElMessageBox.confirm(
      disable
        ? `确定停用店员「${row.nickname || row.username}」吗？停用后他将无法登录，但名下商品与历史数据会保留。`
        : `确定启用店员「${row.nickname || row.username}」吗？启用后他可恢复正常登录。`,
      '提示',
      { type: 'warning' }
    )
  } catch {
    return
  }
  togglingActive.value = true
  try {
    const res = await staffApi.setActive(row.id, !disable)
    const target = list.value.find((r) => r.id === row.id)
    if (target) target.isActive = res?.isActive ?? !disable
    ElMessage.success(res?.message || (disable ? '已停用' : '已启用'))
    // 停用后仍在列表内（保留数据），状态列会自然刷新
  } catch {
    // 拦截器已提示
  } finally {
    togglingActive.value = false
  }
}

const copy = async () => {
  if (!merchantCode.value) return
  try {
    await navigator.clipboard.writeText(merchantCode.value)
    ElMessage.success('店员码已复制')
  } catch {
    ElMessage.warning('复制失败，请手动选中复制')
  }
}

/**
 * 权限摘要标签：
 *  - null（还没分配过）→ 全部功能（新店员的默认口径，与历史上「能管店」一致）
 *  - []               → 仅工作台
 *  - 数组             → 逐项列出
 */
const permTags = (row) => {
  const p = row?.permissions
  if (!Array.isArray(p)) return [{ label: '全部功能', type: 'primary' }]
  if (!p.length) return [{ label: '仅工作台', type: 'danger' }]
  return p.map((k) => ({ label: permissionLabel(k), type: 'info' }))
}

const isAllOn = computed(() => permDraft.value.length === ALL_PERMISSION_KEYS.length)

const openDetail = async (row) => {
  detailRow.value = row
  detailVisible.value = true
  detailWork.value = { products: [], orders: [], aftersales: [] }
  detailLoading.value = true
  try {
    const res = await staffApi.work(row.id)
    detailWork.value = {
      products: res?.products || [],
      orders: res?.orders || [],
      aftersales: res?.aftersales || []
    }
  } catch {
    // 拦截器已提示
  } finally {
    detailLoading.value = false
  }
}

const openPerm = (row) => {
  permRow.value = row
  // 未分配（null）时勾选框按「全选」呈现，店主看到的就是该店员当前真正能用的范围
  permDraft.value = Array.isArray(row?.permissions)
    ? [...row.permissions]
    : [...ALL_PERMISSION_KEYS]
  permVisible.value = true
}

const toggleAll = () => {
  permDraft.value = isAllOn.value ? [] : [...ALL_PERMISSION_KEYS]
}

const savePerm = async () => {
  if (!permRow.value) return
  saving.value = true
  try {
    const res = await staffApi.updatePermissions(permRow.value.id, [...permDraft.value])
    const row = list.value.find((r) => r.id === permRow.value.id)
    // 用后端回的结果覆盖，避免「前端以为存了、库里没落」的对不上
    if (row) row.permissions = res?.permissions ?? [...permDraft.value]
    ElMessage.success(
      res?.message || (permDraft.value.length ? '权限已保存' : '已收回全部权限')
    )
    permVisible.value = false
  } catch {
    // 拦截器已提示
  } finally {
    saving.value = false
  }
}

const rowClassName = ({ row }) => (row.isActive ? '' : 'is-disabled')

// 头像配色：按 id 取色，让每个店员颜色稳定一致
const AVATAR_COLORS = ['#409eff', '#13c2c2', '#67c23a', '#e6a23c', '#f56c6c', '#6126ff', '#f56a9a']
const avatarStyle = (row) => ({
  background: AVATAR_COLORS[Math.abs(row.id || 0) % AVATAR_COLORS.length]
})
const avatarChar = (row) => (row.nickname || row.username || '?').trim().slice(0, 1).toUpperCase()

// 经营范围标签：商品状态 / 售后类型 / 售后状态
const PRODUCT_STATUS_LABEL = { on: '上架', off: '下架' }
const AFTERSALE_TYPE_LABEL = { refund: '仅退款', return: '退货退款', exchange: '换货' }
const AFTERSALE_STATUS_LABEL = {
  pending: '待处理',
  processing: '处理中',
  completed: '已完成',
  rejected: '已拒绝',
  closed: '已关闭'
}
const aftersaleTone = (status) =>
  ({ pending: 'warning', processing: 'primary', completed: 'success', rejected: 'danger', closed: 'info' })[status] || 'info'

// 金额展示（后端 decimal 已转 number，这里只兜底空值）
const formatMoney = (value) => `¥${(Number(value) || 0).toFixed(2)}`

// 时间格式化，如 "2026-09-22 14:35"（按浏览器本地时区）
const formatTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

onMounted(load)
</script>

<template>
  <div class="staff-page">
    <header class="page-head">
      <div class="page-head__main">
        <div class="page-head__title">
          店员管理
          <span class="product-count">{{ list.length }} 位店员</span>
        </div>
        <div class="page-head__desc">
          管理本店店员：逐人配置功能权限、停用启用；员工用本店店员码注册即自动加入，
          看到的是与店主同一份数据。
        </div>
      </div>
      <div class="page-head__actions">
        <span v-if="merchantCode" class="code-chip" title="员工在商家端注册时填入此码即加入本店">
          <span class="code-chip__label">店员码</span>
          <b class="code-chip__value">{{ merchantCode }}</b>
          <el-button text :icon="CopyDocument" size="small" @click="copy">复制</el-button>
        </span>
        <el-button
          v-else
          type="primary"
          size="small"
          :icon="Ticket"
          @click="router.push('/merchant/shop-code')"
        >
          去生成店员码
        </el-button>
      </div>
    </header>

    <!-- 仅店主的兜底提示：路由守卫已拦过一道，这里再挡一次（万一本地身份信息缺失） -->
    <section v-if="!isOwner" class="deny-card">
      你没有店员管理权限。店员账号只能看自己的头像旁显示的功能，如需调整权限请联系店主。
    </section>

    <div v-else class="panel" v-loading="loading">
      <div class="search-bar">
        <el-input
          v-model="keyword"
          placeholder="按昵称 / 用户名 / 手机号搜索"
          :prefix-icon="Search"
          clearable
          style="width: 260px"
        />
        <span class="search-summary">共 {{ filteredList.length }} / {{ list.length }} 人</span>
      </div>

      <el-table
        :data="filteredList"
        class="data-table"
        empty-text=" "
        :row-class-name="rowClassName"
      >
        <el-table-column type="index" label="#" width="52" align="center" />
        <el-table-column label="店员" min-width="180">
            <template #default="{ row }">
              <div class="staff-cell">
                <span class="staff-avatar" :style="avatarStyle(row)">{{ avatarChar(row) }}</span>
                <span class="staff-meta">
                  <span class="staff-name">{{ row.nickname || '未填写名称' }}</span>
                  <span class="staff-account">@{{ row.username }}</span>
                </span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="业务量" min-width="190">
            <template #default="{ row }">
              <div class="biz-stats">
                <div class="biz-item" title="上架商品">
                  <span class="biz-num c-blue">{{ row.productCount ?? 0 }}</span>
                  <span class="biz-label">商品</span>
                </div>
                <div class="biz-item" title="处理订单">
                  <span class="biz-num c-green">{{ row.orderCount ?? 0 }}</span>
                  <span class="biz-label">订单</span>
                </div>
                <div class="biz-item" title="售后处理">
                  <span class="biz-num c-orange">{{ row.aftersaleCount ?? 0 }}</span>
                  <span class="biz-label">售后</span>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="功能权限" min-width="200">
            <template #default="{ row }">
              <div class="tag-row">
                <el-tag
                  v-for="t in permTags(row)"
                  :key="t.label"
                  :type="t.type"
                  size="small"
                  effect="light"
                  round
                >
                  {{ t.label }}
                </el-tag>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="90" align="center">
            <template #default="{ row }">
              <span class="status-pill" :class="row.isActive ? 'is-on' : 'is-off'">
                <span class="status-dot"></span>
                {{ row.isActive ? '正常' : '停用' }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="最近登录" min-width="150" align="center">
            <template #default="{ row }">
              <span class="time-cell">{{ formatTime(row.lastLoginAt) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="200" align="center">
            <template #default="{ row }">
              <div class="op-row">
                <el-tooltip content="详情" placement="top">
                  <el-button size="small" :icon="View" circle @click="openDetail(row)" />
                </el-tooltip>
                <el-tooltip content="权限" placement="top">
                  <el-button size="small" :icon="Setting" circle @click="openPerm(row)" />
                </el-tooltip>
                <el-tooltip content="编辑" placement="top">
                  <el-button size="small" :icon="Edit" circle @click="openEdit(row)" />
                </el-tooltip>
                <el-tooltip :content="row.isActive ? '停用' : '启用'" placement="top">
                  <el-button
                    :type="row.isActive ? 'danger' : 'success'"
                    size="small"
                    circle
                    :icon="row.isActive ? CircleClose : CircleCheck"
                    @click="toggleActive(row)"
                  />
                </el-tooltip>
              </div>
            </template>
          </el-table-column>

          <!-- 空态：带「怎么招人」的说明，而不是干巴巴一句「暂无数据」 -->
          <template #empty>
            <div class="empty-box">
              <p class="empty-title">还没有店员加入</p>
              <p class="empty-desc">
                把页面顶部的店员码发给员工，他们在商家端注册时填入，就会出现在这一页。
              </p>
            </div>
          </template>
        </el-table>
      </div>

    <el-dialog
      v-model="permVisible"
      :title="`配置权限 · ${permRow?.nickname || permRow?.username || ''}`"
      width="520px"
    >
      <p class="dialog-tip">
        勾选该店员可以使用的功能；取消勾选后，他登录商家端就看不到对应菜单，
        直接访问该页面也会被退回工作台。<strong>工作台</strong>所有人都能进，不参与授权。
      </p>

      <div class="dialog-tools">
        <span class="tools-text">已选 {{ permDraft.length }} / {{ STAFF_PERMISSIONS.length }} 项</span>
        <el-button link type="primary" @click="toggleAll">
          {{ isAllOn ? '全部取消' : '全选' }}
        </el-button>
      </div>

      <el-checkbox-group v-model="permDraft" class="perm-list">
        <div
          v-for="p in STAFF_PERMISSIONS"
          :key="p.key"
          class="perm-item"
          :class="{ 'is-on': permDraft.includes(p.key) }"
        >
          <el-checkbox :value="p.key">
            <span class="perm-name">{{ p.label }}</span>
          </el-checkbox>
          <p class="perm-desc">{{ p.desc }}</p>
        </div>
      </el-checkbox-group>

      <template #footer>
        <el-button @click="permVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="savePerm">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="editVisible"
      :title="`编辑店员 · ${editRow?.nickname || editRow?.username || ''}`"
      width="440px"
    >
      <el-form label-position="top">
        <el-form-item label="昵称">
          <el-input v-model="editForm.nickname" placeholder="请输入昵称" maxlength="20" />
        </el-form-item>
        <el-form-item label="手机号">
          <el-input v-model="editForm.phone" placeholder="请输入手机号（可不填）" maxlength="11" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingProfile" @click="saveProfile">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="detailVisible"
      :title="`店员详情 · ${detailRow?.nickname || detailRow?.username || ''}`"
      width="640px"
    >
      <div v-if="detailRow" class="detail-body" v-loading="detailLoading">
        <!-- 身份卡片 -->
        <div class="detail-hero">
          <span class="staff-avatar detail-hero__avatar" :style="avatarStyle(detailRow)">
            {{ avatarChar(detailRow) }}
          </span>
          <div class="detail-hero__info">
            <div class="detail-hero__names">
              <span class="detail-hero__name">{{ detailRow.nickname || '未填写名称' }}</span>
              <span class="detail-hero__account">@{{ detailRow.username }}</span>
            </div>
            <span class="detail-hero__id">用户 #{{ detailRow.id }}</span>
          </div>
          <span class="status-pill" :class="detailRow.isActive ? 'is-on' : 'is-off'">
            <span class="status-dot"></span>
            {{ detailRow.isActive ? '正常' : '停用' }}
          </span>
        </div>

        <!-- 业务量统计 -->
        <div class="detail-stats">
          <div class="detail-stat">
            <span class="detail-stat__num c-blue">{{ detailRow.productCount ?? 0 }}</span>
            <span class="detail-stat__label">上架商品</span>
          </div>
          <div class="detail-stat">
            <span class="detail-stat__num c-green">{{ detailRow.orderCount ?? 0 }}</span>
            <span class="detail-stat__label">处理订单</span>
          </div>
          <div class="detail-stat">
            <span class="detail-stat__num c-orange">{{ detailRow.aftersaleCount ?? 0 }}</span>
            <span class="detail-stat__label">售后处理</span>
          </div>
        </div>

        <!-- 上架商品 -->
        <div class="detail-block">
          <div class="detail-block__title">
            上架商品
            <span class="work-count">{{ detailRow.productCount ?? 0 }} 件</span>
            <span class="work-hint">最近 6 件</span>
          </div>
          <div v-if="detailWork.products.length" class="work-list">
            <div v-for="p in detailWork.products" :key="p.id" class="work-row">
              <img v-if="p.image" class="work-thumb" :src="p.image" alt="" />
              <span v-else class="work-thumb work-thumb--empty">无图</span>
              <div class="work-main">
                <span class="work-title">{{ p.name }}</span>
                <span class="work-sub">{{ formatMoney(p.price) }} · 库存 {{ p.stock ?? 0 }}</span>
              </div>
              <el-tag
                :type="p.status === 'on' ? 'success' : 'info'"
                size="small"
                effect="light"
              >
                {{ PRODUCT_STATUS_LABEL[p.status] || p.status }}
              </el-tag>
              <span class="work-time">{{ formatTime(p.createdAt) }}</span>
            </div>
          </div>
          <div v-else class="work-empty">该店员还没有上架商品</div>
        </div>

        <!-- 处理订单 -->
        <div class="detail-block">
          <div class="detail-block__title">
            处理订单
            <span class="work-count">{{ detailRow.orderCount ?? 0 }} 单</span>
            <span class="work-hint">最近 6 单</span>
          </div>
          <div v-if="detailWork.orders.length" class="work-list">
            <div v-for="o in detailWork.orders" :key="o.id" class="work-row">
              <div class="work-main">
                <span class="work-title">{{ o.productName }}</span>
                <span class="work-sub">{{ o.orderNo }}</span>
              </div>
              <span class="work-money">{{ formatMoney(o.totalAmount) }}</span>
              <el-tag size="small" effect="light">{{ o.status }}</el-tag>
              <span class="work-time">{{ formatTime(o.updatedAt || o.createdAt) }}</span>
            </div>
          </div>
          <div v-else class="work-empty">该店员还没有处理过订单</div>
        </div>

        <!-- 售后处理 -->
        <div class="detail-block">
          <div class="detail-block__title">
            售后处理
            <span class="work-count">{{ detailRow.aftersaleCount ?? 0 }} 条</span>
            <span class="work-hint">最近 6 条</span>
          </div>
          <div v-if="detailWork.aftersales.length" class="work-list">
            <div v-for="a in detailWork.aftersales" :key="a.id" class="work-row">
              <div class="work-main">
                <span class="work-title">{{ a.productName }}</span>
                <span class="work-sub">{{ a.afterSaleNo }} · {{ a.reason }}</span>
              </div>
              <el-tag size="small" effect="plain">
                {{ AFTERSALE_TYPE_LABEL[a.type] || a.type }}
              </el-tag>
              <el-tag :type="aftersaleTone(a.status)" size="small" effect="light">
                {{ AFTERSALE_STATUS_LABEL[a.status] || a.status }}
              </el-tag>
              <span class="work-time">{{ formatTime(a.processedAt || a.createdAt) }}</span>
            </div>
          </div>
          <div v-else class="work-empty">该店员还没有处理过售后</div>
        </div>

        <!-- 账号信息 -->
        <div class="detail-block">
          <div class="detail-block__title">账号信息</div>
          <div class="info-grid">
            <div class="info-item">
              <span class="info-item__label">手机号</span>
              <span class="info-item__value">{{ detailRow.phone || '—' }}</span>
            </div>
            <div class="info-item">
              <span class="info-item__label">加入时间</span>
              <span class="info-item__value">{{ formatTime(detailRow.createdAt) }}</span>
            </div>
            <div class="info-item">
              <span class="info-item__label">最近登录</span>
              <span class="info-item__value">{{ formatTime(detailRow.lastLoginAt) }}</span>
            </div>
          </div>
        </div>

        <!-- 功能权限 -->
        <div class="detail-block">
          <div class="detail-block__title">功能权限</div>
          <div class="tag-row">
            <el-tag
              v-for="t in permTags(detailRow)"
              :key="t.label"
              :type="t.type"
              size="small"
              effect="light"
              round
            >
              {{ t.label }}
            </el-tag>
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
.staff-page {
  width: 100%;
}

/* ---------- 详情弹窗 ---------- */
/* 身份卡片 */
.detail-hero {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  margin-bottom: 16px;
  border-radius: 14px;
  background: linear-gradient(135deg, var(--c-brand-50), #fff 72%);
  border: 1px solid var(--c-brand-100);
}

.detail-hero__avatar {
  width: 48px;
  height: 48px;
  flex-shrink: 0;
  font-size: calc(17px * var(--fs-scale));
}

.detail-hero__info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.detail-hero__names {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.detail-hero__name {
  font-size: calc(17px * var(--fs-scale));
  font-weight: 700;
  color: var(--t-1);
}

.detail-hero__account {
  color: var(--t-3);
  font-size: calc(13px * var(--fs-scale));
}

.detail-hero__id {
  color: var(--t-4);
  font-size: calc(12px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
}

.detail-hero .status-pill {
  margin-left: auto;
  flex-shrink: 0;
}

/* 业务量统计卡片 */
.detail-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 18px;
}

.detail-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 14px 8px;
  border-radius: 12px;
  background: var(--bg-soft);
  border: 1px solid var(--line-soft);
}

.detail-stat__num {
  font-weight: 700;
  font-size: calc(20px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.detail-stat__num.c-blue {
  color: var(--c-brand);
}

.detail-stat__num.c-green {
  color: var(--c-success);
}

.detail-stat__num.c-orange {
  color: var(--c-warning);
}

.detail-stat__label {
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
}

/* 信息分组 */
.detail-block {
  margin-bottom: 18px;
}

.detail-block:last-child {
  margin-bottom: 0;
}

/* 详情弹窗内容：明细多了以后限高滚动，弹窗本身不越屏 */
.detail-body {
  max-height: 68vh;
  overflow-y: auto;
  padding-right: 4px;
}

/* 经营明细列表 */
.work-count {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--c-brand-50);
  color: var(--c-brand);
  font-size: calc(11px * var(--fs-scale));
  font-weight: 600;
}

.work-hint {
  margin-left: auto;
  color: var(--t-4);
  font-weight: 400;
  font-size: calc(11.5px * var(--fs-scale));
}

.work-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.work-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--bg-soft);
  border: 1px solid var(--line-soft);
}

.work-thumb {
  width: 38px;
  height: 38px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
}

.work-thumb--empty {
  display: grid;
  place-items: center;
  color: var(--t-4);
  font-size: calc(10px * var(--fs-scale));
  background: var(--surface);
  border: 1px dashed var(--line);
}

.work-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.work-title {
  color: var(--t-1);
  font-size: calc(13px * var(--fs-scale));
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.work-sub {
  color: var(--t-3);
  font-size: calc(11.5px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.work-money {
  color: var(--c-danger);
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 600;
  white-space: nowrap;
}

.work-time {
  color: var(--t-4);
  font-size: calc(11.5px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex-shrink: 0;
}

.work-empty {
  padding: 14px;
  border-radius: 10px;
  background: var(--bg-soft);
  border: 1px dashed var(--line);
  color: var(--t-4);
  font-size: calc(12.5px * var(--fs-scale));
  text-align: center;
}

.detail-block__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-3);
  margin-bottom: 10px;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.info-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--bg-soft);
  border: 1px solid var(--line-soft);
  min-width: 0;
}

.info-item__label {
  color: var(--t-4);
  font-size: calc(11.5px * var(--fs-scale));
}

.info-item__value {
  color: var(--t-1);
  font-size: calc(13.5px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---------- 页面头部（与商品管理页同构） ---------- */
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.page-head__main {
  min-width: 0;
}

.page-head__title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: calc(21px * var(--fs-scale));
  font-weight: 700;
  color: var(--t-1);
}

.product-count {
  display: inline-flex;
  align-items: center;
  height: 21px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--c-brand-100);
  color: var(--c-brand);
  font-size: calc(12px * var(--fs-scale));
  font-weight: 600;
}

.page-head__desc {
  margin-top: 6px;
  color: var(--t-3);
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.7;
}

.page-head__actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

/* 商家码胶囊：收进右上角动作区，与商品页的库存统计胶囊同一种语言 */
.code-chip {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  height: 34px;
  padding: 0 12px 0 14px;
  border-radius: var(--r-sm);
  background: var(--c-brand-50);
  border: 1px solid var(--c-brand-100);
}

.code-chip__label {
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
}

.code-chip__value {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: calc(14px * var(--fs-scale));
  font-weight: 700;
  letter-spacing: 2px;
  color: var(--c-brand);
}

.deny-card {
  padding: 18px 20px;
  color: #8a6d3b;
  background: #fff8e6;
  border: 1px solid #ffe2a8;
  border-radius: var(--r-md);
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.8;
}

/* ---------- 面板（与商品管理页一致的白底面板） ---------- */
.panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  padding: 20px;
  box-shadow: var(--sh-sm);
}

/* 搜索栏 */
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

.search-summary {
  margin-left: auto;
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
}

/* 表格：沿用商品页的列宽自适应，不出现横向滚动条 */
.data-table {
  width: 100%;
}

:deep(.data-table .el-table__body),
:deep(.data-table .el-table__header) {
  table-layout: auto;
}

:deep(.data-table .el-table__cell:not(.el-table-column--selection)) {
  min-width: 0;
}

:deep(.data-table .cell) {
  overflow: hidden;
  text-overflow: ellipsis;
}

:deep(.data-table .el-table__row:hover > td.el-table__cell) {
  background: var(--c-brand-50) !important;
}

/* 停用店员整体淡化 */
:deep(.data-table .el-table__row.is-disabled) {
  opacity: 0.5;
}

/* ---------- 状态胶囊（自带圆点指示，替代裸 tag） ---------- */
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: calc(12px * var(--fs-scale));
  font-weight: 500;
  border: 1px solid transparent;
}

.status-pill.is-on {
  color: var(--c-success);
  background: var(--el-color-success-light-9);
  border-color: var(--el-color-success-light-7);
}

.status-pill.is-off {
  color: var(--c-danger);
  background: var(--el-color-danger-light-9);
  border-color: var(--el-color-danger-light-7);
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

/* ---------- 店员 cell ---------- */
.staff-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.staff-avatar {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: #fff;
  font-size: calc(14px * var(--fs-scale));
  font-weight: 700;
  box-shadow: 0 2px 6px rgba(22, 35, 58, 0.18);
  border: 2px solid var(--surface);
  outline: 1px solid rgba(22, 35, 58, 0.06);
  cursor: default;
  transition: transform var(--dur) var(--ease), box-shadow var(--dur) var(--ease);
}

.staff-cell:hover .staff-avatar {
  transform: translateY(-1px);
  box-shadow: 0 4px 10px rgba(22, 35, 58, 0.24);
}

.staff-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.staff-name {
  color: var(--t-1);
  font-weight: 600;
  font-size: calc(13.5px * var(--fs-scale));
}

.staff-account {
  color: var(--t-3);
  font-size: calc(12px * var(--fs-scale));
}

/* ---------- 业务量（迷你指标，同商品页高亮数字风格） ---------- */
.biz-stats {
  display: flex;
  align-items: baseline;
  gap: 16px;
}

.biz-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
  line-height: 1.2;
}

.biz-num {
  font-weight: 700;
  font-size: calc(15px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
}

.biz-label {
  color: var(--t-3);
  font-size: calc(11px * var(--fs-scale));
}

.biz-num.c-blue {
  color: var(--c-brand);
}

.biz-num.c-green {
  color: var(--c-success);
}

.biz-num.c-orange {
  color: var(--c-warning);
}

/* ---------- 功能权限标签 ---------- */
.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* ---------- 操作 ---------- */
.time-cell {
  color: var(--t-2);
  font-size: calc(12.5px * var(--fs-scale));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.op-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  white-space: nowrap;
}

.empty-box {
  padding: 26px 0;
  text-align: center;
}

.empty-title {
  margin: 0 0 6px;
  color: var(--t-2);
  font-size: calc(14px * var(--fs-scale));
  font-weight: 600;
}

.empty-desc {
  margin: 0;
  color: var(--t-3);
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.8;
}

/* ---------- 权限弹窗 ---------- */
.dialog-tip {
  margin: 0 0 14px;
  color: #6b7671;
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.8;
}

.dialog-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.tools-text {
  color: #8b948f;
  font-size: calc(12.5px * var(--fs-scale));
}

.perm-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 46vh;
  overflow-y: auto;
}

.perm-item {
  padding: 10px 14px;
  border: 1px solid #eceff0;
  border-radius: 10px;
  transition: background-color 0.2s, border-color 0.2s;
}

.perm-item:hover {
  background: #f8fbff;
}

.perm-item.is-on {
  background: #f2f8ff;
  border-color: #bcdcff;
}

.perm-name {
  font-weight: 600;
  color: #1f3a5f;
  font-size: calc(13.5px * var(--fs-scale));
}

.perm-desc {
  margin: 2px 0 0;
  padding-left: 24px;
  color: #9aa5a0;
  font-size: calc(12px * var(--fs-scale));
}
</style>
