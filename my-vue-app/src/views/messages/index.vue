<script setup>
/**
 * 消息中心（商家端）
 * ---------------------------------------------------------------------------
 * 左侧是买家会话列表（显示用户名称 + 最后一条 + 未读红点），右侧是聊天窗。
 * 数据来自用户端「联系商家」发出的话题，会话按 (userId, merchantId) 组织，
 * 所以这里只会看到发给本店的买家。
 *
 * 实时性用轮询（5 秒）而不是 WebSocket：本后端没有 ws 网关，为一个客服窗口
 * 引入 socket 服务在模板项目里不划算。轮询只在「最后一条消息变了」时才回拉
 * 聊天记录，避免每 5 秒重渲染一次把用户正在读的位置顶掉。
 */
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useRoute } from 'vue-router'
import { ChatDotRound, Promotion, Refresh, Box, ArrowRight } from '@element-plus/icons-vue'
import {
  getConversations,
  getHistory,
  markConversationRead,
  sendMessage
} from '@/api/message'
import { getOrderDetail } from '@/api/order'
import { reduceUnread, refreshUnread, unreadTotal } from '@/utils/unread'
import { getMerchantId } from '@/utils/storage'

// 工作台「最新消息」面板深链进来时带 ?userId=，直接落到那个会话
const route = useRoute()

// 商家身份取「有效商家 id」（员工账号 = 所属店主），不能直接用账号自己的 id
const merchantId = getMerchantId()

const conversations = ref([])
const activeUserId = ref(null)
const messages = ref([])
const draft = ref('')
const loadingList = ref(false)
const loadingChat = ref(false)
const sending = ref(false)
const refreshing = ref(false)
const isNarrow = ref(false)
const scrollRef = ref(null)

// 轮询签名：最后一条消息「时间 + 内容」没变就不重拉聊天记录
const chatSign = ref(null)
let conversationRequestId = 0
let messageRequestId = 0

const activeConv = computed(
  () => conversations.value.find((c) => c.userId === activeUserId.value) || null
)

/* ---------- 展示辅助 ---------- */

const pad = (n) => String(n).padStart(2, '0')

