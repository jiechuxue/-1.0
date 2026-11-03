import { createApp } from 'vue'
import App from './App.vue'
import router from './router' // 引入路由
// 1. 导入 Element Plus
import ElementPlus from 'element-plus'
// Element Plus 中文语言包（否则分页/表格空态会显示 No Data、Total、Go to 等英文）
import zhCn from 'element-plus/es/locale/lang/zh-cn'
// 2. 导入 Element Plus 的样式
import 'element-plus/dist/index.css'
// 3. 导入全局主题（统一圆角/阴影/组件质感），须放在 Element Plus 之后以覆盖默认样式
import './styles/theme.css'
createApp(App)
  .use(router) // ✅ 必须加上这一行
  .use(ElementPlus, { locale: zhCn }) // 指定中文语言包
  .mount('#app')