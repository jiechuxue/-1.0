<!-- src/views/messages/index.vue
     客服消息：左「会话列表」+ 右「聊天区」的分栏页，**不弹窗**。
     点左侧任一会话 → 右侧就地渲染聊天区（MerchantChat 的 inline 形态），
     切换会话时用 :key 强制重建组件，保证历史重新拉取、不会串台。
     数据来自后端 /messages/my-conversations（按 merchantId 聚合，带最后一条与未读数）。 -->
<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, Refresh } from '@element-plus/icons-vue'
import { getHistory, getMerchants, getMyConversations, markConversationRead } from '@/api/message'
import { getUserId } from '@/utils/auth'
import MerchantChat from '@/components/MerchantChat.vue'
import { toDisplayUrl } from '@/utils/image'

const router = useRouter()
const route = useRoute()

/* ========== 会话列表 ========== */
const list = ref<any[]>([])
const loading = ref(false)

const userId = getUserId()

const loadList = async (silent = false) => {
  if (!userId) return
  if (!silent) loading.value = true
  try {
    // 本项目的响应拦截器不解包，返回的仍是 { code, data, message } 整体
    const res = await getMyConversations()
    list.value = Array.isArray(res.data) ? res.data : []
  } catch {
    /* 错误提示由 request.js 统一弹，列表保持原样 */
  } finally {
    if (!silent) loading.value = false
  }
}

/* ========== 时间展示（与 MerchantChat 的规则保持一致） ========== */
const pad = (n: number) => String(n).padStart(2, '0')

const fmtTime = (value?: string) => {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.toDateString() === new Date().toDateString()) return hm
  return `${d.getMonth() + 1}-${pad(d.getDate())} ${hm}`
}

/* 平台通知列表的时间分隔与格式化：相邻超 5 分钟插一条，格式同 MerchantChat */
const fmtPlatformTime = (value?: string) => fmtTime(value)

const showPlatformDivider = (index: number) => {
  if (index === 0) return true
  const prev = platformMsgs.value[index - 1]?.createdAt
  const cur = platformMsgs.value[index]?.createdAt
  if (!prev || !cur) return false
  const prevD = new Date(prev).getTime()
  const curD = new Date(cur).getTime()
  if (Number.isNaN(prevD) || Number.isNaN(curD)) return false
  return curD - prevD > 5 * 60 * 1000
}

/* ========== 选中会话 ==========
 * activeId 语义：null=未选中；0=平台通知（merchantId=0 哨兵，只读）；>0=某商家。
 * 不能再用 0 当「未选中」哨兵 —— 平台通知会话本身 id 就是 0，会撞。 */
const activeId = ref<number | null>(null)

/**
 * 「从商品页跳进来」的商家：可能与该商家还没说过话，
 * 后端会话列表里根本没有这一条。这时用一个占位条目顶上，
 * 否则用户点了「联系商家」进来看到的是空页面。
 * 存成 ref 而不是塞进 list：list 每次轮询都会被整体替换掉。
 */
const pinned = ref<any>(null)

const activeConv = computed(() => {
  const hit = list.value.find((c) => c.merchantId === activeId.value)
  if (hit) return hit
  return pinned.value?.merchantId === activeId.value ? pinned.value : null
})

const openConv = (conv: any) => {
  if (conv.merchantId === undefined || conv.merchantId === null) {
    ElMessage.warning('该会话对象不存在，无法打开')
    return
  }
  // 先本地清零未读，聊天窗里会真的标已读（后端），下一次静默刷新会同步回来
  conv.unread = 0
  activeId.value = conv.merchantId
  // 平台通知（merchantId=0）：选中即拉它的只读公告；真实商家交给 MerchantChat 拉
  if (conv.merchantId === platformId) loadPlatform()
}

/** 左侧实际展示的列表：把「商品页带进来的新商家」也放进去，否则选中了却看不见 */
const displayList = computed(() => {
  if (!pinned.value) return list.value
  if (list.value.some((c) => c.merchantId === pinned.value.merchantId)) return list.value
  return [pinned.value, ...list.value]
})

