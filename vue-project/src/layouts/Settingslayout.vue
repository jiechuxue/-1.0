<script setup>
import { computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Location, Lock, SwitchButton, User, Calendar, InfoFilled, Setting, Document, ShoppingCart, Postcard, ChatLineSquare } from '@element-plus/icons-vue'
import { useUserStore } from '@/stores/user'
import { clearAuth, isLoggedIn, loginTarget } from '@/utils/auth'

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()

/** 身份卡上的所在地（省 + 市 + 区县）；三者都空时不显示这个标签。
    区县是「基本资料」页 2026-10-20 补上的第三级，
    老数据（district 为 NULL）自动只显示省市，不需要额外判空。 */
const locationText = computed(() => {
  const { province, city, district } = userStore.profile || {}
  return [province, city, district].filter(Boolean).join(' ')
})

/** 已保存的生日；未设置过生日时不显示标签。按「月-日」展示，不带年份 */
const profileBirthday = computed(() => {
  const b = userStore.profile?.birthday
  if (!b) return ''
  const m = String(b).match(/^\d{4}-(\d{2})-(\d{2})/)
  return m ? `${m[1]}-${m[2]}` : String(b)
})

/**
 * 菜单项集中定义，避免散落在模板里重复写路径；
 * 也顺手修掉了原实现「按 route.name 判断高亮」的做法 —— name 一旦改名就静默失去高亮。
 */
const MENUS = [
  { path: '/set/settings', label: '基本资料', desc: '昵称、头像、简介', icon: User },
  { path: '/set/safe', label: '安全设置', desc: '手机号、邮箱、密码', icon: Lock },
  { path: '/set/address', label: '收货地址', desc: '默认地址优先下单', icon: Location },
  // 实名认证与意见反馈是 2026-10-20 补上的两项：
  // 入口挂在设置页（后端注释写明「与商家入驻申请不共用」）
  { path: '/set/realname', label: '实名认证', desc: '身份核验与进度', icon: Postcard },
  { path: '/set/feedback', label: '意见反馈', desc: '提交建议与查看回复', icon: ChatLineSquare },
  { path: '/set/general', label: '通用设置', desc: '页面大小、显示偏好', icon: Setting },
  { path: '/set/system', label: '系统信息', desc: '版本、协议、关于', icon: InfoFilled },
]

/**
 * 高亮判断用 path 前缀而不是 route.name：
 * name 大小写在本项目里并不统一（phone / Clothing），按 name 匹配很脆。
 */
const isActive = (path) => route.path === path

const go = (path) => {
  if (route.path !== path) router.push(path)
}

/** 顶部导航里的品牌 / 「返回首页」，一键回主页（与首页头部同一个目标路由） */
const goHome = () => {
  router.push('/Main/home')
}

/* ========== 顶部导航入口 ==========
   复用首页「我的订单 / 购物车」的做法（goWithAuth）。设置页本身需要登录，
   这里用 isLoggedIn 兜底：万一 token 失效，也走回跳登录而不是裸跳到受保护页。 */
const goWithAuth = (path) => {
  if (isLoggedIn()) {
    router.push(path)
  } else {
    router.push(loginTarget(path))
  }
}

onMounted(() => {
  if (userStore.isLogin) userStore.fetchProfile()
})

// 登录态变化（例如退出后重新登录）时同步一次
watch(
  () => route.fullPath,
  () => {
    if (userStore.isLogin && !userStore.profile) userStore.fetchProfile()
  },
)

/* ========== 退出登录 ========== */
const handlLogout = () => {
  ElMessageBox.confirm('退出后需要重新登录才能查看订单和收货地址，确定退出吗？', '退出登录', {
    confirmButtonText: '退出登录',
    cancelButtonText: '再看看',
    type: 'warning',
  })
    .then(() => {
      clearAuth()
      // 用户资料是内存缓存，退出时必须清掉，否则换账号登录会短暂看到上一个人的昵称头像
      userStore.clear()
      ElMessage.success('已退出登录')
      router.push('/login')
    })
    .catch(() => {
      // 用户点了取消或关闭弹窗，这里必须 catch，否则会抛未处理的 rejection
    })
}
</script>

