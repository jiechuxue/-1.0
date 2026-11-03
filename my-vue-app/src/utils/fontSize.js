/**
 * 界面字号设置（首页「显示设置」面板使用）
 * ---------------------------------------------------------------------------
 * 实现方式：在 <html> 上挂 data-fs 属性，theme.css 按级别把 --fs-scale 设成
 * 0.93 / 1 / 1.14 / 1.28；全站字号都写成 calc(Npx * var(--fs-scale))，
 * 于是改一个变量就能整体缩放。Element Plus 组件用的是它自己的
 * --el-font-size-*，那套变量也在 theme.css 里跟着一起缩。
 *
 * 为什么不用 html { font-size } + rem：
 *   本项目尺寸全是 px（含 Element Plus 组件内部样式），改 rem 要连组件库
 *   一起改，收益还不如直接乘系数。
 *
 * 为什么不用 zoom 整体缩放：
 *   zoom 会把图片、间距、圆角一起放大，且会让抽屉 / 固定列这些定位元素的
 *   坐标体系变得难预测；而这里要的是「只调字体」，不是「换分辨率」。
 *
 * 存储：localStorage（本机生效，不写回服务端）。模块级的 ref 让所有页面
 * 共享同一份状态，改完立刻全站生效，不必刷新。
 */
import { computed, ref } from 'vue'
import { storage, KEYS } from '@/utils/storage'

// 键名由 storage 统一加 `macher.` 前缀：同源下与买家端（根路径 /）隔离，
// 否则两边同名偏好会互相覆盖
const STORAGE_KEY = KEYS.uiFontSize
const DEFAULT_LEVEL = 'md'

/** 默认级别（导出给「显示设置」面板的重置用，避免在别处再写一遍 'md'） */
export const DEFAULT_FONT_LEVEL = DEFAULT_LEVEL

export const FONT_SIZE_OPTIONS = [
  { value: 'sm', label: '小', scale: 0.93, hint: '小号字：约 13px，一屏能多放一些内容' },
  { value: 'md', label: '标准', scale: 1, hint: '标准字：约 14px，默认' },
  { value: 'lg', label: '大', scale: 1.14, hint: '大号字：约 16px，阅读更轻松' },
  { value: 'xl', label: '特大', scale: 1.28, hint: '特大字：约 18px，适合远看或视力欠佳时使用' }
]

const isValid = (value) => FONT_SIZE_OPTIONS.some((item) => item.value === value)

const readSaved = () => {
  // storage.get 内部已兜住隐私模式下不可用的异常
  const saved = storage.get(STORAGE_KEY)
  return isValid(saved) ? saved : DEFAULT_LEVEL
}

export const fontSizeLevel = ref(readSaved())

export const fontSizeScale = computed(
  () => FONT_SIZE_OPTIONS.find((item) => item.value === fontSizeLevel.value)?.scale ?? 1
)

/** 切换字号：写 <html data-fs> + 落盘。样式表据此切换 --fs-scale */
export const applyFontSize = (level) => {
  const next = isValid(level) ? level : DEFAULT_LEVEL
  fontSizeLevel.value = next
  document.documentElement.dataset.fs = next
  // 存不下也不影响本次会话的显示（storage 内部已兜住异常）
  storage.set(STORAGE_KEY, next)
}

/** 挂载前套用已保存的级别，避免首屏先按默认字号渲染、随后再跳一下 */
export const initFontSize = () => {
  applyFontSize(fontSizeLevel.value)
}
