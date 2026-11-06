<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  Goods,
  List,
  Money,
  Coin,
  TrendCharts,
  Van,
  Clock,
  Warning,
  Service,
  ChatDotRound,
  User,
  ArrowRight
} from '@element-plus/icons-vue'
import { getProductList } from '@/api/product'
import { getOrderList } from '@/api/order'
import { getMerchantId } from '@/utils/storage'
import authApi from '@/api/auth'
import unbanApi from '@/api/unbanApplication'
import { displayName } from '@/utils/account'
import { isOwner } from '@/config/permissions'
import SalesChart from './SalesChart.vue'

const router = useRouter()
const loading = ref(false)

// 展示用的动画数字（原来还有一份 stats 原始值，从头到尾没被读过，已删）
const display = reactive({
  productCount: 0,
  orderCount: 0,
  totalSales: 0,
  pendingShipCount: 0,
  totalProfit: 0
})

const recentOrders = ref([])
const lowStockProducts = ref([])

// 金额千分位 + 两位小数（¥ 符号由模板拼）
const formatMoney = (n) =>
  Number(n || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

// 欢迎语里的称呼：名称（商家 = 店铺名）→ 账号名。
// 用 computed 而非在 setup 里直接取一次 —— 资料是布局挂载后才拉到的，
// 直接取会永远停在账号名上
const username = computed(() => displayName())
// 商家身份取「有效商家 id」（员工账号 = 所属店主），不能直接用账号自己的 id
const userId = getMerchantId()
// 是否为店主（商家主账号）：isOwner 由 @/config/permissions 维护，
// 它在登录时用后端 user.isOwner 或 merchantId 判定并持久化，比「本地有无 merchantId」可靠得多
// （merchantId 在登录时对所有商家账号都会被写入，店员存的是店主 id）

// 数字滚动动画（金额传 decimals=2，否则动画过程会被取整、末尾再跳成小数）
const animateNumber = (key, target, duration = 800, decimals = 0) => {
  const start = display[key]
  const startTime = performance.now()
  const factor = 10 ** decimals
  const step = (now) => {
    const progress = Math.min((now - startTime) / duration, 1)
    // easeOutQuart
    const eased = 1 - Math.pow(1 - progress, 4)
    display[key] = Math.round((start + (target - start) * eased) * factor) / factor
    if (progress < 1) {
      requestAnimationFrame(step)
    } else {
      display[key] = target
    }
  }
  requestAnimationFrame(step)
}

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

const getStockCount = (product) =>
  Number(product?.stock || 0) +
  (Array.isArray(product?.specs)
    ? product.specs.reduce((sum, spec) => sum + Number(spec?.stock || 0), 0)
    : 0)

const getLowStockSpecs = (product) =>
  Array.isArray(product?.specs)
    ? product.specs.filter((spec) => Number(spec?.stock ?? 0) < 15)
    : []

const stockWarningText = (product) => {
  const lowSpecs = getLowStockSpecs(product)
  if (lowSpecs.length) {
    const spec = lowSpecs[0]
    const suffix = lowSpecs.length > 1 ? ` 等${lowSpecs.length}种` : ''
    return `${spec.name || '未命名品种'} ${Number(spec.stock) || 0}${suffix}`
  }
  const stock = getStockCount(product)
  return stock === 0 ? '缺货' : `仅剩${stock}`
}

const stockWarningType = (product) =>
  getStockCount(product) === 0 ||
  getLowStockSpecs(product).some((spec) => Number(spec.stock ?? 0) === 0)
    ? 'danger'
    : 'warning'

const fetchStats = async () => {
  loading.value = true
  try {
    const [productRes, orderRes] = await Promise.all([
      getProductList({ page: 1, pageSize: 1, merchantId: userId }),
      getOrderList({ page: 1, pageSize: 1000, merchantId: userId })
    ])

    const productCount = productRes?.total ?? 0
    const orders = orderRes?.list ?? []
    const orderCount = orderRes?.total ?? 0
    // 累计销售额口径：除「已取消 / 已退款」外的所有订单金额合计。
    // 原实现只累加「已完成」，但订单常见状态是长期停在待发货/待收货，
    // 于是这个数字会一直停在 0，看起来就像根本没显示出来。
    // 退款完成的订单钱已退回，算进销售额就是虚高。
    const totalSales = orders
      .filter((o) => o.status !== '已取消' && o.status !== '已退款')
      .reduce((sum, o) => sum + Number(o.totalAmount || o.price * o.quantity || 0), 0)
    const pendingShipCount = orders.filter((o) => o.status === '待发货').length

    // 触发动画
    animateNumber('productCount', productCount)
    animateNumber('orderCount', orderCount)
    animateNumber('totalSales', totalSales, 800, 2)
    animateNumber('pendingShipCount', pendingShipCount)

    // 最近 5 笔订单（按时间倒序）
    recentOrders.value = orders
      .slice()
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 5)

    // 低库存商品（库存 < 20）需额外查询；「累计利润」也依赖这份全量商品列表
    // （用每件商品的毛利率给订单行折算纯利），一次查询两处复用
    let totalProfit = 0
    if (productCount > 0) {
      const allProducts = await getProductList({
        page: 1,
        pageSize: 1000,
        merchantId: userId
      })
      const products = allProducts?.list ?? []
      // 利润口径与累计销售额一致（除 已取消/已退款）：单笔纯利 = 金额 × 对应商品毛利率。
      // 商品已删/毛利率缺失按 0 处理，与后端统计 LEFT JOIN 的口径一致
      const marginByProduct = new Map(
        products.map((p) => [Number(p.id), Number(p.margin) || 0])
      )
      totalProfit = orders
        .filter((o) => o.status !== '已取消' && o.status !== '已退款')
        .reduce(
          (sum, o) =>
            sum +
            (Number(o.totalAmount || o.price * o.quantity || 0) *
              (marginByProduct.get(Number(o.productId)) || 0)) /
              100,
          0
        )
      lowStockProducts.value = products
        .filter((p) => getStockCount(p) < 20 || getLowStockSpecs(p).length > 0)
        .slice(0, 5)
    } else {
      lowStockProducts.value = []
    }
    animateNumber('totalProfit', totalProfit, 800, 2)
  } catch (e) {
    // 拦截器已提示
  } finally {
    loading.value = false
  }
}

