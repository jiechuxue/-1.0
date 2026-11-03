/**
 * 未读消息总数（全站共享）
 * ---------------------------------------------------------------------------
 * 侧边菜单上的小红点、以及消息页读完消息后的即时更新，都需要同一个数字。
 * 做成模块级 ref 而不是放 store：这里只有「一个数字 + 一个刷新函数」，
 * 上 Pinia 反而多一层样板。
 *
 * ⚠ 拉取失败时保留旧值，别把总数抹成 0 —— 网络抖一下红点消失，
 *   用户会以为消息读完了，比起不刷新危害更大。
 */
import { ref } from 'vue'
import { getConversations } from '@/api/message'
import { getMerchantId } from '@/utils/storage'

export const unreadTotal = ref(0)

/**
 * 最近会话列表（含未读数）。
 * 工作台的「最新消息」面板和这里的角标**共用同一次拉取** ——
 * 以前只留未读总数，会话内容被丢掉，工作台想知道「谁在咨询」只能再发一遍一模一样的请求。
 */
export const conversationList = ref([])

/** 拉一遍会话列表，把未读数汇总起来；返回最新总数 */
export const refreshUnread = async () => {
  // 商家身份取「有效商家 id」：员工账号看到的是本店的未读。
  // 老登录态没写 merchantId 时回退到 userId，不至于直接不显示红点
  const merchantId = getMerchantId()
  if (!merchantId) {
    unreadTotal.value = 0
    conversationList.value = []
    return 0
  }
  try {
    const list = await getConversations({ merchantId })
    conversationList.value = list || []
    unreadTotal.value = (list || []).reduce((sum, item) => sum + (Number(item.unread) || 0), 0)
  } catch {
    /* 保持旧值 */
  }
  return unreadTotal.value
}

/** 本地先扣减（读完某会话时立即反馈，不必等下一次轮询） */
export const reduceUnread = (count) => {
  unreadTotal.value = Math.max(0, unreadTotal.value - (Number(count) || 0))
}
