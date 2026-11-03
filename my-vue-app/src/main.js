import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
// 顺序不能调：theme.css 靠「后加载」覆盖 Element Plus 的 :root 变量，
// 必须排在 element-plus/dist/index.css 之后。
import './styles/theme.css'
import App from './App.vue'
import router from './router'
import { initFontSize } from './utils/fontSize'
import { initMenuLayout } from './utils/menuLayout'
import './style.css'

// 先把用户保存的界面字号 / 菜单布局写到 <html>，再挂载。
// 放在 mount 之前是为了避免首屏按默认值渲染、随后再跳一下。
initFontSize()
initMenuLayout()

createApp(App)
  .use(createPinia())
  .use(router)
  // 不传 locale 时 Element Plus 会退回英文兜底文案：
  // 确认框按钮显示 Cancel / OK，分页显示 Total / Go to / 10/page。
  // 挂上中文包统一解决，业务代码里就不用逐个传 confirmButtonText 了。
  .use(ElementPlus, { locale: zhCn })
  .mount('#app')
