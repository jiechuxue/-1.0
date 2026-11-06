<script setup>
/**
 * 消息中心（管理端）
 * ---------------------------------------------------------------------------
 * 侧边栏「消息中心」下挂两个二级菜单，共用这一页，靠 ?tab= 区分：
 *  1. 客服会话（?tab=chat，默认）—— 平台客服（AI/人工）与买家之间的会话收件箱。
 *     管理员可查看对话记录并手动接替 AI 回复；左侧列表 + 右侧聊天窗，5 秒轮询刷新。
 *  2. 通知公告（?tab=notice）—— 发平台广播 + 看历史。
 *
 * 页内不再做 tab 按钮：切换入口就是侧边栏那两个二级菜单项（见 layouts/AdminLayout.vue），
 * 切 tab = 改 route.query.tab，这样刷新/收藏/面包屑/高亮都能对上。
 *
 * 历史沿用 messages.history（与商家端同一接口，admin 可读任意会话），
 * 回复走管理端专用 admin-reply/admin-read（以平台客服身份、标记已读）。
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Cpu, ChatDotRound, Refresh, Promotion } from '@element-plus/icons-vue'
import {
  getAdminConversations,
  getAdminHistory,
  sendAdminReply,
  markAdminConversationRead
} from '@/api/messageCenter'
import { sendNotice, getNoticeHistory } from '@/api/announcement'
import { unreadTotal, refreshMessageUnread } from '@/utils/messageUnread'
import { toBackgroundUrl } from '@/utils/image'
import SubPage from '@/components/SubPage.vue'
import { useSubPage } from '@/composables/useSubPage'

const route = useRoute()

// AI 对话是同一路由下的一层页面（?tab=chat&panel=ai&id=用户id），不再是弹窗
const { panel, panelId, openPanel, closePanel } = useSubPage()

/* ---------- 当前是哪个二级页 ---------- */
const TAB_CHAT = 'chat'
const TAB_NOTICE = 'notice'
// 非法 / 缺失的 tab 一律归「客服会话」——它是这个页面的主用途。
// ⚠ 兜底口径与 menus 里的 normalizeMessageTab 保持一致，否则菜单高亮会和页面错位。
const activeTab = computed(() => (route.query.tab === TAB_NOTICE ? TAB_NOTICE : TAB_CHAT))
const isChatTab = computed(() => activeTab.value === TAB_CHAT)

// 页头文案跟着二级菜单走 —— 两个页面长得一样，标题得能看出自己在哪一格
const headTitle = computed(() => (isChatTab.value ? '客服会话' : '通知公告'))
const headDesc = computed(() =>
  isChatTab.value
    ? '买家先由 AI 客服解答；买家发送「转人工」后会话才进入这里，由人工接替'
    : '平台广播：发给全体或指定对象，发送后即时送达买家端 / 商家端的消息列表'
)

/* ---------- 客服会话 ---------- */
const csMerchantId = ref(0)
const conversations = ref([])
const activeUserId = ref(null)
// 转人工之后的真人会话（服务端已切好，见 api.getAdminHistory）。聊天框只渲染这一段。
const messages = ref([])
// 转人工之前买家与 AI 的问答：只在「AI 对话」页里展示，不混进人工聊天框
const aiMessages = ref([])
// 转人工的时间点：AI 对话页里标一句「XX 转人工」，让这段记录有个明确的收尾
const handoffAt = ref(null)
const draft = ref('')
const loadingList = ref(false)
const loadingChat = ref(false)
const sending = ref(false)
const refreshing = ref(false)
const isNarrow = ref(false)
const scrollRef = ref(null)
// AI 对话弹窗的滚动容器：打开时也要定位到最后一条，别让管理员先手动往下翻
const aiBodyRef = ref(null)
// 轮询签名：最后一条「时间+内容」没变就不重拉聊天记录
const chatSign = ref(null)
let pollTimer = null

const activeConv = computed(
  () => conversations.value.find((c) => c.userId === activeUserId.value) || null
)
const activeUnread = computed(() => Number(activeConv.value?.unread) || 0)

