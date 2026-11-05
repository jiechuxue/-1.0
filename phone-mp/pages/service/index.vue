<template>
	<!-- 顶部安全区：写入运行时状态栏高度（uni 的 --status-bar-height 恒为 25px，iOS 刘海机不够） -->
	<page-meta :page-style="'--nav-top:' + navTopPx + 'px'"></page-meta>
	<view class="chat">
		<!-- 顶栏：平台通知走紫色渐变（按 UI 图），普通客服会话保持白色 -->
		<view class="topbar" :class="{ 'is-sys': isSystemChat }">
			<view class="back" @click="goBack">
				<text class="back-arrow">‹</text>
			</view>
			<view class="topbar-title-wrap">
				<text class="topbar-title ellipsis">{{ isSystemChat ? '平台通知' : (merchantName || '在线客服') }}</text>
				<text v-if="isSystemChat" class="topbar-sub">官方账号 · 仅接收通知</text>
				<text v-else class="topbar-sub">
					<text class="dot" :class="{ 'is-ai': isAiChat && !handedOff }"></text>{{ chatSub }}
				</text>
			</view>
			<view class="back is-menu" @click="openMenu">
				<text class="menu-dots">⋯</text>
			</view>
		</view>

		<!-- ===== 会话菜单（左上角 ⋯ 弹出，照 UI 图） =====
		     浮层挂在顶栏下方，用 mask 拦截点击关闭；箭头对准 ⋯ 按钮 -->
		<view v-if="menuVisible" class="menu-mask" @click="closeMenu"></view>
		<view v-if="menuVisible" class="chat-menu">
			<view class="menu-arrow"></view>

			<view class="menu-row" @click="toggleMute">
				<view class="menu-ico is-mute"><text class="menu-ico-txt">🔔</text></view>
				<text class="menu-label">消息免打扰</text>
				<view class="menu-toggle" :class="{ 'is-on': muteOn }">
					<view class="menu-knob"></view>
				</view>
			</view>

			<view class="menu-row" @click="togglePin">
				<view class="menu-ico is-pin"><text class="menu-ico-txt">📌</text></view>
				<text class="menu-label">置顶会话</text>
				<view class="menu-toggle" :class="{ 'is-on': pinOn }">
					<view class="menu-knob"></view>
				</view>
			</view>

			<view class="menu-line"></view>

			<view class="menu-row" @click="clearHistory">
				<view class="menu-ico is-clear"><text class="menu-ico-txt">🗑</text></view>
				<text class="menu-label">清空聊天记录</text>
			</view>

			<view v-if="!isSystemChat" class="menu-row" @click="goShopProfile">
				<view class="menu-ico is-shop"><text class="menu-ico-txt">🏪</text></view>
				<text class="menu-label">查看店铺主页</text>
				<text class="menu-arrow-r">›</text>
			</view>

			<view v-if="!isSystemChat" class="menu-row" @click="transferHuman">
				<view class="menu-ico is-human"><text class="menu-ico-txt">🎧</text></view>
				<text class="menu-label">转接人工客服</text>
				<text v-if="!handedOff" class="menu-badge">高峰期</text>
				<text v-else class="menu-note">已转接</text>
			</view>

			<view class="menu-row" @click="goReport">
				<view class="menu-ico is-report"><text class="menu-ico-txt">⚠️</text></view>
				<text class="menu-label">投诉与举报</text>
				<text class="menu-arrow-r">›</text>
			</view>

			<view v-if="!isSystemChat" class="menu-row" @click="toggleBlock">
				<view class="menu-ico is-block"><text class="menu-ico-txt">🚫</text></view>
				<text class="menu-label is-danger">{{ blocked ? '解除拉黑' : '拉黑此商家' }}</text>
			</view>
		</view>

		<!-- 未登录门禁 -->
		<view v-if="!authed" class="gate">
			<view class="gate-icon">💬</view>
			<text class="gate-text">登录后即可与 {{ merchantName || '客服' }} 沟通</text>
			<view class="gate-btn" @click="goLogin">去登录</view>
			<view class="gate-hint" @click="goBack">暂不登录，返回上页</view>
		</view>

		<block v-else>
			<!-- 消息区 -->
			<scroll-view
				scroll-y
				class="msg-scroll"
				:scroll-into-view="scrollInto"
				:scroll-with-animation="scrollAnimated"
			>
				<!-- 平台通知：顶部说明（两侧虚线，照 UI 图） -->
				<view v-if="isSystemChat && !loading && messages.length" class="notice-hint">
					<view class="notice-hint-line"></view>
					<text class="notice-hint-txt">以下为平台官方通知，仅平台可发送</text>
					<view class="notice-hint-line"></view>
				</view>
				<view v-if="loading" class="msg-tip">加载中…</view>
				<view v-else-if="!messages.length" class="msg-tip">暂无消息，欢迎咨询。</view>
				<block v-else>
					<block v-for="(m, i) in messages" :key="m.id || i">
						<text v-if="showTime(m, i)" class="msg-time tnum">{{ dayLabel(m.createdAt) }}</text>
						<view
							:id="'m' + (m.id || i)"
							class="msg-row"
							:class="{ 'is-out': isOut(m), 'is-notice': isSystemChat }"
						>
							<view class="bubble-avatar" :class="isOut(m) ? 'is-me' : 'is-cs'">
								<text
									class="bubble-avatar-txt"
									:class="{ 'is-ai-txt': m.isAi && !isOut(m) }"
								>{{ isOut(m) ? myInitial : (isSystemChat ? '📣' : (m.isAi ? 'AI' : '客')) }}</text>
							</view>
							<view class="bubble" :class="{ 'is-notice': isSystemChat, 'is-card': !!cardOf(m) }">
								<!-- 售后/订单详情消息：content 是「发送给店铺」产出的结构化文本，
								     解析成功就渲染成退款卡片，而不是一堆裸文本 -->
								<template v-if="cardOf(m)">
									<RefundCardMessage :data="cardOf(m)" />
								</template>
								<template v-else>
									<!-- AI 生成的消息要标出来：用户有权知道对面不是真人 -->
									<view v-if="m.isAi && !isSystemChat" class="ai-chip">
										<text class="ai-chip-txt">AI 助手</text>
									</view>
									<text v-if="m.title" class="bubble-title">{{ m.title }}</text>
									<text class="bubble-text">{{ m.content }}</text>
								</template>
								<text v-if="isSystemChat" class="bubble-time tnum">{{ timeLabel(m.createdAt) }}</text>
							</view>
						</view>
					</block>
					<!-- AI 正在生成：模型调用要几秒，没有这个占位会让人以为消息没发出去 -->
					<view v-if="aiTyping" class="msg-row is-typing">
						<view class="bubble-avatar is-cs">
							<text class="bubble-avatar-txt is-ai-txt">AI</text>
						</view>
						<view class="bubble typing-bubble">
							<view class="typing-dot"></view>
							<view class="typing-dot"></view>
							<view class="typing-dot"></view>
						</view>
					</view>
					<view id="msg-end" style="height: 2rpx; margin: 0"></view>
				</block>
			</scroll-view>

			<!-- 平台通知：只读单向广播，无快捷/表情/输入，底部给一条说明 + 提醒状态（照 UI 图） -->
			<view v-if="isSystemChat" class="readonly-bar">
				<text class="readonly-text">平台通知不接受回复</text>
				<view class="remind-pill">
					<text class="remind-pill-txt">{{ remindOn ? '🔔 消息提醒已开启' : '🔕 消息提醒已关闭' }}</text>
				</view>
			</view>

			<!-- 快捷问题 / 表情 / 输入区：普通客服会话才有 -->
			<block v-else>
				<!-- 快捷问题：点一下填进输入框，省得买家手打 -->
				<view class="quick-bar">
					<view v-for="q in quickList" :key="q" class="quick-tag" @click="pickQuick(q)">{{ q }}</view>
				</view>

				<!-- 表情面板（纯前端插入，立即可用） -->
				<view v-if="emojiVisible" class="emoji-panel">
					<view v-for="e in EMOJIS" :key="e" class="emoji-item" @click="pickEmoji(e)">{{ e }}</view>
				</view>

				<!-- 已拉黑：不再给输入框，只留一条说明和解除入口（拉黑后还能发消息就是假的） -->
				<view v-if="blocked" class="blocked-bar">
					<text class="blocked-txt">已拉黑该商家，不会再收到对方消息</text>
					<text class="blocked-act" @click="toggleBlock">解除拉黑</text>
				</view>

				<!-- 输入区 -->
				<view v-else class="inputbar">
					<view class="ib-btn" @click="onPlus">＋</view>
					<textarea
						class="input"
						:value="content"
						placeholder="请描述您的问题…"
						placeholder-class="input-ph"
						maxlength="1000"
						:disabled="submitting"
						@input="content = $event.detail.value"
					/>
					<view class="ib-btn" :class="{ 'is-on': emojiVisible }" @click="emojiVisible = !emojiVisible">😊</view>
					<view class="send" :class="{ 'is-disabled': !content.trim() || submitting }" @click="sendMsg">
						{{ submitting ? '发送中' : '发送' }}
					</view>
				</view>
			</block>
		</block>

		<RefundProgressSheet
			:visible="sheetVisible"
			:merchant-id="sheetMerchantId"
			@update:visible="sheetVisible = $event"
		/>
	</view>
