<script lang="js" setup>
/**
 * 标签导航栏（多页签）
 *
 * 设计要点：
 * 1. 标签文字**不自己猜**，由布局把算好的标题传进来（currentTitle）。
 *    原因是用户管理 / 消息中心 / 文档这类页面标题取决于 query（?role= / ?tab= / ?group=），
 *    标题口径已经集中在 AdminLayout 的 currentPageLabel 里，这里不再复制一份，免得两处跑偏。
 * 2. 标签唯一键用 route.fullPath（含 query）。所以「普通用户」「商家」「店员管理」
 *    是三个独立标签，各自保留自己的筛选条件；点回去能把 query 一起带回去。
 * 3. 首页标签固定（affix），不可关闭、永远排第一——没有它，关完全部标签后没地方落。
 * 4. 标签列表按账号存 sessionStorage：刷新页面不丢，换账号各看各的（不会串台）。
 */
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Close, MoreFilled } from '@element-plus/icons-vue'
import { getUserId } from '@/utils/storage'

const props = defineProps({
  /** 当前页标题（布局按菜单 / 角色 / tab 口径算好后传入） */
  currentTitle: { type: String, default: '' },
  /** 固定标签：不可关闭 */
  affixPath: { type: String, default: '/admin/dashboard' },
  affixTitle: { type: String, default: '仪表盘' }
})

const emit = defineEmits(['refresh'])

const route = useRoute()
const router = useRouter()

// 按账号隔离：同浏览器换账号，标签列表互不影响
const storageKey = () => `adminTagsView.${getUserId() || 'anon'}`

const tags = ref([])
const scrollerRef = ref(null)

/**
 * 归一化标签键：页面里的「详情 / 编辑」是同一路由下的一层页面（?panel=xxx&id=xxx），
 * 它们不该各占一个同名标签，统一归到所属列表页；这样在详情页时列表标签仍然高亮，
 * 点它即可退回列表。
 */
const normalizePath = (fullPath) => {
  if (typeof fullPath !== 'string' || !/[?&]panel=/.test(fullPath)) return fullPath
  const idx = fullPath.indexOf('?')
  const path = idx < 0 ? fullPath : fullPath.slice(0, idx)
  const search = idx < 0 ? '' : fullPath.slice(idx + 1)
  const params = new URLSearchParams(search)
  params.delete('panel')
  params.delete('id')
  const rest = params.toString()
  return rest ? `${path}?${rest}` : path
}

const activePath = computed(() => normalizePath(route.fullPath))

const affixTag = () => ({
  fullPath: props.affixPath,
  title: props.affixTitle,
  affix: true
})

const readSaved = () => {
  try {
    const raw = sessionStorage.getItem(storageKey())
    if (!raw) return []
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    return arr.filter(
      (t) => t && typeof t.fullPath === 'string' && t.fullPath && typeof t.title === 'string'
    )
  } catch (e) {
    return []
  }
}

const save = () => {
  try {
    sessionStorage.setItem(storageKey(), JSON.stringify(tags.value.map(({ fullPath, title, affix }) => ({ fullPath, title, affix: !!affix }))))
  } catch (e) {
    /* 存不进去（隐私模式 / 配额满）不影响使用 */
  }
}

// 固定标签永远在第一，且不允许出现重复
const ensureAffix = () => {
  const rest = tags.value.filter((t) => t.fullPath !== props.affixPath)
  tags.value = [affixTag(), ...rest]
}

// 打开（或切到）当前页时，把它补进标签列表
const upsertCurrent = () => {
  const path = normalizePath(route.fullPath)
  const title = props.currentTitle || route.meta?.title || '未命名页面'
  const hit = tags.value.find((t) => t.fullPath === path)
  if (hit) {
    // 标题可能变了（菜单改名 / 角色切换），跟着更新
    if (hit.title !== title) hit.title = title
  } else {
    tags.value.push({ fullPath: path, title })
  }
  ensureAffix()
  save()
  scrollActiveIntoView()
}