const go = (path) => router.push(path)

const goToProduct = () => router.push('/merchant/products')

const formatTime = (t) => {
  if (!t) return '-'
  const d = new Date(t)
  const now = new Date()
  const diff = (now - d) / 1000
  if (diff < 60) return '刚刚'
  if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`
  if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`
  return d.toLocaleDateString('zh-CN')
}

/* ================= 账号封禁提示 / 解禁申请 =================
   封禁 = users.isActive:false。⚠ Token 里不带启用状态、后端 JwtStrategy 也不查库，
   所以「登着的时候被管理员封禁」不会自己掉线 —— 只能靠 profile 接口发现，
   这里就是那条兜底路径（登录时被拦下的情形在登录页处理）。 */
const banInfo = ref(null) // { isActive, banReason, bannedAt }
const myUnbanApp = ref(null) // 最新一条解禁申请，用来区分「未申请 / 审核中 / 已驳回」

const unbanVisible = ref(false)
const unbanSubmitting = ref(false)
const unbanFormRef = ref(null)
const unbanForm = reactive({ reason: '', phone: '' })

const unbanRules = {
  reason: [{ required: true, message: '请填写申请说明', trigger: 'blur' }],
  phone: [
    {
      // 选填：空着走后端兜底（用账号手机号）。默认的 pattern 规则会把空串判成不合法
      validator: (_rule, value, callback) => {
        const v = String(value || '').trim()
        if (!v) return callback()
        return /^1[3-9]\d{9}$/.test(v)
          ? callback()
          : callback(new Error('请填写 11 位有效的手机号'))
      },
      trigger: 'blur'
    }
  ]
}

// 横幅文案随申请进度切换：审核中就不再让商家重复提交同一份申请
const banBanner = computed(() => {
  if (!banInfo.value || banInfo.value.isActive !== false) return null
  const app = myUnbanApp.value
  // 驳回后重新提交是**在同一张单子上改**（单号、首次提交时间都不变），
  // 所以「最近提交时间」要看 lastSubmittedAt、「交过几次」要看 submitCount。
  const submitTimes = Number(app?.submitCount) || 1
  if (app?.status === 'pending') {
    return {
      tone: 'pending',
      title: '解禁申请审核中',
      desc:
        `申请单号 ${app.applicationNo}，` +
        (submitTimes > 1 ? `第 ${submitTimes} 次提交，` : '') +
        `提交于 ${formatTime(app.lastSubmittedAt || app.createdAt)}，请耐心等待管理员审核。`,
      action: ''
    }
  }
  if (app?.status === 'rejected') {
    return {
      tone: 'rejected',
      title: '解禁申请未通过',
      desc:
        (app.reviewRemark || '管理员未填写驳回理由') +
        (submitTimes > 1 ? `（已提交 ${submitTimes} 次）` : ''),
      action: '重新提交申请'
    }
  }
  return {
    tone: 'banned',
    title: '账号已被封禁',
    desc: banInfo.value.banReason || '管理员未填写具体理由',
    action: '提交解禁申请'
  }
})

