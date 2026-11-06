<script lang="js" setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import MenuTree from '@/components/MenuTree.vue'
import TagsView from '@/components/TagsView.vue'
import { DOC_GROUPS } from '@/config/fieldDocs'
import { LOG_GROUPS } from '@/config/logDocs'
import { normalizeUserRole, userRoleLabel } from '@/config/userRoles'
import { menuIcons } from '@/config/menuIcons'
import { loadCategoryDict } from '@/config/categories'
import { getMenuTree } from '@/api/menu'
import {
  Fold,
  Expand,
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

// 首页运营拆成三个二级菜单（?tab=），值必须与 views/home-settings/index.vue 保持一致
const HOME_SETTING_TABS = { hot: '热销榜', new: '新品发售', carousel: '轮播图' }
// 非法 / 缺失的 tab 一律归「热销榜」——它是第一版块
const normalizeHomeSettingTab = (tab) => (HOME_SETTING_TABS[tab] ? tab : 'hot')

// 侧边栏折叠状态
const isCollapse = ref(false)
// 移动端抽屉显隐
const drawerVisible = ref(false)
// 是否为移动端（< 768px）
const isMobile = ref(false)

// 标签栏「刷新当前页」用：改这个值给 <component> 换 key，强制重挂载当前页面
const viewKey = ref(0)
const refreshView = () => {
  viewKey.value += 1
}

// ⚠ 叶子项 index = 路径（含 ?role=/?tab=/?group= 等 query），el-menu 高亮靠它精确匹配；
//   「只负责展开、不跳转」的分组父级用 `group-xxx` 伪路径，避免与子项双重高亮。
const MENU_ICON = menuIcons.map

// ===== DB 驱动的侧边栏菜单 =====
// ⚠ 侧边栏**严格以当前账号的服务端可见树为准**，没有「取不到就回退到完整菜单」的兜底：
// 客服账号 role 也是 'admin'，前端无法区分全量/受限账号，一旦回退就会把超管整叠菜单泄出来（串台）。
// 改用「按账号缓存」：菜单按 userId 存 sessionStorage，同浏览器换账号，各账号只读自己的缓存，互不污染。
const menuItems = ref([])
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

// 按账号缓存可见菜单（sessionStorage 按标签页隔离、按 userId 分键）。
// 首次请求用缓存垫首屏、后端瞬时故障时也不至于空白；换账号 key 不同，天然不串台。
const menuCacheKey = () => `admin.menu.${getUserId()}`
const readMenuCache = () => {
  try {
    const raw = sessionStorage.getItem(menuCacheKey())
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
const writeMenuCache = (data) => {
  try {
    sessionStorage.setItem(menuCacheKey(), JSON.stringify(data))
  } catch {
    /* 隐私/禁用站点数据：跳过缓存，不影响本次渲染 */
  }
}
const clearMenuCache = () => {
  try {
    sessionStorage.removeItem(menuCacheKey())
  } catch {
    /* 忽略 */
  }
}

const applyEmptyMenu = () => {
  menuItems.value = []
  dbLabelMap.value = {}
  dbParentMap.value = {}
}

const renderMenu = (tree) => {
  menuItems.value = tree.map(mapMenuNode)
  const { labelMap, parentMap } = collectLookups(tree)
  dbLabelMap.value = labelMap
  dbParentMap.value = parentMap
}

const loadMenu = async () => {
  // 有本账号缓存先垫上：刷新 / 重登后首帧就显示当前账号自己的菜单，不闪现上一账号的
  const cached = readMenuCache()
  if (Array.isArray(cached) && cached.length) renderMenu(cached)

  try {
    const data = await getMenuTree()
    if (!Array.isArray(data) || !data.length) {
      // 后端明确说这个账号没有可见菜单（受限账号）→ 以空为准，绝不回退到完整菜单
      clearMenuCache()
      applyEmptyMenu()
      return
    }
    writeMenuCache(data)
    renderMenu(data)
  } catch {
    // 取不到：保留已垫上的本账号缓存；确实没有就留空，不回退完整菜单造成串台
    if (!(Array.isArray(cached) && cached.length)) {
      applyEmptyMenu()
    }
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
  '/admin/merchant-applications': '审核管理',
  '/admin/unban-applications': '审核管理',
  '/admin/real-name-verifications': '审核管理',
  '/admin/home-settings': '运营管理',
  '/admin/flash-sale': '运营管理',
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
  // 首页运营拆成「热销榜 / 新品发售 / 轮播图」，面包屑跟着细分
  if (route.path === '/admin/home-settings') {
    return HOME_SETTING_TABS[normalizeHomeSettingTab(route.query.tab)]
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
  // 首页运营：?tab= 缺省归「热销榜」，与页面自己的兜底口径一致
  if (route.path === '/admin/home-settings') {
    return `/admin/home-settings?tab=${normalizeHomeSettingTab(route.query.tab)}`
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
    // 换人登录后顶栏会短暂显示上一个人的名字。登出前还必须清掉本账号的内存菜单与
    // 菜单缓存，否则下一个账号登录时首帧仍会显示这个人拉到的侧边栏（串台）。
    clearMenuCache()
    applyEmptyMenu()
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
  // 商品分类字典也走接口（失败保留 config 里的兜底常量），
  // 这样「分类管理」里新增/改名后，商品与优惠券的分类下拉立刻跟上
  loadCategoryDict()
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
      :width="isCollapse ? '72px' : '250px'"
    >
      <!-- Logo 区域 -->
      <div class="logo">
        <div class="logo-badge">商</div>
        <div v-show="!isCollapse" class="logo-copy">
          <span class="logo-text">商城后台管理系统</span>
          <span class="logo-sub">平台管理端</span>
        </div>
      </div>

      <!-- 导航菜单 -->
      <el-menu
        :key="menuKey"
        :default-active="activeMenu"
        :default-openeds="defaultOpeneds"
        unique-opened
        :collapse="isCollapse"
        router
        background-color="transparent"
        text-color="#45506b"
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
      :size="250"
      class="admin-drawer"
    >
      <div class="drawer-sidebar">
        <div class="logo">
          <div class="logo-badge">商</div>
          <div class="logo-copy">
            <span class="logo-text">商城后台管理系统</span>
            <span class="logo-sub">平台管理端</span>
          </div>
        </div>
        <el-menu
          :key="menuKey"
          :default-active="activeMenu"
          :default-openeds="defaultOpeneds"
          unique-opened
          router
          background-color="transparent"
          text-color="#45506b"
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
              <div class="logo-badge">商</div>
              <span class="logo-text">优品商城</span>
            </div>
            <el-menu
              :key="menuKey"
              :default-active="activeMenu"
              :default-openeds="defaultOpeneds"
              unique-opened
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
              <el-avatar :size="38" :src="userInfo.avatar" />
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

      <!-- 标签导航栏：标题复用面包屑那套口径，避免两处对不上。
           文档页再下钻一级（字段说明 / 系统日志的分组名），否则几个分组会挤成同一个「字段说明」标签 -->
      <TagsView
        :current-title="docGroupTitle || currentPageLabel || route.meta?.title || '未命名页面'"
        @refresh="refreshView"
      />

      <!-- 主内容区 -->
      <el-main class="admin-main">
        <router-view v-slot="{ Component }">
          <transition name="fade-transform" mode="out-in">
            <!-- key 用 route.path（不含 query）：页面内的详情 / 编辑是同一路由下的一层页面，
                 靠 ?panel= 切换，query 变化不能重挂载，否则返回列表时筛选和滚动位置全丢 -->
            <component :is="Component" :key="route.path + '#' + viewKey" />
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

/* ===== 侧边栏（纯白底，与工作台 UI 一致）===== */
.admin-aside {
  background: var(--app-aside-bg);
  display: flex;
  flex-direction: column;
  transition: width 0.28s ease;
  overflow: hidden;
  border-right: 1px solid var(--app-border);
  position: relative;
}

.logo {
  /* 与顶栏同高（64px）：侧栏纯白后两块底色连成一片，
     高度不一致会让两条分割线错位，看着像没对齐 */
  height: 64px;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 0 18px;
  /* 与顶栏底线同色，两段横线接得上 */
  border-bottom: 1px solid var(--app-border);
  flex-shrink: 0;
  overflow: hidden;
  position: relative;
  z-index: 1;
}

.logo-badge {
  width: 38px;
  height: 38px;
  border-radius: 11px 11px 11px 4px;
  background: linear-gradient(135deg, #5b95f8, #2563eb);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 600;
  flex-shrink: 0;
  box-shadow: 0 4px 10px rgba(37, 99, 235, 0.24);
}

.logo-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.logo-text {
  font-size: var(--app-fs-lg);
  font-weight: 700;
  color: #1f2634;
  white-space: nowrap;
  letter-spacing: 0.02em;
  line-height: 1.2;
}

.logo-sub {
  font-size: var(--app-fs-xs);
  color: #8b93a1;
  white-space: nowrap;
  letter-spacing: 0.04em;
  line-height: 1.2;
}

/* ===== 菜单（两种布局共用）===== */
.admin-menu {
  flex: 1;
  border-right: none;
}

/* 侧边栏菜单（浅色底） */
.admin-menu-side {
  overflow-y: auto;
  overflow-x: hidden;
  padding: 8px 0 10px;
  position: relative;
  z-index: 1;
}

/* 收起时菜单项的外边距会溢出，这里给菜单自己兜一层，避免出现横向滚动条 */
.admin-menu-side.el-menu--collapse {
  padding: 8px 0 10px;
  /* EP 折叠宽度默认 64px，aside 加宽到 72 后要同步，否则右侧留一条缝 */
  width: 72px;
}

.admin-menu-side:not(.el-menu--collapse) {
  width: 250px;
}

/* 滚动条：细一点，浅灰系 */
.admin-menu-side::-webkit-scrollbar {
  width: 6px;
}

.admin-menu-side::-webkit-scrollbar-thumb {
  background: rgba(120, 134, 160, 0.24);
  border-radius: 99px;
}

.admin-menu-side::-webkit-scrollbar-thumb:hover {
  background: rgba(120, 134, 160, 0.4);
}

/* 菜单组之间的呼吸感：第一项上方多留一点 */
.admin-menu-side :deep(.el-menu-item:first-child) {
  margin-top: 2px;
}

/* 菜单项：默认态 */
.admin-menu-side :deep(.el-menu-item) {
  position: relative;
  color: #4e5969;
  margin: 3px 10px;
  border-radius: 10px;
  transition: background 0.2s ease, color 0.2s ease;
  height: 48px;
  line-height: 48px;
  font-size: var(--app-fs-base);
}

.admin-menu-side :deep(.el-menu-item:hover) {
  background: #f4f6fa !important;
  color: var(--app-text) !important;
}

/* 一级菜单选中态：按需求「被选中不改变颜色」—— 与默认态完全一致，
   不换底色、不改字色、不加粗、不加投影。当前所在页面由面包屑表达。
   注意：这里必须给 hover 单独补一条，否则上面的 is-active 会盖掉 :hover
   （两者同为 3 个类，is-active 排在后面），选中项悬停时就完全没反馈了。 */
.admin-menu-side :deep(.el-menu-item.is-active) {
  background: transparent !important;
  color: #4e5969 !important;
  font-weight: 400;
  box-shadow: none;
}

.admin-menu-side :deep(.el-menu-item.is-active:hover) {
  background: #f4f6fa !important;
  color: var(--app-text) !important;
}

/* 图标：线性图标，颜色跟随文字 */
.admin-menu-side :deep(.el-menu-item > .el-icon) {
  width: 19px;
  margin-right: 12px;
  font-size: 19px;
  color: inherit;
  transition: color 0.2s ease;
}

/* ===== 子菜单 ===== */

/* 父级标题：与一级菜单项同一套样式 */
.admin-menu-side :deep(.el-sub-menu__title) {
  position: relative;
  color: #4e5969;
  margin: 3px 10px;
  border-radius: 10px;
  height: 48px;
  line-height: 48px;
  font-size: var(--app-fs-base);
  transition: background 0.2s ease, color 0.2s ease;
}

.admin-menu-side :deep(.el-sub-menu__title:hover) {
  background: #f4f6fa !important;
  color: var(--app-text) !important;
}

/* 含子项的父级标题（一级菜单）：同样不在选中时变色，
   层级归属交给子项的高亮去表达。hover 单独补一条，理由同上。 */
.admin-menu-side :deep(.el-sub-menu.is-active > .el-sub-menu__title) {
  color: #4e5969;
  background: transparent !important;
  font-weight: 400;
}

.admin-menu-side :deep(.el-sub-menu.is-active > .el-sub-menu__title:hover) {
  background: #f4f6fa !important;
  color: var(--app-text) !important;
}

.admin-menu-side :deep(.el-sub-menu__title > .el-icon:first-child) {
  width: 19px;
  margin-right: 12px;
  font-size: 19px;
  color: inherit;
}

/* 展开箭头往右靠 */
.admin-menu-side :deep(.el-sub-menu__title > .el-sub-menu__icon-arrow) {
  right: 16px;
  opacity: 0.5;
}

/* 子菜单容器 */
.admin-menu-side :deep(.el-sub-menu .el-menu) {
  background: transparent;
}

/* 子项：缩进、字号略小、高度略矮 */
.admin-menu-side :deep(.el-sub-menu .el-menu-item) {
  height: 40px;
  line-height: 40px;
  margin: 2px 10px;
  padding-left: 48px !important;
  min-width: 0;
  border-radius: 8px;
  font-size: var(--app-fs-sm);
  color: var(--app-text-muted);
}

.admin-menu-side :deep(.el-sub-menu .el-menu-item:hover) {
  color: var(--app-text) !important;
}

/* 子项选中：淡蓝底 + 主色字（一级菜单不变色，靠这里表达当前层级） */
.admin-menu-side :deep(.el-sub-menu .el-menu-item.is-active) {
  background: var(--app-primary-soft) !important;
  color: var(--app-primary) !important;
  font-weight: 500;
  box-shadow: none;
}

/* 子项前面点一个小圆点，激活时点亮 */
.admin-menu-side :deep(.el-sub-menu .el-menu-item)::after {
  content: '';
  position: absolute;
  left: 25px;
  top: 50%;
  width: 5px;
  height: 5px;
  margin-top: -2.5px;
  border-radius: 50%;
  background: #c3c8d2;
  transition: background 0.2s ease, box-shadow 0.2s ease;
}

.admin-menu-side :deep(.el-sub-menu .el-menu-item:hover)::after {
  background: #9aa8c0;
}

.admin-menu-side :deep(.el-sub-menu .el-menu-item.is-active)::after {
  background: var(--app-primary);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
}

/* ===== 三级菜单（系统文档 → 字段说明 → 各内容分组）=====
   层级靠「缩进 + 字号 + 颜色深浅」表达，不靠加粗。
   一级项 40px / 二级项 34px / 三级项 30px，缩进依次 0 / 38 / 54px。 */

/* 二级分组标题（字段说明 / 系统日志）：不跳转、只负责展开，当小标题处理 */
.admin-menu-side :deep(.el-sub-menu.menu-lv-2 > .el-sub-menu__title) {
  height: 38px;
  line-height: 38px;
  margin: 2px 10px;
  padding-left: 48px !important;
  font-size: var(--app-fs-sm);
  color: var(--app-text-muted);
}

/* 三级项：再往里缩一档，字号压到最小档 */
.admin-menu-side :deep(.menu-lv-3.el-menu-item) {
  height: 34px;
  line-height: 34px;
  padding-left: 64px !important;
  font-size: var(--app-fs-xs);
  color: var(--app-text-muted);
}

/* 圆点跟着右移，别和二级的圆点重叠（二级圆点在 left: 20px） */
.admin-menu-side :deep(.menu-lv-3.el-menu-item)::after {
  left: 46px;
  width: 5px;
  height: 5px;
  margin-top: -2.5px;
}

/* 折叠态：只留图标，居中且去掉多余留白。
   ⚠ EP 折叠时会给菜单项内部再包一层 .el-menu-tooltip__trigger（用于悬停提示），
   那一层自带 padding: 0 var(--el-menu-base-level-padding)（=20px）且 display:inline-flex，
   所以「只清 .el-menu-item 的 padding」是不够的 —— 图标仍会偏右 7px。
   两层都要清，图标盒也要交回默认 1em。 */
.admin-menu-side.el-menu--collapse :deep(.el-menu-item),
.admin-menu-side.el-menu--collapse :deep(.el-sub-menu__title),
.admin-menu-side.el-menu--collapse :deep(.el-menu-item .el-menu-tooltip__trigger),
.admin-menu-side.el-menu--collapse :deep(.el-sub-menu__title .el-menu-tooltip__trigger) {
  margin: 4px 8px;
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
  width: 19px;
  font-size: 19px;
}

/* 折叠态下圆点不需要（图标本身就居中，再加个点会歪）*/
.admin-menu-side.el-menu--collapse :deep(.el-menu-item)::after,
.admin-menu-side.el-menu--collapse :deep(.el-sub-menu .el-menu)::before {
  display: none;
}

/* 顶部横排菜单 */
.admin-menu-top {
  min-width: 0;
  height: 64px;
  border-bottom: none;
  /* el-menu 水平模式默认让 item 顶对齐，这里显式居中，
     否则 42px 的菜单项会贴在 64px 高的顶栏上沿 */
  display: flex;
  align-items: center;
  --el-menu-horizontal-height: 64px;
  --el-menu-hover-bg-color: transparent;
}

.admin-menu-top :deep(.el-menu-item) {
  height: 42px;
  line-height: 42px;
  margin: 0 4px;
  padding: 0 14px;
  border-radius: 9px;
  border-bottom: none !important;
  color: var(--app-text-regular);
  font-size: var(--app-fs-base);
  font-weight: 500;
  transition: background 0.2s ease, color 0.2s ease;
}

.admin-menu-top :deep(.el-menu-item > .el-icon) {
  margin-right: 8px;
  font-size: 18px;
}

.admin-menu-top :deep(.el-menu-item:hover) {
  background: #f4f6fa !important;
  color: var(--app-text) !important;
}

/* 顶部布局的一级菜单同样不变色，保持两套布局手感一致 */
.admin-menu-top :deep(.el-menu-item.is-active) {
  background: transparent !important;
  color: var(--app-text-regular) !important;
  box-shadow: none;
}

.admin-menu-top :deep(.el-menu-item.is-active:hover) {
  background: #f4f6fa !important;
  color: var(--app-text) !important;
}

/* ===== 底部折叠按钮 ===== */
.collapse-btn {
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--app-text-muted);
  cursor: pointer;
  margin: 8px 10px 12px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  transition: background 0.2s, color 0.2s, border-color 0.2s;
  flex-shrink: 0;
  position: relative;
  z-index: 1;
}

.collapse-btn:hover {
  background: #f4f6fa;
  border-color: var(--app-border);
  color: var(--app-text);
}

.collapse-btn .el-icon {
  font-size: 18px;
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
  background-color: var(--app-aside-bg);
}

:deep(.admin-drawer .el-drawer__body) {
  padding: 0;
  background-color: var(--app-aside-bg);
}

/* ===== 右侧容器 ===== */
.main-container {
  height: 100vh;
  overflow: hidden;
}

/* ===== 顶部导航栏 ===== */
.admin-header {
  height: 64px;
  background: #fff;
  border-bottom: 1px solid var(--app-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;
  z-index: 10;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
}

/* 面包屑：弱化灰字，当前页加深 */
.header-left :deep(.el-breadcrumb) {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  font-size: var(--app-fs-base);
}

.header-left :deep(.el-breadcrumb__inner) {
  color: var(--app-text-muted);
  font-weight: 400;
}

.header-left :deep(.el-breadcrumb__item:last-child .el-breadcrumb__inner) {
  color: var(--app-text);
  font-weight: 500;
}

.header-left :deep(.el-breadcrumb__separator) {
  color: #c9cdd4;
  margin: 0 6px;
}

.header-left :deep(.el-breadcrumb__item) {
  white-space: nowrap;
}

.collapse-trigger {
  display: flex;
  align-items: center;
  cursor: pointer;
  padding: 7px;
  border-radius: 8px;
  font-size: 18px;
  color: var(--app-text-regular);
  transition: background 0.2s, color 0.2s;
}

.collapse-trigger:hover {
  background: #f4f6fa;
  color: var(--app-text);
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
  width: 32px;
  height: 32px;
  border-radius: 9px;
  font-size: 16px;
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
  margin-right: 10px;
  border-radius: 9px;
  font-size: 18px;
  color: var(--app-text-regular);
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease, transform 0.18s ease;
}

/* 齿轮 hover 时转一点，鼠标挪开自己转回来 */
.setting-trigger .el-icon {
  transition: transform 0.4s cubic-bezier(0.34, 1.4, 0.64, 1);
}

.setting-trigger:hover {
  background: #f4f6fa;
  color: var(--app-text);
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
  gap: 9px;
  cursor: pointer;
  padding: 4px 10px 4px 4px;
  border-radius: 999px;
  transition: background 0.2s;
  background: transparent;
  border: 1px solid transparent;
}

.user-info:hover {
  background: #f4f6fa;
}

.user-name {
  font-size: var(--app-fs-base);
  color: var(--app-text);
  font-weight: 500;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.arrow-icon {
  color: var(--app-text-muted);
  font-size: var(--app-fs-sm);
}

/* ===== 主内容区 ===== */
.admin-main {
  background: var(--app-bg);
  padding: 18px 20px 24px;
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
