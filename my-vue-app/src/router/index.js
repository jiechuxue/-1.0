import { createRouter, createWebHashHistory } from 'vue-router'
import { canAccess, isOwnerStored } from '@/config/permissions'
import { getToken, getUserId, clearAuth } from '@/utils/storage'
const routes = [
  {
    path: '/',
    redirect: '/login'
  },
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/login/index.vue')
  },
  {
    path: '/register',
    name: 'Register',
    component: () => import('@/views/register/index.vue')
  },
  {
    path: '/merchant',
    component: () => import('@/layouts/MerchantLayout.vue'),
    redirect: '/merchant/dashboard',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'dashboard',
        name: 'Dashboard',
        component: () => import('@/views/home/index.vue'),
        meta: { title: '工作台' }
      },
      /**
       * 店员管理：仅**店主**可用（员工账号进来会被守卫退回工作台）。
       * ownerOnly 与 permission 是两套判定：前者看身份、后者看授权。
       */
      {
        path: 'staff',
        name: 'Staff',
        component: () => import('@/views/staff/index.vue'),
        meta: { title: '店员管理', ownerOnly: true }
      },
      /* meta.permission = 该页面对应的权限 key（清单见 @/config/permissions）。
         员工账号未获授权时，菜单里看不到、直接输网址也会被退回工作台。
         店主不受限制（canAccess 里对店主直接放行）。 */
      {
        path: 'products',
        name: 'Products',
        component: () => import('@/views/products/index.vue'),
        meta: { title: '商品列表', permission: 'products' }
      },
      {
        path: 'coupons',
        name: 'MerchantCoupons',
        component: () => import('@/views/coupons/index.vue'),
        // 优惠券仅店主可管：菜单 ownerOnly 隐藏、路由 ownerOnly 拦截（店员直达网址也会被退回）
        meta: { title: '优惠券', permission: 'products', ownerOnly: true }
      },
      {
        path: 'bundles',
        name: 'Bundles',
        component: () => import('@/views/products/index.vue'),
        meta: { title: '组合套餐', permission: 'products' }
      },
      {
        path: 'orders',
        name: 'Orders',
        component: () => import('@/views/orders/index.vue'),
        meta: { title: '订单列表', permission: 'orders' }
      },
      {
        // 订单详情：从列表点击行 / 「详情」按钮进入的独立页面
        path: 'orders/:id',
        name: 'OrderDetail',
        component: () => import('@/views/orders/detail.vue'),
        meta: { title: '订单详情', permission: 'orders' }
      },
      {
        path: 'aftersales',
        name: 'AfterSales',
        component: () => import('@/views/aftersales/index.vue'),
        meta: { title: '售后管理', permission: 'aftersales' }
      },
      {
        // 售后详情：从列表点击行 / 「详情」按钮进入的独立页面
        // （原来是列表里的居中弹窗，字段挤成一列，订单与物流信息放不下）
        path: 'aftersales/:id',
        name: 'AfterSaleDetail',
        component: () => import('@/views/aftersales/detail.vue'),
        meta: { title: '售后详情', permission: 'aftersales' }
      },
      {
        // 评价管理：买家对本店商品的评价与评分分布。
        // 后端按 products.merchantId 过滤归属，店员登录时同样按所属店铺解析。
        path: 'reviews',
        name: 'Reviews',
        component: () => import('@/views/reviews/index.vue'),
        meta: { title: '评价管理', permission: 'reviews' }
      },
      {
        path: 'messages',
        name: 'Messages',
        component: () => import('@/views/messages/index.vue'),
        meta: { title: '消息中心', permission: 'messages' }
      },
      {
        path: 'shop-code',
        name: 'ShopCode',
        component: () => import('@/views/shopcode/index.vue'),
        // ownerOnly：店员码只对**店主**显示 —— 它是「店」的凭证，由店主本人保管与分发，
        // 店员看不到（菜单不出现、直接输网址也会被守卫退回工作台）。
        // 注意别再用 permission：那是「店主可分配给店员」的授权项，语义正好相反。
        meta: { title: '店员码', ownerOnly: true }
      },
      {
        path: 'shop-info',
        name: 'ShopInfo',
        component: () => import('@/views/shopinfo/index.vue'),
        // ownerOnly：店铺信息由店主维护（员工不去改店名 / 联系方式）
        meta: { title: '店铺信息', ownerOnly: true }
      }
    ]
  }
]
const router = createRouter({
  history: createWebHashHistory(),
  routes
})
// 路由守卫
router.beforeEach((to, from, next) => {
  const token = getToken()
  const userId = getUserId()
  // 设置页面标题
  document.title = to.meta.title
    ? `${to.meta.title} - 商家管理系统`
    : '商家管理系统'
  // 需要登录但无有效登录态
  if (to.meta.requiresAuth && (!token || !userId)) {
    clearAuth()
    next({ path: '/login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : undefined })
  } else if ((to.path === '/login' || to.path === '/register') && token && userId) {
    // 已登录访问登录页，跳转工作台
    next('/merchant/dashboard')
  } else if (to.meta.ownerOnly && !isOwnerStored()) {
    // 店主专属页（店员管理）：员工账号手动输网址也要退回工作台
    next('/merchant/dashboard')
  } else if (to.meta.permission && !canAccess(to.meta.permission)) {
    // 未授权的模块：菜单里已经不显示，这里拦住「记住旧网址直接进」这条路。
    // 未登录态缺这两个字段时 canAccess 按「全部权限」放行 —— 宁可放进来，
    // 也不该把正常员工误判成没权限（身份会在布局挂载后由 profile 补齐）
    next('/merchant/dashboard')
  } else {
    next()
  }
})
export default router