const toDate = (value) => {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

/** 列表里用：今天显示时刻，今年显示月日，跨年才带上年份 */
const fmtListTime = (value) => {
  const d = toDate(value)
  if (!d) return ''
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const fmtBubbleTime = (value) => {
  const d = toDate(value)
  if (!d) return ''
  const now = new Date()
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.toDateString() === now.toDateString()) return hm
  return `${d.getMonth() + 1}-${pad(d.getDate())} ${hm}`
}

/** 头像占位字：取名称第一个码点（中文取第一个字，英文取首字母） */
const initialOf = (conv) => {
  const name = (conv?.name || '').trim()
  if (!name) return '?'
  return [...name][0].toUpperCase()
}

/** 会话头副标题：手机号 + 用户 ID，同名买家靠这个区分 */
const metaOf = (conv) => {
  const parts = []
  if (conv?.phone) parts.push(conv.phone)
  if (conv?.userId) parts.push(`ID ${conv.userId}`)
  return parts.join(' · ')
}

/** 相邻两条间隔超过 5 分钟才插一条时间分隔，免得每条消息都挂个时间 */
const showTimeDivider = (index) => {
  if (index === 0) return true
  const prev = toDate(messages.value[index - 1]?.createdAt)
  const cur = toDate(messages.value[index]?.createdAt)
  if (!prev || !cur) return false
  return cur.getTime() - prev.getTime() > 5 * 60 * 1000
}

/* ---------- 售后申请卡片 ----------
   买家申请售后时，后端会发一条【售后申请】文本消息，并落一条结构化售后单
   （after_sales.messageId 关联）。接口把售后单回填到 message.afterSale 上，
   这里把它渲染成卡片：点开看订单详情，不再让人从一大段文本里自己找订单号。 */
const AS_TYPE_LABELS = { refund: '仅退款', return: '退货退款', exchange: '换货' }
const afterSaleTypeLabel = (type) => AS_TYPE_LABELS[type] || type || '售后'
const afterSaleTypeTag = (type) =>
  ({ refund: 'warning', return: 'primary', exchange: 'success' })[type] || 'info'

// 文案与「售后管理」页保持一致：rejected = 已打回（买家还能改完重提）
const AS_STATUS_META = {
  pending: { label: '待处理', tag: 'warning' },
  processing: { label: '处理中', tag: 'primary' },
  completed: { label: '已完成', tag: 'success' },
  rejected: { label: '已打回', tag: 'danger' },
  closed: { label: '已关闭', tag: 'info' }
}
const afterSaleStatusMeta = (status) =>
  AS_STATUS_META[status] || { label: status || '-', tag: 'info' }

const ORDER_STATUS_TAG = {
  待付款: 'warning',
  待发货: 'danger',
  待收货: 'primary',
  已完成: 'success',
  已取消: 'info',
  已退款: 'info',
  待售后: 'warning'
}
const orderStatusTag = (status) => ORDER_STATUS_TAG[status] || 'info'

const formatMoney = (v) =>
  Number(v || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

const formatFullTime = (value) => {
  const d = toDate(value)
  if (!d) return '-'
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const addressText = (addr) => {
  if (!addr) return '-'
  return [addr.province, addr.city, addr.district, addr.detail].filter(Boolean).join(' ')
}

const specSuffix = (spec) => (spec ? `（${spec}）` : '')

const orderDialogVisible = ref(false)
const orderLoading = ref(false)
const orderDetail = ref(null)
const activeAfterSale = ref(null)

/** 点卡片：先亮出卡片里已有的售后信息，再补拉订单详情（订单被删也能看到售后内容） */
const openAfterSaleCard = async (msg) => {
  activeAfterSale.value = msg.afterSale || null
  orderDetail.value = null
  orderDialogVisible.value = true
  if (!activeAfterSale.value?.orderId) return
  orderLoading.value = true
  try {
    orderDetail.value = await getOrderDetail(activeAfterSale.value.orderId)
  } catch {
    // 拦截器已提示；弹窗里落到「获取失败」空态
  } finally {
    orderLoading.value = false
  }
}

/* ---------- 数据 ---------- */

const loadConversations = async (silent = false) => {
  if (!merchantId) return
  const requestId = ++conversationRequestId
  if (!silent) loadingList.value = true
  try {
    const list = await getConversations({ merchantId })
    if (requestId === conversationRequestId) conversations.value = list || []
  } catch {
    /* 错误提示由 request.js 统一处理，这里只需保住页面不崩 */
  } finally {
    if (!silent && requestId === conversationRequestId) loadingList.value = false
  }
}

const scrollToBottom = () => {
  const el = scrollRef.value
  if (el) el.scrollTop = el.scrollHeight
}

const loadMessages = async (userId, silent = false) => {
  const requestId = ++messageRequestId
  if (!silent) loadingChat.value = true
  try {
    const list = await getHistory({ merchantId, userId })
    if (requestId !== messageRequestId || userId !== activeUserId.value) return
    messages.value = list || []
    await nextTick()
    if (requestId !== messageRequestId || userId !== activeUserId.value) return
    scrollToBottom()
    const conv = conversations.value.find((c) => c.userId === userId)
    chatSign.value = conv ? `${conv.lastAt}|${conv.lastMessage}` : null
  } catch {
    /* 同上 */
  } finally {
    if (!silent && requestId === messageRequestId) loadingChat.value = false
  }
}

/** 打开会话时把该买家的未读清掉：本地先扣减，界面立刻给反馈 */
const markReadFor = async (userId) => {
  const conv = conversations.value.find((c) => c.userId === userId)
  const unread = Number(conv?.unread) || 0
  if (!unread) return
  try {
    await markConversationRead({ merchantId, userId })
    conv.unread = 0
    reduceUnread(unread)
  } catch {
    /* 标已读失败不影响阅读，下次轮询会再试 */
  }
}

const openConversation = async (userId) => {
  if (activeUserId.value === userId) return
  activeUserId.value = userId
  draft.value = ''
  messages.value = []
  chatSign.value = null
  await loadMessages(userId)
  if (activeUserId.value === userId) await markReadFor(userId)
}

const doSend = async () => {
  const content = draft.value.trim()
  if (!content) {
    ElMessage.warning('请输入回复内容')
    return
  }
  if (!activeUserId.value || sending.value) return
  sending.value = true
  try {
    await sendMessage({ userId: activeUserId.value, content })
    draft.value = ''
    await loadMessages(activeUserId.value, true)
    await loadConversations(true)
    await refreshUnread()
  } catch {
    /* 错误提示由 request.js 处理；保留草稿，用户不用重打一遍 */
  } finally {
    sending.value = false
  }
}

const manualRefresh = async () => {
  refreshing.value = true
  try {
    await loadConversations(true)
    if (activeUserId.value) await loadMessages(activeUserId.value, true)
    await refreshUnread()
  } finally {
    refreshing.value = false
  }
}

/* ---------- 轮询 ---------- */

let timer = null

const poll = async () => {
  await loadConversations(true)
  const userId = activeUserId.value
  if (!userId) return
  const conv = conversations.value.find((c) => c.userId === userId)
  if (!conv) return
  const sign = `${conv.lastAt}|${conv.lastMessage}`
  if (sign === chatSign.value) return
  await loadMessages(userId, true)
  await markReadFor(userId)
}

const onResize = () => {
  isNarrow.value = window.innerWidth < 860
}

onMounted(async () => {
  onResize()
  window.addEventListener('resize', onResize)
  await loadConversations()
  if (conversations.value.length) {
    // 深链优先：?userId= 命中会话就直接打开它，没命中（会话已删/非法值）回落到第一个
    const deep = Number(route.query.userId)
    const target = conversations.value.find((c) => Number(c.userId) === deep)
    await openConversation(target ? target.userId : conversations.value[0].userId)
  }
  await refreshUnread()
  timer = setInterval(poll, 5000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <div class="messages-page">
    <div class="page-head">
      <div class="page-head__main">
        <div class="page-head__title">消息中心</div>
        <div class="page-head__desc">买家发来的提问都在这里，点开即可直接回复</div>
      </div>
      <div class="page-head__actions">
        <span v-if="unreadTotal > 0" class="unread-pill">{{ unreadTotal }} 条未读</span>
        <button
          type="button"
          class="refresh-btn"
          :class="{ spinning: refreshing }"
          title="刷新"
          @click="manualRefresh"
        >
          <el-icon><Refresh /></el-icon>
        </button>
      </div>
    </div>

    <div class="chat-shell">
      <!-- 会话列表 -->
      <aside v-show="!isNarrow || !activeUserId" class="conv-pane">
        <div class="pane-head">
          <span class="pane-title">全部会话</span>
          <span class="pane-count">{{ conversations.length }}</span>
        </div>

        <div v-if="loadingList && !conversations.length" class="pane-tip">加载中…</div>

        <div v-else-if="!conversations.length" class="pane-empty">
          <el-icon class="pane-empty__icon"><ChatDotRound /></el-icon>
          <p>还没有买家消息</p>
          <span>买家在用户端点「联系商家」发消息后，会话会出现在这里</span>
        </div>

        <ul v-else class="conv-list">
          <li v-for="conv in conversations" :key="conv.userId">
            <button
              type="button"
              class="conv-item"
              :class="{ active: conv.userId === activeUserId, unread: conv.unread > 0 }"
              @click="openConversation(conv.userId)"
            >
              <span class="avatar">{{ initialOf(conv) }}</span>
              <span class="conv-main">
                <span class="conv-line">
                  <span class="conv-name">{{ conv.name }}</span>
                  <span class="conv-time">{{ fmtListTime(conv.lastAt) }}</span>
                </span>
                <span class="conv-line">
                  <span class="conv-last">
                    <em v-if="conv.lastRole === 'merchant'">我：</em>{{ conv.lastMessage }}
                  </span>
                  <span v-if="conv.unread > 0" class="conv-badge">
                    {{ conv.unread > 99 ? '99+' : conv.unread }}
                  </span>
                </span>
              </span>
            </button>
          </li>
        </ul>
      </aside>

      <!-- 聊天窗 -->
      <section v-show="!isNarrow || activeUserId" class="chat-pane">
        <template v-if="activeConv">
          <header class="chat-head">
            <button v-if="isNarrow" type="button" class="chat-back" @click="activeUserId = null">
              返回
            </button>
            <span class="avatar sm">{{ initialOf(activeConv) }}</span>
            <span class="chat-head__main">
              <span class="chat-head__name">{{ activeConv.name }}</span>
              <span class="chat-head__meta">{{ metaOf(activeConv) }}</span>
            </span>
          </header>

          <div ref="scrollRef" class="chat-body">
            <div v-if="loadingChat && !messages.length" class="pane-tip">加载中…</div>
            <div v-else-if="!messages.length" class="pane-tip">还没有消息往来</div>
            <template v-else>
              <template v-for="(msg, index) in messages" :key="msg.id">
                <div v-if="showTimeDivider(index)" class="time-divider">
                  <span>{{ fmtBubbleTime(msg.createdAt) }}</span>
                </div>
                <div class="bubble-row" :class="msg.senderRole === 'merchant' ? 'is-me' : 'is-peer'">
                  <span v-if="msg.senderRole !== 'merchant'" class="avatar xs">
                    {{ initialOf(activeConv) }}
                  </span>
                  <!-- 售后申请：渲染成卡片，点击看订单详情；无结构化数据的老消息仍按文本气泡显示 -->
                  <button
                    v-if="msg.afterSale"
                    type="button"
                    class="as-card"
                    @click="openAfterSaleCard(msg)"
                  >
                    <span class="as-card__head">
                      <el-icon class="as-card__ico"><Box /></el-icon>
                      <span class="as-card__title">售后申请</span>
                      <el-tag size="small" :type="afterSaleTypeTag(msg.afterSale.type)" effect="light">
                        {{ afterSaleTypeLabel(msg.afterSale.type) }}
                      </el-tag>
                      <el-tag
                        size="small"
                        class="as-card__status"
                        :type="afterSaleStatusMeta(msg.afterSale.status).tag"
                        effect="plain"
                      >
                        {{ afterSaleStatusMeta(msg.afterSale.status).label }}
                      </el-tag>
                    </span>
                    <span class="as-card__rows">
                      <span class="as-row">
                        <em>商品</em>
                        <b>{{ msg.afterSale.productName }}{{ specSuffix(msg.afterSale.specName) }}</b>
                      </span>
                      <span class="as-row">
                        <em>订单号</em>
                        <b>{{ msg.afterSale.orderNo }}</b>
                      </span>
                      <span class="as-row">
                        <em>原因</em>
                        <b>{{ msg.afterSale.reason }}</b>
                      </span>
                      <span v-if="msg.afterSale.amount > 0" class="as-row">
                        <em>退款金额</em>
                        <b class="as-money">¥{{ formatMoney(msg.afterSale.amount) }}</b>
                      </span>
                    </span>
                    <span class="as-card__foot">
                      查看订单详情
                      <el-icon><ArrowRight /></el-icon>
                    </span>
                  </button>
                  <div v-else class="bubble">{{ msg.content }}</div>
                </div>
              </template>
            </template>
          </div>

          <footer class="chat-foot">
            <el-input
              v-model="draft"
              type="textarea"
              resize="none"
              maxlength="1000"
              :autosize="{ minRows: 1, maxRows: 4 }"
              placeholder="输入回复内容，Enter 发送 / Shift + Enter 换行"
              @keydown.enter.exact.prevent="doSend"
            />
            <el-button type="primary" :loading="sending" @click="doSend">
              <el-icon v-if="!sending" class="send-icon"><Promotion /></el-icon>
              发送
            </el-button>
          </footer>
        </template>

        <div v-else class="pane-empty">
          <el-icon class="pane-empty__icon"><ChatDotRound /></el-icon>
          <p>从左侧选一个买家开始回复</p>
        </div>
      </section>
    </div>

    <!-- 订单详情：从售后申请卡片点开，订单 + 售后信息一起展示 -->
    <el-dialog
      v-model="orderDialogVisible"
      width="560px"
      align-center
      destroy-on-close
      class="as-order-dialog"
    >
      <template #header>
        <div class="as-dlg-head">
          <span class="as-dlg-title">订单详情</span>
          <el-tag v-if="orderDetail" size="small" :type="orderStatusTag(orderDetail.status)">
            {{ orderDetail.status }}
          </el-tag>
        </div>
      </template>

      <div v-loading="orderLoading" class="as-dlg-body">
        <template v-if="orderDetail">
          <div class="as-dlg-sec">
            <div class="as-dlg-label">商品信息</div>
            <div class="as-goods">
              <el-image
                v-if="orderDetail.image"
                :src="orderDetail.image"
                fit="cover"
                class="as-goods__img"
              />
              <div class="as-goods__main">
                <div class="as-goods__name">{{ orderDetail.productName || '-' }}</div>
                <div class="as-goods__meta">
                  <span v-if="orderDetail.specName">{{ orderDetail.specName }}</span>
                  <span>¥{{ formatMoney(orderDetail.price) }} × {{ orderDetail.quantity }}</span>
                </div>
              </div>
              <div class="as-goods__amount">¥{{ formatMoney(orderDetail.totalAmount) }}</div>
            </div>
          </div>

          <div class="as-dlg-sec">
            <div class="as-dlg-label">订单信息</div>
            <div class="as-kv">
              <em>订单号</em><b>{{ orderDetail.orderNo || `#${orderDetail.id}` }}</b>
            </div>
            <div class="as-kv">
              <em>下单时间</em><b>{{ formatFullTime(orderDetail.createdAt) }}</b>
            </div>
            <div v-if="orderDetail.user" class="as-kv">
              <em>买家</em>
              <b>{{ orderDetail.user.nickname || orderDetail.user.username || '-' }}</b>
            </div>
            <div v-if="orderDetail.remark" class="as-kv">
              <em>订单备注</em><b>{{ orderDetail.remark }}</b>
            </div>
          </div>

          <div v-if="orderDetail.address" class="as-dlg-sec">
            <div class="as-dlg-label">收货信息</div>
            <div class="as-kv">
              <em>收货人</em>
              <b>{{ orderDetail.address.name }} {{ orderDetail.address.phone }}</b>
            </div>
            <div class="as-kv">
              <em>地址</em><b>{{ addressText(orderDetail.address) }}</b>
            </div>
          </div>
        </template>

        <div v-else-if="!orderLoading" class="as-dlg-empty">
          <el-icon class="as-dlg-empty__ico"><Box /></el-icon>
          <p>订单信息获取失败，可能已被删除</p>
        </div>

        <!-- 售后信息：即使订单查不到也照常展示（数据就在消息里） -->
        <div v-if="activeAfterSale" class="as-dlg-sec is-as">
          <div class="as-dlg-label">售后信息</div>
          <div class="as-kv">
            <em>售后单号</em><b>{{ activeAfterSale.afterSaleNo }}</b>
          </div>
          <div class="as-kv">
            <em>类型 / 状态</em>
            <b>
              {{ afterSaleTypeLabel(activeAfterSale.type) }} ·
              {{ afterSaleStatusMeta(activeAfterSale.status).label }}
            </b>
          </div>
          <div class="as-kv">
            <em>申请原因</em><b>{{ activeAfterSale.reason }}</b>
          </div>
          <div v-if="activeAfterSale.detail" class="as-kv">
            <em>补充说明</em><b>{{ activeAfterSale.detail }}</b>
          </div>
          <div v-if="activeAfterSale.amount > 0" class="as-kv">
            <em>退款金额</em><b class="as-money">¥{{ formatMoney(activeAfterSale.amount) }}</b>
          </div>
          <div v-if="activeAfterSale.images?.length" class="as-imgs">
            <el-image
              v-for="(img, i) in activeAfterSale.images"
              :key="i"
              :src="img"
              :preview-src-list="activeAfterSale.images"
              :initial-index="i"
              fit="cover"
              class="as-img"
              preview-teleported
            />
          </div>
          <div v-if="activeAfterSale.reply" class="as-kv">
            <em>处理意见</em><b>{{ activeAfterSale.reply }}</b>
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="orderDialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.messages-page {
  display: flex;
  flex-direction: column;
  /* 页头 + 面板撑满视口剩余高度，让聊天区自己滚而不是整页滚 */
  height: calc(100vh - 116px);
  min-height: 460px;
}

/* ---------- 页头右侧 ---------- */
.unread-pill {
  display: inline-flex;
  align-items: center;
  height: calc(26px * var(--fs-scale));
  padding: 0 10px;
  border-radius: 999px;
  background: #fef0f0;
  color: var(--c-danger);
  font-size: calc(12px * var(--fs-scale));
  font-weight: 600;
}

.refresh-btn {
  display: grid;
  place-items: center;
  width: calc(32px * var(--fs-scale));
  height: calc(32px * var(--fs-scale));
  padding: 0;
  appearance: none;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--t-2);
  font-size: calc(15px * var(--fs-scale));
  cursor: pointer;
  transition: color var(--dur) var(--ease), border-color var(--dur) var(--ease),
    background-color var(--dur) var(--ease);
}

.refresh-btn:hover {
  color: var(--c-brand);
  border-color: var(--c-brand-200);
  background: var(--c-brand-50);
}

.refresh-btn.spinning .el-icon {
  animation: ds-spin 0.9s linear infinite;
}

@keyframes ds-spin {
  to {
    transform: rotate(360deg);
  }
}

/* ---------- 两栏外壳 ---------- */
.chat-shell {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
  box-shadow: var(--sh-sm);
}

.conv-pane {
  display: flex;
  flex-direction: column;
  flex: 0 0 286px;
  min-width: 0;
  border-right: 1px solid var(--line-soft);
  background: var(--bg-soft);
}

.pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: calc(12px * var(--fs-scale)) 14px;
  border-bottom: 1px solid var(--line-soft);
}

.pane-title {
  font-size: calc(13px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.pane-count {
  padding: 0 7px;
  border-radius: 999px;
  background: var(--c-brand-100);
  color: var(--c-brand);
  font-size: calc(11.5px * var(--fs-scale));
  font-weight: 600;
}

.conv-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 0;
  padding: 6px;
  list-style: none;
  scrollbar-width: thin;
  scrollbar-color: #d3dcea transparent;
}

.conv-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 10px;
  appearance: none;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--dur) var(--ease), border-color var(--dur) var(--ease);
}

.conv-item:hover {
  background: #fff;
  border-color: var(--line);
}

.conv-item.active {
  background: var(--surface);
  border-color: var(--c-brand-200);
  box-shadow: var(--sh-xs);
}

/* 头像：统一用名称首字，避免买家没上传头像时出现一排灰方块 */
.avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: calc(36px * var(--fs-scale));
  height: calc(36px * var(--fs-scale));
  border-radius: 12px;
  background: linear-gradient(135deg, #6fb1ff, #2f80ed);
  color: #fff;
  font-size: calc(15px * var(--fs-scale));
  font-weight: 600;
}

.avatar.sm {
  width: calc(32px * var(--fs-scale));
  height: calc(32px * var(--fs-scale));
  border-radius: 10px;
  font-size: calc(14px * var(--fs-scale));
}

.avatar.xs {
  width: calc(28px * var(--fs-scale));
  height: calc(28px * var(--fs-scale));
  border-radius: 9px;
  font-size: calc(12.5px * var(--fs-scale));
}

.conv-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.conv-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.conv-name {
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conv-item.unread .conv-name {
  color: var(--c-ink);
}

.conv-time {
  flex: none;
  font-size: calc(11px * var(--fs-scale));
  color: var(--t-4);
}

.conv-last {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
}

.conv-last em {
  font-style: normal;
  color: var(--t-4);
}

.conv-badge {
  flex: none;
  min-width: 18px;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--c-danger);
  color: #fff;
  font-size: calc(11px * var(--fs-scale));
  font-weight: 600;
  line-height: 18px;
  text-align: center;
}

/* ---------- 聊天区 ---------- */
.chat-pane {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.chat-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: calc(11px * var(--fs-scale)) 14px;
  border-bottom: 1px solid var(--line-soft);
}

.chat-back {
  appearance: none;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  color: var(--t-2);
  font: inherit;
  font-size: calc(12px * var(--fs-scale));
  padding: 4px 9px;
  cursor: pointer;
}

.chat-head__main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.chat-head__name {
  font-size: calc(14px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
}

.chat-head__meta {
  font-size: calc(11.5px * var(--fs-scale));
  color: var(--t-3);
}

.chat-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px;
  background: var(--bg-soft);
  scrollbar-width: thin;
  scrollbar-color: #d3dcea transparent;
}

.time-divider {
  display: flex;
  justify-content: center;
  margin: 10px 0;
}

.time-divider span {
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(16, 42, 74, 0.06);
  font-size: calc(11px * var(--fs-scale));
  color: var(--t-3);
}

.bubble-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 10px;
}

.bubble-row.is-me {
  flex-direction: row-reverse;
}

.bubble {
  max-width: min(72%, 520px);
  padding: calc(9px * var(--fs-scale)) calc(12px * var(--fs-scale));
  border-radius: 14px;
  font-size: calc(13.5px * var(--fs-scale));
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.is-peer .bubble {
  border: 1px solid var(--line);
  border-top-left-radius: 4px;
  background: var(--surface);
  color: var(--t-1);
}

.is-me .bubble {
  border-top-right-radius: 4px;
  background: linear-gradient(135deg, #4facfe, #2f80ed);
  color: #fff;
  box-shadow: 0 2px 8px var(--c-brand-ring);
}

.chat-foot {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  padding: 10px 14px;
  border-top: 1px solid var(--line-soft);
  background: var(--surface);
}

.chat-foot .el-textarea {
  flex: 1;
}

.chat-foot .el-button {
  flex: none;
  height: calc(34px * var(--fs-scale));
}

.send-icon {
  margin-right: 4px;
}

/* ---------- 空态 / 提示 ---------- */
.pane-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 1;
  padding: 24px 20px;
  text-align: center;
}

.pane-empty__icon {
  font-size: calc(30px * var(--fs-scale));
  color: var(--t-4);
}

.pane-empty p {
  margin: 0;
  font-size: calc(13px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-2);
}

.pane-empty span {
  max-width: 220px;
  font-size: calc(11.5px * var(--fs-scale));
  line-height: 1.6;
  color: var(--t-4);
}

.pane-tip {
  padding: 16px;
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
  text-align: center;
}

/* ---------- 售后申请卡片 ---------- */
.as-card {
  display: flex;
  flex-direction: column;
  gap: calc(8px * var(--fs-scale));
  width: min(100%, 400px);
  padding: calc(12px * var(--fs-scale)) calc(14px * var(--fs-scale));
  text-align: left;
  appearance: none;
  background: var(--surface);
  border: 1px solid var(--line);
  border-left: 3px solid var(--c-brand);
  border-radius: 12px;
  box-shadow: var(--sh-sm);
  cursor: pointer;
  transition: transform 0.2s var(--ease), box-shadow 0.2s var(--ease),
    border-color 0.2s var(--ease);
}

.as-card:hover {
  transform: translateY(-1px);
  box-shadow: var(--sh-md);
  border-color: var(--c-brand-200);
}

/* 卡片里的文字块：span 布局，避免 button 内出现块级元素导致行高错乱 */
.as-card__head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.as-card__ico {
  display: grid;
  place-items: center;
  width: calc(26px * var(--fs-scale));
  height: calc(26px * var(--fs-scale));
  border-radius: 8px;
  background: var(--c-brand-50);
  color: var(--c-brand);
  font-size: calc(15px * var(--fs-scale));
  flex-shrink: 0;
}

.as-card__title {
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 700;
  color: var(--t-1);
  margin-right: auto;
}

.as-card__rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.as-row {
  display: flex;
  gap: 8px;
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.5;
}

.as-row em {
  flex-shrink: 0;
  width: calc(56px * var(--fs-scale));
  font-style: normal;
  color: var(--t-3);
}

.as-row b {
  min-width: 0;
  font-weight: 500;
  color: var(--t-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.as-money {
  color: var(--c-danger);
  font-variant-numeric: tabular-nums;
}

.as-card__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  padding-top: calc(6px * var(--fs-scale));
  border-top: 1px dashed var(--line-soft);
  font-size: calc(12px * var(--fs-scale));
  color: var(--c-brand);
}

.as-card:hover .as-card__foot .el-icon {
  transform: translateX(2px);
}

.as-card__foot .el-icon {
  transition: transform 0.2s var(--ease);
}

/* ---------- 订单详情弹窗 ---------- */
.as-dlg-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.as-dlg-title {
  font-size: calc(16px * var(--fs-scale));
  font-weight: 700;
  color: var(--t-1);
}

.as-dlg-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-height: 62vh;
  overflow-y: auto;
}

.as-dlg-sec {
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg-soft);
}

/* 售后信息块换个底色，与订单信息区分开 */
.as-dlg-sec.is-as {
  border-color: var(--c-brand-200);
  background: var(--c-brand-50);
}

.as-dlg-label {
  margin-bottom: 8px;
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-3);
}