</template>

<script>
import { getMessagesHistory, sendMessage, markConversationRead, getProfile, getAiStatus } from '@/api/request'
import RefundProgressSheet from '@/components/refund-progress-sheet.vue'
import RefundCardMessage from '@/components/refund-card-message.vue'
import { parseAfterSaleContent } from '@/common/after-sale-card.js'
import { isBlocked, blockMerchant, unblockMerchant } from '@/common/chat-prefs'

const POLL_MS = 6000

/** 常见咨询：点一下填进输入框 */
const QUICK = ['退款进度', '催发货', '开票咨询', '联系人工']

/**
 * 会话偏好都落在本地 storage（按 merchantId 分开存）。
 * 后端 messages 表没有「免打扰 / 置顶 / 拉黑 / 清除时间」这些字段，
 * 也不打算为一个单机偏好加表 —— 这些都是本机行为，本地存就够，
 * 但必须真的生效（置顶影响消息中心排序、清除过滤历史、拉黑禁发），
 * 不能做成点了只弹个 toast 的假开关。
 */
const K_MUTE = (id) => 'chat_mute_' + id
const K_PIN = (id) => 'chat_pin_' + id
const K_CLEAR = (id) => 'chat_cleared_' + id

const EMOJIS = ['😊', '😄', '🙏', '👍', '❤️', '😅', '😢', '😭', '🤔', '👌', '🎁', '📦', '🚚', '💰', '⏰', '🙋']

