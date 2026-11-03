import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'

// Element Plus 基础样式
import ElementPlus from 'element-plus'
// 组件内置文案（分页「共 N 条」、空状态、确认框…）默认是英文，这里统一切成中文
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
// element-plus 的暗色组件变量（挂在 html.dark 下生效）
import 'element-plus/theme-chalk/dark/css-vars.css'

// 全局样式放在 Element Plus 之后，保证 reset 与设计变量能覆盖组件默认值
import './style.css'

import { applyScale, getScale } from './utils/display'
import { applyTheme, getTheme } from './utils/theme'
// 进应用即刻恢复上次选择的页面大小（缩放）与深浅主题，在挂载前生效避免闪变
applyScale(getScale())
applyTheme(getTheme())

const app = createApp(App)

app.use(createPinia())
app.use(router)
app.use(ElementPlus, { locale: zhCn })

// 图标一律在各自的 .vue 中按需 import。
// 之前这里循环注册了全部 293 个图标，会把这些图标组件全部打进主包。
app.mount('#app')
