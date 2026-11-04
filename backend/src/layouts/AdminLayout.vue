<script lang="js" setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import MenuTree from '@/components/MenuTree.vue'
import { DOC_GROUPS } from '@/config/fieldDocs'
import { LOG_GROUPS } from '@/config/logDocs'
import { normalizeUserRole, userRoleLabel } from '@/config/userRoles'
import { menuIcons } from '@/config/menuIcons'
import { getMenuTree } from '@/api/menu'
import {
  Fold,
  Expand,
  Goods,
  ArrowDown,
  Setting,
  Operation,
  Brush,
  Grid,
  InfoFilled
} from '@element-plus/icons-vue'
import { unreadTotal, refreshMessageUnread } from '@/utils/messageUnread'
import { getUserId, getUsername, clearAuth } from '@/utils/storage'

const route = useRoute()
const router = useRouter()

// 消息中心未读红点（由 utils/messageUnread 维护，定时刷新）
// 红点挂在「客服会话」这个二级项上：未读本来就是它的事，通知公告没有未读概念。
const menuBadges = computed(() => ({ '/admin/messages?tab=chat': unreadTotal.value }))

// 消息中心的两个二级页（?tab=），值必须与 views/messages/index.vue 保持一致
const MESSAGE_TAB_LABELS = { chat: '客服会话', notice: '通知公告' }
// 非法 / 缺失的 tab 一律归「客服会话」——它是这个页面的主用途
const normalizeMessageTab = (tab) => (tab === 'notice' ? 'notice' : 'chat')

// 侧边栏折叠状态
const isCollapse = ref(false)
// 移动端抽屉显隐
const drawerVisible = ref(false)
// 是否为移动端（< 768px）
const isMobile = ref(false)

// 菜单项配置。侧边栏菜单默认从后端 /menus（可见树）拉取，管理员可在「菜单管理」页
// 配置侧边栏的显示与内容；这里保留一份写死的结构作为**兜底**——后端没起 / 取不到 /
// 菜单表为空时退回它，保证侧边栏永不白屏。
// ⚠ 叶子项 index = 路径（含 ?role=/?tab=/?group= 等 query），el-menu 高亮靠它精确匹配；
//   「只负责展开、不跳转」的分组父级用 `group-xxx` 伪路径，避免与子项双重高亮。
const groupItems = (path, groups) =>
  groups.map((group) => ({ index: `${path}?group=${group.key}`, label: group.title }))

const MENU_ICON = menuIcons.map

// ===== 兜底菜单（原写死结构 + 系统管理→菜单管理）=====
// 用图标名字符串经 MENU_ICON 映射成组件，与 DB 树同一套映射，避免重复维护组件引用
const FALLBACK_MENU = [
  { index: '/admin/dashboard', label: '仪表盘', icon: MENU_ICON.odometer },
  {
    index: 'group-users',
    label: '用户管理',
    icon: MENU_ICON.user,
    children: [
      { index: '/admin/users?role=user', label: '普通用户' },
      { index: '/admin/users?role=merchant&isOwner=true', label: '商家' },
      { index: '/admin/users?role=merchant&isOwner=false', label: '店员管理' },
      { index: '/admin/users?role=admin', label: '管理员' },
      { index: '/admin/merchant-applications', label: '商家申请' },
      { index: '/admin/unban-applications', label: '解禁申请' },
      { index: '/admin/real-name-verifications', label: '实名认证' }
    ]
  },
  {
    index: 'group-products',
    label: '商品管理',
    icon: MENU_ICON.goods,
    children: [
      { index: '/admin/home-settings', label: '首页运营' },
      { index: '/admin/flash-sale', label: '限时秒杀' },
      { index: '/admin/products', label: '商品列表' },
      { index: '/admin/reviews', label: '评价管理' },
      { index: '/admin/brands', label: '品牌管理' }
    ]
  },
  {
    index: 'group-messages',
    label: '消息中心',
    icon: MENU_ICON.chat,
    children: [
      { index: '/admin/messages?tab=chat', label: MESSAGE_TAB_LABELS.chat },
      { index: '/admin/messages?tab=notice', label: MESSAGE_TAB_LABELS.notice }
    ]
  },
  { index: '/admin/coupons', label: '优惠券', icon: MENU_ICON.ticket },
  { index: '/admin/orders', label: '订单管理', icon: MENU_ICON.list },
  {
    index: 'group-aftersales',
    label: '售后管理',
    icon: MENU_ICON.service,
    children: [
      { index: '/admin/aftersales', label: '订单售后' },
      { index: '/admin/product-reports', label: '举报管理' },
      { index: '/admin/feedbacks', label: '意见反馈' }
    ]
  },
  {
    index: 'group-docs',
    label: '系统文档',
    icon: MENU_ICON.notebook,
    children: [
      { index: 'doc-fields', label: '字段说明', children: groupItems('/admin/docs', DOC_GROUPS) },
      { index: 'doc-logs', label: '系统日志', children: groupItems('/admin/logs', LOG_GROUPS) }
    ]
  },
  {
    index: 'group-system',
    label: '系统管理',
    icon: MENU_ICON.setting,
    children: [{ index: '/admin/menus', label: '菜单管理' }]
  }
]

