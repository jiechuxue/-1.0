<script setup>
import { computed, reactive, ref, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Fold,
  Expand,
  Shop,
  Goods,
  List,
  Tickets,
  Service,
  ArrowDown,
  Setting,
  ChatDotRound,
  Ticket,
  User,
  Lock,
  Star,
  Close
} from '@element-plus/icons-vue'
import DisplaySettings from '@/components/DisplaySettings.vue'
import { fontSizeScale } from '@/utils/fontSize'
import { menuLayout, applyMenuLayout } from '@/utils/menuLayout'
import { unreadTotal, refreshUnread } from '@/utils/unread'
import {
  canAccess,
  isOwner,
  applyAccountScope,
  clearAccountScope
} from '@/config/permissions'
import { setAccountProfile, displayName, accountProfile } from '@/utils/account'
import { clearAuth, getMerchantId } from '@/utils/storage'
import { toDisplayUrl } from '@/utils/image'
import authApi from '@/api/auth'

const route = useRoute()
const router = useRouter()

// 手动收起开关：只在「侧边菜单」布局下由用户控制；
// 「紧凑侧栏」布局直接把最终值定成收起，不依赖这个开关
const collapsed = ref(false)
const isMobile = ref(false)
const drawerVisible = ref(false)

const isTopLayout = computed(() => menuLayout.value === 'top')
const isCompactLayout = computed(() => menuLayout.value === 'compact')
const isCollapse = computed(() => isCompactLayout.value || collapsed.value)
const asideWidth = computed(() => (isCollapse.value ? '64px' : '220px'))

// 弹层宽度跟着字号缩放：面板里就有「调大字号」这一项，
// 宽度写死 286 时选完「特大」弹层里的说明文字会挤成两三行。
const settingsWidth = computed(() => Math.round(320 * fontSizeScale.value))
const settingsPopover = ref(null)

// 设置面板里的「店铺信息」入口：先收起弹层再跳转，避免弹层停在页面上
const openShopInfo = () => {
  settingsPopover.value?.hide()
  router.push('/merchant/shop-info')
}

// 换布局时重置手动收起状态：从紧凑栏切回侧边菜单，期待看到的是展开的完整菜单
watch(menuLayout, () => {
  collapsed.value = false
})

/**
 * 菜单项。`ownerOnly` 只有店主能看，`permission` 对应店员权限清单里的 key
 * （未授权的员工看不到；路由端还有一道拦截，挡住手动输网址）。
 * 「工作台」不带 permission —— 它是所有店员都能进的落地页，不参与授权。
 */
const menuItems = [
  { index: '/merchant/dashboard', label: '工作台', icon: Shop },
  {
    // 商品管理：一级菜单展开为商品列表 / 组合套餐 / 优惠券。
    // 父级 index 用非路由标识（避免与子项 /merchant/products 的 default-active 撞车），
    // 二级菜单项各自带 permission，父级在子项全被砍时会一起消失。
    index: '/merchant/product-mgmt',
    label: '商品管理',
    icon: Goods,
    children: [
      { index: '/merchant/products', label: '商品列表', icon: Goods, permission: 'products' },
      // 优惠券仅店主可管：ownerOnly 让店员在菜单里直接看不到（路由端还有一道拦截）
      { index: '/merchant/coupons', label: '优惠券', icon: Ticket, permission: 'products', ownerOnly: true }
    ]
  },
  {
    index: '/merchant/order-group',
    label: '订单管理',
    icon: List,
    children: [
      { index: '/merchant/orders', label: '订单列表', icon: Tickets, permission: 'orders' },
      { index: '/merchant/aftersales', label: '售后管理', icon: Service, permission: 'aftersales' },
      // 评价管理：买家对本店商品的评价。放在「订单管理」组下 ——
      // 评价与订单、售后同属「买家对本店的反馈」，商家看反馈时是连着看的
      { index: '/merchant/reviews', label: '评价管理', icon: Star, permission: 'reviews' }
    ]
  },
  {
    index: '/merchant/messages',
    label: '消息中心',
    icon: ChatDotRound,
    key: 'messages',
    permission: 'messages'
  },
  {
    // 店铺设置：一级菜单，展开为 店员管理 / 店员码 两个二级项。
    // 三项均仅店主可见（ownerOnly 已在 visibleMenuItems / 路由守卫各拦一道）。
    // 父级 index 用非路由标识，避免与子项 /merchant/shop-info 的 default-active 撞车。
    index: '/merchant/shop-mgmt',
    label: '店铺设置',
    icon: Setting,
    ownerOnly: true,
    children: [
      { index: '/merchant/staff', label: '店员管理', icon: User, ownerOnly: true },
      // 店员码只对店主显示：它是发给员工的凭证，由店主保管与分发。
      // 别用 permission —— 那是店主分配给店员的授权项，方向正好相反
      { index: '/merchant/shop-code', label: '店员码', icon: Ticket, ownerOnly: true }
    ]
  }
]

