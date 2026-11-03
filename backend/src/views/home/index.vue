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
  Goods,
  Bell,
  CircleCheck,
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
import { getCouponList } from '@/api/coupon'
import { getSalesStats } from '@/api/dashboard'
import { formatTime } from '@/utils/format'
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

/* ========== 口径字典（与后端 after-sales 的 type 一一对应，抄自 aftersales 页面） ========== */
const TYPE_LABEL = { refund: '仅退款', return: '退货退款', exchange: '换货' }
const TYPE_TAG = { refund: 'danger', return: 'warning', exchange: 'primary' }
const typeLabel = (t) => TYPE_LABEL[t] || t || '—'
const typeTag = (t) => TYPE_TAG[t] || 'info'

const formatMoney = (n) =>
  `¥${Number(n || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const formatNumber = (n) => Number(n || 0).toLocaleString('zh-CN')

/** 换货不涉及退款，金额记 0 —— 用文案顶替数字，避免显示「¥0.00」误导 */
const amountText = (row) => (row.type === 'exchange' ? '不涉及退款' : formatMoney(row.amount))

/* ========== 状态 ========== */
const loading = ref(false)
const userCount = ref(0)
const merchantCount = ref(0)
const orderCount = ref(0)
/** 近 7 天销售额与订单数：取自 /dashboard/sales 的区间合计，
    而不是把「当前页订单金额」加起来 —— 后者随分页变化，不能当指标用 */
const sales7Amount = ref(0)
const sales7Orders = ref(0)
/** 用户角色分布 / 商家结构（店主·店员）：从一次全量用户列表里算出来 */
const roleDist = ref({ user: 0, merchant: 0, admin: 0 })
const ownerCount = ref(0)
const staffCount = ref(0)
/** 订单状态分布：后端没有聚合接口，只能拉列表在前端按状态数 */
const orderDist = ref([])
/** 优惠券概况 */
const couponTotal = ref(0)
const couponMall = ref(0)
const couponShop = ref(0)
/** 待处理售后明细（表格用） */
const pendingAfterSales = ref([])

/* ========== 待办中心 ==========
   项目里有 6 个「有人提交了、等后台处理」的队列。原首页一个都不体现，
   管理员必须逐个菜单点进去才知道有没有事要做。
   ⚠ 权限差异（很重要，别写错文案）：
     · 商家入驻 / 解禁申请 / 商品举报 / 实名认证 / 意见反馈 —— 管理员可处置，是真正的「待我处理」
     · 订单售后 —— **管理端只读**（同意/打回等动作归商家，见 api/afterSale.js 注释），
       这里是「积压监控」，所以写「待商家处理」而不是「待管理员审核」 */
const todoItems = ref([
  {
    key: 'afterSale',
    name: '售后待处理',
    desc: '退款 / 换货申请待商家处理，管理端可查看跟进',
    count: 0,
    path: '/admin/aftersales',
    icon: markRaw(Service),
    tone: 'red',
    mine: false
  },
  {
    key: 'merchantApp',
    name: '商家入驻待审核',
    desc: '审核通过即发放注册码，商家可登录开店',
    count: 0,
    path: '/admin/merchant-applications',
    icon: markRaw(Shop),
    tone: 'amber',
    mine: true
  },
  {
    key: 'unbanApp',
    name: '商家解禁待审核',
    desc: '解禁申诉，通过后账号自动解封并恢复商品',
    count: 0,
    path: '/admin/unban-applications',
    icon: markRaw(Unlock),
    tone: 'violet',
    mine: true
  },
  {
    key: 'report',
    name: '商品举报待处理',
    desc: '买家投诉待审核结论（仅留档，不自动下架）',
    count: 0,
    path: '/admin/product-reports',
    icon: markRaw(Warning),
    tone: 'cyan',
    mine: true
  },
  {
    key: 'realName',
    name: '实名认证待审核',
    desc: '证件待核验，通过后真实姓名回写到账号',
    count: 0,
    path: '/admin/real-name-verifications',
    icon: markRaw(Postcard),
    tone: 'blue',
    mine: true
  },
  {
    key: 'feedback',
    name: '意见反馈待处理',
    desc: '买家的建议 / 报障，回复后回显到买家端',
    count: 0,
    path: '/admin/feedbacks',
    icon: markRaw(ChatDotRound),
    tone: 'green',
    mine: true
  }
])

/** 横幅汇总：所有队列的待处理总数 */
const todoTotal = computed(() => todoItems.value.reduce((s, t) => s + t.count, 0))
/** 其中真正「待管理员审核」的那部分（售后不算） */
const todoMine = computed(() =>
  todoItems.value.filter((t) => t.mine).reduce((s, t) => s + t.count, 0)
)

/* ========== 订单状态配色（顺序与后端 statusMap 一致） ========== */
const ORDER_STATUS_META = [
  { key: '待付款', color: 'linear-gradient(90deg,#f59e0b,#fbbf24)' },
  { key: '待发货', color: 'linear-gradient(90deg,#fa8c16,#ffa940)' },
  { key: '待收货', color: 'linear-gradient(90deg,#409eff,#60a5fa)' },
  { key: '已完成', color: 'linear-gradient(90deg,#43e97b,#38f9d7)' },
  { key: '已取消', color: 'linear-gradient(90deg,#94a3b8,#cbd5e1)' }
]

/** 条形宽度按「相对最多的那一档」缩放，比按总数算更容易看出差距 */
const distMax = computed(() => Math.max(1, ...orderDist.value.map((d) => d.count)))

const orderCountOf = (key) => orderDist.value.find((d) => d.key === key)?.count || 0

/* ========== 取数 ==========
   全部并发 + allSettled：任何一块拉不到都不该让工作台整体白屏。
   待办数只需要 total，所以 pageSize 传 1，少传数据。 */
/** 按 key 取某个队列的待处理数（快捷操作算角标用）。
    ⚠ 别再按下标取 —— 队列一增删，下标就错位。 */
const todoCountOf = (key) => todoItems.value.find((t) => t.key === key)?.count || 0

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
  // 按 key 回填：以后调整队列顺序也不会串号
  const counts = {
    afterSale: totalOf(as),
    merchantApp: totalOf(ma),
    unbanApp: totalOf(ua),
    report: totalOf(pr),
    realName: totalOf(rn),
    feedback: totalOf(fb)
  }
  todoItems.value.forEach((t) => {
    if (counts[t.key] !== undefined) t.count = counts[t.key]
  })
}

const loadStats = async () => {
  const [users, merchants, orders, sales, coupons, pending] = await Promise.allSettled([
    getUserList({ page: 1, pageSize: 200 }),
    getUserList({ role: 'merchant', page: 1, pageSize: 1 }),
    getOrderList({ page: 1, pageSize: 200 }),
    getSalesStats(7),
    getCouponList({ page: 1, pageSize: 100 }),
    getAfterSaleList({ page: 1, pageSize: 6, status: 'pending' })
  ])

  // 用户总数 + 角色分布 + 商家结构
  if (users.status === 'fulfilled') {
    const d = users.value || {}
    userCount.value = Number(d.total || 0)
    const list = Array.isArray(d.list) ? d.list : []
    const dist = { user: 0, merchant: 0, admin: 0 }
    list.forEach((u) => {
      if (dist[u.role] !== undefined) dist[u.role] += 1
    })
    roleDist.value = dist
    /* 商家拆成「店主 / 店员」两个数：比列店名更有信息量，
       也避免把平台自营账号（如「平台客服」）当成店铺显示出去 */
    ownerCount.value = list.filter((u) => u.role === 'merchant' && u.isOwner).length
    staffCount.value = list.filter((u) => u.role === 'merchant' && !u.isOwner).length
  }

  // 商家总数（按 role 过滤拿 total，比数上面那份列表更准）
  if (merchants.status === 'fulfilled') {
    merchantCount.value = Number(merchants.value?.total || 0)
  }

  // 订单总数 + 状态分布
  if (orders.status === 'fulfilled') {
    const d = orders.value || {}
    orderCount.value = Number(d.total || 0)
    const list = Array.isArray(d.list) ? d.list : []
    const counter = {}
    list.forEach((o) => {
      const k = o.status || '未知'
      counter[k] = (counter[k] || 0) + 1
    })
    orderDist.value = ORDER_STATUS_META.map((m) => ({
      ...m,
      count: counter[m.key] || 0,
      pct: list.length ? Math.round(((counter[m.key] || 0) / list.length) * 100) : 0
    }))
  }

  // 近 7 天销售额（区间合计）
  if (sales.status === 'fulfilled') {
    const items = Array.isArray(sales.value?.items) ? sales.value.items : []
    sales7Amount.value = items.reduce((s, it) => s + Number(it.amount || 0), 0)
    sales7Orders.value = items.reduce((s, it) => s + Number(it.orderCount || 0), 0)
  }

  // 优惠券：平台券 / 商家券
  if (coupons.status === 'fulfilled') {
    const d = coupons.value || {}
    couponTotal.value = Number(d.total || 0)
    const list = Array.isArray(d.list) ? d.list : []
    couponMall.value = list.filter((c) => c.origin === 'mall').length
    couponShop.value = list.filter((c) => c.origin === 'shop').length
  }

  // 待处理售后明细
  if (pending.status === 'fulfilled') {
    pendingAfterSales.value = Array.isArray(pending.value?.list) ? pending.value.list : []
  }
}

const load = async () => {
  loading.value = true
  try {
    await Promise.all([loadStats(), loadTodos()])
  } finally {
    loading.value = false
  }
}

/* ========== 跳转 ========== */
const go = (path) => router.push(path)

/* ========== 快捷操作 ==========
   ⚠ 每一项都必须真有对应页面（点进去不能没反应）。
   原设计稿里的「审核中心」在项目里没有这个路由，换成实际存在的入口。 */
const quickActions = computed(() => [
  {
    key: 'merchantApp',
    title: '商家申请待审',
    sub: '审核入驻 / 解禁申请',
    path: '/admin/merchant-applications',
    icon: markRaw(Shop),
    tone: 'violet',
    badge: todoCountOf('merchantApp') + todoCountOf('unbanApp')
  },
  {
    key: 'addProduct',
    title: '添加商品',
    sub: '上架新的商品',
    path: '/admin/products',
    icon: markRaw(Goods),
    tone: 'blue',
    badge: 0
  },
  {
    key: 'orders',
    title: '待发货订单',
    sub: '跟进发货与状态',
    path: '/admin/orders',
    icon: markRaw(List),
    tone: 'green',
    badge: orderCountOf('待发货')
  },
  {
    key: 'notice',
    title: '消息中心',
    sub: '客服会话与通知广播',
    path: '/admin/messages',
    icon: markRaw(Bell),
    tone: 'orange',
    badge: 0
  }
])

onMounted(load)
</script>

<template>
  <div class="dashboard" v-loading="loading" element-loading-text="加载中…">
    <!-- ===== 欢迎横幅 ===== -->
    <div class="welcome-banner">
      <div class="welcome-text">
        <div class="welcome-title">{{ greeting }}，{{ nickname }} 👋</div>
        <div class="welcome-desc">欢迎回到商城后台管理系统，祝你工作愉快</div>
      </div>
      <div class="wb-right">
        <div class="wb-todo">
          <div class="wb-todo-n">{{ todoTotal }}</div>
          <div class="wb-todo-l">
            待处理事项<template v-if="todoMine"> · 待审核 {{ todoMine }}</template>
          </div>
        </div>
        <div class="wb-date">
          <el-icon><Calendar /></el-icon>
          <span>{{ todayText }}</span>
        </div>
      </div>
    </div>

    <!-- ===== 核心指标 ===== -->
    <div class="stat-row">
      <div class="stat-card sc-merge">
        <span class="deco-glow" aria-hidden="true"></span>
        <div class="stat-icon si-merge"><el-icon><User /></el-icon></div>
        <div class="stat-info merge">
          <div class="merge-item">
            <div class="merge-num user">{{ formatNumber(userCount) }}</div>
            <div class="stat-label"><span class="ml-dot ml-user"></span>用户总数</div>
            <div class="stat-sub">
              买家 {{ roleDist.user }} · 商家 {{ roleDist.merchant }} · 管理员 {{ roleDist.admin }}
            </div>
          </div>
          <div class="merge-sep"></div>
          <div class="merge-item">
            <div class="merge-num merchant">{{ formatNumber(merchantCount) }}</div>
            <div class="stat-label"><span class="ml-dot ml-merchant"></span>商家总数</div>
            <div class="stat-sub">店主 {{ ownerCount }} · 店员 {{ staffCount }}</div>
          </div>
        </div>
      </div>

      <div class="stat-card sc-orange">
        <div class="stat-icon si-orange"><el-icon><List /></el-icon></div>
        <div class="stat-info">
          <div class="stat-number">{{ formatNumber(orderCount) }}</div>
          <div class="stat-label">订单总数</div>
          <div class="stat-sub">
            待发货 {{ orderCountOf('待发货') }} · 已完成 {{ orderCountOf('已完成') }}
          </div>
        </div>
      </div>

      <div class="stat-card sc-red">
        <div class="stat-icon si-red"><el-icon><Money /></el-icon></div>
        <div class="stat-info">
          <div class="stat-number">{{ formatMoney(sales7Amount) }}</div>
          <div class="stat-label">近 7 天销售额</div>
          <div class="stat-sub">{{ sales7Orders }} 笔订单</div>
        </div>
      </div>
    </div>

    <!-- ===== 待办中心 ===== -->
    <div class="todo-grid">
      <div
        v-for="t in todoItems"
        :key="t.key"
        class="todo"
        :class="t.count > 0 ? 'has' : 'none'"
        @click="go(t.path)"
      >
        <div v-if="t.count === 0" class="todo-ok">
          <el-icon><CircleCheck /></el-icon>
          <span>已处理</span>
        </div>
        <div class="todo-top">
          <div class="todo-ico" :class="'ti-' + t.tone">
            <el-icon><component :is="t.icon" /></el-icon>
          </div>
          <div class="todo-n" :class="{ zero: t.count === 0 }">{{ t.count }}</div>
        </div>
        <div class="todo-name">{{ t.name }}</div>
        <div class="todo-desc">{{ t.desc }}</div>
      </div>
    </div>

    <!-- ===== 中部：销售额统计 + 订单分布 / 券概况 ===== -->
    <div class="mid-row">
      <SalesChart class="mid-chart" />

      <div class="side-col">
        <div class="panel">
          <div class="panel-header">
            <span class="panel-title">订单状态分布</span>
            <span class="panel-extra">共 {{ formatNumber(orderCount) }} 单</span>
          </div>
          <div v-if="orderDist.length">
            <div v-for="d in orderDist" :key="d.key" class="dist-row">
              <span class="dist-name">{{ d.key }}</span>
              <div class="dist-track">
                <div
                  class="dist-fill"
                  :style="{ width: (d.count / distMax) * 100 + '%', background: d.color }"
                ></div>
              </div>
              <span class="dist-n" :class="{ zero: d.count === 0 }">{{ d.count }}</span>
              <span class="dist-pct">{{ d.pct }}%</span>
            </div>
          </div>
          <el-empty v-else description="暂无订单数据" :image-size="56" />
        </div>

        <div class="panel">
          <div class="panel-header">
            <span class="panel-title">优惠券概况</span>
            <span class="panel-extra">共 {{ couponTotal }} 张</span>
          </div>
          <div class="dist-row">
            <span class="dist-name">平台券</span>
            <div class="dist-track">
              <div
                class="dist-fill"
                :style="{
                  width: couponTotal ? (couponMall / couponTotal) * 100 + '%' : '0',
                  background: 'linear-gradient(90deg,#5aa3ff,#2f80ed)'
                }"
              ></div>
            </div>
            <span class="dist-n" :class="{ zero: !couponMall }">{{ couponMall }}</span>
            <span class="dist-pct">
              {{ couponTotal ? Math.round((couponMall / couponTotal) * 100) : 0 }}%
            </span>
          </div>
          <div class="dist-row">
            <span class="dist-name">商家券</span>
            <div class="dist-track">
              <div
                class="dist-fill"
                :style="{
                  width: couponTotal ? (couponShop / couponTotal) * 100 + '%' : '0',
                  background: 'linear-gradient(90deg,#a78bfa,#7c3aed)'
                }"
              ></div>
            </div>
            <span class="dist-n" :class="{ zero: !couponShop }">{{ couponShop }}</span>
            <span class="dist-pct">
              {{ couponTotal ? Math.round((couponShop / couponTotal) * 100) : 0 }}%
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- ===== 底部：待处理售后 + 快捷操作 ===== -->
    <div class="bot-row">
      <div class="panel">
        <div class="panel-header">
          <span class="panel-title">待处理售后</span>
          <span class="panel-extra">
            {{ todoCountOf('afterSale') ? `共 ${todoCountOf('afterSale')} 条` : '暂无待处理' }}
          </span>
        </div>
        <el-table :data="pendingAfterSales" size="small" style="width: 100%">
          <el-table-column prop="afterSaleNo" label="售后单号" min-width="150" />
          <el-table-column label="类型" min-width="90" align="center">
            <template #default="{ row }">
              <el-tag :type="typeTag(row.type)" effect="light" size="small">
                {{ typeLabel(row.type) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="productName" label="商品" min-width="170" show-overflow-tooltip />
          <el-table-column label="退款金额" min-width="110">
            <template #default="{ row }">
              <span :class="row.type === 'exchange' ? 'text-muted' : 'text-amount'">
                {{ amountText(row) }}
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="buyerName" label="买家" min-width="100" show-overflow-tooltip />
          <el-table-column label="提交时间" min-width="150">
            <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
          </el-table-column>
          <template #empty>
            <span class="text-muted">暂无待处理售后</span>
          </template>
        </el-table>
      </div>

      <div class="panel">
        <div class="panel-header">
          <span class="panel-title">快捷操作</span>
        </div>
        <div class="quick-actions">
          <div v-for="a in quickActions" :key="a.key" class="quick-action" @click="go(a.path)">
            <span class="qa-icon" :class="'qa-' + a.tone">
              <el-icon><component :is="a.icon" /></el-icon>
            </span>
            <span class="qa-copy">
              <strong>{{ a.title }}</strong>
              <small>{{ a.sub }}</small>
            </span>
            <span v-if="a.badge" class="qa-badge">{{ a.badge }}</span>
            <el-icon class="qa-arrow"><ArrowRight /></el-icon>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供，这里不再重复设置 */
.dashboard {
  box-sizing: border-box;
}

/* ===== 欢迎横幅 ===== */
.welcome-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 22px 28px;
  margin-bottom: 18px;
  border-radius: var(--app-radius-lg);
  background: linear-gradient(135deg, #4facfe 0%, #2f80ed 60%, #1e6bd6 100%);
  color: #fff;
  box-shadow: 0 8px 24px rgba(47, 128, 237, 0.25);
  position: relative;
  overflow: hidden;
}

.welcome-banner::before {
  content: '';
  position: absolute;
  top: -40px;
  right: -20px;
  width: 180px;
  height: 180px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.12);
  pointer-events: none;
}

.welcome-banner::after {
  content: '';
  position: absolute;
  bottom: -60px;
  right: 80px;
  width: 120px;
  height: 120px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  pointer-events: none;
}

.welcome-text {
  position: relative;
  z-index: 1;
}

.welcome-title {
  font-size: var(--app-fs-xxl);
  font-weight: 600;
  margin-bottom: 5px;
  letter-spacing: 0.5px;
}

.welcome-desc {
  font-size: var(--app-fs-base);
  opacity: 0.9;
}

.wb-right {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 16px;
}

.wb-todo {
  background: rgba(255, 255, 255, 0.18);
  padding: 8px 16px;
  border-radius: var(--app-radius);
  backdrop-filter: blur(4px);
}

.wb-todo-n {
  font-size: 24px;
  font-weight: 800;
  line-height: 1;
}

.wb-todo-l {
  font-size: var(--app-fs-xs);
  opacity: 0.9;
  margin-top: 3px;
  line-height: 1.3;
}

.wb-date {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: var(--app-fs-sm);
  background: rgba(255, 255, 255, 0.18);
  padding: 8px 16px;
  border-radius: 20px;
  backdrop-filter: blur(4px);
}

/* ===== 核心指标（紧凑版） ===== */
.stat-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
  margin-bottom: 16px;
}

.stat-card {
  display: flex;
  align-items: center;
  background: var(--app-surface);
  border-radius: var(--app-radius);
  padding: 14px 16px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
  position: relative;
  overflow: hidden;
}

.stat-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.12);
}

/* hover 时左侧浮现一条渐变色条，四张卡各一色 */
.stat-card::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 3px;
  height: 100%;
  opacity: 0;
  transition: opacity 0.3s;
}

.stat-card:hover::after {
  opacity: 1;
}

.sc-blue::after { background: linear-gradient(180deg, #4facfe, #2f80ed); }
.sc-green::after { background: linear-gradient(180deg, #43e97b, #38f9d7); }
.sc-merge::after { background: linear-gradient(180deg, #4facfe, #38f9d7); }

/* ===== 用户 / 商家合并卡（美化） ===== */
.sc-merge {
  background: linear-gradient(135deg, #ffffff 0%, #f3f8ff 100%);
  border: 1px solid #eef3fb;
}

.sc-merge:hover {
  transform: translateY(-4px);
  box-shadow: 0 14px 32px rgba(47, 128, 237, 0.16);
}

/* 右上角装饰光晕 */
.deco-glow {
  position: absolute;
  top: -36px;
  right: -24px;
  width: 140px;
  height: 140px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(47, 128, 237, 0.14), rgba(56, 249, 215, 0.05) 60%, transparent 72%);
  pointer-events: none;
}

/* 指标大数字用渐变字 */
.merge-num {
  font-size: calc(var(--app-fs-xxl) * 1.06);
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: 0.3px;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  font-variant-numeric: tabular-nums;
}

.merge-num.user {
  background-image: linear-gradient(135deg, #2b6ed9, #5aa3ff);
}

.merge-num.merchant {
  background-image: linear-gradient(135deg, #0ea86a, #43e97b);
}

/* 标签前的彩色圆点 */
.ml-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
  vertical-align: 1px;
}

.ml-user {
  background: linear-gradient(135deg, #4facfe, #2f80ed);
  box-shadow: 0 0 0 3px rgba(47, 128, 237, 0.12);
}

.ml-merchant {
  background: linear-gradient(135deg, #43e97b, #38f9d7);
  box-shadow: 0 0 0 3px rgba(56, 249, 215, 0.16);
}
.sc-orange::after { background: linear-gradient(180deg, #fa8c16, #ffa940); }
.sc-red::after { background: linear-gradient(180deg, #ff5858, #f857a6); }

.stat-icon {
  width: 40px;
  height: 40px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  margin-right: 12px;
  flex-shrink: 0;
  box-shadow: 0 3px 9px rgba(0, 0, 0, 0.12);
}

.stat-icon :deep(.el-icon) {
  font-size: 20px;
}

.si-blue { background: linear-gradient(135deg, #4facfe, #2f80ed); }
.si-green { background: linear-gradient(135deg, #43e97b, #38f9d7); }
.si-merge { background: linear-gradient(135deg, #4facfe, #38f9d7); }
.si-orange { background: linear-gradient(135deg, #fa8c16, #ffa940); }
.si-red { background: linear-gradient(135deg, #ff5858, #f857a6); }

.stat-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.stat-number {
  font-size: var(--app-fs-xl);
  font-weight: 700;
  color: #303133;
  line-height: 1.2;
  letter-spacing: 0.2px;
}

.stat-label {
  font-size: var(--app-fs-xs);
  color: #909399;
  margin-top: 1px;
}

.stat-sub {
  font-size: var(--app-fs-xxs);
  color: #a0a8b8;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 用户 / 商家合并卡：左右两段指标 + 中间竖分隔线 */
.merge {
  flex-direction: row;
  align-items: stretch;
  justify-content: space-between;
  gap: 16px;
}

.merge-item {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.merge-sep {
  flex: none;
  width: 1px;
  align-self: stretch;
  background: linear-gradient(180deg, transparent, #dce7f6 18%, #dce7f6 82%, transparent);
}

/* ===== 待办中心 ===== */
.todo-grid {
  display: grid;
  /* 6 个队列 → 3 列正好两行，比 4 列（4+2）齐整 */
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
  margin-bottom: 18px;
}

.todo {
  position: relative;
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius);
  padding: 15px 16px;
  cursor: pointer;
  transition: all 0.22s;
  background: var(--app-surface);
  overflow: hidden;
}

.todo:hover {
  transform: translateY(-3px);
  box-shadow: 0 10px 22px rgba(15, 23, 42, 0.1);
  border-color: #cfe0f8;
}

/* 有待办：红色左色条 + 浅红底；已清空：整体压灰，一眼区分 */
.todo.has {
  border-left: 3px solid #ef4444;
  background: linear-gradient(180deg, #fff7f7, #fff);
}

.todo.none {
  opacity: 0.72;
}

.todo-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 9px;
}

.todo-ico {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.todo-ico :deep(.el-icon) {
  font-size: 18px;
}

.ti-red { background: #fee2e2; color: #dc2626; }
.ti-amber { background: #fef3c7; color: #d97706; }
.ti-violet { background: #ede9fe; color: #7c3aed; }
.ti-cyan { background: #cffafe; color: #0891b2; }
.ti-blue { background: #dbeafe; color: #2563eb; }
.ti-green { background: #dcfce7; color: #16a34a; }

.todo-n {
  font-size: 26px;
  font-weight: 800;
  color: #303133;
  line-height: 1;
  letter-spacing: 0.4px;
}

.todo-n.zero {
  color: #c0c4cc;
}

.todo-name {
  font-size: var(--app-fs-base);
  color: #303133;
  font-weight: 600;
  margin-bottom: 3px;
}

.todo-desc {
  font-size: var(--app-fs-xs);
  color: #909399;
  line-height: 1.5;
}

.todo-ok {
  position: absolute;
  top: 14px;
  right: 14px;
  font-size: var(--app-fs-xxs);
  color: #10b981;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 3px;
}

/* ===== 中部栅格 ===== */
.mid-row {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 18px;
  margin-bottom: 18px;
}

.mid-chart {
  min-width: 0;
}

.side-col {
  display: flex;
  flex-direction: column;
  gap: 18px;
  justify-content: space-between;
}

/* ===== 通用面板 ===== */
.panel {
  background: var(--app-surface);
  border-radius: var(--app-radius);
  padding: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
  transition: box-shadow 0.3s ease;
}

.panel:hover {
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.1);
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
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

.panel-extra {
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
}

/* ===== 横向条形分布 ===== */
.dist-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
}

.dist-name {
  width: 56px;
  flex: none;
  font-size: var(--app-fs-sm);
  color: var(--app-text-regular);
}

.dist-track {
  flex: 1;
  height: 9px;
  border-radius: 5px;
  background: #f1f4f9;
  overflow: hidden;
}

.dist-fill {
  height: 100%;
  border-radius: 5px;
  transition: width 0.5s ease;
}

.dist-n {
  width: 46px;
  flex: none;
  text-align: right;
  font-size: var(--app-fs-sm);
  font-weight: 700;
  color: #303133;
  font-variant-numeric: tabular-nums;
}

.dist-n.zero {
  color: #c0c4cc;
}

.dist-pct {
  width: 40px;
  flex: none;
  text-align: right;
  font-size: var(--app-fs-xs);
  color: #909399;
}

/* ===== 底部栅格 ===== */
.bot-row {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 18px;
}

/* 退款金额红字；换货的「不涉及退款」灰字 */
.text-amount {
  color: #e53935;
  font-weight: 700;
}

.text-muted {
  color: var(--app-text-muted);
}

/* ===== 快捷操作 ===== */
.quick-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.quick-action {
  width: 100%;
  min-height: 60px;
  padding: 9px 12px;
  border: 1px solid #edf0f5;
  border-radius: var(--app-radius);
  background: var(--app-surface);
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.quick-action:hover {
  transform: translateX(3px);
  border-color: #cfe0f8;
  box-shadow: 0 6px 16px rgba(47, 128, 237, 0.12);
}

.qa-icon {
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.qa-icon :deep(.el-icon) {
  font-size: 17px;
}

.qa-blue { color: #2f80ed; background: #eaf3ff; }
.qa-green { color: #20a56a; background: #e8f8f0; }
.qa-orange { color: #e6a23c; background: #fff4df; }
.qa-violet { color: #7c3aed; background: #f5f3ff; }

.qa-copy {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.qa-copy strong {
  font-size: var(--app-fs-sm);
  font-weight: 600;
  color: #303133;
  line-height: 1.2;
}

.qa-copy small {
  color: #909399;
  font-size: var(--app-fs-xs);
  line-height: 1.2;
}

/* 快捷操作上的待办角标 */
.qa-badge {
  flex: none;
  font-size: var(--app-fs-xxs);
  font-weight: 700;
  color: #dc2626;
  background: #fee2e2;
  padding: 2px 7px;
  border-radius: 9px;
}

.qa-arrow {
  flex: 0 0 auto;
  color: #c0c4cc;
  transition: transform 0.2s ease, color 0.2s ease;
}

.quick-action:hover .qa-arrow {
  color: #2f80ed;
  transform: translateX(2px);
}

/* ===== 窄屏折行：四列 → 两列 → 一列 ===== */
@media screen and (max-width: 1280px) {
  .stat-row,
  .todo-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media screen and (max-width: 992px) {
  .mid-row,
  .bot-row {
    grid-template-columns: 1fr;
  }
}

@media screen and (max-width: 640px) {
  .stat-row,
  .todo-grid {
    grid-template-columns: 1fr;
  }

  .wb-right {
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
  }
}

/* ===== 表格圆角 ===== */
:deep(.el-table) {
  border-radius: var(--app-radius-sm);
  overflow: hidden;
}

:deep(.el-table th.el-table__cell) {
  background: #fafbfd !important;
  color: #5b6472;
  font-weight: 600;
}
</style>
