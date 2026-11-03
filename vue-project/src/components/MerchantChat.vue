<script setup>
/**
 * 与「某个商家」的站内会话窗（真实收发消息）。
 * ---------------------------------------------------------------------------
 * 入口只有一处：**商品详情页**的「联系商家」按钮。这是刻意的 —— 想咨询商品
 * 得先进商品页，会话天然带上「问的是哪件商品」的上下文（窗口顶部会显示商品名）。
 * 悬浮工具组里那一颗是**平台客服**（订单 / 支付 / 退换 / 发票），只管平台的事，
 * 不参与商品咨询，两者不要混（见 components/CustomerService.vue）。
 *
 * 形态选的是「居中模态卡片」（自己写，不用 el-dialog / el-drawer）：
 *   ① 聊天要连着看历史 + 打字，模态让用户专心，不会被身后的商品页分神；
 *   ② 遮罩用 `mousedown` 判「点在外面」，在窗内拖选文字后松手不会误关
 *      （用 click 判断会被浏览器补发的冒泡事件当成点外面）；
 *   ③ 需要的高度/层级/动效都在自己手里，比驯服组件库的默认样式省事。
 *
 * 无障碍与焦点：role=dialog + aria-modal + aria-labelledby；Esc 关闭；
 * 打开时焦点进输入框（聊天天然以输入为主），关闭时还给「打开它的那颗按钮」——
 * 用的是打开瞬间记下的 document.activeElement，不要求父组件配合。
 * 打开期间锁 body 滚动，否则滚轮会带着背后的商品页一起跑。
 *
 * 未登录：窗内给登录引导，**不**硬跳登录页。这些接口都要鉴权，硬发只会吃到
 * 401 被拦截器弹一句「登录已过期」，对游客是误导。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useRoute, useRouter } from 'vue-router'
import { ChatDotRound, Close, Promotion, Shop } from '@element-plus/icons-vue'
import { getHistory, markConversationRead, sendMessage } from '@/api/message'
import { getUserId, isLoggedIn, loginTarget } from '@/utils/auth'
import { QUICK_COMMANDS } from '@/config/service'

/** 打开时的轮询间隔：够快看到回复，又不至于把消息表打爆 */
const POLL_MS = 6000

const props = defineProps({
  /** 显隐，配合 `v-model:open` 使用 */
  open: { type: Boolean, default: false },
  /** 对话对象：该商品所属商家 */
  merchantId: { type: [Number, String], default: 0 },
  merchantName: { type: String, default: '' },
  /** 咨询的商品名，仅作上下文展示 */
  productName: { type: String, default: '' },
  /**
   * 内嵌形态：就地渲染，不 Teleport、不加遮罩、不锁 body 滚动、Esc 不关闭。
   * 给「客服消息页」那种左右分栏（会话列表 + 聊天区）用；默认仍是居中弹窗。
   */
  inline: { type: Boolean, default: false },
  /**
   * 平台客服：在输入框上方渲染一排可点的快捷提问胶囊，点一下直接发出。
   * 仅平台客服（访客/Filter merchants）开；商品「联系商家」会话不开，保持原样。
   */
  isPlatform: { type: Boolean, default: false },
})

const emit = defineEmits(['update:open'])

const route = useRoute()
const router = useRouter()

const scrollRef = ref(null)
const inputRef = ref(null)

const logged = ref(false)
const userId = ref(0)
const messages = ref([])
const draft = ref('')
const loading = ref(false)
const sending = ref(false)

const targetId = computed(() => Number(props.merchantId) || 0)
const validTarget = computed(() => targetId.value > 0)

// 跳到该商家的店铺整页（游客可看）
const goShop = () => {
  if (!validTarget.value) return
  router.push({ name: 'Shop', query: { id: targetId.value } })
}

/* ---------- 时间展示 ---------- */
const pad = (n) => String(n).padStart(2, '0')