/**
 * 当前账号真正能看到的菜单。
 *
 * 两级过滤：先按身份去掉店主专属项（店员管理），再按权限砍模块。
 * 父级「订单管理」在**子项全被砍掉**时也要一起消失 ——
 * 否则会留下一个展开后空空如也的父级，点进去还被路由弹回，看着像坏了。
 */
const visibleMenuItems = computed(() =>
  menuItems
    .filter((item) => (item.ownerOnly ? isOwner.value : true))
    .map((item) =>
      item.children
        ? {
            ...item,
            // 子项同样要做身份 + 权限两层过滤：parent 自己可能不是 ownerOnly，
            // 但它的某个子项（如优惠券）可能是 —— 店主专属子项不能只因 parent 可见就被放出来
            children: item.children.filter(
              (c) => (c.ownerOnly ? isOwner.value : true) && canAccess(c.permission)
            )
          }
        : item
    )
    .filter((item) =>
      item.children ? item.children.length > 0 : canAccess(item.permission)
    )
)

// 面包屑：二级菜单额外带上父级名称（如 订单管理 / 订单列表）
const routeCrumbs = {
  '/merchant/dashboard': ['工作台'],
  '/merchant/shop-info': ['店铺设置', '店铺信息'],
  '/merchant/staff': ['店铺设置', '店员管理'],
  '/merchant/products': ['商品管理', '商品列表'],
  '/merchant/coupons': ['商品管理', '优惠券'],
  '/merchant/orders': ['订单管理', '订单列表'],
  '/merchant/aftersales': ['订单管理', '售后管理'],
  '/merchant/messages': ['消息中心'],
  '/merchant/shop-code': ['店铺设置', '店员码']
}

/** 该菜单项上是否有未读角标（目前只有消息中心需要） */
const hasBadge = (item) => item.key === 'messages' && unreadTotal.value > 0

// 未读数轮询：侧栏红点得在没有打开消息页时也能亮起来
let unreadTimer = null

// 订单详情是 /merchant/orders/:id，侧栏仍高亮「订单列表」；
// 售后详情 /merchant/aftersales/:id 同理高亮「售后管理」
const activeMenu = computed(() => {
  if (route.path.startsWith('/merchant/orders/')) return '/merchant/orders'
  if (route.path.startsWith('/merchant/aftersales/')) return '/merchant/aftersales'
  return route.path
})

const breadcrumbs = computed(() => {
  const list = [{ title: '首页', path: '/merchant/dashboard' }]
  // 详情页路径带 id，不是固定值，单独给一组父级 / 当前页
  let crumbs = routeCrumbs[route.path]
  if (route.path.startsWith('/merchant/orders/')) {
    crumbs = ['订单管理', '订单详情']
  } else if (route.path.startsWith('/merchant/aftersales/')) {
    crumbs = ['订单管理', '售后详情']
  }
  if (crumbs) crumbs.forEach((title) => list.push({ title }))
  return list
})

// ---------- 页签导航 ----------
// 工作台作为固定页签，其余页面按访问顺序追加；页签只存在当前会话，
// 刷新后保留「工作台 + 当前页」，不额外落库。
const HOME_TAB = { path: '/merchant/dashboard', title: '工作台', closable: false }
const routeTabs = ref([{ ...HOME_TAB }])

watch(
  () => route.path,
  (path) => {
    if (!route.meta.title) return
    if (routeTabs.value.some((tab) => tab.path === path)) return
    routeTabs.value.push({
      path,
      title: route.meta.title,
      closable: path !== HOME_TAB.path
    })
  },
  { immediate: true }
)

const closeRouteTab = (tab) => {
  if (!tab.closable) return
  const index = routeTabs.value.findIndex((item) => item.path === tab.path)
  if (index === -1) return
  routeTabs.value.splice(index, 1)
  // 关闭的是当前页时，回到左侧相邻页签，没有就回工作台
  if (route.path === tab.path) {
    const next = routeTabs.value[index - 1] || routeTabs.value[index] || HOME_TAB
    router.push(next.path)
  }
}

// 名称优先取 profile 里的名称（商家 = 店铺名），拿不到才退到登录时存的账号名：
// 「设置 → 个人信息」改完名称要立刻反映在这里
// 头像同样取 profile：以前这里写死了一个外链占位图，既不是本人的头像，
// 离线 / 外链挂掉时还会裂图。没有头像时交给 el-avatar 显示默认图标。
// 地址要过 toDisplayUrl：库里存的可能是 http://127.0.0.1:3000/uploads/xxx 这种
// 浏览器访问不到的绝对地址（后端按请求 Host 拼的），改写成同源 /uploads/xxx 才显示得出来。
const userInfo = computed(() => ({
  name: displayName(),
  avatar: toDisplayUrl(accountProfile.value?.avatar)
}))