const fetchBanStatus = async () => {
  try {
    const res = await authApi.profile()
    banInfo.value = res || null
    if (res && res.isActive === false) {
      const mine = await unbanApi.getMine()
      // 后端已按 createdAt 倒序，取第一条即最新
      myUnbanApp.value = (mine?.list || [])[0] || null
    } else {
      myUnbanApp.value = null
    }
  } catch (e) {
    // 拦截器已提示；这里失败就当作没有封禁信息，不打扰商家正常使用
  }
}

const openUnban = () => {
  unbanForm.reason = ''
  unbanForm.phone = ''
  unbanVisible.value = true
  unbanFormRef.value?.clearValidate?.()
}

const submitUnban = async () => {
  const valid = await unbanFormRef.value?.validate().catch(() => false)
  if (!valid || unbanSubmitting.value) return
  unbanSubmitting.value = true
  try {
    const res = await unbanApi.submit({
      reason: unbanForm.reason.trim(),
      phone: unbanForm.phone.trim() || undefined
    })
    unbanVisible.value = false
    // 重新提交时后端仍返回原来那张单（单号没变），文案上说清楚免得商家以为出错了
    ElMessage.success(
      `${Number(res?.submitCount) > 1 ? '已重新提交' : '解禁申请已提交'}（单号 ${
        res?.applicationNo || '—'
      }），请等待管理员审核`
    )
    // 立刻回读一次，横幅切成「审核中」，避免商家以为没提交上又点一遍
    await fetchBanStatus()
  } catch (e) {
    // 错误提示由响应拦截器统一处理（如「已提交过申请，请等待审核」）
  } finally {
    unbanSubmitting.value = false
  }
}

onMounted(() => {
  fetchStats()
  fetchBanStatus()
})
</script>

