<script lang="js" setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { getOrderList, getOrderDetail, updateOrderStatus, deleteOrder } from '@/api/order'
import { getUserInfo } from '@/api/user'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search, Refresh, View, InfoFilled } from '@element-plus/icons-vue'
import { formatTime } from '@/utils/format'
import { loadPageSize, savePageSize } from '@/utils/tablePrefs'
import { resolveImage } from '@/utils/image'

const router = useRouter()

// 查询参数
const queryParams = reactive({
  orderNo: '',
  status: '',
  page: 1,
  // 每页条数沿用上次的选择（存 localStorage）
  pageSize: loadPageSize()
})

// 表格数据
const tableData = ref([])
const total = ref(0)
const loading = ref(false)

// 状态筛选选项。
// ⚠ 必须和实体里的状态枚举逐一对齐：orders.status 还有「待售后 / 已退款」两态
//   （买家申请售后 → 待售后；退款类售后完成 → 已退款）。此前下拉里没有它们，
//   管理员根本没法筛出这类单子。
const statusOptions = [
  { label: '全部', value: '' },
  { label: '待付款', value: '待付款' },
  { label: '待发货', value: '待发货' },
  { label: '待收货', value: '待收货' },
  { label: '已完成', value: '已完成' },
  { label: '待售后', value: '待售后' },
  { label: '已退款', value: '已退款' },
  { label: '已取消', value: '已取消' }
]

// 状态 → tag 颜色映射（同样补齐售后两态，否则它们会掉成默认灰、和「待发货」分不出来）
const statusTagType = {
  '待付款': 'warning',
  '待发货': 'info',
  '待收货': 'primary',
  '已完成': 'success',
  '待售后': 'warning',
  '已退款': 'danger',
  '已取消': 'danger'
}

const getStatusType = (status) => statusTagType[status] || 'info'

// 支付方式：后端存的是英文标识（微信支付那套），这里翻成中文再显示
const paymentText = (method) => {
  if (!method) return '—'
  const map = {
    wechat: '微信支付',
    wxpay: '微信支付',
    alipay: '支付宝',
    card: '银行卡',
    balance: '余额支付'
  }
  return map[String(method).toLowerCase()] || method
}

// 支付单号实际是「PAY + 毫秒时间戳」，顺带把成交时刻解出来（比 createdAt 更接近真实付款时间）
const PAY_NO_TIME = /^PAY(\d{10,})$/
const payTime = (paymentNo) => {
  const m = PAY_NO_TIME.exec(String(paymentNo || ''))
  if (!m) return ''
  const ts = new Date(Number(m[1]))
  return Number.isNaN(ts.getTime()) ? '' : formatTime(ts)
}

