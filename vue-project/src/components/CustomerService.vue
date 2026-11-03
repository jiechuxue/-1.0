<script setup>
/**
 * 客服 —— 悬浮工具组里位于「一键至顶」上方的那一颗。
 * ---------------------------------------------------------------------------
 * 点一下**直接弹「平台客服」的会话窗**（不是进消息中心，也不是静态面板）：
 * 平台客服管订单 / 支付 / 退换 / 发票，由平台账号统一接待 —— 买家发消息后
 * AI 智能代答，复杂问题自动转人工（后台消息中心的「客服会话」里接手）。
 * 会话窗复用商品详情的 MerchantChat：那条线本来就在走真正的站内会话，
 * 平台客服同样是「一个真实账号」的会话，一套机制两处用。
 *
 * 为什么不弹面板 / 不直达消息中心：面板放不了你想要的「提问 + 答复」，
 * 消息中心又把「平台通知（只读广播）+ 各家商家会话」混在一起。现在点击直奔
 * 平台客服聊天，意图最干净：找平台就是找平台。
 *
 * 面板那份文案（服务时段 / 公告 / 联系方式 / 常见问题）没有丢，仍完整留在
 * `config/service.js`，哪天想复用数据是现成的。
 *
 * 未登录：不冷脸硬跳。照样弹窗，窗内给「去登录」引导（MerchantChat 自带，
 * 不发任何鉴权请求），登录完再回来点一次即可。
 */
import { ref } from 'vue'
import { Service } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import MerchantChat from '@/components/MerchantChat.vue'
import { getAiStatus } from '@/api/message'
import { SERVICE_NAME } from '@/config/service'
import { isLoggedIn } from '@/utils/auth'

const chatOpen = ref(false)
const csMerchantId = ref(0)

const openChat = async () => {
  // 未登录：让窗内的「去登录」引导接手，别发鉴权请求（一翻 401 就把游客吓跑）
  if (!isLoggedIn()) {
    chatOpen.value = true
    return
  }
  // 平台客服账号 id 已解析过，直接用
  if (csMerchantId.value > 0) {
    chatOpen.value = true
    return
  }
  try {
    // /messages/ai/status 返回 csMerchantId；拿不到就当客服不在线，别开空窗
    const res = await getAiStatus()
    const id = Number(res?.data?.csMerchantId) || 0
    if (id > 0) {
      csMerchantId.value = id
      chatOpen.value = true
    } else {
      ElMessage.warning('平台客服暂时不在线，请稍后再试')
    }
  } catch {
    ElMessage.warning('暂时连不上平台客服，请稍后再试')
  }
}
</script>

<template>
  <!--
    外观不在这里写：圆形、白底、描边、hover / active / 焦点环统一由
    FloatingTools 的 .tool-btn 提供（两个按钮共用一套，避免复制两份后慢慢长歪）
  -->
  <button
    type="button"
    class="tool-btn"
    aria-label="平台客服"
    title="平台客服"
    @click="openChat"
  >
    <el-icon :size="18"><Service /></el-icon>
  </button>

  <!-- 平台客服会话窗：merchantId 指向后端解析出的平台客服账号 -->
  <MerchantChat
    v-model:open="chatOpen"
    :merchant-id="csMerchantId"
    :merchant-name="SERVICE_NAME"
    is-platform
  />
</template>
