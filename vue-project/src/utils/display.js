// src/utils/display.js
// 全局页面缩放（页面大小）工具。通过 document.documentElement.style.zoom 统一缩放整页，
// 偏好持久化到 localStorage，下次进入自动恢复。

const KEY = 'display-scale'

/**
 * localStorage 在隐私模式 / 站点数据被禁用时会**直接抛异常**，
 * 而本模块的 getScale() 是在 main.js 的模块顶层被调用的 —— 一旦抛出，
 * 整个应用都不会挂载（白屏，且控制台只有一条 SecurityError，很难联想到缩放偏好）。
 * 项目里 stores/search.js、utils/account.js、stores/checkout.js 都做了同样的保护，
 * 这里补上，口径统一。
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
    /* 存不进去只影响「下次进来能否恢复」，本次缩放照常生效 */
  }
}

/** 可选档位（页面大小） */
export const SCALE_PRESETS = [
  { label: '90%', value: 0.9 },
  { label: '100%', value: 1 },
  { label: '110%', value: 1.1 },
]

/** 读取当前档位；默认 1（100%） */
export const getScale = () => {
  const v = Number(readRaw(KEY))
  return Number.isFinite(v) && v > 0 ? v : 1
}

/** 应用缩放（只改 CSS，不改存储） */
export const applyScale = (scale) => {
  const v = Number.isFinite(scale) && scale > 0 ? scale : 1
  const root = document.documentElement
  // zoom 属性在 Chrome/Edge 原生支持缩放整页；transform 会破坏 fixed 定位，故不用它
  root.style.zoom = String(v)
}

/** 设置并持久化缩放 */
export const setScale = (scale) => {
  const v = Number.isFinite(scale) && scale > 0 ? scale : 1
  writeRaw(KEY, String(v))
  applyScale(v)
  return v
}