/** 选中某个商家（会话列表里有就直接选中，没有就补一个占位会话） */
const selectMerchant = async (id: number, fallbackName = '') => {
  if (!id) return
  const hit = list.value.find((c) => c.merchantId === id)
  if (hit) {
    openConv(hit)
    return
  }

  let name = fallbackName
  let avatar = null
  try {
    const res = await getMerchants()
    const m = (Array.isArray(res.data) ? res.data : []).find(
      (x: any) => Number(x.merchantId) === id
    )
    if (m) {
      name = m.name || name
      avatar = m.avatar || null
    }
  } catch {
    /* 取不到就用 URL 上带的名字，再不行就是「商家」 */
  }

  pinned.value = {
    merchantId: id,
    name: name || '商家',
    avatar,
    lastMessage: '',
    lastRole: null,
    lastAt: null,
    unread: 0,
  }
  activeId.value = id
}

// 窄屏下右侧聊天占满整屏，这个按钮把列表换回来
const backToList = () => {
  activeId.value = null
}

/* ========== 平台通知（merchantId=0）：只读单向广播 ==========
 * 管理端发的平台广播以 (userId, merchantId=0, senderRole='system') 落进 messages，
 * 会话列表里名字叫「平台通知」。它是单方系统通知，不能回复，所以右侧不挂 MerchantChat
 * （那个组件只认识真实商家、还要发消息），就地渲染一条只读消息流即可。
 */
const platformId = 0
const platformMsgs = ref<any[]>([])
const platformLoading = ref(false)
const platformScrollRef = ref<HTMLElement | null>(null)

const activeIsPlatform = computed(() => activeId.value === platformId)

const scrollPlatformBottom = async () => {
  await nextTick()
  const el = platformScrollRef.value
  if (el) el.scrollTop = el.scrollHeight
}

const loadPlatform = async (silent = false) => {
  if (activeId.value !== platformId || !userId) return
  if (!silent) platformLoading.value = true
  try {
    const res = await getHistory({ merchantId: platformId, userId })
    platformMsgs.value = Array.isArray(res.data) ? res.data : []
    await markConversationRead({ merchantId: platformId, userId }).catch(() => {})
    // 平台通知也是按时间正序的只读消息流，同样始终展示最后一条
    scrollPlatformBottom()
  } catch {
    /* 错误提示由 request.js 统一弹 */
  } finally {
    if (!silent) platformLoading.value = false
  }
}

/* ========== 初始化 + 轮询 ========== */
// 列表也轮询：对方新发来的消息要能在未读角标上体现出来
// （聊天区自身有 6s 轮询，这里 10s 够用，不必太密）
let listTimer: ReturnType<typeof setInterval> | null = null

onMounted(async () => {
  if (!userId) {
    ElMessage.warning('请先登录')
    router.replace({ path: '/login', query: { redirect: '/messages' } })
    return
  }
  await loadList()

  // 商品详情页「联系商家」带过来的 ?merchant=xx&name=xx —— 直接选中这个商家开聊
  const preset = Number(route.query.merchant) || 0
  if (preset) await selectMerchant(preset, String(route.query.name || ''))

  listTimer = setInterval(() => {
    loadList(true)
    if (activeId.value === platformId) loadPlatform(true)
  }, 10000)
})

onBeforeUnmount(() => {
  if (listTimer) clearInterval(listTimer)
})
</script>