<template>
  <div class="dashboard" v-loading="loading">
    <!-- 账号被封禁：横幅提示 + 解禁申请入口（未封禁时整块不渲染） -->
    <div v-if="banBanner" class="ban-banner" :class="`is-${banBanner.tone}`">
      <el-icon class="ban-icon"><Warning /></el-icon>
      <div class="ban-body">
        <div class="ban-title">{{ banBanner.title }}</div>
        <div class="ban-desc">{{ banBanner.desc }}</div>
      </div>
      <el-button
        v-if="banBanner.action"
        class="ban-action"
        type="danger"
        @click="openUnban"
      >
        {{ banBanner.action }}
      </el-button>
    </div>

    <!-- 欢迎横幅 -->
    <div class="welcome-banner">
      <div class="welcome-text">
        <h2>欢迎回来，{{ username }}</h2>
        <p>这里是您的商家工作台，关注您的商品与订单动态</p>
      </div>
      <div class="welcome-icon">
        <el-icon><TrendCharts /></el-icon>
      </div>
    </div>

    <!-- 统计卡片（纯展示，不承担跳转） -->
    <div class="stat-cards">
      <div class="stat-card product">
        <div class="stat-top">
          <span class="stat-label">在售商品</span>
          <span class="stat-icon">
            <el-icon><Goods /></el-icon>
          </span>
        </div>
        <div class="stat-value">{{ display.productCount }}</div>
      </div>

      <div class="stat-card order">
        <div class="stat-top">
          <span class="stat-label">订单总数</span>
          <span class="stat-icon">
            <el-icon><List /></el-icon>
          </span>
        </div>
        <div class="stat-value">{{ display.orderCount }}</div>
      </div>

      <div class="stat-card sales">
        <div class="stat-top">
          <span class="stat-label">累计销售额</span>
          <span class="stat-icon">
            <el-icon><Money /></el-icon>
          </span>
        </div>
        <div class="stat-value money">¥{{ formatMoney(display.totalSales) }}</div>
      </div>

      <div class="stat-card pending">
        <div class="stat-top">
          <span class="stat-label">待发货</span>
          <span class="stat-icon">
            <el-icon><Van /></el-icon>
          </span>
        </div>
        <div class="stat-value">{{ display.pendingShipCount }}</div>
      </div>

      <!-- 累计利润：只有店主（非员工账号）可见，店员不展示 -->
      <div v-if="isOwner" class="stat-card profit" title="纯利 ≈ 销售额 × 毛利率">
        <div class="stat-top">
          <span class="stat-label">累计利润</span>
          <span class="stat-icon">
            <el-icon><Coin /></el-icon>
          </span>
        </div>
        <div class="stat-value money">¥{{ formatMoney(display.totalProfit) }}</div>
      </div>
    </div>

    <!-- 销售额统计图（仅看自家店铺） -->
    <SalesChart class="chart-panel" />

    <!-- 双栏：最近订单 + 低库存预警 -->
    <div class="dual-panel">
      <!-- 最近订单：只做展示，不承担跳转 -->
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">
            <span class="title-bar"></span>
            最近订单
          </div>
        </div>
        <div v-if="recentOrders.length === 0" class="empty-state">
          <el-icon class="empty-icon"><List /></el-icon>
          <p>暂无订单数据</p>
          <p class="empty-tip">买家下单后会出现在这里，可到「订单列表」查看进展</p>
        </div>
        <div v-else class="order-list">
          <div
            v-for="order in recentOrders"
            :key="order.id"
            class="order-item"
          >
            <div class="order-info">
              <div class="order-no">{{ order.orderNo || `#${order.id}` }}</div>
              <div class="order-time">
                <el-icon><Clock /></el-icon>
                {{ formatTime(order.createdAt) }}
              </div>
            </div>
            <div class="order-meta">
              <span class="order-amount">¥{{ formatMoney(order.totalAmount || order.price * order.quantity || 0) }}</span>
              <el-tag size="small" :type="statusTagType(order.status)">{{ order.status }}</el-tag>
            </div>
          </div>
        </div>
      </div>

      <!-- 低库存预警 -->
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">
            <span class="title-bar"></span>
            库存预警
            <span v-if="lowStockProducts.length" class="warn-badge">{{ lowStockProducts.length }}</span>
          </div>
          <el-button link type="primary" @click="go('/merchant/products')">
            去补充
          </el-button>
        </div>
        <div v-if="lowStockProducts.length === 0" class="empty-state">
          <el-icon class="empty-icon"><Goods /></el-icon>
          <p>库存充足，暂无预警</p>
        </div>
        <div v-else class="stock-list">
          <div
            v-for="p in lowStockProducts"
            :key="p.id"
            class="stock-item"
            @click="goToProduct()"
          >
            <div class="stock-name">{{ p.name }}</div>
            <el-tag
              size="small"
              :type="stockWarningType(p)"
            >
              {{ stockWarningText(p) }}
            </el-tag>
          </div>
        </div>
      </div>
    </div>

    <!-- 快捷操作 -->
    <div class="panel">
      <div class="panel-title">
        <span class="title-bar"></span>
        快捷操作
      </div>
      <div class="quick-actions">
        <div class="action-card" @click="go('/merchant/products')">
          <div class="action-icon product">
            <el-icon><Goods /></el-icon>
          </div>
          <div class="action-text">
            <div class="action-name">管理商品</div>
            <div class="action-desc">维护在售商品信息</div>
          </div>
          <el-icon class="action-arrow"><ArrowRight /></el-icon>
        </div>
        <div class="action-card" @click="go('/merchant/orders')">
          <div class="action-icon order">
            <el-icon><Van /></el-icon>
          </div>
          <div class="action-text">
            <div class="action-name">处理订单</div>
            <div class="action-desc">发货与订单管理</div>
          </div>
          <el-icon class="action-arrow"><ArrowRight /></el-icon>
        </div>
        <div class="action-card" @click="go('/merchant/aftersales')">
          <div class="action-icon aftersales">
            <el-icon><Service /></el-icon>
          </div>
          <div class="action-text">
            <div class="action-name">售后处理</div>
            <div class="action-desc">同意退款与售后答疑</div>
          </div>
          <el-icon class="action-arrow"><ArrowRight /></el-icon>
        </div>
        <div v-if="isOwner" class="action-card" @click="go('/merchant/staff')">
          <div class="action-icon staff">
            <el-icon><User /></el-icon>
          </div>
          <div class="action-text">
            <div class="action-name">店员管理</div>
            <div class="action-desc">添加店员与分配账号</div>
          </div>
          <el-icon class="action-arrow"><ArrowRight /></el-icon>
        </div>
        <div class="action-card" @click="go('/merchant/messages')">
          <div class="action-icon message">
            <el-icon><ChatDotRound /></el-icon>
          </div>
          <div class="action-text">
            <div class="action-name">消息中心</div>
            <div class="action-desc">查看系统通知与留言</div>
          </div>
          <el-icon class="action-arrow"><ArrowRight /></el-icon>
        </div>
      </div>
    </div>

    <!-- 提交解禁申请 -->
    <el-dialog
      v-model="unbanVisible"
      width="480px"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
      class="unban-dialog"
    >
      <template #header>
        <div class="unban-header">
          <el-icon class="unban-icon"><Warning /></el-icon>
          <div class="unban-titles">
            <h3>提交解禁申请</h3>
            <p>说明整改情况，管理员审核通过后账号即解除封禁</p>
          </div>
        </div>
      </template>

      <div v-if="banInfo?.banReason" class="unban-reason">
        <span class="unban-reason-label">封禁理由</span>
        <p class="unban-reason-text">{{ banInfo.banReason }}</p>
      </div>

      <el-form
        ref="unbanFormRef"
        :model="unbanForm"
        :rules="unbanRules"
        label-position="top"
      >
        <el-form-item label="申请说明" prop="reason">
          <el-input
            v-model="unbanForm.reason"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
            placeholder="说明整改情况或申诉理由，管理员会据此审核"
          />
        </el-form-item>
        <el-form-item label="联系电话（选填）" prop="phone">
          <el-input
            v-model="unbanForm.phone"
            maxlength="11"
            placeholder="便于管理员联系你，留空则使用账号手机号"
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="unbanVisible = false">取消</el-button>
        <el-button type="primary" :loading="unbanSubmitting" @click="submitUnban">
          提交申请
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.dashboard {
  width: 100%;
  max-width: none;
  min-height: calc(100vh - 140px);
  margin: 0;
}