// ===== DB 驱动的侧边栏菜单 =====
const menuItems = ref(FALLBACK_MENU)
// DB 菜单派生：叶子 index → 显示名 / 父级分组名（面包屑优先用 DB 里的显示名，改名跟着变）
const dbLabelMap = ref({})
const dbParentMap = ref({})

// 把后端返回的原始树节点转成 MenuTree 要的形状（图标字符串→组件）
const mapMenuNode = (node) => {
  const hasChildren = Array.isArray(node.children) && node.children.length > 0
  const icon = node.icon ? MENU_ICON[node.icon] : null
  if (!hasChildren) {
    return { index: node.path, label: node.label, icon }
  }
  return {
    index: `group-${node.id}`,
    label: node.label,
    icon,
    children: node.children.map(mapMenuNode)
  }
}

// 遍历原始树，收集 叶子 index→显示名 与 叶子 index→父级分组名（供面包屑）
const collectLookups = (tree) => {
  const labelMap = {}
  const parentMap = {}
  const walk = (nodes, parentLabel) => {
    for (const n of nodes) {
      const isGroup = Array.isArray(n.children) && n.children.length > 0
      if (isGroup) {
        walk(n.children, n.label)
      } else if (n.path) {
        labelMap[n.path] = n.label
        if (parentLabel) parentMap[n.path] = parentLabel
      }
    }
  }
  walk(tree, null)
  return { labelMap, parentMap }
}

const applyFallbackMenu = () => {
  menuItems.value = FALLBACK_MENU
  dbLabelMap.value = {}
  dbParentMap.value = {}
}

const loadMenu = async () => {
  try {
    const data = await getMenuTree()
    if (!Array.isArray(data) || !data.length) {
      applyFallbackMenu()
      return
    }
    menuItems.value = data.map(mapMenuNode)
    const { labelMap, parentMap } = collectLookups(data)
    dbLabelMap.value = labelMap
    dbParentMap.value = parentMap
  } catch {
    applyFallbackMenu()
  }
}

// 走「分组菜单」的页面：path → 合法分组 key 列表
const groupPageKeys = {
  '/admin/docs': DOC_GROUPS.map((g) => g.key),
  '/admin/logs': LOG_GROUPS.map((g) => g.key)
}

// 路由路径 → 面包屑标题映射
// ⚠ 用户管理页不在这里 —— 它的标题随 ?role= 变（见下面的 currentPageLabel）。
//   消息中心同理，标题随 ?tab= 变。表里这两条只是兜底默认值，
//   正常都会被 currentPageLabel 提前接管。
const routeLabelMap = {
  '/admin/dashboard': '仪表盘',
  '/admin/home-settings': '首页运营',
  '/admin/flash-sale': '限时秒杀',
  '/admin/products': '商品管理',
  '/admin/reviews': '评价管理',
  '/admin/brands': '品牌管理',
  '/admin/coupons': '优惠券',
  '/admin/orders': '订单管理',
  '/admin/aftersales': '订单售后',
  '/admin/merchant-applications': '商家申请',
  '/admin/unban-applications': '解禁申请',
  '/admin/real-name-verifications': '实名认证',
  '/admin/product-reports': '举报管理',
  '/admin/feedbacks': '意见反馈',
  '/admin/messages': '消息中心',
  '/admin/docs': '字段说明',
  '/admin/logs': '系统日志',
  '/admin/menus': '菜单管理'
}

// 二级路径 → 父级菜单标题（面包屑要渲染成「系统文档 / 字段说明」两级）
const parentLabelMap = {
  '/admin/users': '用户管理',
  '/admin/merchant-applications': '用户管理',
  '/admin/unban-applications': '用户管理',
  '/admin/real-name-verifications': '用户管理',
  '/admin/home-settings': '商品管理',
  '/admin/flash-sale': '商品管理',
  '/admin/reviews': '商品管理',
  '/admin/brands': '商品管理',
  '/admin/aftersales': '售后管理',
  '/admin/product-reports': '售后管理',
  '/admin/feedbacks': '售后管理',
  '/admin/messages': '消息中心',
  '/admin/docs': '系统文档',
  '/admin/logs': '系统文档'
}

// 面包屑上「当前页」那一级的标题：用户管理页按当前角色细分
// （优惠券页是单一一级菜单，标题固定「优惠券」，归属筛选收敛在页面 tabs，不走这里）
const currentPageLabel = computed(() => {
  // 优先用菜单页里配置过的显示名（改名后面包屑跟着变），再退回原有逻辑
  const dbLabel = dbLabelMap.value[activeMenu.value]
  if (dbLabel) return dbLabel
  if (route.path === '/admin/users') {
    const role = normalizeUserRole(route.query.role)
    if (role !== 'merchant') return userRoleLabel(role)
    // 商家已拆成「商家 / 店员管理」两个菜单，面包屑跟着细分
    return route.query.isOwner === 'false' ? '店员管理' : '商家'
  }
  // 消息中心拆成「客服会话 / 通知公告」两个菜单，面包屑跟着细分
  if (route.path === '/admin/messages') {
    return MESSAGE_TAB_LABELS[normalizeMessageTab(route.query.tab)]
  }
  return routeLabelMap[route.path]
})