const handleToggle = () => {
  if (isMobile.value) {
    drawerVisible.value = !drawerVisible.value
  } else if (isCompactLayout.value) {
    // 图标栏状态下点箭头＝切回可展开的侧边菜单，给用户留一条明显的退路
    applyMenuLayout('side')
  } else {
    collapsed.value = !collapsed.value
  }
}

const handleCommand = (command) => {
  if (command === 'logout') {
    handleLogout()
  } else if (command === 'change-password') {
    pwdVisible.value = true
  }
}

// ---------- 修改密码 ----------
// 商家/店员账号没有「管理员验证码找回」通道（后端 reset-password 仅 role=user），
// 登录态修改密码是唯一的自助改密入口。成功后清登录态回登录页。
const pwdVisible = ref(false)
const pwdSubmitting = ref(false)
const pwdFormRef = ref(null)
const pwdForm = reactive({
  oldPassword: '',
  newPassword: '',
  confirmPassword: ''
})

const pwdRules = {
  oldPassword: [{ required: true, message: '请输入原密码', trigger: 'blur' }],
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 6, max: 32, message: '密码长度 6~32 位', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (value && value === pwdForm.oldPassword) {
          callback(new Error('新密码不能与原密码相同'))
        } else {
          callback()
        }
      },
      trigger: 'blur'
    }
  ],
  confirmPassword: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (value && value !== pwdForm.newPassword) {
          callback(new Error('两次输入的新密码不一致'))
        } else {
          callback()
        }
      },
      trigger: 'blur'
    }
  ]
}

const submitPassword = () => {
  pwdFormRef.value?.validate(async (valid) => {
    if (!valid) return
    pwdSubmitting.value = true
    try {
      await authApi.changePassword({
        oldPassword: pwdForm.oldPassword,
        newPassword: pwdForm.newPassword
      })
      pwdVisible.value = false
      ElMessage.success('密码已修改，请重新登录')
      // 与退出登录同一套清理顺序：先清账号专属缓存，再清全局登录态
      clearAccountScope()
      setAccountProfile(null)
      clearAuth()
      router.push('/login')
    } catch (e) {
      // 拦截器已提示（原密码不正确等）
    } finally {
      pwdSubmitting.value = false
    }
  })
}

/**
 * 用 profile 刷新「是否店主 + 本人权限」。
 *
 * 登录时已经存过一次，这里再拉一次是为了让**店主刚改完的权限立刻生效** ——
 * 员工下一次打开任意页面，菜单就跟着变了。可见菜单是 computed，
 * 依赖的 ref 一更新就自动重算，不用手动刷新。
 */
const syncAccountScope = async () => {
  try {
    const res = await authApi.profile()
    applyAccountScope(res)
    // 顺带把资料也存进共享 ref：顶栏据此显示店铺名，
    // 「设置 → 个人信息」也能拿它直接回填、不必再拉一次
    setAccountProfile(res)
  } catch {
    // 拉不到就沿用本地存的那份：网络抖动时不该把菜单砍空
  }
}

const handleLogout = () => {
  ElMessageBox.confirm('确定退出登录吗？', '提示', {
    type: 'warning',
    confirmButtonText: '退出',
    cancelButtonText: '取消'
  })
    .then(() => {
      // 先按当前 userId 清掉该账号专属的身份 / 权限缓存（身份键带 user id 后缀，
      // 必须赶在 userId 移除之前清，否则会清错键），再登出
      clearAccountScope()
      // 资料也一并清掉，否则下一个账号进来顶栏会短暂显示上一个的店铺名
      setAccountProfile(null)
      clearAuth()
      ElMessage.success('已退出登录')
      router.push('/login')
    })
    .catch(() => {})
}

const checkResponsive = () => {
  isMobile.value = window.innerWidth < 768
}
const handleResize = () => {
  checkResponsive()
  if (!isMobile.value) drawerVisible.value = false
}

onMounted(() => {
  checkResponsive()
  window.addEventListener('resize', handleResize)
  // 先把红点亮起来，之后每 20 秒校准一次
  // （消息页自己有 5 秒的轮询，这里只保证「没打开消息页也能看到新消息」）
  refreshUnread()
  // 身份与权限每次进后台都以服务端为准刷新一次
  syncAccountScope()
  unreadTimer = setInterval(refreshUnread, 20000)
})
onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  if (unreadTimer) clearInterval(unreadTimer)
})
</script>