export default {
	components: { RefundProgressSheet, RefundCardMessage },
	data() {
		return {
			merchantId: 0,
			merchantName: '',
			authed: false,
			/** 退款进度底部弹窗显隐（「退款进度」快捷项点开） */
			sheetVisible: false,
			/** 消息提醒开关（平台通知底部胶囊）*/ 
			remindOn: true,
			messages: [],
			loading: false,
			content: '',
			submitting: false,
			scrollInto: '',
			/** 滚到底是否带动画：首次打开关掉动画瞬间定位到最新，发送后才带动画过渡 */
			scrollAnimated: true,
			timer: null,
			myNickname: '',
			emojiVisible: false,
			/** 平台客服账号 id（后端 AI 客服绑定的是它，拿到才敢显示 AI 标识） */
			csMerchantId: 0,
			/** AI 正在生成回复 */
			aiTyping: false,
			/** 已转人工：副标题要换成人工口径，别还说"AI 秒回" */
			handedOff: false,
			/** 会话菜单（左上角 ⋯）浮层 */
			menuVisible: false,
			/** 消息免打扰 / 置顶 / 拉黑 / 清空时间点 —— 都存本地，按 merchantId 区分 */
			muteOn: false,
			pinOn: false,
			blocked: false,
			clearedAt: 0,
			QUICK,
			EMOJIS,
		}
	},
	computed: {
		/**
		 * 快捷问题标签。
		 * H5 端去掉「退款进度」：网页版没有可用的售后时间线数据源，
		 * 点开是空弹窗，不如不摆 —— 小程序 / APP 保留（那边流程完整）。
		 */
		quickList() {
			return QUICK
		},
		userId() {
			return Number(uni.getStorageSync('userId')) || 0
		},
		/** 我方气泡头像：用昵称首字，拿不到就用「我」 */
		myInitial() {
			return String(this.myNickname || '我').charAt(0)
		},
		/** 平台通知会话（merchantId=0）：只读单向广播，不可回复 */
		isSystemChat() {
			return this.merchantId === 0
		},
		/**
		 * 当前会话是否由 AI 客服接待。
		 * 用后端返回的 csMerchantId 比对，而不是靠商家名猜 ——
		 * 名字是用户可改的展示字段，id 才是身份。
		 */
		isAiChat() {
			return !!this.csMerchantId && this.merchantId === this.csMerchantId
		},
		/** 顶栏副标题：已在 AI / 已转人工 / 普通商家客服 三种口径 */
		chatSub() {
			if (this.handedOff) return '已转人工 · 客服会尽快回复'
			return this.isAiChat ? 'AI 智能客服 · 秒级回复' : '客服在线 · 回复较快'
		},
		/**
		 * 退款进度弹窗的商家过滤。
		 * 和普通商家聊：只给那家店的售后；和平台客服聊（平台是跨店铺的）：
		 * 过滤到平台账号会一条都查不到 —— 应该给买家他自己的全部售后。
		 */
		sheetMerchantId() {
			return this.isAiChat ? 0 : this.merchantId
		},
	},
	onLoad(query) {
		this.merchantId = Number((query && query.merchantId) || 0)
		try {
			this.merchantName = decodeURIComponent((query && query.name) || '')
		} catch (e) {
			this.merchantName = ''
		}
		// 从「平台客服 → 猜你想问」带过来的问题：预填输入框，**不自动发送**，
		// 免得买家没来得及看内容就把话发出去了
		if (query && query.q) {
			try {
				this.content = decodeURIComponent(query.q)
			} catch (e) {
				this.content = String(query.q)
			}
		}
	},
	onShow() {
		this.authed = !!uni.getStorageSync('token')
		if (this.authed) {
			this.init()
			this.loadMyName()
			this.loadAiStatus()
		}
	},
	onUnload() {
		this.stopPolling()
	},
	methods: {
		init() {
			if (this.timer) return
			this.loadLocalPrefs()
			this.loadHistory()
			this.timer = setInterval(() => this.loadHistory(false), POLL_MS)
		},
		/** 读本机的会话偏好（免打扰/置顶/拉黑/清空时间点） */
		loadLocalPrefs() {
			const id = this.merchantId
			if (id == null) return
			this.muteOn = !!uni.getStorageSync(K_MUTE(id))
			this.pinOn = !!uni.getStorageSync(K_PIN(id))
			// 拉黑统一走 common/chat-prefs（设置页的黑名单列表读同一份数据）
			this.blocked = isBlocked(id)
			this.clearedAt = Number(uni.getStorageSync(K_CLEAR(id))) || 0
		},
		stopPolling() {
			if (this.timer) {
				clearInterval(this.timer)
				this.timer = null
			}
		},
		async loadMyName() {
			if (this.myNickname) return
			try {
				const u = await getProfile()
				if (u && (u.nickname || u.username)) this.myNickname = u.nickname || u.username
				// 底部「消息提醒已开启」用真实订阅状态（users.isSubscribed），取不到就按开启显示
				if (u) this.remindOn = u.isSubscribed !== false
			} catch (e) {
				/* 拿不到就用「我」兜底 */
			}
		},
		/**
		 * 取 AI 客服状态，判断当前这位是 AI 还是真人。
		 * 失败就当作没有 AI —— 宁可少显示一个标识，也不要对普通商家误标「AI」。
		 */
		async loadAiStatus() {
			try {
				const st = await getAiStatus()
				this.csMerchantId = (st && st.enabled && Number(st.csMerchantId)) || 0
			} catch (e) {
				this.csMerchantId = 0
			}
		},
		async loadHistory(showLoading = true) {
			// merchantId=0 是平台通知，必须放行（原来的 !merchantId 守卫会挡住它）
			if (this.merchantId == null || !this.userId) return
			if (showLoading) this.loading = true
			try {
				const list = await getMessagesHistory({ merchantId: this.merchantId, userId: this.userId })
				const incoming = Array.isArray(list) ? list : []
				// 记下合并前的条数：轮询出新消息时靠它判断要不要滚到底
				const prevLen = this.messages.length
				/**
				 * 按 id 合并而不是直接覆盖。
				 * 模型应答要 1~3 秒，这期间用户消息早已落库：轮询若在 AI 返回前发出，
				 * 拿回来的列表里有"我发的"、没有"AI 回的"，直接赋值会把刚 push 的 AI 气泡
				 * 抹掉，界面闪一下再等 6 秒。这里保留本地独有的消息，按 id 归位。
				 */
				const byId = new Map()
				incoming.forEach((m) => {
					if (m && m.id != null) byId.set(m.id, m)
				})
				this.messages.forEach((m) => {
					if (m && m.id != null && !byId.has(m.id)) byId.set(m.id, m)
				})
				this.messages = Array.from(byId.values()).sort((a, b) => (a.id || 0) - (b.id || 0))
				// 「清空聊天记录」是本地口径：只把清空时间点之前的消息藏起来，
				// 商家侧记录不动（和微信一致）。轮询每次都过滤，否则旧消息会被拉回来。
				if (this.clearedAt) {
					this.messages = this.messages.filter((m) => {
						const t = new Date(m && m.createdAt).getTime()
						return !Number.isFinite(t) || t > this.clearedAt
					})
				}
				// 首次打开 或 有新增消息：都滚到最新一条，让对话框始终展示最后一条消息。
				// 只有「轮询但没新消息」时不滚，避免空转把用户正在看的历史拽回底部。
				if (showLoading || this.messages.length > prevLen) this.goBottom(false)
				this.markRead()
			} catch (e) {
				/* 轮询失败不打扰 */
			} finally {
				this.loading = false
			}
		},
		/** 按 id 追加，已在列表里就跳过（AI 慢，轮询和直推两条路径会撞车） */
		pushUnique(m) {
			if (!m) return
			if (m.id != null && this.messages.some((x) => x && x.id === m.id)) return
			this.messages.push(m)
		},
		/**
		 * 滚动到最新一条（锚点 #msg-end 正好在最后一条消息下方）。
		 * 必须「先清空再设回」：uni-app 的 scroll-into-view 只在值变化时才执行，
		 * 若是同一次会话里第二次滚（比如再发一条），值不变就不会动。
		 * 首次打开传 animated=false —— 内容刚渲染完，带动画容易算出 0 停在顶部。
		 */
		goBottom(animated) {
			this.scrollAnimated = animated
			this.scrollInto = ''
			this.$nextTick(() => {
				this.scrollInto = 'msg-end'
			})
		},
		markRead() {
			// merchantId=0 是平台通知，同样放行
			if (this.merchantId == null || !this.userId) return
			markConversationRead({ merchantId: this.merchantId, userId: this.userId }).catch(() => {})
		},
		pickQuick(q) {
			// 「退款进度」不是一句客服输入，而是弹窗展示该店铺的售后商品列表
			if (q === '退款进度') {
				this.openRefundProgress()
				return
			}
			this.content = this.content ? `${this.content} ${q}` : q
			this.emojiVisible = false
		},
		openRefundProgress() {
			if (!uni.getStorageSync('token')) {
				uni.navigateTo({ url: '/pages/login/index' })
				return
			}
			this.sheetVisible = true
		},
		pickEmoji(e) {
			this.content = this.content + e
		},
		/** 消息表只有 content 文本字段，图片/文件确实发不了 —— 如实说明，不装作有 */
		onPlus() {
			uni.showToast({ title: '暂只支持文字消息', icon: 'none' })
		},
		/* ===== 会话菜单 ===== */
		openMenu() {
			this.menuVisible = true
		},
		closeMenu() {
			this.menuVisible = false
		},
		/** 消息免打扰：本地偏好，落到 storage 才会在下次进会话时还生效 */
		toggleMute() {
			this.muteOn = !this.muteOn
			uni.setStorageSync(K_MUTE(this.merchantId), this.muteOn ? 1 : '')
			uni.showToast({ title: this.muteOn ? '已开启消息免打扰' : '已关闭消息免打扰', icon: 'none' })
			this.closeMenu()
		},
		/** 置顶会话：消息中心按这个标记把该会话排到最前 */
		togglePin() {
			this.pinOn = !this.pinOn
			uni.setStorageSync(K_PIN(this.merchantId), this.pinOn ? 1 : '')
			uni.showToast({ title: this.pinOn ? '已置顶会话' : '已取消置顶', icon: 'none' })
			this.closeMenu()
		},
		/** 清空聊天记录：记一个时间点，之前的消息在本地隐藏（服务端记录保留） */
		clearHistory() {
			this.closeMenu()
			uni.showModal({
				title: '清空聊天记录',
				content: '仅清除你这一侧的记录，商家那边不受影响。',
				confirmText: '清空',
				confirmColor: '#e8453c',
				cancelText: '取消',
				success: (r) => {
					if (!r.confirm) return
					const now = Date.now()
					this.clearedAt = now
					uni.setStorageSync(K_CLEAR(this.merchantId), now)
					this.messages = []
					this.loadHistory(false)
					uni.showToast({ title: '已清空', icon: 'none' })
				},
			})
		},
		goShopProfile() {
			this.closeMenu()
			if (!this.merchantId) return
			uni.navigateTo({
				url: `/pages/shop/index?id=${this.merchantId}`,
				fail: () => uni.showToast({ title: '打开店铺失败', icon: 'none' }),
			})
		},
		/**
		 * 转接人工客服：复用正常的发消息链路发一句「转人工客服」。
		 * 平台客服由 AI 代答，ai.service 的转接判定就认这句话；
		 * 普通商家会话里它也就是一条普通消息，客服看到会接手 —— 不假造状态。
		 */
		transferHuman() {
			this.closeMenu()
			if (this.handedOff) {
				uni.showToast({ title: '已在人工接待中', icon: 'none' })
				return
			}
			if (this.submitting) return
			this.content = '转人工客服'
			this.$nextTick(() => this.sendMsg())
		},
		goReport() {
			this.closeMenu()
			uni.navigateTo({
				url: '/pages/feedback/index',
				fail: () => uni.showToast({ title: '打开反馈页失败', icon: 'none' }),
			})
		},
		/** 拉黑 / 解除拉黑：拉黑后禁发消息并给横幅，不是只弹个提示 */
		toggleBlock() {
			if (this.blocked) {
				uni.showModal({
					title: '解除拉黑',
					content: '解除后可以继续和该商家沟通。',
					confirmText: '解除',
					success: (r) => {
						if (!r.confirm) return
						this.blocked = false
						unblockMerchant(this.merchantId)
						uni.showToast({ title: '已解除拉黑', icon: 'none' })
					},
				})
				return
			}
			this.closeMenu()
			uni.showModal({
				title: '拉黑此商家',
				content: '拉黑后你不能再给对方发消息，该会话也会从消息中心隐藏。',
				confirmText: '拉黑',
				confirmColor: '#e8453c',
				success: (r) => {
					if (!r.confirm) return
					this.blocked = true
					// 把店名一起存进黑名单：设置页的黑名单列表要显示是哪一家店
					blockMerchant(this.merchantId, { name: this.merchantName })
					this.closeMenu()
					uni.showToast({ title: '已拉黑', icon: 'none' })
				},
			})
		},
		async sendMsg() {
			const text = this.content.trim()
			if (!text || this.submitting) return
			if (this.blocked) {
				uni.showToast({ title: '已拉黑该商家，请先解除', icon: 'none' })
				return
			}
			if (!this.merchantId) {
				uni.showToast({ title: '缺少会话信息', icon: 'none' })
				return
			}
			this.submitting = true
			this.emojiVisible = false
			// 平台客服会话由 AI 代答，接口要等生成完才返回 —— 先挂「正在回复」占位，
			// 否则模型慢的那几秒里界面毫无反应，像卡死了
			this.aiTyping = this.isAiChat
			try {
				const res = await sendMessage({ content: text, merchantId: this.merchantId })
				this.content = ''
				if (res && res.aiReply) {
					// 直接把「我发的 + AI 回复」两条塞进列表，省掉最长 6 秒的轮询等待
					const { aiReply, aiHandoff, ...mine } = res
					// 轮询可能在 AI 生成期间就已经把「我发的」取回来了，按 id 去重，否则同一句会出现两条
					this.pushUnique(mine)
					this.pushUnique(aiReply)
					this.goBottom(true)
					if (aiHandoff) {
						this.handedOff = true
						uni.showToast({ title: '已为你转接人工客服', icon: 'none' })
					}
				} else {
					// 没带回复也要切口径：可能是静默期内（人工已接手），用户看到的仍是"已转人工"
					if (this.isAiChat && /人工|真人/.test(text)) this.handedOff = true
					this.loadHistory(false)
				}
			} catch (e) {
				uni.showToast({ title: (e && e.message) || '发送失败', icon: 'none' })
			} finally {
				this.submitting = false
				this.aiTyping = false
			}
		},
		/** 自己发的（senderRole === 'user'）靠右；商家/客服发来的靠左 */
		isOut(m) {
			return !!(m && m.senderRole === 'user')
		},
		/**
		 * 这条消息是不是「退款/订单详情」卡片消息。
		 * 判据：content 以【订单详情】开头（refund-progress-sheet 发给店铺的约定格式）。
		 * 解析结果按消息 id 缓存 —— 轮询每 6 秒重渲一次列表，不能每次都重新 split。
		 */
		cardOf(m) {
			if (!m || this.isSystemChat) return null
			const c = m.content
			// ⚠ 两种前缀都要放行：【订单详情】（退款进度弹窗发的详情卡）和
			// 【售后申请】（订单页发的申请消息）。只放行前者的话，申请消息会退化成
			// 一整块裸文本气泡（实测 290×244px），整屏灰字看着就像气泡被撑大。
			if (!c || (String(c).indexOf('【订单详情】') !== 0 && String(c).indexOf('【售后申请】') !== 0)) return null
			const key = m.id != null ? 'id-' + m.id : 'c-' + c
			if (!this._cardCache) this._cardCache = new Map()
			if (!this._cardCache.has(key)) {
				this._cardCache.set(key, parseAfterSaleContent(c))
			}
			return this._cardCache.get(key)
		},
		showTime(m, i) {
			if (!m) return false
			const prev = this.messages[i - 1]
			if (!prev) return true
			const a = new Date(m.createdAt)
			const b = new Date(prev.createdAt)
			if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return false
			// 按「天」分隔：跨天才插一条日期标签。
			// ⚠ 原来是「间隔 > 5 分钟」——同一天里每条消息都会被顶上一个「今天」，一片重复。
			return (
				a.getFullYear() !== b.getFullYear() ||
				a.getMonth() !== b.getMonth() ||
				a.getDate() !== b.getDate()
			)
		},
		timeLabel(t) {
			const d = new Date(t)
			if (Number.isNaN(d.getTime())) return ''
			const pad = (n) => String(n).padStart(2, '0')
			return `${pad(d.getHours())}:${pad(d.getMinutes())}`
		},
		/**
		 * 时间分隔的文案：今天 / 昨天 / MM-DD。
		 * ⚠ 别和 timeLabel 混用 —— timeLabel 是 HH:mm，给气泡右下角用的；
		 * 分隔条上写 HH:mm 会出现「10:24」这种看不出是哪天的标签。
		 */
		dayLabel(t) {
			const d = new Date(t)
			if (Number.isNaN(d.getTime())) return ''
			const pad = (n) => String(n).padStart(2, '0')
			const today = new Date()
			const zero = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
			const diffDay = Math.round((zero(today) - zero(d)) / 86400000)
			if (diffDay <= 0) return '今天'
			if (diffDay === 1) return '昨天'
			return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
		},
		goLogin() {
			uni.navigateTo({ url: '/pages/login/index?redirect=service' })
		},
		goBack() {
			const pages = typeof getCurrentPages === 'function' ? getCurrentPages().length : 0
			if (pages > 1) {
				uni.navigateBack()
				return
			}
			uni.reLaunch({ url: '/pages/index/index' })
		},
	},
}
</script>