const toDate = (value) => {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

const fmtTime = (value) => {
  const d = toDate(value)
  if (!d) return ''
  const now = new Date()
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.toDateString() === now.toDateString()) return hm
  return `${d.getMonth() + 1}-${pad(d.getDate())} ${hm}`
}

/** 相邻两条间隔超 5 分钟才插时间分隔，不然每条消息都顶一行时间很吵 */
const showDivider = (index) => {
  if (index === 0) return true
  const prev = toDate(messages.value[index - 1]?.createdAt)
  const cur = toDate(messages.value[index]?.createdAt)
  if (!prev || !cur) return false
  return cur.getTime() - prev.getTime() > 5 * 60 * 1000
}

/* ---------- 数据 ---------- */
const scrollToBottom = () => {
  const el = scrollRef.value
  if (el) el.scrollTop = el.scrollHeight
}

const loadMessages = async (silent = false) => {
  if (!logged.value || !validTarget.value) return
  if (!silent) loading.value = true
  try {
    const res = await getHistory({ merchantId: targetId.value, userId: userId.value })
    messages.value = res.data || []
    await nextTick()
    scrollToBottom()
    if (props.open) await markRead()
  } catch {
    /* 提示由 request.js 统一弹，这里只要别让页面炸掉 */
  } finally {
    if (!silent) loading.value = false
  }
}

const markRead = async () => {
  if (!logged.value || !validTarget.value) return
  try {
    await markConversationRead({ merchantId: targetId.value, userId: userId.value })
  } catch {
    /* 标已读失败不影响阅读 */
  }
}

/** 快捷指令：填进草稿框并直接发送（点一下免手打） */
const quickSend = (text) => {
  draft.value = text
  doSend()
}

const doSend = async () => {
  const content = draft.value.trim()
  if (!content || sending.value) return
  if (!validTarget.value) {
    ElMessage.warning('还没有找到可联系的商家')
    return
  }
  sending.value = true
  try {
    await sendMessage({ merchantId: targetId.value, content })
    draft.value = ''
    await loadMessages(true)
  } catch {
    /* 保留草稿，用户不用重打 */
  } finally {
    sending.value = false
  }
}

const goLogin = () => {
  close()
  router.push(loginTarget(route.fullPath))
}

/* ---------- 开关 / 轮询 / 副作用 ---------- */
const close = () => emit('update:open', false)

const onMaskDown = () => {
  // 内嵌形态下遮罩退化成了普通容器，点它不该把会话关掉
  if (!props.inline) close()
}

let pollTimer = null
/** 打开瞬间的焦点来源，关闭时还回去 */
let restoreEl = null
/** 打开前的 body overflow，关闭时原样恢复 */
let prevOverflow = ''

const tick = async () => {
  if (!props.open || !logged.value || !validTarget.value) return
  try {
    const res = await getHistory({ merchantId: targetId.value, userId: userId.value })
    const list = res.data || []
    /* 只在「内容真的变了」时重新赋值，免得把用户正在看的滚动位置顶掉。
       原来只比条数：删一条 + 增一条（条数不变）时界面会停在旧内容上 ——
       消息被撤回 / 管理员清理后就会出现「明明有新消息却刷不出来」。
       末条 id 是「有没有新消息」的硬信号，配上条数即可覆盖增、删两种情况。 */
    const changed =
      list.length !== messages.value.length ||
      (list.length > 0 &&
        list[list.length - 1]?.id !== messages.value[messages.value.length - 1]?.id)
    if (changed) {
      messages.value = list
      await nextTick()
      scrollToBottom()
    }
    await markRead()
  } catch {
    /* 轮询失败静默，下次再来 */
  }
}

const schedulePoll = () => {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  if (!props.open || !logged.value || !validTarget.value) return
  pollTimer = setInterval(tick, POLL_MS)
}