<template>
  <el-container class="merchant-layout">
    <!-- 桌面端侧边栏（顶部菜单布局下不需要侧栏） -->
    <el-aside
      v-if="!isMobile && !isTopLayout"
      class="merchant-aside"
      :width="asideWidth"
    >
      <div class="logo">
        <div class="logo-badge">
          <el-icon><Shop /></el-icon>
        </div>
        <span v-show="!isCollapse" class="logo-text">商家管理系统</span>
      </div>

      <el-menu
        :default-active="activeMenu"
        unique-opened
        :collapse="isCollapse"
        router
        background-color="#0b2140"
        text-color="#a8b8cf"
        active-text-color="#ffffff"
        class="merchant-menu"
      >
        <template v-for="item in visibleMenuItems" :key="item.index">
          <el-menu-item v-if="!item.children" :index="item.index">
            <el-icon class="menu-ico">
              <component :is="item.icon" />
              <span v-if="hasBadge(item)" class="ico-badge">{{ unreadTotal > 9 ? '9+' : unreadTotal }}</span>
            </el-icon>
            <template #title>{{ item.label }}</template>
          </el-menu-item>
          <el-sub-menu v-else :index="item.index">
            <template #title>
              <el-icon class="menu-ico"><component :is="item.icon" /></el-icon>
              <span>{{ item.label }}</span>
            </template>
            <el-menu-item
              v-for="child in item.children"
              :key="child.index"
              :index="child.index"
            >
              <el-icon><component :is="child.icon" /></el-icon>
              <template #title>{{ child.label }}</template>
            </el-menu-item>
          </el-sub-menu>
        </template>
      </el-menu>

      <div
        class="collapse-btn"
        :title="isCollapse ? '展开菜单' : '收起菜单'"
        @click="handleToggle"
      >
        <el-icon>
          <Expand v-if="isCollapse" />
          <Fold v-else />
        </el-icon>
        <span v-show="!isCollapse" class="collapse-text">收起菜单</span>
      </div>
    </el-aside>

    <!-- 移动端抽屉（窄屏固定用抽屉，不受顶部菜单布局影响） -->
    <el-drawer
      v-if="isMobile"
      v-model="drawerVisible"
      direction="ltr"
      :with-header="false"
      :size="220"
    >
      <div class="drawer-sidebar">
        <div class="logo">
          <div class="logo-badge">
            <el-icon><Shop /></el-icon>
          </div>
          <span class="logo-text">商家管理系统</span>
        </div>
        <el-menu
          :default-active="activeMenu"
          unique-opened
          router
          background-color="#0b2140"
          text-color="#a8b8cf"
          active-text-color="#ffffff"
          class="merchant-menu"
        >
          <template v-for="item in visibleMenuItems" :key="item.index">
            <el-menu-item v-if="!item.children" :index="item.index">
              <el-icon class="menu-ico">
                <component :is="item.icon" />
                <span v-if="hasBadge(item)" class="ico-badge">{{ unreadTotal > 9 ? '9+' : unreadTotal }}</span>
              </el-icon>
              <template #title>{{ item.label }}</template>
            </el-menu-item>
            <el-sub-menu v-else :index="item.index">
              <template #title>
                <el-icon class="menu-ico"><component :is="item.icon" /></el-icon>
                <span>{{ item.label }}</span>
              </template>
              <el-menu-item
                v-for="child in item.children"
                :key="child.index"
                :index="child.index"
              >
                <el-icon><component :is="child.icon" /></el-icon>
                <template #title>{{ child.label }}</template>
              </el-menu-item>
            </el-sub-menu>
          </template>
        </el-menu>
      </div>
    </el-drawer>

    <el-container class="main-container">
      <el-header
        class="merchant-header"
        :class="{ 'is-top-menu': isTopLayout && !isMobile }"
      >
        <div class="header-left">
          <!-- 顶部菜单布局：logo 从侧栏挪到顶栏，菜单横向排开 -->
          <template v-if="isTopLayout && !isMobile">
            <div class="header-logo">
              <div class="logo-badge">
                <el-icon><Shop /></el-icon>
              </div>
              <span class="logo-text">商家管理系统</span>
            </div>
            <el-menu
              class="header-menu"
              mode="horizontal"
              unique-opened
              :ellipsis="false"
              :default-active="activeMenu"
              router
            >
              <template v-for="item in visibleMenuItems" :key="item.index">
                <el-menu-item v-if="!item.children" :index="item.index">
                  <el-icon class="menu-ico">
                    <component :is="item.icon" />
                    <span v-if="hasBadge(item)" class="ico-badge">{{ unreadTotal > 9 ? '9+' : unreadTotal }}</span>
                  </el-icon>
                  {{ item.label }}
                </el-menu-item>
                <el-sub-menu v-else :index="item.index">
                  <template #title>
                    <el-icon class="menu-ico"><component :is="item.icon" /></el-icon>
                    <span>{{ item.label }}</span>
                  </template>
                  <el-menu-item
                    v-for="child in item.children"
                    :key="child.index"
                    :index="child.index"
                  >
                    <el-icon><component :is="child.icon" /></el-icon>
                    <template #title>{{ child.label }}</template>
                  </el-menu-item>
                </el-sub-menu>
              </template>
            </el-menu>
          </template>

          <!-- 侧边 / 紧凑侧栏布局：面包屑留在顶栏 -->
          <template v-else>
            <div class="collapse-trigger" @click="handleToggle">
              <el-icon :size="20">
                <Expand v-if="isMobile || isCollapse" />
                <Fold v-else />
              </el-icon>
            </div>
            <el-breadcrumb separator="/">
              <el-breadcrumb-item
                v-for="(item, idx) in breadcrumbs"
                :key="idx"
                :to="item.path ? item.path : undefined"
              >
                {{ item.title }}
              </el-breadcrumb-item>
            </el-breadcrumb>
          </template>
        </div>

        <div class="header-right">
          <!-- 设置面板：个人信息（落库）+ 字体大小 / 菜单栏布局（本机偏好）。
               入口放在头像左边，点开才展开 -->
          <el-popover
            ref="settingsPopover"
            placement="bottom-end"
            :width="settingsWidth"
            trigger="click"
            popper-class="display-settings-popper"
          >
            <template #reference>
              <button
                class="setting-trigger"
                type="button"
                title="设置"
                aria-label="设置"
              >
                <el-icon><Setting /></el-icon>
              </button>
            </template>
            <DisplaySettings :is-owner="isOwner" @open-shop-info="openShopInfo" />
          </el-popover>

          <el-dropdown @command="handleCommand">
            <div class="user-info">
              <el-avatar :size="32" :src="userInfo.avatar" />
              <span class="user-name">{{ userInfo.name }}</span>
              <!-- 身份标签：同一个商家端里店主与店员共用一份数据，不标出来
                   很容易把「我能不能改权限 / 商家码」这件事搞错 -->
              <el-tag
                class="user-role"
                :type="isOwner ? 'warning' : 'info'"
                effect="plain"
                size="small"
              >
                {{ isOwner ? '店主' : '店员' }}
              </el-tag>
              <el-icon class="arrow-icon"><ArrowDown /></el-icon>
            </div>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="change-password" :icon="Lock">修改密码</el-dropdown-item>
                <el-dropdown-item command="logout" divided>退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </el-header>

      <!-- 页签导航：记录本次会话看过的页面，支持切换与关闭 -->
      <div class="route-tabs" role="tablist" aria-label="已打开页面">
        <button
          v-for="tab in routeTabs"
          :key="tab.path"
          type="button"
          role="tab"
          class="route-tab"
          :class="{ 'is-active': route.path === tab.path }"
          :aria-selected="route.path === tab.path"
          @click="router.push(tab.path)"
        >
          <span class="tab-dot" aria-hidden="true"></span>
          <span class="tab-title">{{ tab.title }}</span>
          <el-icon
            v-if="tab.closable"
            class="tab-close"
            title="关闭"
            @click.stop="closeRouteTab(tab)"
          >
            <Close />
          </el-icon>
        </button>
      </div>

      <!-- 修改密码：验证原密码 → 设置新密码，成功后强制重新登录 -->
      <el-dialog
        v-model="pwdVisible"
        title="修改密码"
        width="420px"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <el-form ref="pwdFormRef" :model="pwdForm" :rules="pwdRules" label-width="80px">
          <el-form-item label="原密码" prop="oldPassword">
            <el-input
              v-model="pwdForm.oldPassword"
              type="password"
              show-password
              placeholder="请输入当前密码"
              autocomplete="current-password"
            />
          </el-form-item>
          <el-form-item label="新密码" prop="newPassword">
            <el-input
              v-model="pwdForm.newPassword"
              type="password"
              show-password
              placeholder="6~32 位"
              autocomplete="new-password"
              maxlength="32"
            />
          </el-form-item>
          <el-form-item label="确认密码" prop="confirmPassword">
            <el-input
              v-model="pwdForm.confirmPassword"
              type="password"
              show-password
              placeholder="再输入一遍新密码"
              autocomplete="new-password"
              maxlength="32"
              @keyup.enter="submitPassword"
            />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button @click="pwdVisible = false">取消</el-button>
          <el-button type="primary" :loading="pwdSubmitting" @click="submitPassword">
            确认修改
          </el-button>
        </template>
      </el-dialog>

      <el-main class="merchant-main">
        <router-view v-slot="{ Component }">
          <transition name="fade-transform" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </el-main>
    </el-container>
  </el-container>