const scrollActiveIntoView = () => {
  nextTick(() => {
    const box = scrollerRef.value
    if (!box) return
    const el = box.querySelector('.tag-item.is-active')
    if (!el) return
    const left = el.offsetLeft
    const right = left + el.offsetWidth
    // 只滚足够的量，别把整排标签甩来甩去
    if (left < box.scrollLeft + 8) box.scrollLeft = Math.max(left - 8, 0)
    else if (right > box.scrollLeft + box.clientWidth - 8) {
      box.scrollLeft = right - box.clientWidth + 8
    }
  })
}

// ⚠ 顺序很重要：必须先把上次的标签读回来，再开始监听路由。
// 反过来会发生一件很隐蔽的事：watch 是 immediate 的，setup 阶段就会执行一次
// upsertCurrent → save()，把 storage 里上次的标签直接覆盖成「首页 + 当前页」，
// 等 onMounted 再去读就已经读不到了（刷新后标签永远只剩两个）。
tags.value = readSaved()
ensureAffix()

watch(
  () => [route.fullPath, props.currentTitle],
  () => upsertCurrent(),
  { immediate: true }
)

const onClick = (tag) => {
  if (tag.fullPath === route.fullPath) return
  router.push(tag.fullPath)
}

const closeTag = (tag) => {
  if (tag.affix) return
  const idx = tags.value.findIndex((t) => t.fullPath === tag.fullPath)
  if (idx < 0) return
  tags.value.splice(idx, 1)
  // 关掉的正是当前页：落到右边第一个，没有就落左边，再没有就回首页
  if (tag.fullPath === normalizePath(route.fullPath)) {
    const next = tags.value[idx] || tags.value[idx - 1] || tags.value[0] || affixTag()
    router.push(next.fullPath)
  }
  save()
}

const closeOthers = (tag) => {
  const keep = tag || tags.value.find((t) => t.fullPath === normalizePath(route.fullPath))
  const rest = keep ? [keep] : []
  tags.value = [affixTag(), ...rest.filter((t) => t.fullPath !== props.affixPath)]
  if (keep && keep.fullPath !== normalizePath(route.fullPath)) router.push(keep.fullPath)
  save()
}

const closeAll = () => {
  tags.value = [affixTag()]
  save()
  if (normalizePath(route.fullPath) !== props.affixPath) router.push(props.affixPath)
}

const refreshCurrent = () => {
  emit('refresh')
}

// ===== 右键菜单 =====
const menu = ref({ visible: false, x: 0, y: 0, tag: null })

const openMenu = (e, tag) => {
  // 菜单宽度固定，贴右边时往左收，别被视口裁掉
  const w = 150
  const h = 172
  menu.value = {
    visible: true,
    x: Math.min(e.clientX, window.innerWidth - w - 8),
    y: Math.min(e.clientY, window.innerHeight - h - 8),
    tag
  }
}

const closeMenu = () => {
  menu.value = { ...menu.value, visible: false }
}

const runMenu = (action) => {
  const tag = menu.value.tag
  closeMenu()
  if (action === 'refresh') refreshCurrent()
  else if (action === 'close') tag && closeTag(tag)
  else if (action === 'others') closeOthers(tag)
  else if (action === 'all') closeAll()
}

const onDocClick = () => closeMenu()
const onKeydown = (e) => {
  if (e.key === 'Escape') closeMenu()
}
const onResize = () => closeMenu()

onMounted(() => {
  upsertCurrent()
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('resize', onResize)
})

onUnmounted(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', onResize)
})

// 右侧「⋮」下拉：作用于当前标签
const onCommand = (cmd) => {
  if (cmd === 'refresh') refreshCurrent()
  else if (cmd === 'others') closeOthers(null)
  else if (cmd === 'all') closeAll()
}
</script>

