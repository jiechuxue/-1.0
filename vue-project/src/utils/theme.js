// src/utils/theme.js
// 页面深色 / 浅色主题切换。通过给 <html> 挂 dark class 生效，
// 配合 element-plus 的暗色变量与 style.css 里的 html.dark 覆盖。
// 偏好持久化到 localStorage。

const KEY = 'page-theme'

/**
 * 同 utils/display.js：getTheme() 在 main.js 顶层调用，
 * localStorage 抛异常会让应用根本不挂载（白屏），这里必须兜住。
 */
const readRaw = (key) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const writeRaw = (key, value) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* 存不进去只影响下次进入的主题恢复，本次切换照常生效 */
  }
}

export const THEMES = ['light', 'dark']

/** 读取当前主题；默认浅色 */
export const getTheme = () => {
  const t = readRaw(KEY)
  return t === 'dark' ? 'dark' : 'light'
}

/** 应用主题（只改 DOM，不改存储） */
export const applyTheme = (theme) => {
  const dark = theme === 'dark'
  document.documentElement.classList.toggle('dark', dark)
}

/** 设置并持久化主题 */
export const setTheme = (theme) => {
  const t = theme === 'dark' ? 'dark' : 'light'
  writeRaw(KEY, t)
  applyTheme(t)
  return t
}