<style lang="scss" scoped>
.chat {
	height: 100vh;
	display: flex;
	flex-direction: column;
	background: var(--bg-page);
	/* 会话菜单浮层以它为定位基准 */
	position: relative;
}

/* ===== 顶栏 ===== */
.topbar {
	flex: none;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	/* 固定高度：两侧按钮 60rpx，标题区也锚定这个高度，三者在同一条中线上，不随副标题数量/字数浮动 */
	min-height: calc(86rpx + var(--nav-top));
	box-sizing: border-box;
	padding: calc(10rpx + var(--nav-top)) 20rpx 16rpx;
	background: rgba(255, 255, 255, 0.96);
	backdrop-filter: saturate(180%) blur(12rpx);
	border-bottom: 1rpx solid var(--border-soft);
}

.back {
	width: 60rpx;
	height: 60rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	font-size: 44rpx;
	line-height: 1;
	color: var(--text-1);
}

.back.is-ghost {
	color: var(--text-3);
	font-size: 32rpx;
}

/* ===== 会话菜单（左上角 ⋯ 浮层） =====
 * 尺寸/间距照 UI 图：白卡 + 20rpx 圆角 + 顶部小箭头指向 ⋯ 按钮，
 * 开关自己画（原生 switch 在两端宽度/配色差异大，和设计稿对不上）。
 */