/* ---------- 账号封禁横幅 ----------
   三种色调对应三种进度：已封禁（红）/ 上次被驳回（琥珀）/ 审核中（蓝） */
.ban-banner {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 20px;
  margin-bottom: 18px;
  border-radius: var(--r-lg);
  border: 1px solid;
  box-shadow: var(--sh-sm);
}

.ban-banner.is-banned {
  background: #fef4f3;
  border-color: #f8d3cf;
}

.ban-banner.is-rejected {
  background: #fff8ec;
  border-color: #f7e0bd;
}

.ban-banner.is-pending {
  background: #f2f7ff;
  border-color: #d6e4fb;
}

.ban-icon {
  font-size: calc(24px * var(--fs-scale));
  flex-shrink: 0;
}

.ban-banner.is-banned .ban-icon { color: #e8544f; }
.ban-banner.is-rejected .ban-icon { color: #e59b30; }
.ban-banner.is-pending .ban-icon { color: #2f80ed; }

.ban-body {
  flex: 1;
  min-width: 0;
}

.ban-title {
  font-size: calc(15px * var(--fs-scale));
  font-weight: 700;
  color: var(--t-1);
}

.ban-desc {
  margin-top: 4px;
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--t-3);
  line-height: 1.6;
  word-break: break-word;
}

.ban-action {
  flex-shrink: 0;
}

/* ---------- 解禁申请弹窗（teleport 到 body，但类名写在模板里，scoped 依然命中） ---------- */
.unban-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.unban-icon {
  font-size: calc(28px * var(--fs-scale));
  color: #e8544f;
  flex-shrink: 0;
}

.unban-titles {
  min-width: 0;
}

.unban-titles h3 {
  margin: 0 0 3px;
  font-size: calc(17px * var(--fs-scale));
  font-weight: 700;
  color: var(--t-1);
}

.unban-titles p {
  margin: 0;
  font-size: calc(12.5px * var(--fs-scale));
  color: var(--t-3);
}

.unban-reason {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px 14px;
  margin-bottom: 18px;
  border-radius: 10px;
  background: #fef5f4;
  border: 1px solid #fbdcd8;
}

.unban-reason-label {
  flex-shrink: 0;
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 700;
  color: #d94a44;
  line-height: 1.6;
}

.unban-reason-text {
  margin: 0;
  font-size: calc(12.5px * var(--fs-scale));
  color: #7a4a47;
  line-height: 1.6;
  word-break: break-word;
}

@media (max-width: 768px) {
  .ban-banner {
    flex-wrap: wrap;
  }

  .ban-action {
    width: 100%;
  }
}

/* ---------- 欢迎横幅 ---------- */
.welcome-banner {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 26px 30px;
  margin-bottom: 18px;
  border-radius: var(--r-lg);
  color: #fff;
  overflow: hidden;
  background: linear-gradient(118deg, #1e40af 0%, #2563eb 55%, #3b82f6 100%);
  box-shadow: 0 16px 34px -18px rgba(30, 64, 175, 0.6);
}

/* 网格纹理，和登录页的背景纹理呼应 */
.welcome-banner::before {
  content: '';
  position: absolute;
  inset: 0;
  opacity: 0.35;
  background-image: linear-gradient(rgba(255, 255, 255, 0.1) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.1) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: linear-gradient(115deg, black, transparent 68%);
  -webkit-mask-image: linear-gradient(115deg, black, transparent 68%);
}

/* 右下角浅蓝光斑，让蓝色横幅有呼吸感 */
.welcome-banner::after {
  content: '';
  position: absolute;
  right: -80px;
  bottom: -120px;
  width: 280px;
  height: 280px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(147, 197, 253, 0.38), transparent 66%);
}

.welcome-text {
  position: relative;
  z-index: 1;
  min-width: 0;
}

.welcome-text h2 {
  margin: 0 0 7px;
  font-size: calc(21px * var(--fs-scale));
  font-weight: 700;
  letter-spacing: 0.3px;
}

.welcome-text p {
  margin: 0;
  font-size: calc(13.5px * var(--fs-scale));
  color: rgba(255, 255, 255, 0.78);
}

.welcome-icon {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  width: 62px;
  height: 62px;
  display: grid;
  place-items: center;
  font-size: calc(29px * var(--fs-scale));
  color: #fff;
}

/* ---------- 统计卡 ---------- */
.stat-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(calc(196px * var(--fs-scale)), 1fr));
  gap: 12px;
  margin-bottom: 18px;
}