/* ---------- 通知公告 ---------- */
const noticeLoading = ref(false)
const noticeSending = ref(false)
const noticeHistory = ref([])
// 发送人：后端 listBroadcasts 已把 adminId 解析成 adminName；
// 账号被删时名字为空，退回显示 ID，不编名字
const senderName = (row) => row.adminName || (row.adminId ? `ID ${row.adminId}` : '—')
const noticeTargets = [
  { value: 'buyers', label: '普通用户' },
  { value: 'merchants', label: '商家' },
  { value: 'all', label: '全部账号' }
]
const noticeForm = ref({ target: 'all', content: '' })
const noticeTemplates = [
  {
    label: '系统维护',
    content:
      '【系统维护通知】为提升服务稳定性，平台将于今晚 23:00 至次日 06:00 进行系统升级，期间部分功能可能暂时无法使用，给您带来不便敬请谅解。'
  },
  {
    label: '新功能上线',
    content:
      '【新功能上线】平台新版本已发布，修复了若干已知问题并优化了多项使用体验，欢迎您更新并亲自体验。'
  },
  {
    label: '账号安全',
    content:
      '【账号安全提醒】请勿向任何人透露您的账号密码与验证码。任何以客服名义索要验证码、要求私下转账的操作都是诈骗，谨防上当受骗。'
  },
  {
    label: '规则更新',
    content:
      '【平台规则更新】为保障交易双方的合法权益，平台对《服务协议》及交易规则进行了调整，请您及时阅读最新版本相关条款。'
  },
  {
    label: '促销活动',
    content:
      '【限时活动】本周大促已开启，多款优质商品限时优惠，详情可在活动页面查看，超值好物数量有限，先到先得！'
  },
  {
    label: '配送提示',
    content:
      '【配送提示】受物流时效影响，近期部分订单的发货或配送可能会略有延迟，感谢您的理解与耐心等待。'
  }
]
const selectedTemplate = ref('')

/* ---------- 时间格式化 ---------- */
const pad = (n) => String(n).padStart(2, '0')
const toDate = (v) => {
  if (v == null) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}
/** 列表里用：今天显时刻，今年显月日，跨年带年份 */
const fmtListTime = (v) => {
  const d = toDate(v)
  if (!d) return ''
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const fmtBubbleTime = (v) => {
  const d = toDate(v)
  if (!d) return ''
  const now = new Date()
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.toDateString() === now.toDateString()) return hm
  return `${d.getMonth() + 1}-${pad(d.getDate())} ${hm}`
}
const initialOf = (c) => {
  const name = (c?.name || '').trim()
  if (!name) return '?'
  return [...name][0].toUpperCase()
}
const metaOf = (c) => {
  const parts = []
  if (c?.phone) parts.push(c.phone)
  if (c?.userId) parts.push(`ID ${c.userId}`)
  return parts.join(' · ')
}
// 头像：买家传了图片就直接用（封面平铺），没传才回退到首字母渐变色块
// 地址统一走 resolveImage：库里存 127.0.0.1 的历史头像会被换成同源路径才显示得出来
const hasAvatar = (c) => !!c?.avatar
const avatarStyle = (c) => {
  const bg = toBackgroundUrl(c?.avatar)
  if (!bg) return {}
  return {
    backgroundImage: bg,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundColor: '#dbe7f7'
  }
}
// 气泡分组：连着几句同方向（隔得又近、没跨时间分隔线）合成一组 ——
// 顶端空隙收紧，头像只在组末显示一次，避免满屏重复头像
const isSameSpeaker = (a, b) =>
  !!a && !!b && a.senderRole === b.senderRole && !!a.isAi === !!b.isAi
const bubbleGroup = (list, index) => {
  const cur = list[index]
  const prev = list[index - 1]
  const next = list[index + 1]
  return {
    tightTop: !!prev && !showTimeDivider(list, index) && isSameSpeaker(prev, cur),
    showAvatar: !next || showTimeDivider(list, index + 1) || !isSameSpeaker(cur, next)
  }
}
// 时间分隔线：传列表进来而不是固定读 messages ——
// 聊天框（messages）和 AI 弹窗（aiMessages）两处都要用，各算各的
const showTimeDivider = (list, index) => {
  if (index === 0) return true
  const prev = toDate(list[index - 1]?.createdAt)
  const cur = toDate(list[index]?.createdAt)
  if (!prev || !cur) return false
  return cur.getTime() - prev.getTime() > 5 * 60 * 1000
}

/* ---------- 会话数据 ---------- */
const loadConversations = async (silent = false) => {
  if (!silent) loadingList.value = true
  try {
    const res = await getAdminConversations()
    csMerchantId.value = Number(res?.csMerchantId) || 0
    conversations.value = res?.list || []
    // 空态 / 列表变更后去刷新侧边栏红点
    refreshMessageUnread()
  } catch {
    /* 错误提示由 request.js 处理 */
  } finally {
    if (!silent) loadingList.value = false
  }
}

const scrollToBottom = (force = false) => {
  const el = scrollRef.value
  if (!el) return
  // 平滑跟随：只有本来就贴近底部才自动吸底（新消息进来不打断往上翻历史）
  if (!force) {
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90
    if (!nearBottom) return
  }
  el.scrollTo({ top: el.scrollHeight, behavior: force ? 'auto' : 'smooth' })
}

/**
 * 加载会话消息。
 * silent=true 是「轮询 / 局部刷新」；silent=false 是「打开会话」。
 * ⚠ 打开会话必须强制吸底：此时 scrollTop 还是 0，走「贴近底部才吸底」的判定
 * 会算成 scrollHeight-0-clientHeight（远大于 90）直接 return，
 * 结果聊天框停在最顶部、根本看不到最后一条消息。
 */