<template>
  <div class="messages-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">客服消息</h1>
        <p class="page-sub">与 {{ list.length }} 位商家的会话</p>
      </div>
      <button class="refresh-btn" :disabled="loading" @click="loadList()">
        <el-icon :size="14"><Refresh /></el-icon>
        {{ loading ? '刷新中...' : '刷新' }}
      </button>
    </header>

    <div class="msg-shell" :class="{ 'is-chating': activeId !== null }">
      <!-- 左：会话列表 -->
      <aside class="conv-pane">
        <div class="pane-title">会话列表</div>

        <div v-if="loading" class="pane-loading">
          <el-skeleton v-for="i in 4" :key="i" :rows="1" animated />
        </div>

        <div v-else-if="displayList.length" class="conv-list">
          <button
            v-for="conv in displayList"
            :key="conv.merchantId"
            type="button"
            class="conv-item"
            :class="{ active: conv.merchantId === activeId }"
            @click="openConv(conv)"
          >
            <span class="conv-avatar">
              <img v-if="conv.avatar" :src="toDisplayUrl(conv.avatar)" :alt="conv.name" />
              <span v-else class="avatar-fallback">{{ (conv.name || '商')[0] }}</span>
              <span v-if="conv.unread > 0" class="unread-badge">{{
                conv.unread > 99 ? '99+' : conv.unread
              }}</span>
            </span>

            <span class="conv-main">
              <span class="conv-row">
                <span class="conv-name">{{ conv.name || '商家' }}</span>
                <span class="conv-time">{{ fmtTime(conv.lastAt) }}</span>
              </span>
              <span class="conv-preview" :class="{ 'has-unread': conv.unread > 0 }">
                {{ conv.lastRole === 'merchant' ? '商家：' : '我：' }}{{ conv.lastMessage || '——' }}
              </span>
            </span>
          </button>
        </div>

        <div v-else class="pane-empty">
          <div class="empty-icon">💬</div>
          <p>还没有会话</p>
          <span>在商品页点「联系商家」就能开启对话</span>
          <button class="btn primary" @click="router.push('/Main/home')">去逛逛</button>
        </div>
      </aside>

      <!-- 右：聊天区（内嵌，不弹窗） -->
      <section class="chat-pane">
        <div class="chat-back">
          <button type="button" class="back-btn" @click="backToList">
            <el-icon :size="14"><ArrowLeft /></el-icon>
            返回会话列表
          </button>
          <span class="back-name">{{ activeConv?.name || '' }}</span>
        </div>

        <!-- 未选中会话时的占位。放在这里而不是用 v-if 把聊天区整个藏起来：
             聊天区高度是固定的，占位和真实聊天共用同一块，切换时不会跳版 -->
        <div v-if="activeId === null" class="chat-placeholder">
          <div class="empty-icon">💬</div>
          <p>从左侧选择一个会话</p>
          <span>聊天记录会直接显示在这里</span>
        </div>

        <!-- 平台通知（merchantId=0）：只读单向广播，不挂 MerchantChat -->
        <div v-else-if="activeIsPlatform" class="platform-pane">
          <div class="platform-head">
            <span class="platform-tag">📣</span>
            <div>
              <div class="platform-title">平台通知</div>
              <div class="platform-sub">系统单向广播 · 无法回复</div>
            </div>
          </div>
          <div ref="platformScrollRef" class="platform-msgs" v-loading="platformLoading">
            <div v-if="!platformLoading && !platformMsgs.length" class="platform-empty">
              <div class="empty-icon">📭</div>
              <p>暂无通知</p>
            </div>
            <template v-else>
              <template v-for="(msg, i) in platformMsgs" :key="msg.id">
                <div v-if="showPlatformDivider(i)" class="mc-time">
                  <span>{{ fmtPlatformTime(msg.createdAt) }}</span>
                </div>
                <div class="platform-msg">
                  <div class="platform-bubble">{{ msg.content }}</div>
                </div>
              </template>
            </template>
          </div>
          <div class="platform-foot">这是平台向您发送的公告，仅作查看</div>
        </div>

        <!--
          :key 绑 merchantId —— 切换会话时强制重建组件，
          历史消息、轮询、草稿都是干净的，不会串到上一个商家去。
        -->
        <MerchantChat
          v-else
          :key="activeId"
          inline
          :open="true"
          :merchant-id="activeId"
          :merchant-name="activeConv?.name || '商家'"
          product-name=""
        />
      </section>
    </div>
  </div>
</template>

<style scoped>
.messages-page {
  max-width: 1000px;
  margin: 0 auto;
  padding: 24px 16px 60px;
}

/* ========== 头部 ========== */
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}

.page-title {
  font-size: 22px;
  font-weight: 700;
  color: var(--text-1);
}

.page-sub {
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-3);
}

.refresh-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 18px;
  border: 1.5px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  font-size: 13px;
  color: var(--text-2);
  transition: all 0.2s;
}

.refresh-btn:hover:not(:disabled) {
  border-color: var(--brand);
  color: var(--brand);
}

.refresh-btn:disabled {
  color: #c9cdd4;
  cursor: not-allowed;
}

/* ========== 分栏 ========== */
.msg-shell {
  display: grid;
  grid-template-columns: 300px 1fr;
  gap: 14px;
  /* 固定高度让左右两栏各自滚动，而不是把整页撑长 */
  height: min(620px, calc(100vh - 190px));
  min-height: 420px;
}

.conv-pane,
.chat-pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--bg-card-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

.pane-title {
  flex: none;
  padding: 12px 16px;
  border-bottom: 1px solid #f0f0f0;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-2);
  background: #fafbfc;
}

.pane-loading {
  padding: 16px;
  display: grid;
  gap: 14px;
}

