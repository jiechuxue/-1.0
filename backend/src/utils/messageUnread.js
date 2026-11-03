import { ref } from 'vue'
import { getAdminConversations } from '@/api/messageCenter'

// 平台客服会话的未读总数：管理端侧边栏「消息中心 → 客服会话」红点、
// 以及消息中心页头的「N 条未读」共用（见 layouts/AdminLayout.vue 的 menuBadges）。
// 未读口径 = 买家发来但管理员还没看的消息（conversations 里每条的 unread 求和）。
export const unreadTotal = ref(0)

export async function refreshMessageUnread() {
  try {
    const res = await getAdminConversations()
    const list = Array.isArray(res) ? res : res?.list || []
    unreadTotal.value = Array.isArray(list)
      ? list.reduce((sum, c) => sum + (Number(c.unread) || 0), 0)
      : 0
  } catch {
    // 网络错误由 request.js 提示；红点保持原值，下次再刷新
  }
  return unreadTotal.value
}