/** 打开会话：读登录态、拉历史、起轮询、焦点进输入框 */
const bootChat = async () => {
  logged.value = isLoggedIn() && getUserId() > 0
  userId.value = getUserId()
  draft.value = ''
  messages.value = []
  if (logged.value && validTarget.value) await loadMessages()
  schedulePoll()

  await nextTick()
  inputRef.value?.focus()
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      if (!props.inline) {
        restoreEl = document.activeElement
        prevOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
      }
      await bootChat()
    } else {
      if (!props.inline) document.body.style.overflow = prevOverflow
      schedulePoll()
      const el = restoreEl
      restoreEl = null
      await nextTick()
      /*
       * 等一帧再还焦点：点遮罩关闭时，浏览器是在 `mousedown` 的**默认动作**里把焦点挪回
       * body 的，那一刻我们已经被关掉了 —— 紧接着同步 focus() 会和它赛跑，实测被抢走
       * （activeElement 停在了 body，键盘用户下一次 Tab 得从头开始）。
       * rAF 排在本次事件任务结束之后，稳赢。
       */
      requestAnimationFrame(() => el?.focus?.())
    }
  },
)

const onDocKeydown = (event) => {
  // 内嵌形态里 Esc 不该把会话收掉 —— 它是页面的一部分，不是临时弹层
  if (!props.open || props.inline || event.key !== 'Escape') return
  close()
}

onMounted(() => {
  document.addEventListener('keydown', onDocKeydown)
  // 内嵌形态是「挂载即打开」（open 恒为 true），watch 不会触发，这里补一次初始化
  if (props.inline && props.open) bootChat()
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocKeydown)
  if (pollTimer) clearInterval(pollTimer)
  /* 兜底：组件被卸载时别把 body 的滚动永远锁住 */
  if (props.open && !props.inline) document.body.style.overflow = prevOverflow
})
</script>

<template>
  <!--
    inline 时给 Teleport 加 disabled：内容就地渲染（仍在当前 DOM 位置），
    这样弹窗 / 内嵌两种形态能共用下面同一份卡片结构，不用复制一遍模板。
  -->
  <Teleport to="body" :disabled="inline">
    <Transition name="mc-pop">
      <!-- 遮罩本身负责「点外面关闭」；用 mousedown.self 才不会把窗内拖选文字误判成点外面 -->
      <div
        v-if="open"
        class="mc-mask"
        :class="{ 'mc-mask-inline': inline }"
        @mousedown.self="onMaskDown"
      >
        <section
          class="mc-card"
          :class="{ 'mc-card-inline': inline }"
          :role="inline ? undefined : 'dialog'"
          :aria-modal="inline ? undefined : 'true'"
          aria-labelledby="mc-title"
        >
          <header class="mc-head">
            <div class="mc-headline">
              <h2 id="mc-title" class="mc-title">{{ merchantName || '联系商家' }}</h2>
              <span class="mc-sub">站内消息 · 商家回复会出现在这里</span>
            </div>
            <button
              v-if="validTarget"
              type="button"
              class="mc-shop"
              title="进入店铺"
              @click="goShop"
            >
              <el-icon :size="14"><Shop /></el-icon>
              <span>进入店铺</span>
            </button>
            <button
              type="button"
              class="mc-close"
              title="关闭"
              aria-label="关闭聊天窗口"
              @click="close"
            >
              <el-icon :size="15"><Close /></el-icon>
            </button>
          </header>

          <!-- 上下文：让用户一眼确认「我在问哪件商品」 -->
          <div v-if="productName" class="mc-context" :title="productName">
            <span class="mc-context-label">咨询商品</span>
            <span class="mc-context-name">{{ productName }}</span>
          </div>

          <!-- 未登录：只给引导，不发请求 -->
          <div v-if="!logged" class="mc-signin">
            <el-icon class="mc-signin-ico"><ChatDotRound /></el-icon>
            <p>登录后就能直接给商家留言</p>
            <span>商家会在工作台收到你的消息并回复</span>
            <el-button type="primary" round @click="goLogin">去登录</el-button>
          </div>

          <!-- 商品没关联商家：没有对话对象，打开也是空窗 -->
          <div v-else-if="!validTarget" class="mc-tip">
            这个商品还没有关联商家，暂时无法发起会话。
          </div>

          <template v-else>
            <div ref="scrollRef" class="mc-msgs">
              <div v-if="loading && !messages.length" class="mc-tip">正在加载对话…</div>
              <div v-else-if="!messages.length" class="mc-tip">
                还没有消息，把你想问的告诉商家吧
              </div>
              <template v-else>
                <template v-for="(msg, index) in messages" :key="msg.id">
                  <div v-if="showDivider(index)" class="mc-time">
                    <span>{{ fmtTime(msg.createdAt) }}</span>
                  </div>
                  <div class="mc-row" :class="msg.senderRole === 'user' ? 'is-me' : 'is-peer'">
                    <div class="mc-bubble">{{ msg.content }}</div>
                  </div>
                </template>
              </template>
            </div>

            <div v-if="isPlatform" class="mc-quick">
              <button
                v-for="c in QUICK_COMMANDS"
                :key="c"
                type="button"
                class="mc-quick-chip"
                @click="quickSend(c)"
              >
                {{ c }}
              </button>
            </div>

            <footer class="mc-input">
              <textarea
                ref="inputRef"
                v-model="draft"
                rows="1"
                maxlength="1000"
                placeholder="输入内容，Enter 发送 / Shift + Enter 换行"
                aria-label="消息内容"
                @keydown.enter.exact.prevent="doSend"
              />
              <button
                type="button"
                class="mc-send"
                :disabled="sending || !draft.trim()"
                title="发送"
                aria-label="发送"
                @click="doSend"
              >
                <el-icon :size="17"><Promotion /></el-icon>
              </button>
            </footer>
          </template>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.mc-mask {
  position: fixed;
  inset: 0;
  z-index: 1500;
  display: grid;
  place-items: center;
  padding: 16px;
  /* 半透明遮罩：既压住背后页面把注意力收到会话上，又能看见自己从哪页进来的 */
  background: rgba(15, 23, 42, 0.34);
}

