<script lang="js" setup>
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, Top, Bottom, Delete } from '@element-plus/icons-vue'
import { getAdminMenuTree, updateMenu, reorderMenus, deleteMenu } from '@/api/menu'
import { menuIcons } from '@/config/menuIcons'
import SubPage from '@/components/SubPage.vue'
import { useSubPage } from '@/composables/useSubPage'

// 编辑菜单是同一路由下的一层页面（?panel=edit&id=xx），不再是弹窗
const { panel, panelId, openPanel, closePanel } = useSubPage()

// ===== 数据 =====
const tree = ref([])
const loading = ref(false)

// 编辑页（替代原弹窗）
const formRef = ref(null)
const submitting = ref(false)
const form = reactive({ id: null, label: '', icon: '', parentId: null, sort: 0, childCount: 0 })

const ICON = menuIcons.map

// 递归规整后端返回的树：children 兜底、visible 布尔化，避免 0/1 数字导致 switch 显示异常
const normalize = (nodes) =>
  nodes.map((n) => ({
    ...n,
    visible: Boolean(n.visible),
    children: normalize(n.children || [])
  }))

const load = async () => {
  loading.value = true
  try {
    const data = await getAdminMenuTree()
    tree.value = normalize(Array.isArray(data) ? data : [])
  } catch {
    /* 请求层已 toast */
  } finally {
    loading.value = false
  }
}

const iconName = (name) => menuIcons.options.find((o) => o.value === name)?.name || name || '—'

// ===== 可见性切换（隐藏会连同子树一起隐藏）=====
const onToggleVisible = async (row, val) => {
  if (!val) {
    try {
      await ElMessageBox.confirm(
        '隐藏后该菜单及其下所有子菜单都不再在侧边栏显示（页面仍可经网址直达）。确定隐藏？',
        '隐藏菜单',
        { type: 'warning', confirmButtonText: '隐藏', cancelButtonText: '取消' }
      )
    } catch {
      return // 取消：switch 是单向 :model-value，不动，保持原状
    }
  }
  try {
    await updateMenu(row.id, { visible: val })
    ElMessage.success(val ? '已显示' : '已隐藏')
    await load()
  } catch {
    /* 请求层已 toast */
  }
}

// ===== 排序：在同级兄弟内上移 / 下移 =====
// 找到包含该节点的兄弟数组（reorderMenus 一次提交整组顺序）
const findSiblings = (node, branches = tree.value) => {
  for (const b of branches) {
    if (b.id === node.id) return branches
    if (b.children && b.children.length) {
      const r = findSiblings(node, b.children)
      if (r) return r
    }
  }
  return null
}

// 上移/下移按钮禁用：同级里第一个不可再上移、最后一个不可再下移
const moveDisabled = (row, dir) => {
  const siblings = findSiblings(row)
  if (!siblings) return true
  const idx = siblings.findIndex((s) => s.id === row.id)
  const target = idx + dir
  return target < 0 || target >= siblings.length
}

const moveNode = async (row, dir) => {
  const siblings = findSiblings(row)
  if (!siblings) return
  const idx = siblings.findIndex((s) => s.id === row.id)
  const target = idx + dir
  if (target < 0 || target >= siblings.length) return
  const [moved] = siblings.splice(idx, 1)
  siblings.splice(target, 0, moved)
  try {
    await reorderMenus(siblings.map((s) => s.id))
    ElMessage.success('排序已更新')
    await load()
  } catch {
    /* 请求层已 toast */
  }
}