const loadMessages = async (userId, silent = false) => {
  if (!userId) return
  if (!silent) loadingChat.value = true
  try {
    // 服务端已经按「转人工」切好：list = 人工会话，aiList = 转人工前的 AI 对话。
    // 不再用 /messages/history —— 那样得把 AI 时代的内容也塞进聊天框，正是这次要改掉的。
    const res = await getAdminHistory({ userId })
    if (userId !== activeUserId.value) return
    messages.value = Array.isArray(res?.list) ? res.list : []
    aiMessages.value = Array.isArray(res?.aiList) ? res.aiList : []
    handoffAt.value = res?.handoffAt || null
    // 后端解析出的客服账号 id 比列表接口带回来的更权威（库里重建过也不会错位）
    if (Number(res?.csMerchantId) > 0) csMerchantId.value = Number(res.csMerchantId)
    await nextTick()
    if (userId !== activeUserId.value) return
    scrollToBottom(!silent)
    const conv = conversations.value.find((c) => c.userId === userId)
    chatSign.value = conv ? `${conv.lastAt}|${conv.lastMessage}` : null
  } catch {
    /* 同上 */
  } finally {
    if (!silent) loadingChat.value = false
  }
}

const markReadFor = async (userId) => {
  const conv = conversations.value.find((c) => c.userId === userId)
  if (!conv || !(Number(conv.unread) > 0)) return
  try {
    await markAdminConversationRead({ userId })
    conv.unread = 0
    refreshMessageUnread()
  } catch {
    /* 标已读失败不影响阅读，下次轮询再试 */
  }
}

const openConversation = async (userId) => {
  if (activeUserId.value === userId) {
    await markReadFor(userId)
    return
  }
  activeUserId.value = userId
  draft.value = ''
  messages.value = []
  // AI 对话也跟着换人清空；若正停在 AI 对话页，先退回会话页，
  // 否则会停在页面上读到上一位买家的记录
  aiMessages.value = []
  handoffAt.value = null
  if (panel.value === 'ai' && Number(panelId.value) !== Number(userId)) await closePanel()
  chatSign.value = null
  if (isNarrow.value) await markReadFor(userId) // 窄屏下列表被聊天窗盖住，打开即已读
  await loadMessages(userId)
  if (activeUserId.value === userId) await markReadFor(userId)
}

// 「查看 AI 对话」：数据在 loadMessages 时已随会话一起取回，点开直接用，不再请求
const openAiDialog = async () => {
  if (!activeConv.value) return
  await openPanel('ai', { id: activeUserId.value })
  await nextTick()
  scrollAiToBottom()
}

/**
 * AI 对话页滚到最后一条。
 * 页面刚挂上是空容器（数据在渲染后才有高度），所以 nextTick 里再补一帧。
 */
const scrollAiToBottom = () => {
  const el = aiBodyRef.value
  if (!el) return
  el.scrollTop = el.scrollHeight
  // 气泡高度受字体与换行影响，下一帧再校一次，避免停在倒数第二条
  requestAnimationFrame(() => {
    const box = aiBodyRef.value
    if (box) box.scrollTop = box.scrollHeight
  })
}

const doSend = async () => {
  const content = draft.value.trim()
  if (!content) {
    ElMessage.warning('请输入回复内容')
    return
  }
  if (!activeUserId.value || !csMerchantId.value || sending.value) return
  sending.value = true
  try {
    await sendAdminReply({ userId: activeUserId.value, content })
    draft.value = ''
    await loadMessages(activeUserId.value, true)
    await loadConversations(true)
  } catch {
    /* 失败保留草稿 */
  } finally {
    sending.value = false
  }
}

const manualRefresh = async () => {
  refreshing.value = true
  try {
    await loadConversations(true)
    if (activeUserId.value) await loadMessages(activeUserId.value, true)
  } finally {
    refreshing.value = false
  }
}