.mc-card {
  display: flex;
  flex-direction: column;
  width: min(420px, calc(100vw - 32px));
  /* 矮视口（横屏手机 / 被压扁的窗口）下不留空档也顶不穿顶部 */
  height: min(560px, calc(100vh - 64px));
  padding: 14px 14px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--bg-card-strong);
  box-shadow: var(--shadow-hover);
  text-align: left;
}

.mc-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  flex: none;
}

.mc-headline {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.mc-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mc-sub {
  font-size: 12px;
  color: var(--text-3);
}

.mc-close {
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease;
}

.mc-shop {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--brand);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--brand);
  font-size: 12px;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease;
}

.mc-shop:hover {
  background: var(--brand);
  color: #fff;
}

.mc-close:hover {
  background: var(--brand-soft);
  color: var(--brand);
}

.mc-close:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.mc-context {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  padding: 7px 10px;
  border-radius: var(--radius-sm);
  background: var(--brand-soft);
  font-size: 12px;
  color: var(--text-2);
  /* 商品名可能很长，宁可省略也不要把卡片撑破 */
  min-width: 0;
}

.mc-context-label {
  flex: none;
  color: var(--brand);
}

.mc-context-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ========== 内嵌形态（inline）==========
   遮罩退化成普通容器、卡片铺满父容器，交给宿主页面排版 */
.mc-mask-inline {
  position: static;
  z-index: auto;
  display: block;
  /* 撑满宿主给的那块聊天区（flex 子项要显式给 flex/min-height 才吃得满） */
  flex: 1;
  min-height: 0;
  height: 100%;
  padding: 0;
  background: transparent;
}

.mc-card-inline {
  width: 100%;
  height: 100%;
  padding: 14px 16px 12px;
  border: 0;
  box-shadow: none;
  background: transparent;
}

/* ---------- 消息区 ---------- */
.mc-msgs {
  flex: 1;
  min-height: 160px;
  margin-top: 10px;
  padding: 10px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-soft, #f7f9fc);
  scrollbar-width: thin;
  /* 聊天窗的惯例：消息从底部往上堆。只有一两条时贴底才不会在半空中吊着 */
  display: flex;
  flex-direction: column;
}