<template>
  <div class="tags-bar">
    <div ref="scrollerRef" class="tags-scroll">
      <button
        v-for="tag in tags"
        :key="tag.fullPath"
        type="button"
        class="tag-item"
        :class="{ 'is-active': tag.fullPath === activePath, 'is-affix': tag.affix }"
        @click="onClick(tag)"
        @contextmenu.prevent="openMenu($event, tag)"
        @auxclick.middle.prevent="closeTag(tag)"
      >
        <span class="tag-dot" />
        <span class="tag-text">{{ tag.title }}</span>
        <el-icon v-if="!tag.affix" class="tag-close" @click.stop="closeTag(tag)">
          <Close />
        </el-icon>
      </button>
    </div>

    <el-dropdown trigger="click" placement="bottom-end" @command="onCommand">
      <button class="tags-more" type="button" title="标签操作">
        <el-icon><MoreFilled /></el-icon>
      </button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item command="refresh">刷新当前页</el-dropdown-item>
          <el-dropdown-item command="others">关闭其他标签</el-dropdown-item>
          <el-dropdown-item command="all">关闭全部标签</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <!-- 右键菜单：挂在 body 上，避免被 .tags-scroll 的 overflow 裁掉 -->
    <Teleport to="body">
      <div
        v-if="menu.visible"
        class="tags-menu"
        :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
        @click.stop
      >
        <button class="tags-menu__item" type="button" @click="runMenu('refresh')">刷新当前页</button>
        <button
          class="tags-menu__item"
          type="button"
          :disabled="menu.tag && menu.tag.affix"
          @click="runMenu('close')"
        >
          关闭标签
        </button>
        <button class="tags-menu__item" type="button" @click="runMenu('others')">关闭其他标签</button>
        <button class="tags-menu__item" type="button" @click="runMenu('all')">关闭全部标签</button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.tags-bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 46px;
  padding: 0 12px 0 20px;
  background: var(--app-surface);
  border-bottom: 1px solid var(--app-border);
  position: relative;
  z-index: 9;
}

.tags-scroll {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 4px 0;
  scrollbar-width: none;
}

.tags-scroll::-webkit-scrollbar {
  display: none;
}

/* 标签：默认透明；选中给淡蓝底 + 主色字，和侧栏子项的选中语言一致 */
.tag-item {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  max-width: 200px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--app-text-regular);
  font-family: inherit;
  font-size: var(--app-fs-sm);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease;
}

.tag-item:hover {
  background: #f4f6fa;
  color: var(--app-text);
}

.tag-item.is-active {
  background: var(--app-primary-soft);
  border-color: #d8e5ff;
  color: var(--app-primary);
  font-weight: 500;
}

.tag-text {
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 小圆点：只有选中项点亮，用来在长标签里快速定位当前页 */
.tag-dot {
  width: 5px;
  height: 5px;
  flex: none;
  border-radius: 50%;
  background: #d3d7de;
  transition: background 0.18s ease;
}

.tag-item.is-active .tag-dot {
  background: var(--app-primary);
}

/* 关闭按钮：平时不显示（占位保留，避免 hover 时标签宽度跳动） */
.tag-close {
  flex: none;
  margin-right: -3px;
  padding: 1px;
  border-radius: 50%;
  font-size: 12px;
  opacity: 0;
  transition: opacity 0.18s ease, background 0.18s ease;
}

.tag-item:hover .tag-close,
.tag-item.is-active .tag-close {
  opacity: 0.55;
}

.tag-close:hover {
  opacity: 1;
  background: rgba(31, 38, 52, 0.1);
}

/* 右侧「更多」入口 */
.tags-more {
  flex: none;
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--app-text-muted);
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease;
}

.tags-more:hover {
  background: #f4f6fa;
  color: var(--app-text);
}

/* 右键菜单 */
.tags-menu {
  position: fixed;
  z-index: 3000;
  min-width: 150px;
  padding: 5px;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: 10px;
  box-shadow: 0 12px 32px rgba(20, 30, 50, 0.14);
}

.tags-menu__item {
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--app-text-regular);
  font-family: inherit;
  font-size: var(--app-fs-sm);
  text-align: left;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease;
}

.tags-menu__item:hover:not(:disabled) {
  background: #f4f6fa;
  color: var(--app-text);
}

.tags-menu__item:disabled {
  color: #c4c9d2;
  cursor: not-allowed;
}

@media screen and (max-width: 768px) {
  .tags-bar {
    height: 42px;
    padding: 0 8px 0 12px;
  }

  .tag-item {
    max-width: 150px;
    height: 28px;
    font-size: var(--app-fs-xs);
  }
}
</style>