</template>

<style scoped>
.merchant-layout {
  height: 100vh;
  overflow: hidden;
}

/* ---------- 侧边栏 ---------- */
.merchant-aside {
  background-color: #0b2140;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  transition: width 0.28s ease;
  overflow: hidden;
  position: relative;
}

/* 底部一团品牌蓝光晕，深色侧栏更有纵深 */
.merchant-aside::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: -150px;
  width: 320px;
  height: 320px;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(circle, rgba(37, 99, 235, 0.3), transparent 68%);
  pointer-events: none;
}

.logo {
  height: 64px;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 0 16px;
  background: linear-gradient(180deg, #0e2a4e 0%, #0b2140 100%);
  flex-shrink: 0;
  overflow: hidden;
  position: relative;
  z-index: 1;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}

/* 纯线性品牌图标：不套渐变底座 */
.logo-badge {
  width: 34px;
  height: 34px;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: calc(23px * var(--fs-scale));
  flex-shrink: 0;
}

.logo-text {
  font-size: calc(15px * var(--fs-scale));
  font-weight: 700;
  color: #ffffff;
  white-space: nowrap;
  letter-spacing: 0.8px;
}

.merchant-menu {
  flex: 1;
  border-right: none;
  overflow-y: auto;
  overflow-x: hidden;
  position: relative;
  z-index: 1;
  padding-top: 6px;
}

.merchant-menu:not(.el-menu--collapse) {
  width: 220px;
}

:deep(.el-menu-item) {
  height: 44px;
  line-height: 44px;
  color: #a8b8cf;
  font-size: calc(14px * var(--fs-scale));
  margin: 4px 8px;
  border-radius: 10px;
  transition: background-color 0.22s ease, color 0.22s ease,
    box-shadow 0.22s ease;
}

:deep(.el-menu-item .el-icon) {
  font-size: calc(17px * var(--fs-scale));
  margin-right: 10px;
}

/* 二级菜单的父级标题：与一级菜单项保持同一套深底样式 */
:deep(.el-sub-menu__title) {
  height: 44px;
  line-height: 44px;
  color: #a8b8cf;
  font-size: calc(14px * var(--fs-scale));
  margin: 4px 8px;
  border-radius: 10px;
  transition: background-color 0.22s ease, color 0.22s ease,
    box-shadow 0.22s ease;
}

:deep(.el-sub-menu__title .el-icon:not(.el-sub-menu__icon-arrow)) {
  font-size: calc(17px * var(--fs-scale));
  margin-right: 10px;
}

:deep(.el-sub-menu__title:hover) {
  background-color: rgba(255, 255, 255, 0.06) !important;
  color: #ffffff !important;
}

/* 展开着、且含选中子项时，父级标题用浅蓝提亮，实色留给选中的子项 */
:deep(.el-sub-menu.is-active > .el-sub-menu__title) {
  color: #93c5fd !important;
}

/* 折叠态（含「紧凑侧栏」布局）：父级标题同样要清内边距、居中，箭头隐藏 */
:deep(.el-menu--collapse .el-sub-menu__title) {
  padding: 0;
  justify-content: center;
}

:deep(.el-menu--collapse .el-sub-menu__title .el-icon:not(.el-sub-menu__icon-arrow)) {
  width: 1em;
  margin: 0;
}

:deep(.el-menu--collapse .el-sub-menu__icon-arrow) {
  display: none;
}

/* 折叠态（含「紧凑侧栏」布局）：EP 把折叠项的内容又包了一层
   `.el-menu-tooltip__trigger`（为了悬停出提示），而那一层自带 padding: 0 20px，
   叠上本组件给菜单项加的 8px 外边距，图标就被挤到偏右 ——
   实测图标中心 cx=39、侧栏中心 32，肉眼能看出偏。
   所以两层都要清掉内边距并改为居中，图标盒也收成 1em（EP 默认给 24px 定宽）。 */
:deep(.el-menu--collapse .el-menu-item),
:deep(.el-menu--collapse .el-menu-item .el-menu-tooltip__trigger) {
  padding: 0;
  justify-content: center;
}

:deep(.el-menu--collapse .el-menu-item .el-icon) {
  width: 1em;
  margin: 0;
}

:deep(.el-menu-item:hover) {
  background-color: rgba(255, 255, 255, 0.06) !important;
  color: #ffffff !important;
}

:deep(.el-menu-item.is-active) {
  background: linear-gradient(135deg, var(--c-brand-bright), var(--c-brand)) !important;
  color: #fff !important;
  font-weight: 600;
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.3);
}