// 当前激活菜单项。
// 用户管理页要带上 ?role=、文档页要带上 ?group=、消息中心要带上 ?tab=，
// 才能和子菜单项的 index 对上；没带（直接输网址进来、或从仪表盘跳过来）就按默认值
// 高亮，否则会出现「页面进来了、菜单里却没有任何一项被选中」。
// 优惠券是单一一级菜单，直接归 route.path 兜底即可。
const activeMenu = computed(() => {
  if (route.path === '/admin/users') {
    const role = normalizeUserRole(route.query.role)
    // 商家高亮要落到拆分后的具体一项上：isOwner=false → 店员管理，否则归「商家」
    if (role === 'merchant') {
      const isOwner = route.query.isOwner === 'false' ? 'false' : 'true'
      return `/admin/users?role=merchant&isOwner=${isOwner}`
    }
    return `/admin/users?role=${role}`
  }
  // 消息中心：?tab= 缺省归「客服会话」，与页面自己的兜底口径一致
  if (route.path === '/admin/messages') {
    return `/admin/messages?tab=${normalizeMessageTab(route.query.tab)}`
  }
  const keys = groupPageKeys[route.path]
  if (!keys) return route.path
  const group = typeof route.query.group === 'string' ? route.query.group : ''
  const key = keys.includes(group) ? group : keys[0]
  return key ? `${route.path}?group=${key}` : route.path
})

// 某个菜单项（含其所有后代）是否就是当前激活项
const hasActiveDescendant = (item) =>
  item.index === activeMenu.value ||
  (item.children || []).some(hasActiveDescendant)

// 默认展开的 sub-menu：三级菜单要点开两层才看得到，
// 所以沿途的父级（系统文档 + 字段说明）都要展开，不能只展开第一层。
// ⚠ Element Plus 的 default-openeds 只在菜单初始化时读一次（不是响应式），
//   因此三个 <el-menu> 都绑了 :key="menuKey"（见下），展开集合变化时重建、重新读取。
const defaultOpeneds = computed(() => {
  const opened = []
  const walk = (items) => {
    items.forEach((item) => {
      if (!item.children?.length) return
      if (item.children.some(hasActiveDescendant)) {
        opened.push(item.index)
        walk(item.children)
      }
    })
  }
  walk(menuItems.value)
  return opened
})

// el-menu 的 key：只在「该展开哪些父级」变化时才重建菜单。
// 不用 route.path —— 那样每次切页面菜单都会重建、重放展开动画，视觉上闪一下。
// 用展开集合拼串当 key，切到无关页面时菜单原样保留（用户手动展开的状态也不丢）。
const menuKey = computed(() => defaultOpeneds.value.join('|') || 'collapsed')

// 文档页当前分组名 —— 面包屑也跟着下钻一级，和三级菜单对齐
const docGroupTitle = computed(() => {
  const keys = groupPageKeys[route.path]
  if (!keys) return ''
  const group = typeof route.query.group === 'string' ? route.query.group : ''
  const src = route.path === '/admin/docs' ? DOC_GROUPS : LOG_GROUPS
  return src.find((g) => g.key === group)?.title || ''
})

// 面包屑数据
const breadcrumbs = computed(() => {
  const label = currentPageLabel.value
  const list = [{ title: '首页', path: '/admin/dashboard' }]
  // 优先取菜单配置里的父级分组名（分组被改过名/移动后跟着变），再退回写死映射
  const parent = dbParentMap.value[activeMenu.value] || parentLabelMap[route.path]
  if (parent) {
    list.push({ title: parent })
    if (label) list.push({ title: label })
  } else if (label) {
    list.push({ title: label })
  }
  if (docGroupTitle.value) list.push({ title: docGroupTitle.value })
  return list
})

// 当前用户信息（从本地存储读取，键名带 admin. 前缀）
const userInfo = computed(() => {
  const username = getUsername()
  const userId = getUserId()
  return {
    name: username || (userId ? `用户${userId}` : '管理员'),
    avatar: 'https://cube.elemecdn.com/3/7c/3ea6beec64369c2642b92c6726f1epng.png'
  }
})

// 响应式：检测窗口尺寸
const checkResponsive = () => {
  isMobile.value = window.innerWidth < 768
}
const handleResize = () => {
  checkResponsive()
  // 切回桌面端时关闭抽屉
  if (!isMobile.value) drawerVisible.value = false
}

// 切换折叠 / 抽屉
const handleToggle = () => {
  if (isMobile.value) {
    drawerVisible.value = !drawerVisible.value
  } else {
    isCollapse.value = !isCollapse.value
  }
}

// 菜单选中后（移动端关闭抽屉）
const handleMenuSelect = () => {
  if (isMobile.value) drawerVisible.value = false
}

// 下拉菜单命令
const handleCommand = (command) => {
  if (command === 'logout') {
    // 全清：只删 token/userId 会把 username/nickname/role 留给下一个账号，
    // 换人登录后顶栏会短暂显示上一个人的名字
    clearAuth()
    ElMessage.success('已退出登录')
    router.push('/')
  }
}

