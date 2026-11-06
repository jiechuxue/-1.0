import {
  Odometer,
  User,
  Goods,
  List,
  Service,
  Setting,
  Notebook,
  ChatDotRound,
  Ticket,
  Operation,
  Menu as MenuIcon
} from '@element-plus/icons-vue'

/**
 * 菜单图标名 → ElementPlus 图标组件 的统一映射。
 * 后端 menus 表里存的是**图标名字符串**（如 'user'），
 * 侧边栏渲染 / 菜单管理页的图标选择上都走这一份，保证两处一致。
 * map：name → 组件；options：给菜单管理页的下拉选择用。
 */
export const menuIcons = {
  options: [
    { value: 'odometer', name: '仪表盘' },
    { value: 'user', name: '用户' },
    { value: 'goods', name: '商品' },
    { value: 'list', name: '列表' },
    { value: 'service', name: '服务' },
    { value: 'setting', name: '设置' },
    { value: 'chat', name: '聊天' },
    { value: 'ticket', name: '优惠券' },
    { value: 'operation', name: '运营' },
    { value: 'notebook', name: '文档' },
    { value: 'menu', name: '菜单' }
  ],
  map: {
    odometer: Odometer,
    user: User,
    goods: Goods,
    list: List,
    service: Service,
    setting: Setting,
    chat: ChatDotRound,
    ticket: Ticket,
    operation: Operation,
    notebook: Notebook,
    menu: MenuIcon
  }
}