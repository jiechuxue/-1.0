<script lang="js" setup>
import { ref, computed, onMounted, markRaw } from 'vue'
import { useRouter } from 'vue-router'
import {
  User,
  Shop,
  List,
  Money,
  Calendar,
  ArrowRight,
  Service,
  Warning,
  Unlock,
  Postcard,
  ChatDotRound
} from '@element-plus/icons-vue'
import { getOrderList } from '@/api/order'
import { getUserList } from '@/api/user'
import { getAfterSaleList } from '@/api/afterSale'
import { getMerchantApplicationList } from '@/api/merchantApplication'
import { getUnbanApplicationList } from '@/api/unbanApplication'
import { getProductReportList } from '@/api/productReport'
import { getRealNameVerificationList } from '@/api/realNameVerification'
import { getFeedbackList } from '@/api/feedback'
import { getSalesStats } from '@/api/dashboard'
import SalesChart from './SalesChart.vue'
import { getNickname, getUsername } from '@/utils/storage'

const router = useRouter()

/* ========== 问候语 / 日期 ========== */
const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 9) return '早上好'
  if (h < 12) return '上午好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  if (h < 22) return '晚上好'
  return '夜深了'
})

const todayText = computed(() => {
  const d = new Date()
  const w = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()]
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 星期${w}`
})

// 问候语里的称呼：昵称 → 账号 → 兜底「管理员」
// ⚠ 登录只写了 token/userId/username/role（见 views/login），nickname 一直是空的，
//   以前只读 nickname 会导致永远显示「管理员」—— 所以这里要往下退到 username。
const nickname = computed(() => getNickname() || getUsername() || '管理员')

const formatMoney = (n) =>
  `¥${Number(n || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`
const formatNumber = (n) => Number(n || 0).toLocaleString('zh-CN')

/* ========== 状态 ========== */
const loading = ref(false)
const userCount = ref(0)
const todayNewUsers = ref(0)
const merchantCount = ref(0)
const orderCount = ref(0)
/** 近 7 天销售额与订单数：取自 /dashboard/sales 的区间合计 */
const sales7Amount = ref(0)
const sales7Orders = ref(0)
const orderDist = ref([])

/* ========== 待办中心 ==========
   项目里 6 个「有人提交了、等后台处理」的队列，全部真实存在对应页面。
   ⚠ 权限差异（很重要，别写错文案）：
     · 商家入驻 / 解禁申请 / 商品举报 / 实名认证 / 意见反馈 —— 管理员可处置，是真正的「待我处理」
     · 订单售后 —— 管理端只读（同意/打回等动作归商家），这里是「积压监控」，
       所以描述写「待商家处理」，不写「待管理员审核」 */
const todoItems = ref([
  {
    key: 'afterSale',
    name: '售后投诉处理',
    desc: '退款 / 换货申请待商家处理，管理端可查看跟进',
    count: 0,
    path: '/admin/aftersales',
    icon: markRaw(Service),
    tone: 'red'
  },
  {
    key: 'merchantApp',
    name: '商家入驻审核',
    desc: '审核通过后开放入驻权限，商家可提升曝光',
    count: 0,
    path: '/admin/merchant-applications',
    icon: markRaw(Shop),
    tone: 'blue'
  },
  {
    key: 'unbanApp',
    name: '商家解禁审核',
    desc: '解除封禁后账号可正常经营',
    count: 0,
    path: '/admin/unban-applications',
    icon: markRaw(Unlock),
    tone: 'green'
  },
  {
    key: 'report',
    name: '商品举报处理',
    desc: '下架违规商品，经核查后回复商家',
    count: 0,
    path: '/admin/product-reports',
    icon: markRaw(Warning),
    tone: 'amber'
  },
  {
    key: 'realName',
    name: '实名认证审核',
    desc: '认证通过后，身份信息会同步更新到店铺',
    count: 0,
    path: '/admin/real-name-verifications',
    icon: markRaw(Postcard),
    tone: 'indigo'
  },
  {
    key: 'feedback',
    name: '意见反馈处理',
    desc: '买家的建议 / 报障，回复后回显到买家端',
    count: 0,
    path: '/admin/feedbacks',
    icon: markRaw(ChatDotRound),
    tone: 'cyan'
  }
])

/** 所有队列的待处理总数（顶部「待处理事项」与待办面板标题共用） */
const todoTotal = computed(() => todoItems.value.reduce((s, t) => s + t.count, 0))

/** 按 key 取某个队列的待处理数（数字卡片脚注用） */
const todoCountOf = (key) => todoItems.value.find((t) => t.key === key)?.count || 0

/* ========== 订单状态 ==========
   顺序与后端 statusMap 一致；「待售后 / 已退款」只在真有单子时出现，
   避免仪表盘常年挂着两行 0 —— 但总数仍按全部状态算，百分比才不会偏高。
   ⚠ 这里必须逐状态查 total（pageSize=1），不能拿「第一页 200 条」在本地数：
     订单一多，200 条之外的状态就被截断了，占比是错的。 */
const ORDER_STATUS_META = [
  { key: '待付款', color: '#f2bc4d' },
  { key: '待发货', color: '#f2994a' },
  { key: '待收货', color: '#6b8eec' },
  { key: '已完成', color: '#3ec08a' },
  { key: '已取消', color: '#b3b9c4' },
  { key: '待售后', color: '#e0b23a', optional: true },
  { key: '已退款', color: '#f76560', optional: true }
]

const orderCountOf = (key) => orderDist.value.find((d) => d.key === key)?.count || 0

const loadOrderStats = async () => {
  const [all, ...byStatus] = await Promise.allSettled([
    getOrderList({ page: 1, pageSize: 1 }),
    ...ORDER_STATUS_META.map((m) => getOrderList({ page: 1, pageSize: 1, status: m.key }))
  ])
  orderCount.value = all.status === 'fulfilled' ? Number(all.value?.total || 0) : 0

  const rows = ORDER_STATUS_META.map((m, i) => {
    const r = byStatus[i]
    return { ...m, count: r.status === 'fulfilled' ? Number(r.value?.total || 0) : 0 }
  })
  // 总数取「全部订单」的 total；接口异常时退回各状态相加，至少还能给出分布
  const base = orderCount.value || rows.reduce((s, r) => s + r.count, 0)
  const visible = rows.filter((r) => !r.optional || r.count > 0)
  orderDist.value = visible.map((r) => ({
    ...r,
    pct: base ? Math.round((r.count / base) * 100) : 0
  }))
}

/* ========== 取数 ==========
   全部并发 + allSettled：任何一块拉不到都不该让工作台整体白屏。
   待办数只需要 total，所以 pageSize 传 1，少传数据。 */
const loadTodos = async () => {
  const [as, ma, ua, pr, rn, fb] = await Promise.allSettled([
    getAfterSaleList({ page: 1, pageSize: 1, status: 'pending' }),
    getMerchantApplicationList({ page: 1, pageSize: 1, status: 'pending' }),
    getUnbanApplicationList({ page: 1, pageSize: 1, status: 'pending' }),
    getProductReportList({ page: 1, pageSize: 1, status: 'pending' }),
    getRealNameVerificationList({ page: 1, pageSize: 1, status: 'pending' }),
    getFeedbackList({ page: 1, pageSize: 1, status: 'pending' })
  ])
  const totalOf = (r) => (r.status === 'fulfilled' ? Number(r.value?.total || 0) : 0)
  const counts = {
    afterSale: totalOf(as),
    merchantApp: totalOf(ma),
    unbanApp: totalOf(ua),
    report: totalOf(pr),
    realName: totalOf(rn),
    feedback: totalOf(fb)
  }
  // 按 key 回填：以后调整队列顺序也不会串号
  todoItems.value.forEach((t) => {
    if (counts[t.key] !== undefined) t.count = counts[t.key]
  })
}

const loadStats = async () => {
  const [users, merchants, sales] = await Promise.allSettled([
    getUserList({ page: 1, pageSize: 200 }),
    getUserList({ role: 'merchant', page: 1, pageSize: 1 }),
    getSalesStats(7)
  ])

  if (users.status === 'fulfilled') {
    const d = users.value || {}
    userCount.value = Number(d.total || 0)
    const list = Array.isArray(d.list) ? d.list : []
    // 今日新增：按本地日期比对 createdAt。
    // ⚠ 只能在已取回的这一页里数（上限 200 条），用户量破 200 后新注册的仍排在前面，
    //   不影响结果；真到几万条再换后端聚合接口。
    const now = new Date()
    const isToday = (v) => {
      if (!v) return false
      const t = new Date(v)
      return (
        t.getFullYear() === now.getFullYear() &&
        t.getMonth() === now.getMonth() &&
        t.getDate() === now.getDate()
      )
    }
    todayNewUsers.value = list.filter((u) => isToday(u.createdAt)).length
  }

  if (merchants.status === 'fulfilled') {
    merchantCount.value = Number(merchants.value?.total || 0)
  }

  if (sales.status === 'fulfilled') {
    const items = Array.isArray(sales.value?.items) ? sales.value.items : []
    sales7Amount.value = items.reduce((s, it) => s + Number(it.amount || 0), 0)
    sales7Orders.value = items.reduce((s, it) => s + Number(it.orderCount || 0), 0)
  }
}

const load = async () => {
  loading.value = true
  try {
    await Promise.all([loadStats(), loadTodos(), loadOrderStats()])
  } finally {
    loading.value = false
  }
}

/* ========== 核心指标 ========== */
const kpis = computed(() => [
  {
    key: 'users',
    label: '用户总数',
    value: formatNumber(userCount.value),
    foot: `今日新增 ${todayNewUsers.value} 位`,
    icon: markRaw(User),
    tone: 'blue'
  },
  {
    key: 'merchants',
    label: '商家总数',
    value: formatNumber(merchantCount.value),
    foot: `待审核 ${todoCountOf('merchantApp')} 家`,
    icon: markRaw(Shop),
    tone: 'violet'
  },
  {
    key: 'orders',
    label: '订单总数',
    value: formatNumber(orderCount.value),
    foot: `待发货 ${orderCountOf('待发货')} · 已完成 ${orderCountOf('已完成')}`,
    icon: markRaw(List),
    tone: 'green'
  },
  {
    key: 'sales',
    label: '近 7 天销售额',
    value: formatMoney(sales7Amount.value),
    foot: sales7Orders.value ? `${sales7Orders.value} 笔成交` : '近 7 天暂无成交',
    icon: markRaw(Money),
    tone: 'teal'
  }
])

/* ========== 跳转 ========== */
const go = (path) => router.push(path)

const onTodoKey = (e, path) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    go(path)
  }
}

onMounted(load)
</script>

<template>
  <div class="dashboard" v-loading="loading" element-loading-text="加载中…">
    <!-- ===== 页头：问候 + 待办 / 日期 ===== -->
    <div class="page-head">
      <div class="head-copy">
        <h1 class="head-title">{{ greeting }}，{{ nickname }}</h1>
        <p class="head-sub">
          欢迎回到商城后台管理系统，<template v-if="todoTotal"
            >有 <b>{{ todoTotal }}</b> 项待办需要你处理</template
          ><template v-else>当前没有待处理事项，一切顺利</template>
        </p>
      </div>
      <div class="head-meta">
        <span class="todo-chip">
          <i class="chip-dot" aria-hidden="true"></i>待处理事项
          <b>{{ todoTotal }}</b>
        </span>
        <span class="date-chip">
          <el-icon><Calendar /></el-icon>
          {{ todayText }}
        </span>
      </div>
    </div>

    <!-- ===== 核心指标 ===== -->
    <div class="kpi-grid">
      <div v-for="c in kpis" :key="c.key" class="kpi-card">
        <span class="kpi-icon" :class="'tone-' + c.tone">
          <el-icon><component :is="c.icon" /></el-icon>
        </span>
        <div class="kpi-label">{{ c.label }}</div>
        <div class="kpi-value">{{ c.value }}</div>
        <div class="kpi-foot">{{ c.foot }}</div>
      </div>
    </div>

    <!-- ===== 待办 + 订单分布 ===== -->
    <div class="main-grid">
      <section class="panel todo-panel">
        <header class="panel-head">
          <h2 class="panel-title">待办事项</h2>
          <span class="panel-extra">
            共 {{ todoItems.length }} 项 · 待处理
            <b :class="{ hot: todoTotal > 0 }">{{ todoTotal }}</b>
          </span>
        </header>

        <ul class="todo-list">
          <li
            v-for="t in todoItems"
            :key="t.key"
            class="todo-row"
            :class="{ pending: t.count > 0 }"
            role="button"
            tabindex="0"
            @click="go(t.path)"
            @keydown="onTodoKey($event, t.path)"
          >
            <span class="todo-ico" :class="'tone-' + t.tone">
              <el-icon><component :is="t.icon" /></el-icon>
            </span>
            <span class="todo-copy">
              <span class="todo-name">
                {{ t.name }}
                <em v-if="t.count" class="todo-count">{{ t.count }}</em>
              </span>
              <span class="todo-desc">{{ t.desc }}</span>
            </span>
            <span v-if="t.count" class="todo-action is-primary">去处理</span>
            <span v-else class="todo-action">已处理</span>
          </li>
        </ul>
      </section>

      <section class="panel order-panel">
        <header class="panel-head">
          <h2 class="panel-title">订单状态分布</h2>
          <span class="panel-extra">共 {{ formatNumber(orderCount) }} 笔</span>
        </header>

        <div class="dist-list">
          <div v-for="d in orderDist" :key="d.key" class="dist">
            <div class="dist-meta">
              <span class="dist-name">{{ d.key }}</span>
              <span class="dist-num">
                <b>{{ d.count }}</b>
                <em>{{ d.pct }}%</em>
              </span>
            </div>
            <div class="dist-track">
              <span
                class="dist-fill"
                :class="{ zero: !d.count }"
                :style="{ background: d.color, width: d.count ? d.pct + '%' : undefined }"
              ></span>
            </div>
          </div>
        </div>

        <button type="button" class="panel-link" @click="go('/admin/orders')">
          查看全部订单
          <el-icon><ArrowRight /></el-icon>
        </button>
      </section>
    </div>

    <!-- ===== 销售额统计 ===== -->
    <SalesChart />
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供 */
.dashboard {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

/* ===== 页头 ===== */
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 2px 2px 2px 0;
}

.head-copy {
  min-width: 0;
}

.head-title {
  margin: 0;
  font-size: calc(var(--app-fs-base) + 8px);
  font-weight: 600;
  line-height: 1.35;
  color: var(--app-text);
  letter-spacing: 0.01em;
}

.head-sub {
  margin: 4px 0 0;
  font-size: var(--app-fs-xs);
  line-height: 1.5;
  color: var(--app-text-muted);
}

.head-sub b {
  color: var(--app-danger);
  font-weight: 600;
}

.head-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* 待处理事项：淡红底小标签 */
.todo-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 11px;
  border-radius: 7px;
  background: #fdeeee;
  color: var(--app-danger);
  font-size: var(--app-fs-xs);
  font-weight: 500;
  white-space: nowrap;
}

.todo-chip b {
  font-weight: 600;
}

.chip-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--app-danger);
  flex: none;
}

/* 日期：白底描边小标签 */
.date-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 11px;
  border-radius: 7px;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  color: var(--app-text-muted);
  font-size: var(--app-fs-xs);
  white-space: nowrap;
}

.date-chip .el-icon {
  color: #a9b0bd;
  font-size: 13px;
}

/* ===== 指标卡 ===== */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

/* 参考画风：白卡 + 极淡描边，标签在左上、图标浮在右上角、大数字压在下面 */
.kpi-card {
  position: relative;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-lg);
  padding: 17px 18px 16px;
  box-shadow: var(--app-card-shadow);
  min-width: 0;
  transition: border-color 0.22s ease;
}

.kpi-card:hover {
  border-color: #e2e7f0;
}

.kpi-icon {
  position: absolute;
  top: 15px;
  right: 16px;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
}

.kpi-label {
  font-size: var(--app-fs-sm);
  color: var(--app-text-muted);
  line-height: 1.4;
  /* 给右上角图标让位，标签过长时不会被压住 */
  padding-right: 42px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.kpi-value {
  margin: 9px 0 8px;
  font-size: calc(var(--app-fs-base) + 16px);
  font-weight: 600;
  line-height: 1.1;
  color: var(--app-text);
  letter-spacing: -0.4px;
  font-variant-numeric: tabular-nums;
  word-break: break-all;
}

.kpi-foot {
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 图标色板：淡底 + 同色细线图标（饱和度整体压低，避免抢数字） */
.tone-blue {
  background: #eff3ff;
  color: #5b7fe8;
}
.tone-violet {
  background: #f3f1ff;
  color: #7a6bef;
}
.tone-green {
  background: #eaf8f2;
  color: #16a37b;
}
.tone-teal {
  background: #e8f6fa;
  color: #159ab5;
}
.tone-amber {
  background: #fff6e9;
  color: #e0912a;
}
.tone-red {
  background: #fdeeee;
  color: var(--app-danger);
}
.tone-indigo {
  background: #eff1fe;
  color: #5b6ef5;
}
.tone-cyan {
  background: #e8f7fa;
  color: #0ea0b8;
}

/* ===== 中部两栏 ===== */
.main-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.85fr) minmax(300px, 1fr);
  gap: 16px;
  align-items: stretch;
}

.panel {
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-lg);
  padding: 16px 18px 18px;
  box-shadow: var(--app-card-shadow);
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.panel-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.panel-title {
  margin: 0;
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: var(--app-text);
  letter-spacing: 0.01em;
}

.panel-extra {
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
  white-space: nowrap;
}

.panel-extra b {
  font-weight: 600;
  color: var(--app-text-regular);
}

.panel-extra b.hot {
  color: var(--app-danger);
}

/* ===== 待办列表 ===== */
.todo-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.todo-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--app-radius);
  cursor: pointer;
  transition: background 0.18s ease;
  outline: none;
}

.todo-row:hover {
  background: #f7f9fc;
}

.todo-row:focus-visible {
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.3);
}

/* 有待办的行不再铺红底（参考画风里红色只做小面积点缀），
   靠数量标签和「去处理」按钮表达优先级 */
.todo-row.pending:hover {
  background: #f7f9fc;
}

.todo-ico {
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
}

.todo-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}

.todo-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--app-fs-sm);
  font-weight: 500;
  color: var(--app-text);
  line-height: 1.3;
}

.todo-count {
  font-style: normal;
  font-size: var(--app-fs-xxs);
  font-weight: 600;
  line-height: 1;
  padding: 3px 6px;
  border-radius: 5px;
  background: #fdeeee;
  color: var(--app-danger);
}

.todo-desc {
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-action {
  flex: none;
  min-width: 60px;
  padding: 5px 11px;
  border-radius: 7px;
  background: #f4f6f9;
  color: var(--app-text-muted);
  font-size: var(--app-fs-xs);
  font-weight: 500;
  text-align: center;
  line-height: 1.2;
  white-space: nowrap;
}

/* 「去处理」：淡红底 + 红字，比实心红块安静，但依然是全列表最醒目的元素 */
.todo-action.is-primary {
  background: #fdeeee;
  color: var(--app-danger);
  border: 1px solid #fbdcda;
  font-weight: 500;
  transition: background 0.18s ease, border-color 0.18s ease;
}

.todo-row.pending:hover .todo-action.is-primary {
  background: #fbe3e1;
  border-color: #f8cbc8;
}

/* ===== 订单状态分布 ===== */
.order-panel .panel-head {
  align-items: center;
}

.dist-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-top: 6px;
}

.dist-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 7px;
}

.dist-name {
  font-size: var(--app-fs-sm);
  color: var(--app-text-regular);
}

.dist-num {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  white-space: nowrap;
}

.dist-num b {
  font-size: var(--app-fs-sm);
  font-weight: 600;
  color: var(--app-text);
  font-variant-numeric: tabular-nums;
}

.dist-num em {
  font-style: normal;
  width: 34px;
  text-align: right;
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
  font-variant-numeric: tabular-nums;
}

.dist-track {
  height: 6px;
  border-radius: 999px;
  background: #f2f4f8;
  overflow: hidden;
}

.dist-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  transition: width 0.55s cubic-bezier(0.25, 0.8, 0.25, 1);
}

/* 0 单：只留一个小圆点，视觉上不假装有进度 */
.dist-fill.zero {
  width: 7px;
  border-radius: 50%;
  background: #c9cfda !important;
}

.panel-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: stretch;
  margin-top: auto;
  padding: 13px 0 0;
  border: 0;
  border-top: 1px solid var(--app-border-soft);
  background: transparent;
  color: var(--app-primary);
  font-family: inherit;
  font-size: var(--app-fs-xs);
  font-weight: 500;
  cursor: pointer;
  transition: gap 0.18s ease, color 0.18s ease;
}

.panel-link:hover {
  color: #1d4ed8;
  gap: 7px;
}

/* ===== 窄屏适配 ===== */
@media screen and (max-width: 1440px) {
  .main-grid {
    grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr);
  }
}

@media screen and (max-width: 1180px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .main-grid {
    grid-template-columns: 1fr;
  }

  .order-panel .panel-link {
    margin-top: 14px;
  }
}

@media screen and (max-width: 768px) {
  .page-head {
    align-items: flex-start;
  }

  .head-meta {
    width: 100%;
  }

  .head-title {
    font-size: var(--app-fs-xl);
  }
}

@media screen and (max-width: 640px) {
  .kpi-grid {
    grid-template-columns: 1fr;
  }

  .kpi-card {
    padding: 12px 14px;
  }

  .kpi-value {
    margin: 6px 0 3px;
    font-size: calc(var(--app-fs-xxl) * 1.05);
  }

  .todo-row {
    align-items: flex-start;
    gap: 10px;
    padding: 10px;
  }

  .todo-ico {
    margin-top: 1px;
  }

  .todo-desc {
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .todo-action {
    margin-top: 1px;
    min-width: 54px;
    padding: 6px 9px;
  }
}

@media screen and (max-width: 420px) {
  .head-meta {
    gap: 8px;
  }

  .todo-chip,
  .date-chip {
    height: 30px;
    padding: 0 11px;
  }
}
</style>