// ===== 删除（连同子树，编辑弹窗底部触发）=====
const onDelete = async () => {
  const childCount = form.childCount
  try {
    await ElMessageBox.confirm(
      childCount
        ? `确定删除菜单「${form.label}」及它下面的 ${childCount} 个子菜单？删除后后台侧边栏不再显示，页面仍可经网址直达。此操作不可恢复。`
        : `确定删除菜单「${form.label}」？删除后后台侧边栏不再显示，页面仍可经网址直达。此操作不可恢复。`,
      '删除菜单',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  try {
    const { deleted } = await deleteMenu(form.id)
    ElMessage.success(`已删除 ${deleted} 项`)
    await closePanel()
    await load()
  } catch {
    /* 请求层已 toast */
  }
}

// ===== 编辑弹窗（改名 / 图标 / 分组 / 排序）=====
const rules = {
  label: [{ required: true, message: '请输入菜单名称', trigger: 'blur' }]
}

// 可作父级的选项：顶层（一级） + 所有分组节点；按树形由浅到深
const parentOptions = computed(() => {
  const opts = [{ value: '', label: '顶层（菜单栏一级）' }]
  const push = (nodes) => {
    for (const n of nodes) {
      if (n.children && n.children.length) {
        opts.push({ value: String(n.id), label: n.label })
        push(n.children)
      }
    }
  }
  push(tree.value)
  return opts
})

const fillForm = (row) => {
  Object.assign(form, {
    id: row.id,
    label: row.label,
    icon: row.icon || '',
    parentId: row.parentId != null ? String(row.parentId) : '',
    sort: row.sort || 0,
    childCount: (row.children || []).length
  })
}

const openEdit = (row) => {
  fillForm(row)
  openPanel('edit', { id: row.id })
  nextTick(() => formRef.value?.clearValidate())
}

const submit = async () => {
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  if (!form.label.trim()) {
    ElMessage.warning('请填写菜单名称')
    return
  }
  submitting.value = true
  try {
    await updateMenu(form.id, {
      label: form.label.trim(),
      icon: form.icon || null,
      sort: Number(form.sort) || 0,
      parentId: form.parentId === '' ? null : Number(form.parentId)
    })
    ElMessage.success('已保存')
    await closePanel()
    await load()
  } catch {
    /* 请求层已 toast */
  } finally {
    submitting.value = false
  }
}

// 直接刷新 / 外部链接进来时按 id 复原：菜单没有单条详情接口，从整棵树里找回来
const findNode = (nodes, id) => {
  for (const n of nodes) {
    if (Number(n.id) === Number(id)) return n
    const hit = findNode(n.children || [], id)
    if (hit) return hit
  }
  return null
}

const restorePanel = () => {
  if (panel.value !== 'edit' || !panelId.value) return
  const node = findNode(tree.value, panelId.value)
  if (node) fillForm(node)
}

onMounted(async () => {
  await load()
  restorePanel()
})
</script>

<template>
  <div class="menu-page">
    <div v-show="!panel" class="page-hero">
      <div class="head-left">
        <div class="head-badge">
          <el-icon :size="22"><component :is="ICON.menu" /></el-icon>
        </div>
        <div class="head-text">
          <h2 class="page-title">菜单管理</h2>
          <p class="page-desc">配置侧边栏菜单的显示与内容：隐藏 / 改名 / 图标 / 排序 / 分组</p>
        </div>
      </div>
      <div class="head-right">
        <el-button :icon="Refresh" @click="load">刷新</el-button>
      </div>
    </div>

    <el-card v-show="!panel" shadow="never" class="table-card">
      <el-table
        v-loading="loading"
        :data="tree"
        row-key="id"
        :tree-props="{ children: 'children' }"
        class="menu-table"
      >
        <el-table-column label="菜单名称" min-width="220">
          <template #default="{ row }">
            <span class="menu-name">
              <el-icon v-if="row.icon && ICON[row.icon]" class="menu-name-icon">
                <component :is="ICON[row.icon]" />
              </el-icon>
              <span>{{ row.label }}</span>
              <span v-if="row.children && row.children.length" class="type-pill is-group">分组</span>
              <span v-else class="type-pill">菜单</span>
            </span>
          </template>
        </el-table-column>

        <el-table-column label="路径" min-width="250" show-overflow-tooltip>
          <template #default="{ row }">
            <span v-if="row.path" class="path-text">{{ row.path }}</span>
            <span v-else class="path-empty">—</span>
          </template>
        </el-table-column>

        <el-table-column label="图标" width="110">
          <template #default="{ row }">{{ iconName(row.icon) }}</template>
        </el-table-column>

        <el-table-column label="排序" width="80">
          <template #default="{ row }">{{ row.sort }}</template>
        </el-table-column>

        <el-table-column label="显示" width="90">
          <template #default="{ row }">
            <el-switch
              :model-value="row.visible"
              inline-prompt
              active-text="开"
              inactive-text="关"
              @change="(val) => onToggleVisible(row, val)"
            />
          </template>
        </el-table-column>

        <el-table-column label="操作" width="230" fixed="right">
          <template #default="{ row }">
            <el-button-group>
              <el-button size="small" :icon="Top" :disabled="moveDisabled(row, -1)" @click="moveNode(row, -1)">上移</el-button>
              <el-button size="small" :icon="Bottom" :disabled="moveDisabled(row, 1)" @click="moveNode(row, 1)">下移</el-button>
              <el-button size="small" type="primary" plain @click="openEdit(row)">编辑</el-button>
            </el-button-group>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 编辑菜单（整页，不再是弹窗） -->
    <SubPage
      v-if="panel === 'edit'"
      title="编辑菜单"
      :subtitle="`菜单 #${form.id ?? '—'} · ${form.label || '未命名'}`"
      @back="closePanel"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="72px" class="menu-form">
        <el-form-item label="名称" prop="label">
          <el-input v-model="form.label" maxlength="100" placeholder="菜单显示名" />
        </el-form-item>
        <el-form-item label="图标">
          <el-select v-model="form.icon" placeholder="选择图标（可选）" clearable filterable class="w-full">
            <el-option v-for="opt in menuIcons.options" :key="opt.value" :label="opt.name" :value="opt.value">
              <span class="icon-opt">
                <el-icon><component :is="ICON[opt.value]" /></el-icon>
                <span>{{ opt.name }}</span>
              </span>
            </el-option>
          </el-select>
        </el-form-item>
        <el-form-item label="父级">
          <el-select v-model="form.parentId" placeholder="选择所属分组（默认顶层）" class="w-full">
            <el-option v-for="opt in parentOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="form.sort" :min="0" :max="999" class="w-full" />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button
            type="danger"
            plain
            :icon="Delete"
            :loading="submitting"
            @click="onDelete"
          >删除该菜单</el-button>
          <span class="footer-spacer"></span>
          <el-button @click="closePanel">取消</el-button>
          <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
        </div>
      </template>
    </SubPage>
  </div>
</template>

<style scoped>
.menu-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* 页头（与其它管理页对齐的 hero 区） */
.page-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 2px 0;
}

.head-left {
  display: flex;
  align-items: center;
  gap: 14px;
}

.head-badge {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #60a5fa, #2563eb);
  color: #fff;
  box-shadow: 0 8px 20px rgba(37, 99, 235, 0.28);
}

.head-text .page-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #1f2937;
  line-height: 1.3;
}

.head-text .page-desc {
  margin: 4px 0 0;
  font-size: 13px;
  color: #6b7280;
}

/* 编辑页表单：原本在 480px 弹窗里，整页后收窄 */
.menu-form {
  max-width: 560px;
}

.table-card {
  border-radius: 12px;
  border-color: #eef2f7;
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.05);
}

.menu-table :deep(.el-table__row) {
  cursor: default;
}

.menu-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.menu-name-icon {
  color: #2563eb;
  font-size: 16px;
}

.type-pill {
  flex: none;
  margin-left: 6px;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 12px;
  line-height: 18px;
  color: #64748b;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
}

.type-pill.is-group {
  color: #2563eb;
  background: #eff6ff;
  border-color: #bfdbfe;
}

.path-text {
  font-family: var(--app-font-mono, ui-monospace, monospace);
  font-size: 12px;
  color: #475569;
}

.path-empty {
  color: #94a3b8;
}

.icon-opt {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.w-full {
  width: 100%;
}

.dialog-footer {
  display: flex;
  align-items: center;
  width: 100%;
}

.footer-spacer {
  flex: 1;
}
</style>