.as-goods {
  display: flex;
  align-items: center;
  gap: 10px;
}

.as-goods__img {
  width: calc(52px * var(--fs-scale));
  height: calc(52px * var(--fs-scale));
  border-radius: 8px;
  border: 1px solid var(--line);
  flex-shrink: 0;
}

.as-goods__main {
  flex: 1;
  min-width: 0;
}

.as-goods__name {
  font-size: calc(13px * var(--fs-scale));
  font-weight: 600;
  color: var(--t-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.as-goods__meta {
  display: flex;
  gap: 10px;
  margin-top: 3px;
  font-size: calc(12px * var(--fs-scale));
  color: var(--t-3);
}

.as-goods__amount {
  flex-shrink: 0;
  font-size: calc(14px * var(--fs-scale));
  font-weight: 700;
  color: var(--t-1);
  font-variant-numeric: tabular-nums;
}

.as-kv {
  display: flex;
  gap: 10px;
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.7;
}

.as-kv em {
  flex-shrink: 0;
  width: calc(64px * var(--fs-scale));
  font-style: normal;
  color: var(--t-3);
}

.as-kv b {
  min-width: 0;
  font-weight: 500;
  color: var(--t-1);
  word-break: break-all;
}

.as-imgs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.as-img {
  width: calc(56px * var(--fs-scale));
  height: calc(56px * var(--fs-scale));
  border-radius: 8px;
  border: 1px solid var(--line);
  cursor: zoom-in;
}

.as-dlg-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 24px 0;
  color: var(--t-3);
  font-size: calc(12.5px * var(--fs-scale));
}

.as-dlg-empty__ico {
  font-size: calc(26px * var(--fs-scale));
  color: var(--t-4);
}

.as-dlg-empty p {
  margin: 0;
}

/* ---------- 窄屏：列表与聊天窗二选一，避免两栏都被压扁 ---------- */
@media (max-width: 859px) {
  .messages-page {
    height: auto;
    min-height: 0;
  }

  .chat-shell {
    flex-direction: column;
    min-height: 460px;
  }

  .conv-pane {
    flex: 1 1 auto;
    border-right: none;
  }

  .chat-pane {
    flex: 1 1 auto;
  }
}
</style>
