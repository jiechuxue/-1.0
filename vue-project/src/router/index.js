import { createRouter, createWebHistory } from 'vue-router'
import { safeRedirect } from '@/utils/redirect'
import { getToken, loginTarget } from '@/utils/auth'

const Login = () => import('@/views/login/login.vue')
const Register = () => import('@/views/register/register.vue')
const ForPassword = () => import('@/views/Forpassword/Forpassword.vue')

// ✅ 修复 Order
const Order = () => import('@/views/order/index.vue')

const routes = [
  {
    path: '/',
    redirect: '/Main/home'
  },
  {
    path: '/login',
    name: 'Login',
    component: Login,
  },
  {
    path: '/register',
    name: 'Register',
    component: Register
  },
  {
    path: '/for-password',
    name: 'ForPassword',
    component: ForPassword
  },
  {
    path: '/order',
    name: 'Order',
    component: Order,
    meta: { requiresAuth: true }
  },
  {
    // 优惠券中心：我的券包 + 领券中心 + 兑换码
    path: '/coupons',
    name: 'Coupons',
    component: () => import('@/views/coupons/index.vue'),
    meta: { requiresAuth: true }
  },
  {
    // 我的收藏
    path: '/favorites',
    name: 'Favorites',
    component: () => import('@/views/favorites/index.vue'),
    meta: { requiresAuth: true }
  },
  {
    // 我关注的店铺
    path: '/follows',
    name: 'Follows',
    component: () => import('@/views/follows/index.vue'),
    meta: { requiresAuth: true }
  },
  {
    // 我的举报记录（可查审核状态）
    path: '/reports',
    name: 'Reports',
    component: () => import('@/views/reports/index.vue'),
    meta: { requiresAuth: true }
  },
  {
    // 客服消息：与各商家的站内会话列表，点会话进入聊天
    path: '/messages',
    name: 'Messages',
    component: () => import('@/views/messages/index.vue'),
    meta: { requiresAuth: true }
  },
  {
    // 确认订单：购物车结算 / 立即购买 的统一落点
    path: '/checkout',
    name: 'Checkout',
    component: () => import('@/views/checkout/index.vue'),
    meta: { requiresAuth: true }
  },
  {
    // 支付页/收银台：结算下单成功后在此完成付款（待付款 → 待发货）
    path: '/payment',
    name: 'Payment',
    component: () => import('@/views/payment/index.vue'),
    meta: { requiresAuth: true }
  },
  {
    // 商家店铺页：独立整页，游客可看（?id=商家用户id）
    path: '/Shop',
    name: 'Shop',
    component: () => import('@/views/shop/index.vue')
  },
  {
    // 限时秒杀：首页活动栏「限时秒杀」卡片落地页，游客可看
    path: '/seckill',
    name: 'Seckill',
    component: () => import('@/views/seckill/index.vue')
  },
  {
    path: '/car',
    name: 'Car',
    component: () => import('@/views/shopcar/car.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/set',
    name: 'Set',
    component: () => import('@/layouts/Settingslayout.vue'),
    meta: { requiresAuth: true },
    // 直接访问 /set 时父路由本身没有可渲染的子路由，会得到一个空白的设置面板
    // （左侧菜单在、右侧全空、也没有任何菜单项高亮）。补默认子路由。
    redirect: '/set/settings',
    children: [
      {
        path: 'address',
        name: 'Address',
        component: () => import('@/views/settings/Address/index.vue')
      },
      {
        path: 'settings',
        name: 'Settings',
        component: () => import('@/views/settings/index.vue'),
      },
      {
        path: 'safe',
        name: 'Safe',
        component: () => import('@/views/settings/Safe/index.vue'),
      },
      {
        path: 'system',
        name: 'System',
        component: () => import('@/views/settings/System/index.vue'),
      },
      {
        path: 'general',
        name: 'General',
        component: () => import('@/views/settings/General/index.vue'),
      },
      {
        // 申请注册商家：从「通用设置 → 商家入驻」进入的独立页面（原弹窗表单）
        path: 'merchant-apply',
        name: 'MerchantApply',
        component: () => import('@/views/settings/MerchantApply/index.vue'),
      },
      {
        // 买家实名认证（与商家入驻申请不是一回事，入口独立挂设置页）
        path: 'realname',
        name: 'RealName',
        component: () => import('@/views/settings/RealName/index.vue')
      },
      {
        // 意见反馈：提交 + 我的反馈记录
        path: 'feedback',
        name: 'Feedback',
        component: () => import('@/views/settings/Feedback/index.vue')
      }

    ]
  },
  {
    path: '/Main',
    name: 'Main',
    component: () => import('@/layouts/MainLayout.vue'),
    children: [
      {
        path: 'home',
        name: 'Home',
        component: () => import('@/views/home/home.vue'),
      },
      {
        // 绝对路径子路由：保留 /Detail?id=...，同时复用首页顶部导航
        path: '/Detail',
        name: 'detail',
        component: () => import('@/views/computer/goods-detail/index.vue')
      },
      {
        // 搜索结果页。挂在 /Main 下是刻意的：头部导航栏属于 MainLayout，
        // 搜索页作为它的子路由渲染，跳转时顶部那块完全不重挂（不闪、滚动位置也不丢）。
        // 关键词**不走地址栏**（用户 2026-09-24 要求：搜索内容只允许出现在搜索框里），
        // 唯一事实来源是 store；代价是刷新 / 分享链接还原不了那次搜索，
        // 所以本页在「没有关键词」时会退回首页，而不是把全站列表伪装成搜索结果。
        path: 'search',
        name: 'Search',
        component: () => import('@/views/search/index.vue'),
      },
      {
        path: 'phone',
        name: 'phone',
        component: () => import('@/views/phone/index.vue')
      },
      {
        path: 'computer',
        name: 'computer',
        component: () => import('@/views/computer/index.vue')
      },
      {
        path: 'Furniture',
        name: 'Furniture',
        component: () => import('@/views/Furniture/index.vue')
      },
      {
        path: 'food',
        name: 'food',
        component: () => import('@/views/food/index.vue')
      },
      {
        path: 'Clothing',
        name: 'Clothing',
        component: () => import('@/views/Clothing/index.vue')
      },
      {
        path: 'Baby',
        name: 'Baby',
        component: () => import('@/views/Baby/index.vue')
      },
        {
        path: 'Beauty',
        name: 'Beauty',
        component: () => import('@/views/Beauty/index.vue')
      },
 {
        path: 'book',
        name: 'book',
        component: () => import('@/views/book/index.vue')
      },
       {
        path: 'Pet',
        name: 'Pet',
        component: () => import('@/views/Pet/index.vue')
      },
      {
        path: 'appliance',
        name: 'appliance',
        component: () => import('@/views/appliance/index.vue')
      },
      {
        path: 'shoes',
        name: 'shoes',
        component: () => import('@/views/shoes/index.vue')
      },
      {
        path: 'luggage',
        name: 'luggage',
        component: () => import('@/views/luggage/index.vue')
      },
      {
        path: 'daily',
        name: 'daily',
        component: () => import('@/views/daily/index.vue')
      },

    ]
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/Main/home'
  }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

router.beforeEach((to) => {
  const token = getToken()

  if (to.path === '/login') {
    // 已有登录态时不再展示登录页，直接送去目标页。
    // ⚠ 必须走 safeRedirect：`?redirect=//evil.com` 这类协议相对地址
    //   会让 history.pushState 抛 SecurityError（跨站），白屏且难定位。
    return token ? { path: safeRedirect(to.query.redirect) } : true
  }

  // 只有标了 requiresAuth 的页面（购物车 / 结算 / 订单 / 设置）需要登录。
  // 首页与各分类页、商品详情页**不需要登录** —— 游客先逛、点购买时才拦。
  // 被拦下时带上 fullPath，登录后由登录页的 safeRedirect 送回原页面。
  if (to.matched.some(r => r.meta.requiresAuth) && !token) {
    return loginTarget(to.fullPath)
  }

  return true
})

export default router