/* 销售额统计图面板：统计卡与双栏之间，独立成行 */
.chart-panel {
  margin-bottom: 18px;
}

/* KPI 卡：标签在上、数字在下，右上角是浅色图标片，避免整块高饱和色压住信息 */
.stat-card {
  position: relative;
  overflow: hidden;
  padding: 16px 17px 18px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-sm);
  /* 统计卡不承担跳转：只加深阴影，不上浮、不给 pointer */
  transition: box-shadow 0.26s var(--ease), border-color 0.26s var(--ease);
}

.stat-card.product {
  --stat-accent: #2563eb;
  --stat-glow: rgba(37, 99, 235, 0.12);
}
.stat-card.order {
  --stat-accent: #0284c7;
  --stat-glow: rgba(2, 132, 199, 0.12);
}
.stat-card.sales {
  --stat-accent: #4f46e5;
  --stat-glow: rgba(79, 70, 229, 0.12);
}
.stat-card.pending {
  --stat-accent: #3b82f6;
  --stat-glow: rgba(59, 130, 246, 0.12);
}
.stat-card.profit {
  --stat-accent: #0891b2;
  --stat-glow: rgba(8, 145, 178, 0.12);
}

/* 右上角一层极淡的同色光晕，给白卡一点可看的层次 */
.stat-card::after {
  content: '';
  position: absolute;
  top: -58px;
  right: -46px;
  width: 132px;
  height: 132px;
  border-radius: 50%;
  background: radial-gradient(circle, var(--stat-glow), transparent 70%);
  pointer-events: none;
}

.stat-card:hover {
  box-shadow: var(--sh-md);
  border-color: var(--c-brand-200);
}

.stat-top {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.stat-label {
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 500;
  color: var(--t-3);
  letter-spacing: 0.2px;
}

/* 纯线性图标：不套底色块，只保留线条和单色 */
.stat-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  font-size: calc(22px * var(--fs-scale));
  color: var(--stat-accent);
}