const poll = async () => {
  // 通知公告页不拉会话：那边没有聊天窗，白耗请求；
  // 侧边栏红点由布局层自己 30 秒轮询（见 layouts/AdminLayout.vue）
  if (!isChatTab.value) return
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

/* ---------- 通知公告 ---------- */
const pickNoticeTemplate = (t) => {
  if (selectedTemplate.value === t.content) {
    selectedTemplate.value = ''
    noticeForm.value.content = ''
    return
  }
  selectedTemplate.value = t.content
  noticeForm.value.content = t.content
}

const loadNoticeHistory = async () => {
  noticeLoading.value = true
  try {
    // 原写法把 getNoticeHistory() 调了两次（Array.isArray 里一次、取值再一次），
    // 一次请求就够，顺手改掉
    const list = await getNoticeHistory()
    noticeHistory.value = Array.isArray(list) ? list : []
  } catch {
    noticeHistory.value = []
  } finally {
    noticeLoading.value = false
  }
}

const sendBroadcast = async () => {
  const content = String(noticeForm.value.content || '').trim()
  if (!content) {
    ElMessage.warning('请输入通知内容')
    return
  }
  noticeSending.value = true
  try {
    const result = await sendNotice({ content, target: noticeForm.value.target })
    ElMessage.success(`通知已发送给 ${Number(result?.sent ?? 0)} 个账号`)
    noticeForm.value.content = ''
    selectedTemplate.value = ''
    loadNoticeHistory()
  } catch {
    /* 拦截器已提示 */
  } finally {
    noticeSending.value = false
  }
}

/* ---------- 生命周期 ---------- */
const onResize = () => {
  isNarrow.value = window.innerWidth < 860
}

// 第一次进「客服会话」：拉会话列表，并自动打开最近一条
const ensureChatReady = async () => {
  if (!conversations.value.length) await loadConversations()
  if (!activeUserId.value && conversations.value.length) {
    await openConversation(conversations.value[0].userId)
  }
}

// 直接刷新 / 外部链接进来时复原 AI 对话页：先把会话列表拉回来，再选中 URL 上那个买家
const restoreAiPanel = async () => {
  const uid = Number(panelId.value)
  if (!uid) return
  if (!conversations.value.length) await loadConversations()
  if (Number(activeUserId.value) !== uid) await openConversation(uid)
  await nextTick()
  scrollAiToBottom()
}

onMounted(async () => {
  onResize()
  window.addEventListener('resize', onResize)
  // 两个二级菜单共用这一页：只加载当前这一侧，另一侧等切过去再用
  if (isChatTab.value) {
    if (panel.value === 'ai') await restoreAiPanel()
    else await ensureChatReady()
  } else {
    loadNoticeHistory()
  }
  pollTimer = setInterval(poll, 5000)
})

// 侧边栏切二级菜单时组件不会重建（同一个路由，只有 ?tab= 变），
// 所以这里按需补加载：
//   · 切回客服会话 → 静默拉一次列表（在通知公告页时轮询是停的），必要时重选会话
//   · 切到通知公告 → 首次进入才拉发送历史
watch(activeTab, (tab) => {
  if (tab === TAB_CHAT) {
    loadConversations(true).then(() => {
      // 之前选中的买家可能已经不在列表里了，退回第一条
      if (!activeUserId.value && conversations.value.length) {
        openConversation(conversations.value[0].userId)
      }
    })
  } else if (!noticeHistory.value.length) {
    loadNoticeHistory()
  }
})

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer)
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <div class="mc-page">
    <!-- 页头：AI 对话整页打开时一起让位（否则会出现「客服会话」标题压在上面） -->
    <header v-show="panel !== 'ai'" class="mc-head">
      <div class="mc-head__main">
        <h1>{{ headTitle }}</h1>
        <p class="mc-head__desc">{{ headDesc }}</p>
      </div>
      <div class="mc-head__actions">
        <span v-if="isChatTab && unreadTotal > 0" class="mc-unread-pill">
          {{ unreadTotal }} 条未读
        </span>
        <button
          v-if="isChatTab"
          type="button"
          class="mc-refresh"
          :class="{ spinning: refreshing }"
          title="刷新"
          @click="manualRefresh"
        >
          <el-icon><Refresh /></el-icon>
        </button>
      </div>
    </header>

    <!-- ===== 客服会话（?tab=chat）===== -->
    <div v-if="isChatTab" v-show="panel !== 'ai'" class="chat-shell">
      <aside v-show="!isNarrow || !activeUserId" class="conv-pane">
        <div class="pane-head">
          <span class="pane-title">买家会话</span>
          <span class="pane-count">{{ conversations.length }}</span>
        </div>
        <div v-if="loadingList && !conversations.length" class="pane-tip">加载中…</div>
        <div v-else-if="!conversations.length" class="pane-empty">
          <el-icon class="pane-empty__icon"><ChatDotRound /></el-icon>
          <p>暂无待人工处理的会话</p>
          <span>买家提问会先由 AI 客服解答，发送「转人工」后才进入这里，由人工接替</span>
        </div>
        <ul v-else class="conv-list">
          <li v-for="conv in conversations" :key="conv.userId">
            <button
              type="button"
              class="conv-item"
              :class="{ active: conv.userId === activeUserId, unread: conv.unread > 0 }"
              @click="openConversation(conv.userId)"
            >
              <span class="avatar" :style="avatarStyle(conv)">
                <template v-if="!hasAvatar(conv)">{{ initialOf(conv) }}</template>
              </span>
              <span class="conv-main">
                <span class="conv-line">
                  <span class="conv-name">{{ conv.name }}</span>
                  <span class="conv-time">{{ fmtListTime(conv.lastAt) }}</span>
                </span>
                <span class="conv-line">
                  <span class="conv-last">
                    <em v-if="conv.lastRole === 'merchant'">客服：</em>{{ conv.lastMessage }}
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

      <section v-show="!isNarrow || activeUserId" class="chat-pane">
        <template v-if="activeConv">
          <header class="chat-head">
            <button
              v-if="isNarrow"
              type="button"
              class="chat-back"
              @click="activeUserId = null"
            >
              返回
            </button>
            <span class="avatar sm" :style="avatarStyle(activeConv)">
                <template v-if="!hasAvatar(activeConv)">{{ initialOf(activeConv) }}</template>
              </span>
            <span class="chat-head__main">
              <span class="chat-head__name">{{ activeConv.name }}</span>
              <span class="chat-head__meta">{{ metaOf(activeConv) }}</span>
            </span>
            <span class="chat-head__ops">
              <!-- 客户信息右侧：「查看AI聊天」弹窗，看转人工前的买家⇄AI 问答 -->
              <button type="button" class="chat-ai-btn" @click="openAiDialog">
                <el-icon><Cpu /></el-icon>
                查看AI聊天
              </button>
              <span v-if="activeUnread > 0" class="chat-head__unread">
                {{ activeUnread }} 条未读
              </span>
            </span>
          </header>

          <div ref="scrollRef" class="chat-body">
            <div v-if="loadingChat && !messages.length" class="pane-tip">加载中…</div>
            <div v-else-if="!messages.length" class="pane-tip">该会话暂无消息</div>
            <template v-else>
              <!-- 只展示转人工后的真人会话；转人工前的买家⇄AI 问答收进「查看AI聊天」弹窗 -->
              <template v-for="(msg, index) in messages" :key="msg.id">
                <div v-if="showTimeDivider(messages, index)" class="time-divider">
                  <span>{{ fmtBubbleTime(msg.createdAt) }}</span>
                </div>
                <div
                  class="bubble-row"
                  :class="[
                    msg.senderRole === 'merchant' ? 'is-me' : 'is-peer',
                    { tight: bubbleGroup(messages, index).tightTop }
                  ]"
                >
                  <span
                    v-if="msg.senderRole !== 'merchant'"
                    class="avatar xs"
                    :style="avatarStyle(activeConv)"
                    :class="{ ghost: !bubbleGroup(messages, index).showAvatar }"
                  >
                    <template v-if="bubbleGroup(messages, index).showAvatar && !hasAvatar(activeConv)">
                      {{ initialOf(activeConv) }}
                    </template>
                  </span>
                  <div class="bubble" :class="{ 'is-ai': msg.isAi }">
                    <em v-if="msg.isAi" class="bubble-ai">AI</em>
                    {{ msg.content }}
                  </div>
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

    <!-- ===== 通知公告（?tab=notice）===== -->
    <div v-else class="notice-pane">
      <section class="notice-card">
        <div class="notice-card__head">
          <h2>发送通知</h2>
          <p>广播内容即时送达所有选中对象，发送后不可撤回</p>
        </div>
        <el-form label-position="top">
          <el-form-item label="发送对象">
            <el-radio-group v-model="noticeForm.target">
              <el-radio v-for="t in noticeTargets" :key="t.value" :value="t.value">
                {{ t.label }}
              </el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="固定模板">
            <div class="template-list">
              <button
                v-for="t in noticeTemplates"
                :key="t.label"
                type="button"
                class="template-chip"
                :class="{ active: selectedTemplate === t.content }"
                @click="pickNoticeTemplate(t)"
              >
                {{ t.label }}
              </button>
            </div>
            <div class="template-tip">点一下填入内容，可在文本框里再改；再点一次取消</div>
          </el-form-item>
          <el-form-item label="通知内容">
            <el-input
              v-model="noticeForm.content"
              type="textarea"
              :rows="4"
              maxlength="1000"
              show-word-limit
              placeholder="请输入要广播的通知内容，如：系统将于今晚 23 点进行维护，请提前保存订单。"
            />
          </el-form-item>
        </el-form>
        <footer class="notice-card__foot">
          <span>发送后所有选中对象都会收到一条系统通知</span>
          <el-button type="primary" :loading="noticeSending" @click="sendBroadcast">
            发送通知
          </el-button>
        </footer>
      </section>

      <section class="notice-card" v-loading="noticeLoading">
        <div class="notice-card__head">
          <h2>发送记录</h2>
          <p>最近 50 次广播，按时间倒序</p>
        </div>
        <el-table :data="noticeHistory" stripe>
          <el-table-column label="发送时间" width="180">
            <template #default="{ row }">
              {{ row.createdAt ? new Date(row.createdAt).toLocaleString() : '-' }}
            </template>
          </el-table-column>
          <el-table-column label="对象" width="120">
            <template #default="{ row }">
              <el-tag size="small" effect="plain">{{ row.targetLabel || row.target }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="发送人" width="120" show-overflow-tooltip>
            <template #default="{ row }">
              <span v-if="row.adminName">{{ row.adminName }}</span>
              <span v-else class="sender-id">{{ senderName(row) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="送达数" width="100" align="center">
            <template #default="{ row }">{{ row.sentCount ?? 0 }}</template>
          </el-table-column>
          <el-table-column label="内容" min-width="260" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="history-content">{{ row.content }}</span>
            </template>
          </el-table-column>
        </el-table>
        <el-empty v-if="!noticeLoading && !noticeHistory.length" description="暂无发送记录" />
      </section>
    </div>

    <!-- ===== AI 对话（客服会话）· 整页 =====
         买家转人工之前的那段问答全在这里，只读：改不了也发不了，
         避免管理员一不小心把「补一句」发成了买家可见的回复。
         ⚠ 位置在「通知公告」那段 v-else 之后：插在两个分支中间会把
           v-if / v-else 拆散，Vue 编译期直接报 "v-else has no adjacent v-if"。 -->
    <SubPage
      v-if="panel === 'ai'"
      title="与 AI 客服的对话"
      :subtitle="activeConv?.name ? `买家：${activeConv.name}` : ''"
      @back="closePanel"
    >
      <p class="ai-dialog__meta">
        <el-icon><Cpu /></el-icon>
        <span v-if="aiMessages.length">
          转人工前的 {{ aiMessages.length }} 条往来
          <template v-if="handoffAt">，{{ fmtBubbleTime(handoffAt) }} 转人工</template>
        </span>
        <span v-else>该买家还没有与 AI 客服的对话记录</span>
      </p>

      <div ref="aiBodyRef" class="ai-dialog__body">
        <div v-if="!aiMessages.length" class="pane-empty">
          <el-icon class="pane-empty__icon"><ChatDotRound /></el-icon>
          <p>暂无 AI 对话</p>
          <span>买家一进来就要求转人工，或这段会话是直接由人工接起的</span>
        </div>
        <template v-else>
          <template v-for="(msg, index) in aiMessages" :key="msg.id">
            <div v-if="showTimeDivider(aiMessages, index)" class="time-divider">
              <span>{{ fmtBubbleTime(msg.createdAt) }}</span>
            </div>
            <div
              class="bubble-row"
              :class="[
                msg.senderRole === 'merchant' ? 'is-me' : 'is-peer',
                { tight: bubbleGroup(aiMessages, index).tightTop }
              ]"
            >
              <span
                v-if="msg.senderRole !== 'merchant'"
                class="avatar xs"
                :style="avatarStyle(activeConv)"
                :class="{ ghost: !bubbleGroup(aiMessages, index).showAvatar }"
              >
                <template v-if="bubbleGroup(aiMessages, index).showAvatar && !hasAvatar(activeConv)">
                  {{ initialOf(activeConv) }}
                </template>
              </span>
              <div class="bubble" :class="{ 'is-ai': msg.isAi }">
                <em v-if="msg.isAi" class="bubble-ai">AI</em>
                {{ msg.content }}
              </div>
            </div>
          </template>
        </template>
      </div>

      <template #footer>
        <span class="ai-dialog__tip">
          这段是 AI 时代的记录，管理员回复请回到会话页进行
        </span>
        <el-button @click="closePanel">返回会话</el-button>
      </template>
    </SubPage>
  </div>
</template>

<style scoped>
/*
 * 本页视觉对齐商家端消息中心（my-vue-app/src/views/messages/index.vue）。
 * 商家端那套 token 在管理端全局不存在（管理端用的是 --app-* 体系），
 * 所以在这里按 .mc-page 局部声明一份同值变量，避免改 theme.css 波及其他页面。
 * 值一一取自 my-vue-app/src/styles/theme.css。
 */
.mc-page {
  --chat-brand: #2f80ed;
  --chat-brand-50: #f4f8ff;
  --chat-brand-100: #e9f1fe;
  --chat-brand-200: #d6e6fd;
  --chat-t-1: #16233a;
  --chat-t-2: #46586e;
  --chat-t-3: #7d8b9e;
  --chat-t-4: #a9b5c4;
  --chat-ink: #001529;
  --chat-surface: #ffffff;
  --chat-bg-soft: #f7fafd;
  --chat-line: #e6ecf5;
  --chat-line-soft: #f0f4fa;
  --chat-r-sm: 10px;
  --chat-r-lg: 18px;
  --chat-sh-xs: 0 1px 2px rgba(16, 42, 74, 0.05);
  --chat-sh-sm: 0 2px 8px rgba(16, 42, 74, 0.055), 0 1px 2px rgba(16, 42, 74, 0.04);
  --chat-danger: #f04b4b;

  display: flex;
  flex-direction: column;
  max-width: 1200px;
  margin: 0 auto;
  color: var(--chat-t-1);
  height: calc(100vh - 112px);
  min-height: 480px;
}

/* ---------- 页头（对齐商家端 .page-head：一行标题 + 一行说明） ---------- */
.mc-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 18px;
}
.mc-head__main {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.mc-head h1 {
  margin: 0;
  font-size: 21px;
  font-weight: 700;
  letter-spacing: 0.2px;
  line-height: 1.3;
  color: var(--chat-t-1);
}
.mc-head__desc {
  margin: 0;
  color: var(--chat-t-3);
  font-size: 13px;
}
.mc-head__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.mc-unread-pill {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  background: #fef0f0;
  color: var(--chat-danger);
  font-size: 12px;
  font-weight: 600;
}
.mc-refresh {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  appearance: none;
  border: 1px solid var(--chat-line);
  border-radius: var(--chat-r-sm);
  background: var(--chat-surface);
  color: var(--chat-t-2);
  font-size: 15px;
  cursor: pointer;
  transition: color var(--dur, 0.24s) cubic-bezier(0.4, 0, 0.2, 1),
    border-color var(--dur, 0.24s) cubic-bezier(0.4, 0, 0.2, 1),
    background-color var(--dur, 0.24s) cubic-bezier(0.4, 0, 0.2, 1);
}
.mc-refresh:hover {
  color: var(--chat-brand);
  border-color: var(--chat-brand-200);
  background: var(--chat-brand-50);
}
.mc-refresh.spinning .el-icon {
  animation: mc-spin 0.9s linear infinite;
}
@keyframes mc-spin {
  to {
    transform: rotate(360deg);
  }
}

/* ---------- 客服会话：两栏 ---------- */
.chat-shell {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--chat-line);
  border-radius: var(--chat-r-lg);
  background: var(--chat-surface);
  box-shadow: var(--chat-sh-sm);
}
.conv-pane {
  display: flex;
  flex-direction: column;
  flex: 0 0 286px;
  min-width: 0;
  border-right: 1px solid var(--chat-line-soft);
  background: var(--chat-bg-soft);
}
.pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--chat-line-soft);
}
.pane-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--chat-t-1);
}
.pane-count {
  padding: 0 7px;
  border-radius: 999px;
  background: var(--chat-brand-100);
  color: var(--chat-brand);
  font-size: 11.5px;
  font-weight: 600;
}
.conv-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 0;
  padding: 6px;
  list-style: none;
}
.conv-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 10px;
  appearance: none;
  border: 1px solid transparent;
  border-radius: var(--chat-r-sm);
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: all 0.2s;
}
.conv-item:hover {
  background: var(--chat-surface);
  border-color: var(--chat-line);
}
.conv-item.active {
  background: var(--chat-surface);
  border-color: var(--chat-brand-200);
  box-shadow: var(--chat-sh-xs);
}
.avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: linear-gradient(135deg, #6fb1ff, #2f80ed);
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  background-size: cover;
  background-position: center;
  overflow: hidden;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}
