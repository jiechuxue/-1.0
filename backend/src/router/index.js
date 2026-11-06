import { createRouter, createWebHistory } from 'vue-router'
import { normalizeUserRole, userRoleLabel } from '@/config/userRoles'
import { getToken } from '@/utils/storage'

// 站点名称：浏览器标签页标题统一为「页面名 · 优品商城管理后台」
const SITE_TITLE = '优品商城管理后台'

const routes = [
  {
    path: '/',
    name: 'Login',
    component: () => import('@/views/login/index.vue'),
    meta: { title: '管理员登录' }
  },
  {
    path: '/register',
    name: 'Register',
    component: () => import('@/views/register/index.vue'),
    meta: { title: '管理员注册' }
  },
  {
    path: '/admin',
    component: () => import('@/layouts/AdminLayout.vue'),
    redirect: '/admin/dashboard',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'dashboard',
        name: 'Dashboard',
        component: () => import('@/views/home/index.vue'),
        meta: { title: '仪表盘' }
      },
      {
        path: 'users',
        name: 'Users',
        component: () => import('@/views/users/index.vue'),
        meta: { title: '用户管理' }
      },
      {
        path: 'products',
        name: 'Products',
        component: () => import('@/views/products/index.vue'),
        meta: { title: '商品管理' }
      },
      {
        // 评价管理：买家对商品的评价。平台可隐藏违规内容（不删数据，可恢复），
        // 隐藏后买家端与商家端都看不到，商品均分同步重算
        path: 'reviews',
        name: 'Reviews',
        component: () => import('@/views/reviews/index.vue'),
        meta: { title: '评价管理' }
      },
      {
        path: 'coupons',
        name: 'Coupons',
        component: () => import('@/views/coupons/index.vue'),
        meta: { title: '优惠券' }
      },
      {
        // 品牌审核：商家提交的新品牌在这里通过/驳回。
        // 品牌是全局共享字典，通过后所有商家的品牌下拉里才能选到
        path: 'brands',
        name: 'Brands',
        component: () => import('@/views/brands/index.vue'),
        meta: { title: '品牌管理' }
      },
      {
        path: 'home-settings',
        name: 'HomeSettings',
        component: () => import('@/views/home-settings/index.vue'),
        meta: { title: '首页运营' }
      },
      {
        path: 'flash-sale',
        name: 'FlashSale',
        component: () => import('@/views/flash-sale/index.vue'),
        meta: { title: '限时秒杀' }
      },
      {
        path: 'orders',
        name: 'Orders',
        component: () => import('@/views/orders/index.vue'),
        meta: { title: '订单管理' }
      },
      {
        path: 'aftersales',
        name: 'AfterSales',
        component: () => import('@/views/aftersales/index.vue'),
        meta: { title: '售后管理' }
      },
      {
        // 商家入驻申请：用户端「设置 → 通用设置 → 申请注册商家」提交的单子在这里审核
        path: 'merchant-applications',
        name: 'MerchantApplications',
        component: () => import('@/views/merchant-applications/index.vue'),
        meta: { title: '商家申请' }
      },
      {
        // 商家解禁申请：被封禁的商家在商家端提交申诉（登录时弹窗 / 首页横幅），
        // 通过后后端会直接把账号解封
        path: 'unban-applications',
        name: 'UnbanApplications',
        component: () => import('@/views/unban-applications/index.vue'),
        meta: { title: '解禁申请' }
      },
      {
        // 实名认证：用户端「设置 → 实名认证」提交的证件信息在这里审核。
        // 通过后后端会把真实姓名回写到该用户的账号资料（users.realName），
        // 所以归到「审核管理」这一组 —— 与商家申请、解禁申请同属「申请」的处置。
        path: 'real-name-verifications',
        name: 'RealNameVerifications',
        component: () => import('@/views/real-name-verifications/index.vue'),
        meta: { title: '实名认证' }
      },
      {
        // 商品举报：用户端商品详情页「举报」提交的单子在这里审核。
        // 审核仅记录结论，不自动下架商品（见视图页说明）
        path: 'product-reports',
        name: 'ProductReports',
        component: () => import('@/views/product-reports/index.vue'),
        meta: { title: '举报管理' }
      },
      {
        // 意见反馈：买家在移动端「我的 → 意见反馈」提交的建议 / 报障。
        // 与举报管理同属「买家诉求处置」，回复内容会回显到买家端的客服回复卡片
        path: 'feedbacks',
        name: 'Feedbacks',
        component: () => import('@/views/feedbacks/index.vue'),
        meta: { title: '意见反馈' }
      },
      {
        // 消息中心：侧边栏是两个二级菜单，都指向这一页，靠 ?tab= 区分
        //   ?tab=chat（默认）→ 客服会话：平台客服与买家的会话收件箱，可接替 AI 回复
        //   ?tab=notice      → 通知公告：平台广播的发送入口 + 发送历史
        path: 'messages',
        name: 'Messages',
        component: () => import('@/views/messages/index.vue'),
        meta: { title: '消息中心' }
      },
      {
        path: 'docs',
        name: 'Docs',
        component: () => import('@/views/docs/index.vue'),
        meta: { title: '字段说明' }
      },
      {
        path: 'logs',
        name: 'Logs',
        component: () => import('@/views/logs/index.vue'),
        meta: { title: '系统日志' }
      },
      {
        // 分类管理：商品分类字典（两级）。商品上存的是分类名，这里改名会同步商品，
        // 所以入口收在「系统管理」下，与菜单管理同级
        path: 'categories',
        name: 'Categories',
        component: () => import('@/views/categories/index.vue'),
        meta: { title: '分类管理' }
      },
      {
        // 菜单管理：配置侧边栏菜单的显示与内容（显隐/改名/图标/排序/分组）。仅超管可见入口
        path: 'menus',
        name: 'Menus',
        component: () => import('@/views/menus/index.vue'),
        meta: { title: '菜单管理' }
      }
    ]
  }
]

const router = createRouter({
  // 跟随 vite base：生产为 /youpin/admin/，本地 dev 为 /
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

// 路由守卫
router.beforeEach((to, from, next) => {
  const token = getToken()

  if (to.meta.requiresAuth && !token) {
    next('/')
  } else if ((to.path === '/' || to.path === '/register') && token) {
    next('/admin/dashboard')
  } else {
    next()
  }
})

// 标签页标题：跟随路由变化，格式为「页面名 · 站点名」
// 登录/注册等页面同样有 meta.title；未匹配到路由时退化为只显示站点名
// ⚠ 有些「一页多列表」的页面，meta.title 只能写一个笼统的名字，这里按 query 细分：
//   - 用户管理（?role=）：普通用户 / 商家 / 店员管理 / 管理员
//   - 消息中心（?tab=）：客服会话 / 通知公告（侧边栏是两个二级菜单，共用这一页）
//   - 优惠券归属筛选已收敛到页面内 tabs，标题统一「优惠券」，不走这里
router.afterEach((to) => {
  let pageTitle = to.meta && to.meta.title
  if (to.path === '/admin/users') {
    const role = normalizeUserRole(to.query.role)
    pageTitle =
      role === 'merchant' && to.query.isOwner === 'false'
        ? '店员管理'
        : userRoleLabel(role)
  } else if (to.path === '/admin/messages') {
    pageTitle = to.query.tab === 'notice' ? '通知公告' : '客服会话'
  }
  document.title = pageTitle ? `${pageTitle} · ${SITE_TITLE}` : SITE_TITLE
})

export default router