<template>
  <div class="settings">
    <!-- 顶部导航：与首页同款，但去掉搜索栏、公告条和「我的订单 / 购物车 / 账号」设置栏，
         右侧放一个「返回首页」文字按钮，一键回主页 -->
    <header class="site-header">
      <div class="header-inner">
        <button type="button" class="brand" @click="goHome">
          <span class="brand-mark">优</span>
          <span class="brand-text">优品商城</span>
        </button>

        <!-- 首页：绝对定位在头部正中，纯文字，点击回主页 -->
        <button type="button" class="home-link" @click="goHome">首页</button>

        <nav class="header-actions">
          <button type="button" class="action-item" @click="goWithAuth('/order')">
            <el-icon :size="20"><Document /></el-icon>
            <span class="action-label">我的订单</span>
          </button>

          <button type="button" class="action-item" @click="goWithAuth('/car')">
            <el-icon :size="20"><ShoppingCart /></el-icon>
            <span class="action-label">购物车</span>
          </button>
        </nav>
      </div>
    </header>

    <div class="settings-shell">
      <header class="page-head">
        <h1>账号设置</h1>
        <p>管理你的账号资料、安全设置与收货地址</p>
      </header>

      <div class="settings-body">
        <!-- 左侧：身份卡 + 菜单 -->
        <aside class="side">
          <div class="id-card">
            <el-avatar :size="56" :src="userStore.avatar || undefined" class="id-avatar">
              {{ userStore.initial }}
            </el-avatar>
            <div class="id-text">
              <strong class="id-name">{{ userStore.displayName }}</strong>
              <span class="id-sub">@{{ userStore.profile?.username || '—' }}</span>
            </div>
            <div class="id-tags">
              <span v-if="locationText" class="id-tag is-location">{{ locationText }}</span>
              <span v-if="userStore.profile?.role !== 'user'" class="id-tag">{{ userStore.roleLabel }}</span>
              <span v-if="profileBirthday" class="id-tag is-birthday">
                <el-icon :size="12"><Calendar /></el-icon>
                生日 {{ profileBirthday }}
              </span>
            </div>
          </div>

          <nav class="menu">
            <button
              v-for="item in MENUS"
              :key="item.path"
              type="button"
              class="menu-item"
              :class="{ active: isActive(item.path) }"
              :aria-current="isActive(item.path) ? 'page' : undefined"
              @click="go(item.path)"
            >
              <el-icon class="menu-icon" :size="17"><component :is="item.icon" /></el-icon>
              <span class="menu-labels">
                <span class="menu-label">{{ item.label }}</span>
                <span class="menu-desc">{{ item.desc }}</span>
              </span>
            </button>
          </nav>

          <div class="side-foot">
            <el-button class="logout-btn" :icon="SwitchButton" @click="handlLogout">
              退出登录
            </el-button>
          </div>
        </aside>

        <!-- 右侧：子页面 -->
        <section class="content">
          <router-view />
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings {
  min-height: calc(100vh - 72px);
  padding: 0 0 56px;
  background: var(--bg-page);
}

/* ===== 顶部导航（吸顶，与首页同款外观） ===== */
.site-header {
  position: sticky;
  top: 0;
  z-index: 30;
  background: var(--bg-card);
  box-shadow: var(--shadow-header);
}

.header-inner {
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  height: 76px;
  padding: 0 var(--page-pad);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  /* 「返回首页」绝对居中的定位上下文 */
  position: relative;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.brand-mark {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: linear-gradient(135deg, var(--brand), #4d94ff);
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.brand-text {
  font-size: 21px;
  font-weight: 700;
  color: var(--brand);
  letter-spacing: 0.5px;
  white-space: nowrap;
}

/* 「首页」：水平绝对居中的纯文字链接，无按钮样式，点击回主页 */
.home-link {
  position: absolute;
  left: 50%;
  top: 50%;
  /* 必须同时吃掉 x 和 y 的 50%，否则不会真正居中 */
  transform: translate(-50%, -50%);
  padding: 8px 10px;
  color: var(--text-2);
  font-size: 15px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  border-radius: 8px;
  transition: color 0.2s ease, background-color 0.2s ease;
}

.home-link:hover {
  color: var(--brand);
  background: var(--brand-soft);
}

.home-link:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 4px;
}

/* 「返回首页」与「我的订单 / 购物车」合成右侧一组 */
.header-actions {
  display: flex;
  align-items: center;
  gap: 22px;
  flex-shrink: 0;
}

.action-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  color: var(--text-2);
  transition: color 0.2s ease, transform 0.15s ease;
}

.action-label {
  font-size: 12px;
  white-space: nowrap;
}

.action-item:hover {
  color: var(--brand);
  transform: translateY(-1px);
}

.brand:focus-visible,
.action-item:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 4px;
  border-radius: 10px;
}

/* 窄屏：品牌文字缩小，并隐藏「我的订单 / 购物车」的文字只留图标，避免挤在一起 */
@media (max-width: 560px) {
  .brand-text {
    font-size: 18px;
  }

  .action-label {
    display: none;
  }

  .header-actions {
    gap: 16px;
  }
}

.settings-shell {
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  padding: 0 var(--page-pad);
}

.page-head {
  margin: 26px 0 20px;
}

.page-head h1 {
  font-size: 24px;
  font-weight: 600;
  color: var(--text-1);
  letter-spacing: -0.2px;
}