.collapse-btn {
  height: 44px;
  margin: 8px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #9fb0c8;
  cursor: pointer;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: background-color 0.2s, color 0.2s, border-color 0.2s;
  flex-shrink: 0;
  position: relative;
  z-index: 1;
}

.collapse-btn:hover {
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(147, 197, 253, 0.3);
  color: #ffffff;
}

.collapse-text {
  font-size: calc(13px * var(--fs-scale));
  white-space: nowrap;
}

.drawer-sidebar {
  height: 100%;
  display: flex;
  flex-direction: column;
  background-color: #0b2140;
}

.main-container {
  height: 100vh;
  overflow: hidden;
}

/* ---------- 顶栏 ---------- */
.merchant-header {
  height: 60px;
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(12px) saturate(160%);
  border-bottom: 1px solid var(--line);
  box-shadow: 0 4px 16px -12px rgba(21, 46, 84, 0.24);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;
  z-index: 10;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.collapse-trigger {
  display: flex;
  align-items: center;
  cursor: pointer;
  padding: 7px;
  border-radius: 8px;
  color: var(--t-2);
  transition: background-color 0.2s, color 0.2s;
}

.collapse-trigger:hover {
  background: var(--c-brand-50);
  color: var(--c-brand);
}

:deep(.el-breadcrumb__inner) {
  color: var(--t-3);
  font-weight: 500;
  transition: color 0.2s;
}

:deep(.el-breadcrumb__inner.is-link:hover) {
  color: var(--c-brand);
}

:deep(.el-breadcrumb__item:last-child .el-breadcrumb__inner) {
  color: var(--t-1);
  font-weight: 600;
}

:deep(.el-breadcrumb__separator) {
  color: var(--t-4);
  font-weight: 400;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* ---------- 菜单图标上的未读角标 ----------
   角标挂在图标上而不是菜单项文字后面：折叠态（64px / 顶部菜单）下
   #title 插槽不渲染文字，挂在文字上的角标会一起消失。 */
.menu-ico {
  position: relative;
}

.ico-badge {
  position: absolute;
  top: calc(-6px * var(--fs-scale));
  right: calc(-9px * var(--fs-scale));
  min-width: calc(15px * var(--fs-scale));
  height: calc(15px * var(--fs-scale));
  padding: 0 4px;
  border-radius: 999px;
  background: var(--c-danger);
  color: #fff;
  font-size: calc(10px * var(--fs-scale));
  font-weight: 600;
  line-height: calc(15px * var(--fs-scale));
  text-align: center;
  pointer-events: none;
}

/* ---------- 显示设置入口（头像左侧齿轮） ---------- */
.setting-trigger {
  appearance: none;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--t-2);
  font-size: calc(17px * var(--fs-scale));
  cursor: pointer;
  transition: background-color 0.2s var(--ease), color 0.2s var(--ease),
    border-color 0.2s var(--ease);
}

.setting-trigger:hover {
  background: var(--c-brand-50);
  border-color: var(--c-brand-200);
  color: var(--c-brand);
}

/* ---------- 顶栏横向菜单（顶部菜单布局） ---------- */
.header-logo {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-shrink: 0;
  margin-right: 14px;
}

/* 侧栏里 logo 文字是白的（深底），搬到顶栏得换成深色，否则白底白字看不见 */
.header-logo .logo-text {
  color: var(--t-1);
  letter-spacing: 0.4px;
}

:deep(.header-menu.el-menu--horizontal) {
  flex: 1;
  min-width: 0;
  border-bottom: none;
  background: transparent;
}

:deep(.header-menu.el-menu--horizontal > .el-menu-item) {
  height: calc(38px * var(--fs-scale));
  line-height: calc(38px * var(--fs-scale));
  margin: 0 3px;
  padding: 0 calc(14px * var(--fs-scale));
  border-bottom: none;
  border-radius: 10px;
  color: var(--t-2);
  font-size: calc(14px * var(--fs-scale));
  transition: background-color 0.22s var(--ease), color 0.22s var(--ease),
    box-shadow 0.22s var(--ease);
}

:deep(.header-menu.el-menu--horizontal > .el-menu-item .el-icon) {
  margin-right: 6px;
  font-size: calc(17px * var(--fs-scale));
}

:deep(.header-menu.el-menu--horizontal > .el-menu-item:hover),
:deep(.header-menu.el-menu--horizontal > .el-menu-item:focus) {
  background: var(--c-brand-50);
  color: var(--c-brand);
}

:deep(.header-menu.el-menu--horizontal > .el-menu-item.is-active) {
  background: linear-gradient(135deg, var(--c-brand-bright), var(--c-brand));
  color: #fff;
  font-weight: 600;
  box-shadow: 0 6px 16px -6px rgba(37, 99, 235, 0.45);
}

/* 顶栏二级菜单：父级标题与一级菜单项同款胶囊，展开后弹层由 EP 默认样式兜底 */
:deep(.header-menu.el-menu--horizontal > .el-sub-menu .el-sub-menu__title) {
  height: calc(38px * var(--fs-scale));
  line-height: calc(38px * var(--fs-scale));
  margin: 0 3px;
  padding: 0 calc(14px * var(--fs-scale));
  border-bottom: none;
  border-radius: 10px;
  color: var(--t-2);
  font-size: calc(14px * var(--fs-scale));
  transition: background-color 0.22s var(--ease), color 0.22s var(--ease),
    box-shadow 0.22s var(--ease);
}

:deep(.header-menu.el-menu--horizontal > .el-sub-menu .el-sub-menu__title .el-icon:not(.el-sub-menu__icon-arrow)) {
  margin-right: 6px;
  font-size: calc(17px * var(--fs-scale));
}

:deep(.header-menu.el-menu--horizontal > .el-sub-menu .el-sub-menu__title:hover) {
  background: var(--c-brand-50);
  color: var(--c-brand);
}

/* 子项被选中时，父级标题同样给到选中态（蓝色渐变），保持顶栏视觉一致 */
:deep(.header-menu.el-menu--horizontal > .el-sub-menu.is-active .el-sub-menu__title) {
  background: linear-gradient(135deg, var(--c-brand-bright), var(--c-brand));
  color: #fff;
  font-weight: 600;
  box-shadow: 0 6px 16px -6px rgba(37, 99, 235, 0.45);
}

.user-info {
  display: flex;
  align-items: center;
  gap: 9px;
  cursor: pointer;
  padding: 5px 12px 5px 5px;
  border-radius: 999px;
  border: 1px solid transparent;
  transition: background-color 0.2s, border-color 0.2s;
}

.user-info:hover {
  background: var(--c-brand-50);
  border-color: var(--c-brand-200);
}

.user-info :deep(.el-avatar) {
  border: 2px solid #fff;
  box-shadow: 0 2px 6px rgba(21, 46, 84, 0.14);
}

.user-name {
  font-size: calc(13.5px * var(--fs-scale));
  font-weight: 500;
  color: var(--t-1);
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 身份标签（店主 / 店员）：紧跟用户名，别让它换行挤掉箭头 */
.user-role {
  flex: none;
  height: 18px;
  padding: 0 6px;
  line-height: 17px;
  font-size: calc(11px * var(--fs-scale));
  border-radius: 999px;
}

.arrow-icon {
  color: var(--t-4);
  font-size: calc(12px * var(--fs-scale));
  transition: color 0.2s;
}

.user-info:hover .arrow-icon {
  color: var(--c-brand);
}

/* ---------- 页签导航 ---------- */
.route-tabs {
  flex-shrink: 0;
  height: 42px;
  padding: 0 18px;
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}

.route-tabs::-webkit-scrollbar {
  height: 0;
}

.route-tab {
  flex-shrink: 0;
  height: 28px;
  padding: 0 9px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--t-3);
  font-size: calc(12.5px * var(--fs-scale));
  font-family: inherit;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.2s var(--ease), background-color 0.2s var(--ease),
    border-color 0.2s var(--ease);
}

.route-tab:hover {
  color: var(--c-brand);
  background: var(--c-brand-50);
}

.route-tab.is-active {
  color: var(--c-brand);
  font-weight: 600;
  background: #eef5ff;
  border-color: var(--c-brand-200);
}

.tab-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #c4d2e5;
  transition: background-color 0.2s var(--ease);
}