// 买家下单距今多久：显示成「x 分钟 / 小时 / 天前」，比绝对时间更容易判断新旧
const fromNow = (value) => {
  if (!value) return ''
  // 接口给的是 UTC 串（库里存本地时间，TypeORM 序列化后就是带 Z 的 ISO），
  // new Date() 解析出来已经是正确时刻，**不要再手动 +8 小时** ——
  // 多加 8 小时会让 8 小时内的单子全显示「刚刚」、更早的也少算 8 小时
  // （实测：下单 24.6 小时前被算成 16 小时前）。
  const real = new Date(value)
  if (Number.isNaN(real.getTime())) return ''
  const diff = Date.now() - real.getTime()
  if (diff < 0) return '刚刚'
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return '刚刚'
  if (mins < 60) return `${mins} 分钟前`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} 小时前`
  return `${Math.floor(hours / 24)} 天前`
}

// 买家展示名：昵称优先，其次用户名（两者都没有就退回 ID）
const buyerName = (row) => row?.user?.nickname || row?.user?.username || ''

// 买家的补充识别信息（手机号或邮箱），列表里用来区分重名
const buyerExtra = (row) => row?.user?.phone || row?.user?.email || ''

// 收货地址拼成一行；地址被买家删掉时后端给 null，这里给出明确文案
const addressText = (row) => {
  const a = row?.address
  if (!a) return ''
  return [a.province, a.city, a.district, a.detail].filter(Boolean).join('')
}

// 收货电话缺失时退回买家账号上的手机号
const receiverPhone = (row) => row?.address?.phone || row?.user?.phone || ''

// 金额格式化
const formatMoney = (n) => {
  const num = Number(n || 0)
  return `¥${num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// 金额千分位（详情页金额动辄几万，位数一多容易看错）
const formatMoneyFull = (n) => {
  const num = Number(n || 0)
  return `¥${num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// 获取订单列表
const fetchList = async () => {
  loading.value = true
  try {
    const res = await getOrderList(queryParams)
    tableData.value = res?.list || []
    total.value = res?.total || 0
  } catch (e) {
    // 错误已由响应拦截器统一处理
  } finally {
    loading.value = false
  }
}

// 搜索
const handleSearch = () => {
  queryParams.page = 1
  fetchList()
}

// 重置
const handleReset = () => {
  queryParams.orderNo = ''
  queryParams.status = ''
  queryParams.page = 1
  fetchList()
}

// 分页变化
const handleSizeChange = (size) => {
  queryParams.pageSize = size
  queryParams.page = 1
  savePageSize(size)
  fetchList()
}

const handleCurrentChange = (page) => {
  queryParams.page = page
  fetchList()
}

// 详情弹窗
const detailVisible = ref(false)
const detailData = ref({})
const detailLoading = ref(false)

// 点开先用手上的列表数据立刻渲染（不转圈），再拉一次详情把字段补全。
// 列表和详情接口现在都会带买家/地址，理论上数据一致；这里仍以后端详情为准，
// 万一以后列表裁剪了字段，弹窗也不会半残。
const handleView = async (row) => {
  detailData.value = { ...row }
  detailVisible.value = true
  detailLoading.value = true
  try {
    const res = await getOrderDetail(row.id)
    if (res) detailData.value = { ...row, ...res }
  } catch (e) {
    // 详情拉取失败就沿用列表数据，不打断查看
  } finally {
    detailLoading.value = false
  }
  // 店名 / 处理人姓名还要拿 id 再查一次，放到详情渲染之后再补，不拖慢首屏
  resolveExtras(detailData.value)
}

// 收货地址是否缺失（买家把地址删了）
const addressMissing = computed(() => !!detailData.value?.addressId && !detailData.value?.address)

// 买家账号是否已被删除
const buyerMissing = computed(() => !!detailData.value?.userId && !detailData.value?.user)

// 一条订单只买一种商品，只把「同一件商品的金额」加起来才对得上 totalAmount
const goodsSubtotal = computed(() => {
  const order = detailData.value
  if (!order) return 0
  return Number(order.price || 0) * Number(order.quantity || 0)
})

// 只有「已付款之后」的订单才谈得上支付信息，未付款的订单这两项显示 — 更诚实
const hasPayment = computed(() => !!detailData.value?.paymentNo || !!detailData.value?.paymentMethod)

/* ========== 券抵扣 / 商家 / 处理人 的补充信息 ==========
   订单接口只给 merchantId、processedBy 两个裸 id，详情里要显示可读的店名与人名。
   users 接口按 id 单查，加一层 Map 缓存：同一单里「商家」和「处理人」常常是同一个人，
   只请求一次；翻上一单/下一单重复的 id 也不会再打一遍。 */
const merchantInfo = ref(null)
const operatorInfo = ref(null)
const extraLoading = ref(false)
const userCache = new Map()

const resolveUser = async (id) => {
  const uid = Number(id || 0)
  if (!uid) return null
  if (userCache.has(uid)) return userCache.get(uid)
  try {
    const u = await getUserInfo(uid)
    if (u) userCache.set(uid, u)
    return u || null
  } catch (e) {
    // 账号可能已被删除：静默回退成只显示 id，不打断详情查看
    return null
  }
}

const displayName = (u) => (u ? u.nickname || u.username || '' : '')

/** 拉商家店名与状态处理人；结果只在弹窗还停在同一单时才回填，避免快速翻单串数据 */
const resolveExtras = async (order) => {
  merchantInfo.value = null
  operatorInfo.value = null
  if (!order) return
  extraLoading.value = true
  try {
    const [merchant, operator] = await Promise.all([
      resolveUser(order.merchantId),
      resolveUser(order.processedBy)
    ])
    if (detailData.value?.id !== order.id) return
    merchantInfo.value = merchant
    operatorInfo.value = operator
  } finally {
    if (detailData.value?.id === order.id) extraLoading.value = false
  }
}

// 优惠券抵扣：totalAmount 已经是「扣减后实付」，不单独列出来就对不上商品小计
const discountAmount = computed(() => Number(detailData.value?.discountAmount || 0))
const hasDiscount = computed(
  () => !!detailData.value?.couponId || discountAmount.value > 0
)

// 有没有物流痕迹：有快递公司 / 运单号 / 发货时间任一，就该展示物流区
const hasLogistics = computed(() => {
  const d = detailData.value || {}
  return !!(d.carrier || d.trackingNo || d.shippedAt)
})

// 待售后 / 已退款：订单只记状态，售后进度在另一张表 —— 明确指路，别让管理员在订单页干等
const afterSaleTip = computed(() => {
  const s = detailData.value?.status
  if (s === '待售后') {
    return {
      tone: 'warn',
      title: '买家已申请售后，处理动作归商家',
      sub: '管理端对售后只读。点右侧按钮按订单号查看处理进度与商家意见。'
    }
  }
  if (s === '已退款') {
    return {
      tone: 'info',
      title: '该订单已退款，进入终态',
      sub: '退款由售后流程完成；如需核对退款金额与时间，可按订单号查看售后单。'
    }
  }
  return null
})

const goAfterSales = () => {
  // 售后列表的 keyword 同时匹配「售后单号 / 订单号 / 买家名」，带订单号过去直接命中
  router.push({
    path: '/admin/aftersales',
    query: { keyword: detailData.value?.orderNo || '' }
  })
}

// 状态更新（带确认）
const handleStatusChange = (row, newStatus, tip) => {
  ElMessageBox.confirm(tip, '操作确认', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  })
    .then(async () => {
      try {
        await updateOrderStatus(row.id, newStatus)
        ElMessage.success('操作成功')
        fetchList()
      } catch (e) {
        // 错误已由响应拦截器统一处理
      }
    })
    .catch(() => {})
}

// 删除（带确认）
const handleDelete = (row) => {
  ElMessageBox.confirm(`确定删除订单「${row.orderNo}」吗？删除后无法恢复。`, '删除确认', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  })
    .then(async () => {
      try {
        await deleteOrder(row.id)
        ElMessage.success('删除成功')
        fetchList()
      } catch (e) {
        // 错误已由响应拦截器统一处理
      }
    })
    .catch(() => {})
}

/* ========== 发货弹窗（填物流） ==========
   订单原来是「点一下就变待收货」，没有运单号；买家端因此只能写「暂未接入快递接口」。
   现在发货时把 快递公司 + 运单号 一起写进订单，买家才查得到物流。
   两个字段都允许留空（先点发货、单号后补），只是弹窗里明确提示「建议填写」。 */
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

const shipVisible = ref(false)
const shipping = ref(false)
const shipTarget = ref(null)
const shipForm = reactive({ carrier: '', trackingNo: '' })

const openShip = (row) => {
  shipTarget.value = row
  shipForm.carrier = row.carrier || ''
  shipForm.trackingNo = row.trackingNo || ''
  shipVisible.value = true
}

const submitShip = async () => {
  if (shipping.value) return
  shipping.value = true
  const id = shipTarget.value?.id
  try {
    await updateOrderStatus(id, '待收货', {
      carrier: shipForm.carrier.trim() || undefined,
      trackingNo: shipForm.trackingNo.trim() || undefined
    })
    ElMessage.success('已发货')
    shipVisible.value = false
    await fetchList()
    // 详情弹窗正开着同一单就同步刷新，免得还显示「未发货」
    if (detailVisible.value && detailData.value?.id === id) {
      const fresh = await getOrderDetail(id).catch(() => null)
      if (fresh) detailData.value = { ...detailData.value, ...fresh }
    }
  } catch (e) {
    // 错误已由响应拦截器统一处理
  } finally {
    shipping.value = false
  }
}

onMounted(() => {
  fetchList()
})
</script>

<template>
  <div class="orders-page">
    <!-- 搜索筛选栏 -->
    <div class="search-bar">
      <el-form :inline="true" class="search-form">
        <el-form-item label="订单号">
          <el-input
            v-model="queryParams.orderNo"
            placeholder="请输入订单号"
            clearable
            style="width: 220px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="状态">
          <el-select
            v-model="queryParams.status"
            placeholder="全部"
            clearable
            style="width: 160px"
          >
            <el-option
              v-for="opt in statusOptions"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :icon="Search" @click="handleSearch">搜索</el-button>
          <el-button :icon="Refresh" @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 数据表格 -->
    <div class="table-panel">
      <div class="panel-header">
        <span class="panel-title">订单列表</span>
        <div class="total-chip">
          订单总数 <b>{{ total }}</b> 笔
        </div>
      </div>
      <el-table
        v-loading="loading"
        :data="tableData"
        stripe
        style="width: 100%"
        empty-text="暂无订单数据"
      >
        <el-table-column prop="orderNo" label="订单号" min-width="170" show-overflow-tooltip />
        <el-table-column prop="productName" label="商品名" min-width="100" show-overflow-tooltip />
        <el-table-column label="买家" min-width="95" show-overflow-tooltip>
          <template #default="{ row }">
            <!-- 昵称优先，退到用户名；都没有（账号被删）才显示裸 ID -->
            <span v-if="buyerName(row)">{{ buyerName(row) }}</span>
            <span v-else class="muted-text">ID {{ row.userId }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="merchantId" label="商家ID" min-width="75" align="center" />
        <el-table-column label="单价" min-width="110" align="right">
          <template #default="{ row }">{{ formatMoney(row.price) }}</template>
        </el-table-column>
        <el-table-column prop="quantity" label="数量" min-width="55" align="center" />
        <el-table-column label="总金额" min-width="110" align="right">
          <template #default="{ row }">
            <span class="amount-text">{{ formatMoney(row.totalAmount) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="80" align="center">
          <template #default="{ row }">
            <el-tag :type="getStatusType(row.status)" effect="light">
              {{ row.status }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="下单时间" min-width="180">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="175" fixed="right" align="center">
          <template #default="{ row }">
            <el-button type="primary" link :icon="View" @click="handleView(row)">详情</el-button>
            <!-- 待付款 -->
            <el-button
              v-if="row.status === '待付款'"
              type="success"
              link
              @click="handleStatusChange(row, '待发货', '确定将该订单标记为已付款？状态将变为「待发货」')"
            >标记已付款</el-button>
            <el-button
              v-if="row.status === '待付款'"
              type="danger"
              link
              @click="handleStatusChange(row, '已取消', '确定取消该订单吗？取消后无法恢复')"
            >取消订单</el-button>
            <!-- 待发货：发货要填物流单号，走弹窗而不是确认框 -->
            <el-button
              v-if="row.status === '待发货'"
              type="primary"
              link
              @click="openShip(row)"
            >发货</el-button>
            <!-- 待收货 -->
            <el-button
              v-if="row.status === '待收货'"
              type="success"
              link
              @click="handleStatusChange(row, '已完成', '确定确认收货？状态将变为「已完成」')"
            >确认收货</el-button>
            <!-- 已完成 / 已取消 -->
            <el-button
              v-if="row.status === '已完成' || row.status === '已取消'"
              type="danger"
              link
              @click="handleDelete(row)"
            >删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-wrap">
        <el-pagination
          v-model:current-page="queryParams.page"
          v-model:page-size="queryParams.pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>

    <!-- 订单详情弹窗 -->
    <el-dialog
      v-model="detailVisible"
      width="760px"
      align-center
      destroy-on-close
      class="app-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>订单详情</h3>
            <p>订单号：{{ detailData.orderNo || '—' }}</p>
          </div>
          <el-tag :type="getStatusType(detailData.status)" effect="light" size="small">
            {{ detailData.status || '—' }}
          </el-tag>
        </div>
      </template>

      <div v-loading="detailLoading" class="detail-body">
        <!-- ① 买家信息：谁能看单、发给谁，先把人摆出来 -->
        <div class="detail-section-title">
          买家信息
          <span v-if="buyerMissing" class="section-warn">账号已删除</span>
        </div>
        <div v-if="detailData.user" class="buyer-card">
          <el-avatar :size="42" :src="resolveImage(detailData.user.avatar)" class="buyer-avatar">
            {{ String(detailData.user.nickname || detailData.user.username || '?').slice(0, 1) }}
          </el-avatar>
          <div class="buyer-main">
            <div class="buyer-line">
              <span class="buyer-name">{{ buyerName(detailData) || '—' }}</span>
              <span class="buyer-id">ID {{ detailData.user.id }}</span>
            </div>
            <div class="buyer-sub">
              <span>账号 {{ detailData.user.username || '—' }}</span>
              <span v-if="detailData.user.phone">手机 {{ detailData.user.phone }}</span>
              <span v-else-if="detailData.user.email">邮箱 {{ detailData.user.email }}</span>
            </div>
          </div>
        </div>
        <el-alert
          v-else-if="buyerMissing"
          type="warning"
          :closable="false"
          show-icon
          :title="`买家账号（ID ${detailData.userId}）已被删除，仅保留订单快照`"
        />

        <!-- ② 收货信息：发货用 -->
        <div class="detail-section-title">
          收货信息
          <span v-if="addressMissing" class="section-warn">地址已删除</span>
        </div>
        <el-descriptions v-if="detailData.address" :column="2" border class="detail-desc">
          <el-descriptions-item label="收货人">{{ detailData.address.name || '—' }}</el-descriptions-item>
          <el-descriptions-item label="联系电话">{{ receiverPhone(detailData) || '—' }}</el-descriptions-item>
          <el-descriptions-item label="收货地址" :span="2">
            {{ addressText(detailData) || '—' }}
          </el-descriptions-item>
        </el-descriptions>
        <el-alert
          v-else-if="addressMissing"
          type="warning"
          :closable="false"
          show-icon
          title="买家已删除该收货地址，发货前请与买家重新确认"
        />
        <div v-else class="empty-block">该订单没有关联收货地址</div>

        <!-- ③ 商品快照：下单当时的名称/编号/价格 -->
        <div class="detail-section-title">
          商品信息
          <span class="section-note">下单时的快照，之后商品改价不影响本单</span>
        </div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="商品名称" :span="2">
            {{ detailData.productName || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="商品编号">{{ detailData.productNo || '—' }}</el-descriptions-item>
          <el-descriptions-item label="商品ID">{{ detailData.productId ?? '—' }}</el-descriptions-item>
          <el-descriptions-item label="所选规格">
            <el-tag v-if="detailData.specName" type="info" effect="plain" size="small">
              {{ detailData.specName }}
            </el-tag>
            <span v-else class="muted-text">无规格</span>
          </el-descriptions-item>
          <el-descriptions-item label="商家">
            <template v-if="detailData.merchantId">
              <span v-if="displayName(merchantInfo)" class="merchant-name">
                {{ displayName(merchantInfo) }}
              </span>
              <span v-else-if="extraLoading" class="muted-text">解析中…</span>
              <span class="merchant-id">ID {{ detailData.merchantId }}</span>
            </template>
            <span v-else class="muted-text">—</span>
          </el-descriptions-item>
          <el-descriptions-item label="单价">{{ formatMoneyFull(detailData.price) }}</el-descriptions-item>
          <el-descriptions-item label="数量">× {{ detailData.quantity ?? '—' }}</el-descriptions-item>
        </el-descriptions>

        <!-- ④ 金额：小计 − 券抵扣 = 总额，三项都摆出来才核对得了 -->
        <div class="amount-panel">
          <div class="amount-row">
            <span>商品小计</span>
            <span>{{ formatMoneyFull(goodsSubtotal) }}</span>
          </div>
          <div v-if="hasDiscount" class="amount-row amount-row--discount">
            <span>
              优惠券抵扣
              <span v-if="detailData.couponId" class="coupon-ref">券记录 #{{ detailData.couponId }}</span>
            </span>
            <span class="discount-text">
              {{ discountAmount > 0 ? `−${formatMoneyFull(discountAmount)}` : '—' }}
            </span>
          </div>
          <div class="amount-row amount-row--total">
            <span>
              订单总额
              <span v-if="hasDiscount" class="total-note">已扣券</span>
            </span>
            <span class="amount-text">{{ formatMoneyFull(detailData.totalAmount) }}</span>
          </div>
        </div>

        <!-- ⑤ 支付与时间 -->
        <div class="detail-section-title">支付与时间</div>
        <el-descriptions :column="2" border class="detail-desc">
          <el-descriptions-item label="支付方式">
            <span v-if="hasPayment">{{ paymentText(detailData.paymentMethod) }}</span>
            <span v-else class="muted-text">未支付</span>
          </el-descriptions-item>
          <el-descriptions-item label="支付单号">
            <template v-if="detailData.paymentNo">
              <span class="mono-text">{{ detailData.paymentNo }}</span>
              <span v-if="payTime(detailData.paymentNo)" class="pay-time">
                （{{ payTime(detailData.paymentNo) }}）
              </span>
            </template>
            <span v-else class="muted-text">—</span>
          </el-descriptions-item>
          <el-descriptions-item label="下单时间">
            {{ formatTime(detailData.createdAt) }}
            <span v-if="fromNow(detailData.createdAt)" class="pay-time">
              （{{ fromNow(detailData.createdAt) }}）
            </span>
          </el-descriptions-item>
          <el-descriptions-item label="最后更新">{{ formatTime(detailData.updatedAt) }}</el-descriptions-item>
          <el-descriptions-item label="状态处理人">
            <template v-if="detailData.processedBy">
              <span v-if="displayName(operatorInfo)">{{ displayName(operatorInfo) }}</span>
              <span v-else-if="extraLoading" class="muted-text">解析中…</span>
              <span class="operator-id">ID {{ detailData.processedBy }}</span>
            </template>
            <span v-else class="muted-text">未记录（改状态时才会写入）</span>
          </el-descriptions-item>
          <el-descriptions-item label="订单编号" :span="2">
            <span class="mono-text">{{ detailData.orderNo || '—' }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- ⑤-2 物流：发了货才有，没发就明说没发，不编轨迹 -->
        <div class="detail-section-title">
          物流信息
          <span
            v-if="detailData.status === '待收货' && !detailData.trackingNo"
            class="section-warn"
          >未填运单号</span>
        </div>
        <el-descriptions v-if="hasLogistics" :column="2" border class="detail-desc">
          <el-descriptions-item label="快递公司">
            {{ detailData.carrier || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="运单号">
            <span v-if="detailData.trackingNo" class="mono-text">{{ detailData.trackingNo }}</span>
            <span v-else class="muted-text">商家未填</span>
          </el-descriptions-item>
          <el-descriptions-item label="发货时间">
            {{ detailData.shippedAt ? formatTime(detailData.shippedAt) : '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="确认收货">
            {{ detailData.receivedAt ? formatTime(detailData.receivedAt) : '—' }}
          </el-descriptions-item>
        </el-descriptions>
        <div v-else class="empty-block">
          {{ detailData.status === '待付款' ? '买家尚未付款，未发货' : '商家尚未发货，暂无物流信息' }}
        </div>

        <!-- ⑥ 售后去向：待售后 / 已退款时给一条明确的下一跳 -->
        <div
          v-if="afterSaleTip"
          class="after-sale-tip"
          :class="'is-' + afterSaleTip.tone"
        >
          <el-icon class="ast-icon"><InfoFilled /></el-icon>
          <div class="ast-main">
            <p class="ast-title">{{ afterSaleTip.title }}</p>
            <p class="ast-sub">{{ afterSaleTip.sub }}</p>
          </div>
          <el-button type="primary" link @click="goAfterSales">去售后管理 ›</el-button>
        </div>

        <div v-if="detailData.remark" class="remark-block">
          <span class="remark-label">备注</span>
          <p class="remark-text">{{ detailData.remark }}</p>
        </div>
      </div>

      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 发货弹窗：填快递公司与运单号 -->
    <el-dialog
      v-model="shipVisible"
      width="460px"
      align-center
      destroy-on-close
      class="app-dialog"
    >
      <template #header>
        <div class="dialog-header">
          <span class="dialog-bar"></span>
          <div class="dialog-titles">
            <h3>订单发货</h3>
            <p>订单号：{{ shipTarget?.orderNo || '—' }}</p>
          </div>
        </div>
      </template>

      <el-form label-width="88px">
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
            placeholder="请输入运单号（可留空，之后可在详情里补）"
            maxlength="60"
            clearable
          />
        </el-form-item>
      </el-form>

      <div class="ship-notice">
        填写后买家可在「我的 → 待收货 → 订单详情」看到快递公司与运单号；留空则买家只能看到「商家已发货」。
      </div>

      <template #footer>
        <el-button @click="shipVisible = false">取消</el-button>
        <el-button type="primary" :loading="shipping" @click="submitShip">
          确认发货
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
/* 页面内边距与底色由布局主体（.admin-main）与全局主题统一提供，这里不再重复设置 */
.orders-page {
  box-sizing: border-box;
}

/* 搜索筛选栏 */
.search-bar {
  background: #fff;
  border-radius: 12px;
  padding: 18px 20px 2px 20px;
  margin-bottom: 20px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.search-form .el-form-item {
  margin-bottom: 16px;
}

/* 表格面板 */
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

/* 金额文本 */
.amount-text {
  color: #fa8c16;
  font-weight: 600;
}

/* 表格圆角美化 */
:deep(.el-table) {
  border-radius: 8px;
  overflow: hidden;
}

:deep(.el-table th) {
  background: #fafafa;
  color: #606266;
  font-weight: 600;
}

/* 分页 */
.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

/* 详情弹窗 */
.detail-section-title {
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: #303133;
  margin: 20px 0 12px;
  padding-left: 10px;
  border-left: 3px solid #409eff;
}

/* 弹窗标题栏（与用户管理/商品页保持一致：蓝色竖条 + 主副标题 + 右侧标签） */
.dialog-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.dialog-bar {
  width: 4px;
  height: 34px;
  border-radius: 2px;
  background: linear-gradient(180deg, #409eff, #2563eb);
  flex-shrink: 0;
}

.dialog-titles {
  flex: 1;
  min-width: 0;
}

.dialog-titles h3 {
  margin: 0 0 4px;
  font-size: var(--app-fs-lg);
  font-weight: 600;
  color: #1f2937;
}

.dialog-titles p {
  margin: 0;
  font-size: var(--app-fs-xs);
  color: #909399;
  line-height: 1.4;
}


/* ===== 详情弹窗：分区与卡片 ===== */
.detail-body {
  /* 弹窗高度封顶，超高时只在弹窗内部滚动 —— 弹窗是 teleport 到 body 的，
     不让它无限长把「关闭」按钮推到看不见的地方 */
  max-height: 62vh;
  overflow-y: auto;
  padding-right: 4px;
}

.detail-body .detail-section-title:first-child {
  margin-top: 0;
}

/* 分区标题右侧的补充说明 / 警告 */
.section-warn {
  margin-left: 8px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #fff7e6;
  color: #d46b08;
  font-size: var(--app-fs-xxs);
  font-weight: 400;
  border: 1px solid #ffd591;
}

.section-note {
  margin-left: 8px;
  color: #a8abb2;
  font-size: var(--app-fs-xxs);
  font-weight: 400;
}

/* 买家卡片 */
.buyer-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  background: #f7f9fd;
  border: 1px solid #e8eefb;
}

.buyer-avatar {
  flex-shrink: 0;
  background: #2563eb;
  color: #fff;
  font-weight: 600;
}

.buyer-main {
  min-width: 0;
  flex: 1;
}

.buyer-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.buyer-name {
  font-size: var(--app-fs-md);
  font-weight: 600;
  color: #1f2937;
}

.buyer-id {
  color: #a8abb2;
  font-size: var(--app-fs-xs);
  font-variant-numeric: tabular-nums;
}

.buyer-sub {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 4px;
  color: #6b7280;
  font-size: var(--app-fs-xs);
}

/* 金额面板：小计 + 总额右对齐 */
.amount-panel {
  margin-top: 12px;
  padding: 12px 16px;
  border-radius: 10px;
  background: #fcfdff;
  border: 1px solid #eaeff7;
}

.amount-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 0;
  color: #606266;
  font-size: var(--app-fs-sm);
  font-variant-numeric: tabular-nums;
}

.amount-row--total {
  margin-top: 4px;
  padding-top: 10px;
  border-top: 1px dashed #e4e7ed;
  color: #303133;
  font-weight: 600;
}

.amount-row--total .amount-text {
  font-size: var(--app-fs-lg);
}

/* 券抵扣行：减项用绿色，与总额的橙色区分开 */
.amount-row--discount {
  color: #6b7280;
}

.discount-text {
  color: #16a34a;
  font-weight: 600;
}

/* 券记录号：弱化，别抢金额的视线 */
.coupon-ref {
  margin-left: 6px;
  color: #a8abb2;
  font-size: var(--app-fs-xxs);
}

.total-note {
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 4px;
  background: #fff3e0;
  color: #d46b08;
  font-size: var(--app-fs-xxs);
  font-weight: 400;
}

/* 商家名 + 裸 id：主看店名，id 只用于对账 */
.merchant-name {
  margin-right: 8px;
  color: #303133;
}

.merchant-id,
.operator-id {
  color: #a8abb2;
  font-size: var(--app-fs-xs);
  font-variant-numeric: tabular-nums;
}

/* 售后去向提示条 */
.after-sale-tip {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #fdf8ec;
  border: 1px solid #f5e6c8;
}

.after-sale-tip.is-info {
  background: #f4f8ff;
  border-color: #dbe8ff;
}

.ast-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: #e6a23c;
}

.after-sale-tip.is-info .ast-icon {
  color: #3b6ea5;
}

.ast-main {
  flex: 1;
  min-width: 0;
}

.ast-title {
  margin: 0;
  color: #8a6d3b;
  font-size: var(--app-fs-sm);
  font-weight: 600;
}

.after-sale-tip.is-info .ast-title {
  color: #3b6ea5;
}

.ast-sub {
  margin: 4px 0 0;
  color: #a08b6a;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

.after-sale-tip.is-info .ast-sub {
  color: #6b8aa8;
}

.after-sale-tip :deep(.el-button) {
  flex-shrink: 0;
  margin-top: 1px;
}

/* 发货弹窗提示条 */
.ship-notice {
  margin-top: 4px;
  padding: 9px 12px;
  border-radius: 8px;
  background: #f6f9ff;
  border: 1px solid #dbe8ff;
  color: #3b6ea5;
  font-size: var(--app-fs-xs);
  line-height: 1.6;
}

/* 备注块 */
.remark-block {
  margin-top: 16px;
  padding: 10px 14px;
  border-radius: 10px;
  background: #fafafa;
  border-left: 3px solid #dfe5ee;
}

.remark-label {
  color: #909399;
  font-size: var(--app-fs-xs);
}

.remark-text {
  margin: 4px 0 0;
  color: #4b5563;
  font-size: var(--app-fs-sm);
  line-height: 1.7;
  word-break: break-all;
}

/* 详情里的次要文字 */
.muted-text {
  color: #a8abb2;
}

.mono-text {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-variant-numeric: tabular-nums;
}

.pay-time {
  margin-left: 4px;
  color: #a8abb2;
  font-size: var(--app-fs-xs);
}

.empty-block {
  padding: 14px;
  border-radius: 10px;
  background: #fafafa;
  color: #a8abb2;
  font-size: var(--app-fs-sm);
  text-align: center;
}

/* 详情里的描述表：底色统一，行高不挤 */
.detail-desc :deep(.el-descriptions__label) {
  width: 96px;
  color: #6b7280;
  font-weight: 500;
  background: #fafbfd;
}

.detail-desc :deep(.el-descriptions__content) {
  color: #303133;
}

/* 窄屏：描述表挤成两列会折行折得很难看，详情弹窗收成一列更清楚 */
@media (max-width: 768px) {
  .detail-desc :deep(.el-descriptions__body .el-descriptions__table) {
    table-layout: auto;
  }

  .buyer-sub {
    gap: 8px;
  }
}
</style>