/*
 * 用「首个消息吃满上边距」而不是 justify-content: flex-end ——
 * 后者在滚动容器里会让溢出内容的上半部分滚不到（老问题）。
 * 空态/加载提示不参与，它自己用 auto 上下边距居中。
 */
.mc-msgs > :first-child:not(.mc-tip) {
  margin-top: auto;
}

.mc-tip {
  margin: auto 0;
  padding: 24px 12px;
  font-size: 12.5px;
  color: var(--text-3);
  text-align: center;
}

.mc-time {
  display: flex;
  justify-content: center;
  margin: 8px 0;
}

.mc-time span {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(16, 42, 74, 0.06);
  font-size: 11px;
  color: var(--text-3);
}

.mc-row {
  display: flex;
  margin-bottom: 8px;
}

.mc-row.is-me {
  justify-content: flex-end;
}

.mc-bubble {
  max-width: 78%;
  padding: 8px 11px;
  border-radius: 12px;
  font-size: 13.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

.is-peer .mc-bubble {
  border: 1px solid var(--border);
  border-top-left-radius: 4px;
  background: var(--bg-card-strong);
  color: var(--text-1);
}

.is-me .mc-bubble {
  border-top-right-radius: 4px;
  background: var(--brand);
  color: #fff;
}

/* ---------- 登录引导 ---------- */
.mc-signin {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 20px 12px;
  text-align: center;
}

.mc-signin-ico {
  font-size: 30px;
  color: var(--brand);
  opacity: 0.55;
}

.mc-signin p {
  margin: 4px 0 0;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-1);
}

.mc-signin span {
  max-width: 240px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}

.mc-signin .el-button {
  margin-top: 8px;
}

/* ---------- 快捷指令（仅平台客服，见 .mc-quick 的 isPlatform 门槛） ---------- */
.mc-quick {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 9px;
}
.mc-quick-chip {
  appearance: none;
  padding: 5px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  color: var(--text-2);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.4;
  cursor: pointer;
  transition: border-color 0.18s ease, color 0.18s ease, background 0.18s ease;
}
.mc-quick-chip:hover {
  border-color: var(--brand);
  color: var(--brand);
  background: var(--brand-soft);
}
.mc-quick-chip:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 1px;
}

/* ---------- 输入区 ---------- */
.mc-input {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  flex: none;
  margin-top: 10px;
}

.mc-input textarea {
  flex: 1;
  min-height: 38px;
  max-height: 96px;
  padding: 9px 11px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-card-strong);
  font-family: inherit;
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--text-1);
  resize: none;
  /* 跟着内容长高，最多 96px 然后自己滚 */
  field-sizing: content;
}

.mc-input textarea::placeholder {
  color: var(--text-3);
}

.mc-input textarea:focus {
  outline: none;
  border-color: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-soft);
}

.mc-send {
  flex: none;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 0;
  border-radius: var(--radius);
  background: var(--brand);
  color: #fff;
  cursor: pointer;
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.mc-send:hover:not(:disabled) {
  transform: translateY(-1px);
}

.mc-send:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.mc-pop-enter-active,
.mc-pop-leave-active {
  transition: opacity 0.2s ease;
}

.mc-pop-enter-active .mc-card,
.mc-pop-leave-active .mc-card {
  transition: transform 0.2s ease;
}

.mc-pop-enter-from,
.mc-pop-leave-to {
  opacity: 0;
}

.mc-pop-enter-from .mc-card,
.mc-pop-leave-to .mc-card {
  transform: translateY(8px) scale(0.97);
}

/* 系统开了「减少动效」就只留淡入淡出，不做位移缩放 */
@media (prefers-reduced-motion: reduce) {
  .mc-pop-enter-active .mc-card,
  .mc-pop-leave-active .mc-card {
    transition: none;
  }

  .mc-pop-enter-from .mc-card,
  .mc-pop-leave-to .mc-card {
    transform: none;
  }
}
</style>