.route-tab.is-active .tab-dot {
  background: var(--c-brand);
}

.tab-close {
  width: 14px;
  height: 14px;
  margin-left: 1px;
  border-radius: 50%;
  font-size: 11px;
  color: #9fb0c6;
  opacity: 0;
  transition: opacity 0.2s var(--ease), background-color 0.2s var(--ease),
    color 0.2s var(--ease);
}

.route-tab:hover .tab-close,
.route-tab.is-active .tab-close {
  opacity: 1;
}

.tab-close:hover {
  color: var(--c-brand);
  background: #dbe9fb;
}

@media (max-width: 768px) {
  .route-tabs {
    height: 40px;
    padding: 0 12px;
  }
}

.merchant-main {
  background-color: var(--bg);
  /* 冷白蓝底 + 两团极淡蓝光：白色卡片浮在上面，页面不发灰也不花 */
  background-image: radial-gradient(
      900px 320px at 92% -12%,
      rgba(37, 99, 235, 0.07),
      transparent 70%
    ),
    radial-gradient(
      700px 300px at 4% 104%,
      rgba(147, 197, 253, 0.12),
      transparent 72%
    );
  padding: 22px;
  overflow-y: auto;
  min-width: 0;
  min-height: 0;
}

.fade-transform-enter-active,
.fade-transform-leave-active {
  transition: opacity 0.28s ease, transform 0.28s ease;
}

.fade-transform-enter-from {
  opacity: 0;
  transform: translateX(-16px);
}

.fade-transform-leave-to {
  opacity: 0;
  transform: translateX(16px);
}
</style>
