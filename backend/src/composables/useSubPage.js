import { computed, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/**
 * 子页面（原弹窗）开关
 *
 * 约定：内容区里的「详情 / 编辑 / 审核」不再是弹窗，而是同一个路由下的一层页面，
 * 由 URL 上的 ?panel=<名字>&id=<记录id> 标记，所以：
 *   - 刷新页面还在原处（各页面自己在 onMounted 里按 panel/id 补数据）
 *   - 浏览器前进 / 后退即「进详情 / 回列表」
 *   - 返回瞬间列表的筛选、分页、滚动位置都还在（组件没有卸载）
 *
 * 注意：依赖 AdminLayout 里 router-view 的 key 用 route.path（不含 query），
 * 否则 query 一变整页重挂载，上面这些「不丢状态」的好处就都没了。
 */
export function useSubPage() {
  const route = useRoute()
  const router = useRouter()

  /** 当前打开的子页面名；空串表示停在列表页 */
  const panel = computed(() => {
    const p = route.query.panel
    return typeof p === 'string' ? p : ''
  })

  /** 子页面携带的记录 id（没有就是空串） */
  const panelId = computed(() => {
    const id = route.query.id
    return typeof id === 'string' ? id : ''
  })

  // 列表滚动位置：进子页前记下来，返回时原地还原
  let savedScroll = 0

  const scrollMain = (top) => {
    const el = document.querySelector('.admin-main')
    if (el) el.scrollTop = top
  }

  /**
   * 打开子页面
   * @param {string} name 子页面名，对应模板里的 v-if="panel === 'xxx'"
   * @param {object} extra 追加到 URL 的额外参数（通常是 { id }）
   */
  const openPanel = async (name, extra = {}) => {
    savedScroll = document.querySelector('.admin-main')?.scrollTop || 0
    const query = { ...route.query, panel: name, ...extra }
    // 没带 id 时把上一次残留的 id 清掉，免得子页面误读
    if (extra.id == null) delete query.id
    await router.push({ query })
    await nextTick()
    scrollMain(0)
  }

  /** 回到列表：只摘掉 panel / id，其余筛选参数原样保留 */
  const closePanel = async () => {
    const query = { ...route.query }
    delete query.panel
    delete query.id
    await router.push({ query })
    await nextTick()
    scrollMain(savedScroll)
  }

  /**
   * 子页面内部再跳到另一个子页面（如「详情 → 发货」），不重置返回位置
   */
  const switchPanel = async (name, extra = {}) => {
    const query = { ...route.query, panel: name, ...extra }
    if (extra.id == null) delete query.id
    await router.push({ query })
    await nextTick()
    scrollMain(0)
  }

  return { panel, panelId, openPanel, closePanel, switchPanel }
}