// ===== 界面设置：字体大小 + 菜单布局 =====
// 属于「本机偏好」，存 localStorage；字号档位 class 加在 <html> 上（见 theme.css）
const FONT_KEY = 'adminFontSize'
const LAYOUT_KEY = 'adminMenuLayout'
const FONT_SIZES = ['small', 'base', 'large']
const MENU_LAYOUTS = ['side', 'top']

const pickStored = (key, allowed, fallback) => {
  const v = localStorage.getItem(key)
  return allowed.includes(v) ? v : fallback
}

const fontSize = ref(pickStored(FONT_KEY, FONT_SIZES, 'base'))
const menuLayout = ref(pickStored(LAYOUT_KEY, MENU_LAYOUTS, 'side'))

// 立刻套到 <html> 上，首屏就要生效（不等 watch）
const applyFontSize = (size) => {
  const root = document.documentElement
  FONT_SIZES.forEach((s) => root.classList.remove('fs-' + s))
  root.classList.add('fs-' + size)
}
applyFontSize(fontSize.value)

watch(fontSize, (size) => {
  applyFontSize(size)
  localStorage.setItem(FONT_KEY, size)
})

watch(menuLayout, (layout) => {
  localStorage.setItem(LAYOUT_KEY, layout)
  // 切到顶部布局后没有侧栏可折叠，抽屉也不该留着
  drawerVisible.value = false
})

// 消息中心红点轮询：30 秒拉一次平台客服未读，会话有新买家消息时菜单自动亮起
let unreadTimer = null
onMounted(() => {
  checkResponsive()
  window.addEventListener('resize', handleResize)
  refreshMessageUnread()
  unreadTimer = setInterval(refreshMessageUnread, 30000)
  // 侧边栏菜单从后端拉取（失败/为空退回写死兜底，不影响首屏）
  loadMenu()
})
onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  if (unreadTimer) clearInterval(unreadTimer)
})
</script>

<template>
  <el-container class="admin-layout">
    <!-- 桌面端侧边栏（顶部菜单布局下不渲染） -->
    <el-aside
      v-if="!isMobile && menuLayout === 'side'"
      class="admin-aside"
      :width="isCollapse ? '64px' : '220px'"
    >
      <!-- Logo 区域 -->
      <div class="logo">
        <div class="logo-badge">
          <el-icon><Goods /></el-icon>
        </div>
        <span v-show="!isCollapse" class="logo-text">商城后台管理系统</span>
      </div>

      <!-- 导航菜单 -->
      <el-menu
        :key="menuKey"
        :default-active="activeMenu"
        :default-openeds="defaultOpeneds"
        :collapse="isCollapse"
        router
        background-color="#001529"
        text-color="#bfcbd9"
        active-text-color="#ffffff"
        class="admin-menu admin-menu-side"
        @select="handleMenuSelect"
      >
        <MenuTree :items="menuItems" :badges="menuBadges" />
      </el-menu>

      <!-- 底部折叠按钮 -->
      <div class="collapse-btn" @click="handleToggle">
        <el-icon>
          <Expand v-if="isCollapse" />
          <Fold v-else />
        </el-icon>
        <span v-show="!isCollapse" class="collapse-text">收起菜单</span>
      </div>
    </el-aside>

    <!-- 移动端抽屉式侧边栏 -->
    <el-drawer
      v-else-if="isMobile"
      v-model="drawerVisible"
      direction="ltr"
      :with-header="false"
      :size="220"
      class="admin-drawer"
    >
      <div class="drawer-sidebar">
        <div class="logo">
          <div class="logo-badge">
            <el-icon><Goods /></el-icon>
          </div>
          <span class="logo-text">优品商城管理系统</span>
        </div>
        <el-menu
          :key="menuKey"
          :default-active="activeMenu"
          :default-openeds="defaultOpeneds"
          router
          background-color="#001529"
          text-color="#bfcbd9"
          active-text-color="#ffffff"
          class="admin-menu admin-menu-side"
          @select="handleMenuSelect"
        >
          <MenuTree :items="menuItems" :badges="menuBadges" />
        </el-menu>
      </div>
    </el-drawer>

    <!-- 右侧区域 -->
    <el-container class="main-container">
      <!-- 顶部导航栏 -->
      <el-header class="admin-header">
        <div class="header-left">
          <!-- 顶部菜单布局：logo + 横排菜单 -->
          <template v-if="menuLayout === 'top' && !isMobile">
            <div class="top-logo">
              <div class="logo-badge">
                <el-icon><Goods /></el-icon>
              </div>
              <span class="logo-text">优品商城</span>
            </div>
            <el-menu
              :key="menuKey"
              :default-active="activeMenu"
              :default-openeds="defaultOpeneds"
              mode="horizontal"
              router
              background-color="transparent"
              text-color="#4b5563"
              active-text-color="#2563eb"
              class="admin-menu admin-menu-top"
              @select="handleMenuSelect"
            >
              <MenuTree :items="menuItems" :badges="menuBadges" />
            </el-menu>
          </template>

          <!-- 侧边菜单布局：折叠按钮 + 面包屑 -->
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
          <!-- 界面设置：字体大小 / 菜单布局 -->
          <el-popover
            placement="bottom-end"
            :width="318"
            trigger="click"
            popper-class="admin-setting-popper"
          >
            <template #reference>
              <div class="setting-trigger" title="界面设置">
                <el-icon :size="18"><Setting /></el-icon>
              </div>
            </template>

            <div class="setting-panel">
              <!-- 头部：徽标 + 标题 -->
              <div class="setting-head">
                <span class="setting-head-badge">
                  <el-icon :size="16"><Operation /></el-icon>
                </span>
                <span class="setting-head-text">
                  <strong>界面设置</strong>
                  <em>按自己的习惯调整后台外观</em>
                </span>
              </div>

              <div class="setting-body">
                <!-- 字体大小：用不同字号的 A 做预览 -->
                <div class="setting-group">
                  <div class="setting-label">
                    <el-icon :size="14"><Brush /></el-icon>
                    <span>字体大小</span>
                  </div>
                  <el-radio-group v-model="fontSize" class="setting-radios">
                    <el-radio-button value="small">
                      <i class="opt-glyph opt-glyph--sm">A</i>
                      <span class="opt-text">小</span>
                    </el-radio-button>
                    <el-radio-button value="base">
                      <i class="opt-glyph opt-glyph--base">A</i>
                      <span class="opt-text">标准</span>
                    </el-radio-button>
                    <el-radio-button value="large">
                      <i class="opt-glyph opt-glyph--lg">A</i>
                      <span class="opt-text">大</span>
                    </el-radio-button>
                  </el-radio-group>
                </div>

                <!-- 菜单布局：用迷你示意图代替纯文字 -->
                <div class="setting-group">
                  <div class="setting-label">
                    <el-icon :size="14"><Grid /></el-icon>
                    <span>菜单布局</span>
                    <em v-if="isMobile">仅桌面端生效</em>
                  </div>
                  <el-radio-group v-model="menuLayout" class="setting-radios">
                    <el-radio-button value="side" :disabled="isMobile">
                      <i class="layout-mock layout-mock--side"><b></b></i>
                      <span class="opt-text">侧边菜单</span>
                    </el-radio-button>
                    <el-radio-button value="top" :disabled="isMobile">
                      <i class="layout-mock layout-mock--top"><b></b></i>
                      <span class="opt-text">顶部菜单</span>
                    </el-radio-button>
                  </el-radio-group>
                </div>
              </div>

              <div class="setting-tip">
                <el-icon :size="13"><InfoFilled /></el-icon>
                <span>设置保存在本机，刷新后依然生效</span>
              </div>
            </div>
          </el-popover>

          <el-dropdown @command="handleCommand">
            <div class="user-info">
              <el-avatar :size="32" :src="userInfo.avatar" />
              <span class="user-name">{{ userInfo.name }}</span>
              <el-icon class="arrow-icon"><ArrowDown /></el-icon>
            </div>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="logout">退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </el-header>

      <!-- 主内容区 -->
      <el-main class="admin-main">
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
/* ===== 整体布局 ===== */
.admin-layout {
  height: 100vh;
  overflow: hidden;
}