.stat-value {
  position: relative;
  z-index: 1;
  margin-top: 12px;
  font-size: calc(26px * var(--fs-scale));
  font-weight: 800;
  line-height: 1.12;
  color: var(--t-1);
  letter-spacing: -0.4px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 金额位数多，单独缩一档字号，避免 ¥ 金额被省略号截断 */
.stat-value.money {
  font-size: calc(22px * var(--fs-scale));
  letter-spacing: -0.6px;
}

.dual-panel {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-bottom: 18px;
}

@media (max-width: 768px) {
  .dual-panel {
    grid-template-columns: 1fr;
  }
}

/* ---------- 面板 ---------- */
.panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  padding: 20px;
  box-shadow: var(--sh-sm);
  margin-bottom: 18px;
}

.dual-panel .panel {
  margin-bottom: 0;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: calc(15.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.title-bar {
  width: 3px;
  height: 15px;
  border-radius: 2px;
  background: linear-gradient(180deg, #60a5fa, #2563eb);
}

.warn-badge {
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 8px;
  border-radius: 999px;
  background: #feeded;
  color: var(--c-danger);
  font-size: calc(12px * var(--fs-scale));
  font-weight: 600;
}

.empty-state {
  text-align: center;
  padding: 34px 0;
  color: var(--t-4);
}

.empty-icon {
  font-size: calc(38px * var(--fs-scale));
  margin-bottom: 10px;
  color: #dfe6f0;
}

.empty-state p {
  margin: 0;
  font-size: calc(13px * var(--fs-scale));
}

.empty-tip {
  margin-top: 6px !important;
  font-size: calc(12px * var(--fs-scale)) !important;
  color: var(--t-4);
}

/* ---------- 最近订单 ---------- */
.order-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

/* 最近订单是纯展示列表：不加 pointer、不给 hover 反白，
   这样和「可点击」的库存预警列表在交互反馈上能一眼区分开 */
.order-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 10px;
  border-radius: var(--r-sm);
}

.order-info {
  min-width: 0;
  flex: 1;
}

.order-no {
  font-size: calc(13.5px * var(--fs-scale));
  color: var(--t-1);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.order-time {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 3px;
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-4);
}

.order-meta {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-shrink: 0;
}

.order-amount {
  font-size: calc(14px * var(--fs-scale));
  font-weight: 700;
  color: var(--c-danger);
  font-variant-numeric: tabular-nums;
}

/* ---------- 库存预警 ---------- */
.stock-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.stock-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 10px;
  border-radius: var(--r-sm);
  cursor: pointer;
  transition: background-color 0.2s var(--ease);
}

.stock-item:hover {
  background: var(--c-brand-50);
}

.stock-name {
  font-size: calc(13.5px * var(--fs-scale));
  color: var(--t-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 200px;
}

/* ---------- 快捷操作 ---------- */
.quick-actions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(calc(200px * var(--fs-scale)), 1fr));
  gap: 12px;
}

.action-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  cursor: pointer;
  transition: background-color 0.24s var(--ease), border-color 0.24s var(--ease),
    transform 0.24s var(--ease), box-shadow 0.24s var(--ease);
}

.action-card:hover {
  background: linear-gradient(180deg, #ffffff, #f8fbff);
  border-color: var(--c-brand-200);
  transform: translateY(-2px);
  box-shadow: 0 14px 28px -22px rgba(21, 46, 84, 0.4);
}

.action-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: calc(21px * var(--fs-scale));
  flex-shrink: 0;
}

/* 与上方 KPI 卡同一套线性图标，只靠线条颜色区分 */
.action-icon.product {
  color: #2563eb;
}
.action-icon.order {
  color: #0284c7;
}
.action-icon.aftersales {
  color: #4f46e5;
}
.action-icon.staff {
  color: #3b82f6;
}
.action-icon.message {
  color: #0891b2;
}

.action-text {
  flex: 1;
  min-width: 0;
}

.action-arrow {
  flex-shrink: 0;
  font-size: 15px;
  color: #b9c7db;
  transition: transform 0.24s var(--ease), color 0.24s var(--ease);
}

.action-card:hover .action-arrow {
  color: var(--c-brand);
  transform: translateX(3px);
}

.action-name {
  font-size: calc(14px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.action-desc {
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
  margin-top: 2px;
}
</style>