.back.is-menu {
	color: var(--text-2);
}

.menu-dots {
	font-size: 40rpx;
	line-height: 1;
	letter-spacing: 0;
	transform: translateY(-4rpx);
}

.menu-mask {
	position: fixed;
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	z-index: 60;
	background: rgba(15, 23, 42, 0.36);
}

.chat-menu {
	position: absolute;
	/* 顶栏 86rpx + 安全区，再下移一点让箭头有位置 */
	top: calc(100rpx + var(--nav-top));
	/* 靠右：⋯ 按钮在顶栏右侧，浮层跟着它走，箭头才指得准 */
	right: 16rpx;
	left: auto;
	z-index: 61;
	width: 440rpx;
	padding: 10rpx 0;
	box-sizing: border-box;
	background: #fff;
	border-radius: 24rpx;
	box-shadow: 0 18rpx 48rpx rgba(15, 23, 42, 0.18);
}

.menu-arrow {
	position: absolute;
	top: -12rpx;
	/* 对准 ⋯ 圆心：顶栏右内边距 20rpx + 按钮半径 30rpx − 箭头半径 13rpx − 浮层右偏移 16rpx ≈ 21rpx */
	right: 21rpx;
	left: auto;
	width: 26rpx;
	height: 26rpx;
	background: #fff;
	border-radius: 4rpx;
	transform: rotate(45deg);
}