/* ========== 会话列表 ========== */
.conv-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px;
  scrollbar-width: thin;
}

.conv-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background 0.2s;
}

.conv-item:hover {
  background: #f5f7fa;
}

.conv-item.active {
  background: var(--brand-soft, #e6f0ff);
}

.conv-avatar {
  position: relative;
  flex-shrink: 0;
  width: 42px;
  height: 42px;
}

.conv-avatar img,
.avatar-fallback {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}

.avatar-fallback {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #1677ff, #4096ff);
  color: #fff;
  font-size: 16px;
  font-weight: 600;
}

.unread-badge {
  position: absolute;
  top: -3px;
  right: -5px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-pill);
  background: #ff4d4f;
  border: 2px solid #fff;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  box-sizing: content-box;
}

.conv-main {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 4px;
}

.conv-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.conv-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conv-time {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}

.conv-preview {
  font-size: 12.5px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conv-preview.has-unread {
  color: var(--text-1);
  font-weight: 500;
}

/* ========== 空状态 ========== */
.pane-empty,
.chat-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px;
  text-align: center;
  color: var(--text-3);
}

.empty-icon {
  font-size: 40px;
}

.pane-empty p,
.chat-placeholder p {
  font-size: 14px;
  color: var(--text-1);
  font-weight: 600;
}

.pane-empty span,
.chat-placeholder span {
  max-width: 220px;
  font-size: 12px;
  line-height: 1.6;
}

/* ========== 聊天区 ========== */
.chat-pane {
  position: relative;
}

.chat-back {
  /* 宽屏不需要：列表一直可见 */
  display: none;
  align-items: center;
  gap: 10px;
  flex: none;
  padding: 8px 12px;
  border-bottom: 1px solid #f0f0f0;
  background: #fafbfc;
}

.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border: 1px solid #d9d9d9;
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  font-size: 12.5px;
  color: var(--text-2);
  cursor: pointer;
}

.back-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
}

/* 按钮（与订单页同一套） */
.btn {
  margin-top: 10px;
  padding: 8px 22px;
  border-radius: var(--radius-pill);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  border: 1.5px solid #d9d9d9;
  background: var(--bg-card-strong);
  color: var(--text-2);
  transition: all 0.25s;
}

.btn.primary {
  background: linear-gradient(135deg, #1677ff, #4096ff);
  border: none;
  color: #fff;
  box-shadow: 0 2px 8px rgba(22, 119, 255, 0.25);
}

.btn.primary:hover {
  opacity: 0.9;
}

/* ========== 平台通知（merchantId=0 只读广播） ========== */
.platform-pane {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--bg-card-strong);
}

.platform-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 20px;
  border-bottom: 1px solid #f0f0f0;
  background: #fafbfc;
}

.platform-tag {
  font-size: 18px;
}

.platform-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
}

.platform-sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-3);
}

.platform-msgs {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 18px;
  scrollbar-width: thin;
}

.platform-empty {
  height: 100%;
  min-height: 220px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--text-3);
}

.platform-empty p {
  margin: 0;
  font-size: 13px;
  color: var(--text-2);
  font-weight: 600;
}

.platform-msg {
  display: flex;
  margin-bottom: 8px;
}

.platform-bubble {
  max-width: 82%;
  padding: 9px 12px;
  border-radius: 12px;
  border: 1px solid var(--border);
  border-top-left-radius: 4px;
  background: var(--bg-card-strong);
  color: var(--text-1);
  font-size: 13.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

.platform-foot {
  flex: none;
  padding: 10px 16px;
  border-top: 1px solid #f0f0f0;
  background: #fafbfc;
  text-align: center;
  font-size: 12px;
  color: var(--text-3);
}

.platform-pane .mc-time {
  display: flex;
  justify-content: center;
  margin: 8px 0;
}

.platform-pane .mc-time span {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(16, 42, 74, 0.06);
  font-size: 11px;
  color: var(--text-3);
}

/* ========== 响应式：窄屏改成「列表 / 聊天」二选一 ========== */
@media (max-width: 860px) {
  .msg-shell {
    grid-template-columns: 1fr;
  }

  /* 选中会话后聊天占满，列表让位，靠顶部的「返回」切回来 */
  .msg-shell.is-chating .conv-pane {
    display: none;
  }

  .chat-back {
    display: flex;
  }
}
</style>