/* 气泡分组：同一方向连泡时，后置头像用占位隐藏，保持左列对齐不左右跳 */
.avatar.ghost {
  opacity: 0;
}
.avatar.sm {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  font-size: 14px;
}
.avatar.xs {
  width: 28px;
  height: 28px;
  border-radius: 9px;
  font-size: 12.5px;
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
  font-size: 13.5px;
  font-weight: 600;
  color: var(--chat-t-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.conv-item.unread .conv-name {
  color: var(--chat-ink);
}
.conv-time {
  flex: none;
  font-size: 11px;
  color: var(--chat-t-4);
}
.conv-last {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--chat-t-3);
}
.conv-last em {
  font-style: normal;
  color: var(--chat-t-4);
}
.conv-badge {
  flex: none;
  min-width: 18px;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--chat-danger);
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  text-align: center;
}

/* ---------- 聊天窗 ---------- */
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
  padding: 11px 14px;
  border-bottom: 1px solid var(--chat-line-soft);
}
.chat-back {
  appearance: none;
  border: 1px solid #e4ebee;
  border-radius: 8px;
  background: #fff;
  color: #48617a;
  font-size: 12px;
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
  font-size: 14px;
  font-weight: 600;
  color: var(--chat-t-1);
}
.chat-head__meta {
  font-size: 11.5px;
  color: var(--chat-t-3);
}
/* 头部右侧：「查看AI聊天」+ 未读数，整体靠右，别和买家信息挤在一起 */
.chat-head__ops {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.chat-ai-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  appearance: none;
  border: 1px solid #d7e3f5;
  border-radius: 999px;
  background: #f4f8ff;
  color: #2f6fd0;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}
.chat-ai-btn:hover {
  border-color: #2f80ed;
  background: #e8f2ff;
  color: #1c5fc4;
}
.chat-head__unread {
  padding: 3px 10px;
  border-radius: 999px;
  background: #fef0f0;
  color: #e64545;
  font-size: 12px;
  font-weight: 600;
}
.chat-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px;
  background: var(--chat-bg-soft);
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
  font-size: 11px;
  color: #9aabb8;
}
.handoff-divider {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 0;
}
.handoff-divider::before,
.handoff-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: #e4ebee;
}
.handoff-divider span {
  padding: 3px 12px;
  border-radius: 999px;
  background: #eaf3ff;
  color: #2f6fd0;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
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
/* 同一方向连着几条，顶端空隙收紧，视觉上粘成一簇 */
.bubble-row.tight {
  margin-top: 2px;
}
.bubble {
  max-width: min(72%, 520px);
  padding: 9px 12px;
  border-radius: 14px;
  font-size: 13.5px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
/* AI 气泡：右侧给个淡紫/蓝渐变 + 细边，和真人回话拉开层次 */
.is-me .bubble.is-ai {
  background: linear-gradient(135deg, #6f8ee8, #5a7df0);
  border: 1px solid rgba(90, 125, 240, 0.35);
}
.is-me .bubble.is-ai .bubble-ai {
  background: rgba(255, 255, 255, 0.26);
}
.is-peer .bubble {
  border: 1px solid var(--chat-line);
  border-top-left-radius: 4px;
  background: #fff;
  color: #172b3a;
}
.is-me .bubble {
  border-top-right-radius: 4px;
  background: linear-gradient(135deg, #4facfe, #2f80ed);
  color: #fff;
}
.is-me .bubble.is-ai {
  background: linear-gradient(135deg, #8ab6ff, #4facfe);
}
.bubble-ai {
  display: inline-block;
  margin-right: 6px;
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.28);
  font-style: normal;
  font-size: 11px;
  font-weight: 700;
}
.chat-foot {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  padding: 10px 14px;
  border-top: 1px solid var(--chat-line-soft);
  background: #fff;
}
.chat-foot .el-textarea {
  flex: 1;
}
.send-icon {
  margin-right: 4px;
}

/* ---------- 空态 ---------- */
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
/* 具体色值：.pane-empty 也会出现在 append-to-body 的 AI 弹窗里，那里取不到 --chat-* */
.pane-empty__icon {
  font-size: 30px;
  color: #a9b5c4;
}
.pane-empty p {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: #46586e;
}
.pane-empty span {
  max-width: 220px;
  font-size: 11.5px;
  line-height: 1.6;
  color: #a9b5c4;
}
.pane-tip {
  padding: 16px;
  font-size: 12px;
  color: var(--chat-t-3);
  text-align: center;
}

/* ---------- 通知公告 ---------- */
.notice-pane {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
}
.notice-card {
  padding: 20px 24px;
  background: #fff;
  border: 1px solid #e4ebee;
  border-radius: 10px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
  transition: box-shadow 0.2s;
}
.notice-card:hover {
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.09);
}
.notice-card + .notice-card {
  margin-top: 18px;
}
.notice-card__head h2 {
  margin: 0 0 5px;
  font-size: 17px;
}
.notice-card__head p {
  margin: 0 0 20px;
  color: #738694;
  font-size: 13px;
}
.notice-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 58px;
  padding-top: 8px;
  color: #738694;
  font-size: 13px;
}
.template-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  width: 100%;
}
.template-chip {
  padding: 6px 16px;
  border: 1px solid #d4dee6;
  border-radius: 999px;
  background: #fff;
  color: #48617a;
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
}
.template-chip:hover {
  transform: translateY(-1px);
  border-color: #1677ff;
  color: #1677ff;
  box-shadow: 0 3px 8px rgba(22, 119, 255, 0.14);
}
.template-chip.active {
  transform: none;
  border-color: #1677ff;
  background: #eaf3ff;
  color: #1677ff;
  font-weight: 600;
  box-shadow: 0 3px 10px rgba(22, 119, 255, 0.2);
}
.template-tip {
  margin-top: 8px;
  color: #a0b0bd;
  font-size: 12px;
}
.history-content {
  color: #172b3a;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* 发送人解析不到时的裸 ID，弱化显示 */
.sender-id {
  color: #a8abb2;
  font-variant-numeric: tabular-nums;
}

/* ---------- AI 对话弹窗 ---------- */
.ai-dialog__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 10px;
  color: #738694;
  font-size: 12.5px;
}
.ai-dialog__meta .el-icon {
  color: #2f80ed;
  flex-shrink: 0;
}
.ai-dialog__body {
  /* 整页后不再被弹窗高度限制，按视口撑开：减掉顶栏 + 标签栏 + 页头 + 页脚 */
  height: calc(100vh - 340px);
  min-height: 260px;
  overflow-y: auto;
  padding: 12px;
  border: 1px solid #e4ebee;
  border-radius: 10px;
  /* 这一段原来是弹窗（append-to-body 挂到 body 下，取不到 .mc-page 的 --chat-* 变量），
     现在虽然回到页面里，仍保留具体色值，免得依赖变量层级 */
  background: #f7fafd;
}
/* 弹窗比聊天窗窄，气泡再收一点，别一句就顶到边 */
.ai-dialog__body .bubble {
  max-width: min(78%, 420px);
}
.ai-dialog__body .pane-empty {
  padding: 24px 16px;
}
.ai-dialog__tip {
  margin-right: 12px;
  color: #9aabb8;
  font-size: 12px;
}

/* ---------- 窄屏：列表与聊天窗二选一 ---------- */
@media (max-width: 859px) {
  .mc-page {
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