/* ===== 侧边栏 ===== */
.admin-aside {
  background: linear-gradient(180deg, #0f172a 0%, #111827 100%);
  display: flex;
  flex-direction: column;
  transition: width 0.28s ease;
  overflow: hidden;
  box-shadow: 8px 0 24px rgba(15, 23, 42, 0.18);
}

.logo {
  height: 72px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 18px;
  background: linear-gradient(135deg, rgba(37,99,235,0.22), rgba(15,23,42,0.95));
  border-bottom: 1px solid rgba(148, 163, 184, 0.15);
  flex-shrink: 0;
  overflow: hidden;
}

.logo-badge {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: linear-gradient(135deg, #60a5fa, #2563eb);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--app-fs-xl);
  flex-shrink: 0;
  box-shadow: 0 8px 20px rgba(37, 99, 235, 0.35);
}

/* 侧栏 logo 区下沿压一条细高光，跟菜单项的分隔感更清晰 */
.admin-aside .logo {
  background:
    linear-gradient(135deg, rgba(37, 99, 235, 0.26), rgba(15, 23, 42, 0.6)),
    linear-gradient(180deg, rgba(255, 255, 255, 0.04), transparent);
  border-bottom: 1px solid rgba(148, 163, 184, 0.14);
}

.logo-text {
  font-size: var(--app-fs-lg);
  font-weight: 700;
  color: #fff;
  white-space: nowrap;
  letter-spacing: 0.02em;
}

/* ===== 菜单（两种布局共用）===== */
.admin-menu {
  flex: 1;
  border-right: none;
}

/* 侧边栏菜单（深色底） */
.admin-menu-side {
  overflow-y: auto;
  overflow-x: hidden;
  padding: 6px 0 10px;
}

/* 收起时菜单项的 left 负值会溢出，这里给菜单自己兜一层，避免出现横向滚动条 */
.admin-menu-side.el-menu--collapse {
  padding: 6px 0 10px;
}

.admin-menu-side:not(.el-menu--collapse) {
  width: 220px;
}

/* 滚动条：细一点、深色系，别用系统默认的灰条 */
.admin-menu-side::-webkit-scrollbar {
  width: 6px;
}

.admin-menu-side::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.22);
  border-radius: 99px;
}

.admin-menu-side::-webkit-scrollbar-thumb:hover {
  background: rgba(148, 163, 184, 0.38);
}