.menu-row {
	display: flex;
	align-items: center;
	gap: 18rpx;
	height: 88rpx;
	padding: 0 20rpx;
	box-sizing: border-box;
}

.menu-row:active {
	background: #f5f7fb;
}

.menu-ico {
	flex: none;
	width: 56rpx;
	height: 56rpx;
	border-radius: 16rpx;
	display: flex;
	align-items: center;
	justify-content: center;
}

/* 图标底色：和 UI 图的浅色块一一对应 */
.menu-ico.is-mute { background: #e8f0ff; }
.menu-ico.is-pin { background: #e6f7ee; }
.menu-ico.is-clear { background: #eef2ff; }
.menu-ico.is-shop { background: #e8f0ff; }
.menu-ico.is-human { background: #eaf4ff; }
.menu-ico.is-report { background: #fff4e5; }
.menu-ico.is-block { background: #fdecee; }

.menu-ico-txt {
	font-size: 28rpx;
	line-height: 1;
}

.menu-label {
	flex: 1;
	min-width: 0;
	font-size: 27rpx;
	color: var(--text-1);
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.menu-label.is-danger {
	color: #e8453c;
}

.menu-arrow-r {
	flex: none;
	font-size: 30rpx;
	line-height: 1;
	color: var(--text-3);
}

.menu-badge {
	flex: none;
	padding: 2rpx 12rpx;
	border-radius: 8rpx;
	background: #fff3e0;
	color: #ef9f27;
	font-size: 20rpx;
	font-weight: 600;
	line-height: 1.5;
}

.menu-note {
	flex: none;
	font-size: 21rpx;
	color: var(--text-3);
}

.menu-line {
	height: 1rpx;
	margin: 6rpx 0;
	background: var(--border-soft);
}

/* 自绘开关：42×26 胶囊，开启态填充品牌色 */
.menu-toggle {
	flex: none;
	width: 78rpx;
	height: 44rpx;
	padding: 4rpx;
	box-sizing: border-box;
	border-radius: 999rpx;
	background: #e2e8f0;
	transition: background 0.18s;
}

.menu-toggle.is-on {
	background: #5b6cff;
}

.menu-knob {
	width: 36rpx;
	height: 36rpx;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 2rpx 6rpx rgba(15, 23, 42, 0.18);
	transition: transform 0.18s;
}

.menu-toggle.is-on .menu-knob {
	transform: translateX(34rpx);
}

/* 已拉黑横幅：替代输入区，明确说明状态并给解除入口 */
.blocked-bar {
	flex: none;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding: 24rpx 28rpx calc(24rpx + env(safe-area-inset-bottom));
	background: #fff;
	border-top: 1rpx solid var(--border-soft);
}

.blocked-txt {
	flex: 1;
	min-width: 0;
	font-size: 24rpx;
	color: var(--text-3);
}

.blocked-act {
	flex: none;
	font-size: 25rpx;
	font-weight: 600;
	color: var(--brand-1);
}

.back-arrow {
	font-size: 44rpx;
	line-height: 1;
}

.topbar-title-wrap {
	flex: 1;
	min-width: 0;
	/* 不写死高度：标题+副标题的字形高度会略大于 line-height 之和，
	   之前写死 60rpx 正好卡满，两者贴到一起看着像重叠。
	   改成按内容撑开，顶栏用 align-items: center 保证三者中线仍然一致。 */
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 6rpx;
	padding: 2rpx 0;
}

.topbar-title {
	max-width: 100%;
	font-size: 30rpx;
	font-weight: 700;
	line-height: 1.25;
	color: var(--text-1);
}

.topbar-sub {
	display: flex;
	align-items: center;
	gap: 6rpx;
	max-width: 100%;
	font-size: 20rpx;
	line-height: 1.2;
	color: var(--text-3);
	/* 单行展示：副标题换行会把标题区撑高、顶栏整体中线偏移 */
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.dot {
	width: 12rpx;
	height: 12rpx;
	border-radius: 50%;
	background: var(--success);
}

.dot.is-brand {
	background: var(--brand-1);
}

/* AI 客服在线：点用品牌色，和真人客服的绿点区分开 */
.dot.is-ai {
	background: var(--brand-1);
}

/* ===== 未登录 ===== */
.gate {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 16rpx;
	padding: 0 60rpx;
}

.gate-icon {
	font-size: 84rpx;
	opacity: 0.9;
}

.gate-text {
	font-size: 28rpx;
	font-weight: 600;
	color: var(--text-1);
	text-align: center;
}

.gate-btn {
	margin-top: 20rpx;
	padding: 20rpx 84rpx;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 28rpx;
	font-weight: 600;
	box-shadow: 0 8rpx 20rpx rgba(106, 90, 238, 0.24);
}

.gate-hint {
	margin-top: 16rpx;
	font-size: 24rpx;
	color: var(--text-3);
}

/* ===== 消息 ===== */
.msg-scroll {
	flex: 1;
	min-height: 0;
	padding: 20rpx 24rpx;
	box-sizing: border-box;
}

.msg-tip {
	padding: 60rpx 20rpx;
	text-align: center;
	font-size: 24rpx;
	color: var(--text-3);
}

.msg-time {
	display: block;
	margin: 16rpx 0 20rpx;
	text-align: center;
	font-size: 20rpx;
	color: var(--text-3);
}

.msg-row {
	display: flex;
	align-items: flex-start;
	gap: 16rpx;
	margin-bottom: 24rpx;
}

.msg-row.is-out {
	flex-direction: row-reverse;
}

.bubble-avatar {
	flex: none;
	width: 68rpx;
	height: 68rpx;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
}

.bubble-avatar.is-cs {
	background: var(--brand-grad);
}

.bubble-avatar.is-me {
	background: linear-gradient(135deg, #ffd76e, #ffb02e);
}

.bubble-avatar-txt {
	font-size: 28rpx;
	font-weight: 700;
	color: #fff;
	line-height: 1;
}

.bubble-avatar.is-me .bubble-avatar-txt {
	color: #7a4a06;
}

.bubble {
	/* ⚠ 必须 border-box：uni 的 H5 端没给 .bubble 归一化盒模型，
	 * 默认 content-box 下 max-width:72% 只约束「内容宽」，
	 * 左右 padding 再加 27px 实测到 317px（≈79%），气泡比设定值胖一圈。
	 * 三端（MP 是 border-box）统一成 border-box，百分比才等于肉眼宽度。 */
	box-sizing: border-box;
	max-width: 72%;
	padding: 18rpx 24rpx;
	border-radius: 20rpx 20rpx 20rpx 6rpx;
	background: var(--bg-card);
	font-size: 27rpx;
	line-height: 1.6;
	color: var(--text-1);
	word-break: break-word;
	box-shadow: var(--shadow-card);
}

.is-out .bubble {
	border-radius: 20rpx 20rpx 6rpx 20rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
}

/* ===== 退款/订单卡片消息 =====
 * 卡片自带完整的背景、圆角与配色，外层气泡要退成透明容器：
 * 去掉内边距和阴影，放开宽度（72% 装不下商品行 + 明细两栏），
 * 尖角方向仍按发送方保留。发出的卡片不用品牌渐变底 —— 结构化信息
 * 在渐变底上没法保证可读性，两侧统一白卡。
 */
.bubble.is-card {
	/* min-width:0 掐掉 flex 的隐式 min-width:auto（= 内容最小宽），
	 * 否则卡片内容再窄，消息行也会被撑到 grid/边框之外，外部容器跟着被顶大 */
	min-width: 0;
	box-sizing: border-box;
	/* 80% 而不是 86%：卡片本来就自带边框和留白，占满 86% 会顶到屏幕右边缘，
	 * 视觉上比普通气泡「胖」一大圈，像被撑大了 */
	max-width: 80%;
	padding: 0;
	background: transparent;
	box-shadow: none;
	overflow: hidden;
}

.is-out .bubble.is-card {
	background: transparent;
	color: var(--text-1);
}

/* ===== AI 客服标识 =====
 * 头像里塞「AI」两个字符，字号要比中文单字小一档，否则会顶出圆形边界。
 */
.bubble-avatar-txt.is-ai-txt {
	font-size: 22rpx;
	letter-spacing: 0.5rpx;
}

/* 气泡左上角来源标签：明确告诉用户这条是自动生成的 */
.ai-chip {
	display: inline-flex;
	align-items: center;
	padding: 2rpx 10rpx;
	margin-bottom: 10rpx;
	border-radius: 6rpx;
	background: rgba(106, 90, 238, 0.12);
}

.ai-chip-txt {
	font-size: 18rpx;
	line-height: 1.4;
	font-weight: 600;
	color: var(--brand-1);
}

/* ===== 正在回复（三个跳动的点） ===== */
.typing-bubble {
	display: flex;
	align-items: center;
	gap: 10rpx;
	padding: 26rpx 30rpx;
}

.typing-dot {
	width: 12rpx;
	height: 12rpx;
	border-radius: 50%;
	background: var(--text-3);
	animation: typing-bounce 1.2s infinite ease-in-out;
}

.typing-dot:nth-child(2) {
	animation-delay: 0.16s;
}

.typing-dot:nth-child(3) {
	animation-delay: 0.32s;
}

@keyframes typing-bounce {
	0%,
	60%,
	100% {
		opacity: 0.25;
		transform: translateY(0);
	}
	30% {
		opacity: 1;
		transform: translateY(-4rpx);
	}
}

/* ===== 平台通知：只读说明栏 ===== */
.readonly-bar {
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 12rpx;
	padding: 20rpx 24rpx calc(20rpx + env(safe-area-inset-bottom));
	background: rgba(255, 255, 255, 0.97);
	border-top: 1rpx solid var(--border-soft);
}

.readonly-icon {
	font-size: 28rpx;
}

.readonly-text {
	font-size: 24rpx;
	color: var(--text-3);
}

/* ===== 快捷问题 ===== */
.quick-bar {
	flex: none;
	display: flex;
	flex-wrap: wrap;
	gap: 14rpx;
	padding: 12rpx 24rpx;
}

.quick-tag {
	padding: 10rpx 24rpx;
	border-radius: 999rpx;
	background: var(--bg-card);
	border: 1rpx solid var(--border-soft);
	font-size: 23rpx;
	color: var(--text-2);
}

/* ===== 表情面板 ===== */
.emoji-panel {
	flex: none;
	display: flex;
	flex-wrap: wrap;
	gap: 8rpx;
	padding: 18rpx 24rpx;
	background: var(--bg-card);
	border-top: 1rpx solid var(--border-soft);
}

.emoji-item {
	width: 80rpx;
	height: 80rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 40rpx;
}

/* ===== 输入区 ===== */
.inputbar {
	flex: none;
	display: flex;
	align-items: flex-end;
	gap: 12rpx;
	padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
	background: rgba(255, 255, 255, 0.97);
	border-top: 1rpx solid var(--border-soft);
}

.ib-btn {
	flex: none;
	width: 68rpx;
	height: 76rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 36rpx;
	color: var(--text-2);
	line-height: 1;
}

.ib-btn.is-on {
	opacity: 0.6;
}

.input {
	/* 固定尺寸：min/max 一起锁死，内容再多也照此句长，绝不随输入增高 */
	flex: 1;
	width: 0; /* flex 子项由 flex 决定宽度，文本再长也不撑开整行 */
	height: 76rpx;
	min-height: 76rpx;
	max-height: 76rpx;
	padding: 16rpx 24rpx;
	box-sizing: border-box;
	background: var(--bg-page);
	border: 1rpx solid var(--border-soft);
	border-radius: 24rpx;
	font-size: 27rpx;
	line-height: 1.5;
	color: var(--text-1);
	overflow-y: hidden; /* 超出单行内部裁掉，而不是把输入框顶高 */
}

.input-ph {
	color: var(--text-3);
}

.send {
	flex: none;
	min-width: 116rpx;
	height: 76rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	color: #fff;
	font-size: 27rpx;
	font-weight: 600;
	box-shadow: 0 4rpx 12rpx rgba(106, 90, 238, 0.22);
	transition: opacity 0.2s;
}

.send.is-disabled {
	opacity: 0.5;
	box-shadow: none;
}
/* ===== 平台通知模式（照 UI 图：紫色头 + 喇叭卡片气泡 + 底部提醒胶囊）=====
 * 全部用 .is-sys / .is-notice 限定，普通商家客服会话仍然保持原来的白顶栏 + 圆头像。
 */
.topbar.is-sys {
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
	border-bottom: none;
}

.topbar.is-sys .back {
	background: rgba(255, 255, 255, 0.2);
	color: #fff;
}

.topbar.is-sys .topbar-title,
.topbar.is-sys .topbar-sub {
	color: #fff;
}

/* 顶部说明（两侧虚线） */
.notice-hint {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 24rpx 40rpx 12rpx;
}

.notice-hint-line {
	flex: 1;
	height: 0;
	border-top: 1rpx dashed var(--border);
}

.notice-hint-txt {
	flex: none;
	font-size: 21rpx;
	color: var(--text-3);
}

/* 图标：圆角方形 + 品牌渐变（普通会话仍是圆形） */
.msg-row.is-notice .bubble-avatar {
	width: 72rpx;
	height: 72rpx;
	border-radius: 22rpx;
	background: linear-gradient(135deg, var(--brand-1), var(--brand-2));
}

.msg-row.is-notice .bubble-avatar-txt {
	font-size: 32rpx;
}

.bubble.is-notice {
	max-width: 78%;
	padding: 22rpx 26rpx 16rpx;
	border-radius: 20rpx;
}

.bubble-title {
	display: block;
	margin-bottom: 12rpx;
	font-size: 30rpx;
	font-weight: 700;
	color: var(--text-1);
}

.bubble-text {
	display: block;
	font-size: 27rpx;
	line-height: 1.6;
	color: var(--text-2);
	word-break: break-word;
	/* AI 回复里带换行（"最近订单"会另起一段），H5 默认会把换行压成空格，
	   小程序 <text> 则保留换行 —— 两端表现必须一致，这里显式声明 */
	white-space: pre-wrap;
}

.bubble-time {
	display: block;
	margin-top: 14rpx;
	text-align: right;
	font-size: 20rpx;
	color: var(--text-3);
}

/* 底部：文案靠左、提醒胶囊靠右 */
.readonly-bar {
	justify-content: space-between;
}

.readonly-text {
	font-size: 24rpx;
	color: var(--text-3);
}

.remind-pill {
	padding: 10rpx 22rpx;
	border-radius: 999rpx;
	background: rgba(74, 111, 245, 0.1);
}

.remind-pill-txt {
	font-size: 21rpx;
	color: var(--brand-1);
}

/**
 * 让开微信右上角胶囊按钮。
 *
 * 胶囊是微信画在右上角的**固定尺寸**原生控件：实测宽 87px、右边缘距屏幕 7px，
 * 合计占住右侧 94px。自绘导航栏不把它推开，右侧的动作按钮就会被盖住。
 *
 * ⚠ 这里必须用 px，不能用 rpx：
 *   胶囊不随屏幕宽度缩放，而 rpx 会等比缩放 —— 140rpx 在 375px 屏上只有 70px、
 *   在 430px 屏上 80px，两边都对不上 94px。取 100px = 94px 需求 + 6px 余量。
 *
 * H5 / App 没有胶囊，靠 #ifdef 排除。
 */
.back.is-ghost {
	margin-right: 100px;
}
</style>
