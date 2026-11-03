/**
 * 菜单栏布局方式（顶栏「显示设置」里可选，见 src/components/DisplaySettings.vue）
 * ---------------------------------------------------------------------------
 * 三种布局：
 *   side    侧边菜单（默认）：左侧 220px 竖向菜单，可手动收起
 *   top     顶部菜单：菜单横向排进顶栏，省下左侧一整条宽度
 *   compact 紧凑侧栏：左侧只留 64px 图标栏，鼠标悬停才展开名称
 *
 * 与 fontSize.js 同一套思路：模块级 ref 做全站共享状态，落盘 localStorage，
 * 并把级别写到 <html data-menu-layout>（便于样式兜底与自动化验证）。
 * 真正的布局由 MerchantLayout.vue 按级别渲染，不靠 CSS 切 class，
 * 免得多套 DOM 结构在切换时互相污染。
 *
 * 移动端（<768px）固定走抽屉菜单，本设置只在桌面端生效。
 */
import { ref } from 'vue'
import { storage, KEYS } from '@/utils/storage'

// 键名由 storage 统一加 `macher.` 前缀：同源下与买家端（根路径 /）隔离
const STORAGE_KEY = KEYS.uiMenuLayout
const DEFAULT_LAYOUT = 'side'

/** 默认布局（导出给「显示设置」面板的重置用） */
export const DEFAULT_MENU_LAYOUT = DEFAULT_LAYOUT

export const MENU_LAYOUT_OPTIONS = [
  {
    value: 'side',
    label: '侧边菜单',
    desc: '左侧竖向菜单，可收起'
  },
  {
    value: 'top',
    label: '顶部菜单',
    desc: '菜单横向排进顶栏'
  },
  {
    value: 'compact',
    label: '紧凑侧栏',
    desc: '左侧只留图标，悬停显示名称'
  }
]

const isValid = (value) => MENU_LAYOUT_OPTIONS.some((item) => item.value === value)

const readSaved = () => {
  // storage.get 内部已兜住隐私模式下不可用的异常
  const saved = storage.get(STORAGE_KEY)
  return isValid(saved) ? saved : DEFAULT_LAYOUT
}

export const menuLayout = ref(readSaved())

/** 切换布局：写 <html data-menu-layout> + 落盘 */
export const applyMenuLayout = (layout) => {
  const next = isValid(layout) ? layout : DEFAULT_LAYOUT
  menuLayout.value = next
  document.documentElement.dataset.menuLayout = next
  // 存不下也不影响本次会话（storage 内部已兜住异常）
  storage.set(STORAGE_KEY, next)
}

/** 挂载前套用已保存的布局，避免首屏先按侧边栏渲染再跳到顶部菜单 */
export const initMenuLayout = () => {
  applyMenuLayout(menuLayout.value)
}