/* 菜单组之间的呼吸感：第一项上方多留一点 */
.admin-menu-side :deep(.el-menu-item:first-child) {
  margin-top: 4px;
}

/* 菜单项：默认态 */
.admin-menu-side :deep(.el-menu-item) {
  position: relative;
  color: #b6c2d4;
  margin: 4px 10px;
  border-radius: 10px;
  border: 1px solid transparent;
  transition: background 0.22s ease, color 0.22s ease, border-color 0.22s ease;
  height: 46px;
  line-height: 46px;
  font-size: var(--app-fs-base);
}

/* 左侧指示条：激活时在侧栏最左缘撑开一条 3px 亮线。
   位置必须是负 left —— 菜单项自己 margin-left 10px，指示条要贴侧栏边缘(x=0)，
   就得落在菜单项盒子之外 10px 处。恰好等于侧栏左缘，所以不会被裁。
   ⚠ 这个 -10px 与上面 .el-menu-item 的 margin-left 是绑定的：以后调 margin
   要同步改这里，否则指示条会溢出、被 .admin-menu-side 的 overflow-x: hidden
   悄悄裁掉（不报错、不影响其它布局，最难发现）。 */
.admin-menu-side :deep(.el-menu-item)::before {
  content: '';
  position: absolute;
  left: -10px;
  top: 50%;
  width: 3px;
  height: 0;
  border-radius: 0 3px 3px 0;
  background: linear-gradient(180deg, #93c5fd, #3b82f6);
  transform: translateY(-50%);
  transition: height 0.24s ease;
}

.admin-menu-side :deep(.el-menu-item:hover) {
  background: rgba(148, 163, 184, 0.1) !important;
  color: #f1f5f9 !important;
  border-color: rgba(148, 163, 184, 0.14);
}

.admin-menu-side :deep(.el-menu-item.is-active) {
  background: linear-gradient(
    135deg,
    rgba(96, 165, 250, 0.24),
    rgba(37, 99, 235, 0.16)
  ) !important;
  color: #fff !important;
  border-color: rgba(96, 165, 250, 0.42);
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.35);
  font-weight: 600;
}

.admin-menu-side :deep(.el-menu-item.is-active)::before {
  height: 24px;
}

/* 图标：给个柔和底衬，激活时点亮 */
.admin-menu-side :deep(.el-menu-item > .el-icon) {
  width: 26px;
  height: 26px;
  margin-right: 10px;
  border-radius: 8px;
  background: rgba(148, 163, 184, 0.1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--app-fs-lg);
  transition: background 0.22s ease, color 0.22s ease;
}

.admin-menu-side :deep(.el-menu-item:hover) > .el-icon {
  background: rgba(148, 163, 184, 0.18);
}