.page-head p {
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-3);
}

.settings-body {
  display: grid;
  /* minmax(0, 1fr) 而不是 1fr：给右侧内容一个可收缩的下界，
     否则子页面里的表格 / 长 URL 会把整个栅格撑宽、产生横向溢出 */
  grid-template-columns: 264px minmax(0, 1fr);
  align-items: start;
  gap: 20px;
}

/* ---------- 左侧 ---------- */
.side {
  position: sticky;
  top: 88px;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--bg-card);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

.id-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  padding: 18px 18px 16px;
  background: linear-gradient(160deg, #eef5ff 0%, #ffffff 68%);
  border-bottom: 1px solid var(--border);
}

html.dark .id-card {
  background: linear-gradient(160deg, rgba(37, 99, 235, 0.16) 0%, var(--bg-card-strong) 68%);
}

.id-avatar {
  flex: 0 0 auto;
  font-size: 20px;
  font-weight: 600;
  background: var(--brand);
  color: #fff;
}

.id-text {
  min-width: 0;
}

.id-name {
  display: block;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
  /* 昵称可能很长，必须截断，否则会把左侧栏撑破 */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.id-sub {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.id-tags {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
}

.id-tag {
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 11px;
  font-weight: 500;
  line-height: 18px;
}

.id-tag.is-location {
  background: rgba(0, 0, 0, 0.045);
  color: var(--text-2);
}

.id-tag.is-birthday {
  background: rgba(103, 58, 183, 0.1);
  color: #6a3bb0;
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

/* ---------- 菜单 ----------
   注意：激活态样式以前写在子页面的 <style scoped> 里（.menu-item.active），
   但菜单 DOM 在本组件 —— scoped 样式只能作用于自己模板里的元素，
   那条规则从来没生效过，菜单一直没有高亮。这里才是它该待的地方。 */
.menu {
  display: flex;
  flex-direction: column;
  padding: 8px;
}

.menu-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border-radius: var(--radius);
  text-align: left;
  transition: background-color 0.18s ease, color 0.18s ease;
}

.menu-item:hover {
  background: #f4f6fa;
}

.menu-item.active {
  background: var(--brand-soft);
  color: var(--brand);
}

/* 左侧指示条 */
.menu-item.active::before {
  position: absolute;
  top: 50%;
  left: 0;
  width: 3px;
  height: 20px;
  border-radius: 0 3px 3px 0;
  background: var(--brand);
  transform: translateY(-50%);
  content: '';
}

.menu-icon {
  flex: 0 0 auto;
  color: var(--text-3);
  transition: color 0.18s ease;
}

.menu-item.active .menu-icon,
.menu-item:hover .menu-icon {
  color: var(--brand);
}

.menu-labels {
  min-width: 0;
}

.menu-label {
  display: block;
  font-size: 14px;
  font-weight: 500;
  color: var(--text-1);
}

.menu-item.active .menu-label {
  color: var(--brand);
}

.menu-desc {
  display: block;
  margin-top: 1px;
  font-size: 11px;
  color: var(--text-3);
}

.side-foot {
  margin-top: auto;
  padding: 12px 16px 16px;
  border-top: 1px solid var(--border);
}

.logout-btn {
  width: 100%;
  border-radius: var(--radius);
  color: var(--price);
  border-color: rgba(255, 77, 79, 0.35);
  background: transparent;
}

.logout-btn:hover,
.logout-btn:focus-visible {
  color: #fff;
  border-color: var(--price);
  background: var(--price);
}

/* ---------- 右侧 ---------- */
.content {
  min-width: 0;
  padding: 26px 28px 30px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--bg-card);
  box-shadow: var(--shadow-card);
}

/* ---------- 窄屏：菜单转横向 tab ---------- */
@media (max-width: 860px) {
  .settings {
    padding: 18px 0 40px;
  }

  .settings-body {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }

  .side {
    position: static;
  }

  .menu {
    flex-direction: row;
    gap: 6px;
    padding: 8px;
    /* 三项在 390px 下放不下，允许横向滚动而不是把页面撑宽 */
    overflow-x: auto;
    scrollbar-width: none;
  }

  .menu::-webkit-scrollbar {
    display: none;
  }

  .menu-item {
    flex: 0 0 auto;
    width: auto;
    padding: 8px 14px;
  }

  /* 横向排列时左指示条没意义，换成底部下划线 */
  .menu-item.active::before {
    top: auto;
    right: 14px;
    bottom: 2px;
    left: 14px;
    width: auto;
    height: 2px;
    border-radius: 2px;
    transform: none;
  }

  .menu-desc {
    display: none;
  }

  .side-foot {
    padding: 10px 12px 12px;
  }

  .content {
    padding: 20px 16px 24px;
  }
}
</style>