.admin-menu-side :deep(.el-menu-item.is-active) > .el-icon {
  background: linear-gradient(135deg, #60a5fa, #2563eb);
  color: #fff;
}

/* ===== 子菜单（商品管理）===== */

/* 父级标题：平时比子项更亮，展开时高亮 */
.admin-menu-side :deep(.el-sub-menu__title) {
  position: relative;
  color: #b6c2d4;
  margin: 4px 10px;
  border-radius: 10px;
  border: 1px solid transparent;
  height: 46px;
  line-height: 46px;
  font-size: var(--app-fs-base);
  transition: background 0.22s ease, color 0.22s ease, border-color 0.22s ease;
}

.admin-menu-side :deep(.el-sub-menu__title:hover) {
  background: rgba(148, 163, 184, 0.1) !important;
  color: #f1f5f9 !important;
  border-color: rgba(148, 163, 184, 0.14);
}

.admin-menu-side :deep(.el-sub-menu.is-active > .el-sub-menu__title) {
  color: #fff;
  background: rgba(96, 165, 250, 0.14) !important;
  border-color: rgba(96, 165, 250, 0.24);
}

.admin-menu-side :deep(.el-sub-menu__title > .el-icon:first-child) {
  width: 26px;
  height: 26px;
  margin-right: 10px;
  border-radius: 8px;
  background: rgba(148, 163, 184, 0.1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--app-fs-lg);
  transition: background 0.22s ease, color 0.22s ease;
}

.admin-menu-side :deep(.el-sub-menu.is-active > .el-sub-menu__title) > .el-icon:first-child {
  background: linear-gradient(135deg, #60a5fa, #2563eb);
  color: #fff;
}

/* 展开箭头往右靠 */
.admin-menu-side :deep(.el-sub-menu__title > .el-sub-menu__icon-arrow) {
  right: 14px;
  opacity: 0.6;
}

/* 子菜单容器：加一条竖向引导线，做出树状层次 */
.admin-menu-side :deep(.el-sub-menu .el-menu) {
  background: transparent;
}

.admin-menu-side :deep(.el-sub-menu .el-menu)::before {
  content: '';
  position: absolute;
  left: 27px;
  top: 2px;
  bottom: 6px;
  width: 1px;
  background: linear-gradient(
    180deg,
    rgba(96, 165, 250, 0.35),
    rgba(148, 163, 184, 0.12)
  );
}

/* 子项：缩进、字号略小、高度略矮 */
.admin-menu-side :deep(.el-sub-menu .el-menu-item) {
  height: 40px;
  line-height: 40px;
  margin: 2px 10px;
  padding-left: 46px !important;
  min-width: 0;
  font-size: var(--app-fs-sm);
  color: #9aa8bd;
}

.admin-menu-side :deep(.el-sub-menu .el-menu-item:hover) {
  color: #fff !important;
}

.admin-menu-side :deep(.el-sub-menu .el-menu-item.is-active) {
  background: linear-gradient(
    135deg,
    rgba(96, 165, 250, 0.22),
    rgba(37, 99, 235, 0.14)
  ) !important;
  box-shadow: none;
}

/* 子项前面点一个小圆点，激活时点亮 */
.admin-menu-side :deep(.el-sub-menu .el-menu-item)::after {
  content: '';
  position: absolute;
  left: 24px;
  top: 50%;
  width: 6px;
  height: 6px;
  margin-top: -3px;
  border-radius: 50%;
  background: rgba(148, 163, 184, 0.36);
  transition: background 0.22s ease, box-shadow 0.22s ease;
}

.admin-menu-side :deep(.el-sub-menu .el-menu-item:hover)::after {
  background: rgba(148, 163, 184, 0.7);
}

.admin-menu-side :deep(.el-sub-menu .el-menu-item.is-active)::after {
  background: #60a5fa;
  box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.2);
}

/* ===== 三级菜单（系统文档 → 字段说明 → 各内容分组）=====
   层级靠「缩进 + 字号 + 颜色深浅」表达，不靠加粗。
   一级项 46px / 二级项 40px / 三级项 34px，缩进依次 0 / 46 / 64px。 */

/* 二级分组标题（字段说明 / 系统日志）：不跳转、只负责展开，当小标题处理 */
.admin-menu-side :deep(.el-sub-menu.menu-lv-2 > .el-sub-menu__title) {
  height: 38px;
  line-height: 38px;
  margin: 2px 10px;
  padding-left: 46px !important;
  font-size: var(--app-fs-sm);
  color: #aab6c8;
}

/* 三级项：再往里缩一档，字号压到最小档 */
.admin-menu-side :deep(.menu-lv-3.el-menu-item) {
  height: 34px;
  line-height: 34px;
  padding-left: 64px !important;
  font-size: var(--app-fs-xs);
  color: #8b98ac;
}

/* 圆点跟着右移，别压在二级的竖线上（二级圆点在 left: 24px） */
.admin-menu-side :deep(.menu-lv-3.el-menu-item)::after {
  left: 42px;
  width: 5px;
  height: 5px;
  margin-top: -2.5px;
}

/* 三级容器不再画第二根竖线 —— 二级那根已经够表达层次了 */
.admin-menu-side :deep(.el-sub-menu.menu-lv-2 > .el-menu)::before {
  display: none;
}


/* 折叠态：只留图标，居中且去掉多余留白。
   ⚠ EP 折叠时会给菜单项内部再包一层 .el-menu-tooltip__trigger（用于悬停提示），
   那一层自带 padding: 0 var(--el-menu-base-level-padding)（=20px）且 display:inline-flex，
   所以「只清 .el-menu-item 的 padding」是不够的 —— 图标仍会偏右 7px。
   两层都要清，图标盒也要交回默认 1em（原来给的是 26px 定宽）。 */
.admin-menu-side.el-menu--collapse :deep(.el-menu-item),
.admin-menu-side.el-menu--collapse :deep(.el-sub-menu__title),
.admin-menu-side.el-menu--collapse :deep(.el-menu-item .el-menu-tooltip__trigger),
.admin-menu-side.el-menu--collapse :deep(.el-sub-menu__title .el-menu-tooltip__trigger) {
  margin: 4px 6px;
  padding: 0 !important;
  justify-content: center;
}

.admin-menu-side.el-menu--collapse :deep(.el-menu-item .el-menu-tooltip__trigger),
.admin-menu-side.el-menu--collapse :deep(.el-sub-menu__title .el-menu-tooltip__trigger) {
  margin: 0;
}

.admin-menu-side.el-menu--collapse :deep(.el-menu-item > .el-icon),
.admin-menu-side.el-menu--collapse :deep(.el-sub-menu__title > .el-icon:first-child) {
  margin-right: 0;
  width: 26px;
  height: 26px;
}

/* 折叠态下指示条与圆点都不需要（图标本身就居中，再加个条会歪）*/
.admin-menu-side.el-menu--collapse :deep(.el-menu-item)::before,
.admin-menu-side.el-menu--collapse :deep(.el-menu-item)::after,
.admin-menu-side.el-menu--collapse :deep(.el-sub-menu .el-menu)::before {
  display: none;
}

/* 顶部横排菜单 */
.admin-menu-top {
  min-width: 0;
  height: 48px;
  border-bottom: none;
  --el-menu-horizontal-height: 48px;
  --el-menu-hover-bg-color: transparent;
}

.admin-menu-top :deep(.el-menu-item) {
  height: 40px;
  line-height: 40px;
  margin: 0 4px;
  padding: 0 14px;
  border-radius: 10px;
  border-bottom: none !important;
  color: #4b5563;
  font-weight: 500;
  transition: all 0.22s ease;
}

.admin-menu-top :deep(.el-menu-item > .el-icon) {
  margin-right: 6px;
}

.admin-menu-top :deep(.el-menu-item:hover) {
  background: var(--app-primary-soft) !important;
  color: var(--app-primary) !important;
}

.admin-menu-top :deep(.el-menu-item.is-active) {
  background: linear-gradient(135deg, #60a5fa, #2563eb) !important;
  color: #fff !important;
  box-shadow: 0 8px 18px rgba(37, 99, 235, 0.24);
}

/* ===== 底部折叠按钮 ===== */
.collapse-btn {
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #9aa8bd;
  cursor: pointer;
  border-top: 1px solid rgba(148, 163, 184, 0.14);
  margin: 8px 10px 12px;
  border-radius: 10px;
  background: rgba(148, 163, 184, 0.06);
  transition: background 0.2s, color 0.2s;
  flex-shrink: 0;
}

.collapse-btn:hover {
  background: rgba(96, 165, 250, 0.16);
  color: #fff;
}

.collapse-text {
  font-size: var(--app-fs-sm);
  white-space: nowrap;
}

/* ===== 移动端抽屉 ===== */
.drawer-sidebar {
  height: 100%;
  display: flex;
  flex-direction: column;
  background-color: #001529;
}

:deep(.admin-drawer .el-drawer__body) {
  padding: 0;
  background-color: #001529;
}

/* ===== 右侧容器 ===== */
.main-container {
  height: 100vh;
  overflow: hidden;
}

/* ===== 顶部导航栏 ===== */
.admin-header {
  height: 72px;
  background: rgba(255, 255, 255, 0.8);
  backdrop-filter: blur(10px);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.05);
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  z-index: 10;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 16px;
  flex: 1;
  min-width: 0;
}

/* 面包屑默认会被挤着换行 —— 用户管理页拆成三个二级列表后是三级
   （首页 / 用户管理 / 普通用户），窄屏下「普通用户」会被拆成竖排。
   这里统一不换行、溢出裁掉，窄屏再降级成「只留当前页」（见文件末尾的媒体查询） */
.header-left :deep(.el-breadcrumb) {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}

.header-left :deep(.el-breadcrumb__item) {
  white-space: nowrap;
}

.collapse-trigger {
  display: flex;
  align-items: center;
  cursor: pointer;
  padding: 6px;
  border-radius: 6px;
  color: #5a5e66;
  transition: all 0.2s;
}

.collapse-trigger:hover {
  background: #f0f2f5;
  color: #409eff;
}

.header-right {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

/* 顶部菜单布局里的 logo（浅底，文字走主题色）*/
.top-logo {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-right: 12px;
  flex-shrink: 0;
}

.top-logo .logo-badge {
  width: 34px;
  height: 34px;
  border-radius: 10px;
}

.top-logo .logo-text {
  color: var(--app-text);
}

/* 界面设置入口（齿轮）*/
.setting-trigger {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin-right: 12px;
  border-radius: 12px;
  color: #5a5e66;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease, transform 0.18s ease;
}

/* 齿轮 hover 时转一点，鼠标挪开自己转回来 */
.setting-trigger .el-icon {
  transition: transform 0.4s cubic-bezier(0.34, 1.4, 0.64, 1);
}

.setting-trigger:hover {
  background: var(--app-primary-soft);
  color: var(--app-primary);
}

.setting-trigger:hover .el-icon {
  transform: rotate(60deg);
}

.setting-trigger:active {
  transform: scale(0.94);
}

.user-info {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 8px 12px;
  border-radius: 12px;
  transition: background 0.2s, box-shadow 0.2s;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.user-info:hover {
  background: #eef5ff;
  box-shadow: 0 8px 18px rgba(37, 99, 235, 0.08);
}

.user-name {
  font-size: var(--app-fs-base);
  color: #1f2937;
  font-weight: 600;
}

.arrow-icon {
  color: #909399;
  font-size: var(--app-fs-xs);
}

/* ===== 主内容区 ===== */
.admin-main {
  background: linear-gradient(180deg, #f8fafc 0%, #eef4ff 100%);
  padding: 20px;
  overflow-y: auto;
}

/* ===== 路由过渡动画 ===== */
.fade-transform-enter-active,
.fade-transform-leave-active {
  transition: all 0.3s ease;
}

.fade-transform-enter-from {
  opacity: 0;
  transform: translateX(-16px);
}

.fade-transform-leave-to {
  opacity: 0;
  transform: translateX(16px);
}

/* ===== 窄屏 ===== */
@media (max-width: 768px) {
  /* 面包屑只留当前页。
     用户管理拆成三个二级列表后，面包屑是三级（首页 / 用户管理 / 普通用户），
     手机上会和右侧的齿轮 + 用户信息抢宽度，被压成竖排。
     前面的层级在抽屉菜单里本来就看得到，这里不必重复。
     ⚠ 分隔符 `/` 是渲染在「非末项」内部的，所以隐藏前几项会连它一起隐藏，
       不会留下一串孤零零的斜杠。 */
  .header-left :deep(.el-breadcrumb__item:not(:last-child)) {
    display: none;
  }
}
</style>
