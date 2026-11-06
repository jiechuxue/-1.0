<script lang="js" setup>
/**
 * 分类管理（系统管理 → 分类管理）
 *
 * 商品表上的 `category` / `categories` 存的是**分类名字符串**，分类名字原来硬编码在
 * `config/categories.js` 里 —— 想加一个分类、或把「手机数码」改成「数码影音」都得改代码发版。
 * 这一页把分类搬进数据库（categories 表）当字典用：两级结构、可增删改、可停用、可排序，
 * 改名时还能把商品上的旧名一起换掉（否则商品会挂着已经不存在的分类，前台筛出来是空的）。
 *
 * 页面结构：左侧分类树（点节点即编辑），中间竖线分隔，右侧编辑表单。
 */
import { computed, onMounted, reactive, ref, watch, nextTick } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search, Plus, Delete, CircleCheck, WarningFilled } from '@element-plus/icons-vue'
import {
  getAdminCategoryTree,
  createCategory,
  updateCategory,
  deleteCategory
} from '@/api/category'
import { CATEGORY_ICON_OPTIONS, resolveCategoryIcon, categoryIconLabel } from '@/config/categoryIcons'
import { loadCategoryDict } from '@/config/categories'

// ===== 列表 =====

const loading = ref(false)
const tree = ref([])
const treeRef = ref(null)
const keyword = ref('')
const onlyWithProducts = ref(false)

// ===== 选中状态 =====

/** idle 未选中 / edit 编辑已有分类 / create 新增 */
const mode = ref('idle')
const selectedId = ref(null)
const currentNode = ref(null)

const load = async () => {
  loading.value = true
  try {
    const res = await getAdminCategoryTree()
    tree.value = Array.isArray(res) ? res : []
    // 这次用的是「含停用」的管理端树，但商品/优惠券下拉要的是「只要启用」，
    // 所以顺手刷新一次全局字典 —— 改完分类回商品页，下拉里立刻是新值
    loadCategoryDict()
  } catch (e) {
    // 错误提示已由响应拦截器统一处理
  } finally {
    loading.value = false
  }
}

/** 「只看有商品的」过滤；关键词交给 el-tree 自带的 filter，父节点会自动保留 */
const treeData = computed(() => {
  if (!onlyWithProducts.value) return tree.value
  return tree.value
    .map((cat) => {
      const children = (cat.children || []).filter((c) => c.productCount > 0)
      if (!cat.productCount && !children.length) return null
      return { ...cat, children }
    })
    .filter(Boolean)
})

/** 命中自身或任意子级都算命中，父节点因此不会在搜索时消失 */
const filterNode = (value, data) => {
  const kw = String(value || '').trim().toLowerCase()
  if (!kw) return true
  if (String(data.name || '').toLowerCase().includes(kw)) return true
  return (data.children || []).some((c) =>
    String(c.name || '').toLowerCase().includes(kw)
  )
}

/** 搜索时整棵树自动展开（否则命中的子分类藏在收起的父节点里），清空后恢复默认收起 */
const searching = computed(() => Boolean(keyword.value.trim()))
const treeKey = ref(0)

watch(keyword, async (v) => {
  // 每次改关键词都重挂载：搜索时展开全部命中，清空后回到默认收起
  treeKey.value += 1
  await nextTick()
  treeRef.value?.filter(v)
})

const firstLevelCount = computed(() => tree.value.length)
const subCount = computed(() =>
  tree.value.reduce((sum, cat) => sum + (cat.children?.length || 0), 0)
)
const disabledCount = computed(
  () => tree.value.filter((cat) => !cat.enabled).length
)

/** 「新增子分类」的目标：选中的是一级就直接挂它；选中的是二级就挂它的一级 */
const addChildTarget = computed(() => {
  const node = currentNode.value
  if (!node) return null
  if (node.parentId == null) return node
  return tree.value.find((cat) => cat.id === node.parentId) || null
})

// ===== 表单（整页） =====

const formRef = ref(null)
const saving = ref(false)
const form = reactive({
  id: null,
  name: '',
  parentId: null,
  icon: 'Grid',
  sort: 0,
  enabled: true,
  description: '',
  syncProducts: true
})
/** 编辑时带上原值：改名才算「改名」，才需要问要不要同步商品 */
const origin = reactive({ name: '', productCount: 0 })
/** 编辑二级分类时，父级名字只读展示 */
const parentName = ref('')

const rules = {
  name: [
    { required: true, message: '请填写分类名', trigger: 'blur' },
    { max: 50, message: '分类名不超过 50 个字', trigger: 'blur' }
  ]
}

const isEdit = computed(() => Boolean(form.id))
const isChild = computed(() => form.parentId != null)
const willRename = computed(
  () => isEdit.value && form.name.trim() !== origin.name && form.name.trim() !== ''
)
const formTitle = computed(() => {
  if (isEdit.value) return isChild.value ? '编辑子分类' : '编辑一级分类'
  return isChild.value ? '新增子分类' : '新增一级分类'
})
const formSubtitle = computed(() => {
  if (isChild.value) return parentName.value ? `所属一级分类：${parentName.value}` : '挂在某个一级分类下'
  return '一级分类是商品筛选里的第一层，商品还能再选到它下面的子分类'
})

const resetForm = () => {
  form.id = null
  form.name = ''
  form.parentId = null
  form.icon = 'Grid'
  form.sort = 0
  form.enabled = true
  form.description = ''
  form.syncProducts = true
  origin.name = ''
  origin.productCount = 0
  parentName.value = ''
  formRef.value?.clearValidate()
}

/** 点左侧树节点 → 右侧进入编辑态 */
const selectNode = (node) => {
  if (!node) return
  const parent =
    node.parentId == null
      ? null
      : tree.value.find((cat) => cat.id === node.parentId) || null
  resetForm()
  form.id = node.id
  form.name = node.name
  form.parentId = node.parentId ?? null
  form.icon = node.icon || 'Grid'
  form.sort = node.sort
  form.enabled = node.enabled
  form.description = node.description || ''
  origin.name = node.name
  origin.productCount = node.productCount || 0
  parentName.value = parent?.name || ''
  currentNode.value = node
  selectedId.value = node.id
  mode.value = 'edit'
  treeRef.value?.setCurrentKey(node.id)
}

/** 新增：parent 为空是一级分类，否则在该一级下加子分类 */
const startCreate = (parent) => {
  resetForm()
  if (parent) {
    form.parentId = parent.id
    parentName.value = parent.name
    // 子分类排在现有兄弟后面，省得每次都要手填排序
    form.sort = (parent.children?.length || 0) * 10 + 10
  } else {
    form.sort = (firstLevelCount.value + 1) * 10
  }
  currentNode.value = parent || null
  selectedId.value = parent?.id ?? null
  mode.value = 'create'
  treeRef.value?.setCurrentKey(selectedId.value)
}

const resetToIdle = () => {
  resetForm()
  currentNode.value = null
  selectedId.value = null
  mode.value = 'idle'
  treeRef.value?.setCurrentKey(null)
}

/** 在已加载的树里找节点，保存 / 删除后定位用 */
const findNode = (id) => {
  for (const cat of tree.value) {
    if (cat.id === Number(id)) return cat
    for (const child of cat.children || []) {
      if (child.id === Number(id)) return child
    }
  }
  return null
}

const handleSubmit = async () => {
  if (!formRef.value) return
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  saving.value = true
  try {
    const base = {
      name: form.name.trim(),
      sort: Number(form.sort) || 0,
      enabled: form.enabled,
      description: form.description.trim() || null
    }
    if (form.id) {
      const payload = { ...base, syncProducts: form.syncProducts }
      // 图标只对一级分类有意义，二级传 undefined 表示「不改」
      if (form.parentId == null) payload.icon = form.icon
      const res = await updateCategory(form.id, payload)
      if (res?.renamedProducts > 0) {
        ElMessage.success(`已保存，${res.renamedProducts} 件商品的分类名已同步更新`)
      } else {
        ElMessage.success('已保存')
      }
    } else {
      await createCategory({
        ...base,
        parentId: form.parentId,
        icon: form.parentId == null ? form.icon : null
      })
      ElMessage.success('已新增')
    }
    const savedId = form.id
    const parentId = form.parentId
    await load()
    // 保存后留在同一位置：编辑的重新选中自己，新增的回到父级
    if (savedId) {
      const hit = findNode(savedId)
      if (hit) selectNode(hit)
      else resetToIdle()
    } else if (parentId) {
      const hit = findNode(parentId)
      if (hit) selectNode(hit)
      else resetToIdle()
    } else {
      resetToIdle()
    }
  } catch (e) {
    // 重名之类的业务错误：拦截器已经弹过提示，这里留在页面上让人改
  } finally {
    saving.value = false
  }
}

// ===== 删除 / 启停 =====

const doDelete = async (node, force = false) => {
  try {
    const res = await deleteCategory(node.id, force)
    ElMessage.success(
      res?.clearedProducts
        ? `已删除「${node.name}」，${res.clearedProducts} 件商品已变为无分类`
        : `已删除「${node.name}」`
    )
    await load()
    // 被删的节点已不存在，右侧回到空态
    resetToIdle()
  } catch (e) {
    const msg = e?.message || ''
    // 后端在「还有商品占用」时返回业务错误（HTTP 200 + code 非 200），
    // 这里再接一次确认，而不是让用户先去改商品
    if (!force && /还有 \d+ 件商品/.test(msg)) {
      try {
        await ElMessageBox.confirm(
          `${msg}。继续删除会把这些商品上的「${node.name}」摘掉（商品本身不删，会变成无分类）。`,
          '仍有商品在用这个分类',
          {
            type: 'warning',
            confirmButtonText: '仍然删除',
            cancelButtonText: '先不删'
          }
        )
      } catch {
        return
      }
      return doDelete(node, true)
    }
    // 其它错误（有子分类、重名…）拦截器已经提示过
  }
}

const handleDelete = async (node) => {
  if (!node) return
  // 有子分类时后端一定会拒，别让人先确认再吃一个报错
  if (node.children?.length) {
    ElMessage.warning(
      `「${node.name}」下面还有 ${node.children.length} 个子分类，先把子分类删掉或移走`
    )
    return
  }
  try {
    await ElMessageBox.confirm(`确定删除分类「${node.name}」吗？`, '删除分类', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  await doDelete(node)
}

onMounted(load)
</script>

<template>
  <div class="categories-page">
    <div class="cat-layout">
      <!-- ===== 左：分类树 ===== -->
      <aside class="tree-pane">
        <div class="pane-head">
          <div class="pane-head__text">
            <h3 class="pane-title">分类结构</h3>
            <p class="pane-sub">
              一级 {{ firstLevelCount }} · 子 {{ subCount }}
              <template v-if="disabledCount"> · 停用 {{ disabledCount }}</template>
            </p>
          </div>
          <el-button link type="primary" :icon="Plus" @click="startCreate(null)">
            新增一级
          </el-button>
        </div>

        <el-input
          v-model="keyword"
          placeholder="搜索分类名"
          clearable
          :prefix-icon="Search"
          class="tree-search"
        />

        <div class="tree-meta">
          <span class="tree-meta__tip">点分类名在右侧编辑</span>
          <el-checkbox v-model="onlyWithProducts" size="small">只看有商品的</el-checkbox>
        </div>

        <div v-loading="loading" class="tree-wrap">
          <el-tree
            ref="treeRef"
            :key="treeKey"
            :data="treeData"
            node-key="id"
            :props="{ label: 'name', children: 'children' }"
            :filter-node-method="filterNode"
            :expand-on-click-node="false"
            :default-expand-all="searching"
            :current-node-key="selectedId || undefined"
            highlight-current
            @node-click="selectNode"
          >
            <template #default="{ data }">
              <div class="tree-node" :class="{ 'is-off': !data.enabled }">
                <span v-if="data.parentId == null" class="node-icon">
                  <el-icon :size="15">
                    <component :is="resolveCategoryIcon(data.icon)" />
                  </el-icon>
                </span>
                <span v-else class="node-dot"></span>
                <span class="node-name">{{ data.name }}</span>
                <span class="node-count" :class="{ 'is-zero': !data.productCount }">
                  {{ data.productCount || 0 }}
                </span>
                <span v-if="!data.enabled" class="node-off">停用</span>
                <el-button
                  v-if="data.parentId == null"
                  link
                  type="primary"
                  :icon="Plus"
                  class="node-add"
                  title="新增子分类"
                  @click.stop="startCreate(data)"
                />
              </div>
            </template>
          </el-tree>

          <el-empty
            v-if="!loading && !treeData.length"
            :description="keyword ? '没有匹配的分类' : '还没有分类，先新增一个一级分类'"
            :image-size="72"
            class="tree-empty"
          />
        </div>
      </aside>

      <!-- 中间竖线分隔 -->
      <span class="pane-divider" aria-hidden="true"></span>

      <!-- ===== 右：编辑区 ===== -->
      <section class="form-pane">
        <template v-if="mode !== 'idle'">
          <header class="pane-head">
            <div class="pane-head__text">
              <h3 class="pane-title">{{ formTitle }}</h3>
              <p class="pane-sub">{{ formSubtitle }}</p>
            </div>
            <div class="pane-actions">
              <el-button
                v-if="mode === 'edit'"
                type="danger"
                plain
                :icon="Delete"
                @click="handleDelete(currentNode)"
              >
                删除
              </el-button>
              <el-button v-if="mode === 'create'" @click="resetToIdle">取消</el-button>
              <el-button
                type="primary"
                :icon="CircleCheck"
                :loading="saving"
                @click="handleSubmit"
              >
                保存
              </el-button>
            </div>
          </header>
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-width="92px"
        class="cat-form"
        @submit.prevent
      >
        <el-form-item label="分类名" prop="name">
          <el-input
            v-model="form.name"
            placeholder="如：手机数码 / 手机"
            maxlength="50"
            show-word-limit
            clearable
          />
          <p v-if="isEdit && origin.name && form.name.trim() !== origin.name" class="field-note">
            原名称：{{ origin.name }}
          </p>
        </el-form-item>

        <el-form-item v-if="isChild" label="所属一级">
          <el-input :model-value="parentName || '—'" disabled />
          <p class="field-note">
            分类只有两级；要换父级请删除后重建，避免商品上的分类名被牵连
          </p>
        </el-form-item>

        <el-form-item v-if="!isChild" label="图标">
          <div class="icon-row">
            <el-select v-model="form.icon" class="icon-select" placeholder="选一个图标">
              <el-option
                v-for="opt in CATEGORY_ICON_OPTIONS"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              >
                <span class="icon-option">
                  <el-icon :size="16"><component :is="opt.icon" /></el-icon>
                  {{ opt.label }}
                </span>
              </el-option>
            </el-select>
            <!-- el-select 的 prefix 插槽在部分版本里不渲染，单独放个预览块最稳 -->
            <span class="icon-preview" :title="categoryIconLabel(form.icon)">
              <el-icon :size="18"><component :is="resolveCategoryIcon(form.icon)" /></el-icon>
            </span>
          </div>
        </el-form-item>

        <el-form-item label="排序">
          <el-input-number v-model="form.sort" :min="0" :step="10" controls-position="right" />
          <p class="field-note">数字小的排前面；同级重复也没关系，会按创建顺序兜底</p>
        </el-form-item>

        <el-form-item label="启用状态">
          <el-switch v-model="form.enabled" active-text="启用" inactive-text="停用" />
          <p class="field-note">
            停用后不再出现在商品分类下拉里；<b>已有商品的分类不会变</b>，只是新编辑时选不到
          </p>
        </el-form-item>

        <el-form-item label="备注">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            placeholder="这类商品都放什么，方便其他管理员理解（选填）"
          />
        </el-form-item>

        <!-- 改名会牵连商品：只有真的改了名字、且确实有商品在用的时候才问 -->
        <el-form-item v-if="willRename && origin.productCount > 0" label="商品同步">
          <div class="sync-box">
            <el-checkbox v-model="form.syncProducts">
              同时把 {{ origin.productCount }} 件商品上的「{{ origin.name }}」改成「{{ form.name.trim() }}」
            </el-checkbox>
            <p class="sync-tip">
              <el-icon><WarningFilled /></el-icon>
              不勾选的话，这些商品会继续挂着旧名，前台按新名字筛选时它们不会出现
            </p>
          </div>
        </el-form-item>
      </el-form>

          <footer v-if="mode === 'edit'" class="form-foot">
            <el-button :icon="Plus" @click="startCreate(addChildTarget)">
              新增子分类
            </el-button>
          </footer>
        </template>

        <el-empty
          v-else
          description="在左侧选择一个分类进行编辑"
          :image-size="96"
          class="form-empty"
        >
          <el-button type="primary" :icon="Plus" @click="startCreate(null)">
            新增一级分类
          </el-button>
        </el-empty>
      </section>
    </div>
  </div>
</template>

<style scoped>
.categories-page {
  box-sizing: border-box;
}

/* ===== 两栏工作台 ===== */
.cat-layout {
  display: grid;
  grid-template-columns: 320px 1px minmax(0, 1fr);
  align-items: stretch;
  min-height: calc(100vh - 190px);
  background: #fff;
  border: 1px solid var(--app-border, #eef0f4);
  border-radius: 12px;
  box-shadow: var(--app-card-shadow, 0 1px 2px rgba(16, 24, 40, 0.04));
  overflow: hidden;
}

/* 中间竖线：与两侧内容留出呼吸感 */
.pane-divider {
  background: #eef1f6;
}

/* ---------- 左侧树 ---------- */
.tree-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 18px 16px 14px;
  background: #fbfcfe;
}

.pane-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.pane-head__text {
  min-width: 0;
}

.pane-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: #1d2129;
}

.pane-sub {
  margin: 5px 0 0;
  color: #9aa3af;
  font-size: var(--app-fs-xs, 12px);
  line-height: 1.5;
}

.tree-search {
  margin: 14px 0 10px;
}

.tree-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.tree-meta__tip {
  color: #a8b0bd;
  font-size: 11px;
}

.tree-wrap {
  flex: 1;
  min-height: 0;
  margin: 0 -6px;
  padding: 2px 6px 8px;
  overflow: auto;
}

.tree-wrap :deep(.el-tree) {
  background: transparent;
}

.tree-wrap :deep(.el-tree-node__content) {
  height: 34px;
  border-radius: 7px;
}

.tree-wrap :deep(.el-tree-node.is-current > .el-tree-node__content) {
  background: #e8f1ff;
}

.tree-wrap :deep(.el-tree-node__content:hover) {
  background: #f1f6ff;
}

/* 树节点：图标 / 圆点 + 名称 + 商品数 + 停用 + 悬停「加子分类」 */
.tree-node {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  min-width: 0;
  padding-right: 2px;
}

.node-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: linear-gradient(135deg, #eef4ff, #e4edff);
  color: var(--brand, #2563eb);
}

.node-dot {
  flex-shrink: 0;
  width: 5px;
  height: 5px;
  margin: 0 5px;
  border-radius: 50%;
  background: #c9d4e6;
}

.node-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #1d2129;
  font-size: 13px;
  font-weight: 500;
}

.tree-node.is-off .node-name {
  color: #a8b0bd;
}

.node-count {
  flex-shrink: 0;
  min-width: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: #eef4ff;
  color: #4a6ff5;
  font-size: 11px;
  line-height: 17px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.node-count.is-zero {
  background: #f2f4f7;
  color: #b4bcc9;
}

.node-off {
  flex-shrink: 0;
  color: #b4bcc9;
  font-size: 11px;
}

.node-add {
  flex-shrink: 0;
  opacity: 0;
  padding: 2px !important;
  transition: opacity 0.15s ease;
}

.tree-node:hover .node-add {
  opacity: 1;
}

.tree-empty {
  padding: 30px 0;
  background: transparent;
}

/* ---------- 右侧编辑区 ---------- */
.form-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 18px 24px 22px;
}

.form-pane .pane-head {
  padding-bottom: 14px;
  border-bottom: 1px dashed #eef1f6;
}

.pane-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.form-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.form-foot {
  max-width: 640px;
  margin-top: 4px;
  padding-top: 14px;
  border-top: 1px dashed #eef1f6;
}

/* ===== 表单 ===== */
.cat-form {
  max-width: 640px;
  margin-top: 18px;
  padding-right: 4px;
}

.field-note {
  /* el-form-item__content 是 flex 容器：不占满整行的话会跟输入控件挤在一排 */
  flex: 0 0 100%;
  width: 100%;
  margin: 6px 0 0;
  color: #9aa3af;
  font-size: var(--app-fs-xs, 12px);
  line-height: 1.5;
}

.field-note b {
  color: #606a7b;
}

.icon-select {
  width: 200px;
}

.icon-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.icon-preview {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: linear-gradient(135deg, #eef4ff, #e6eeff);
  color: var(--brand, #2563eb);
  flex-shrink: 0;
}

.cat-form :deep(.el-input-number) {
  width: 150px;
}

.icon-option {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.sync-box {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #ffe0c2;
  border-radius: 10px;
  background: #fff9f2;
}

.sync-tip {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 6px 0 0;
  color: #b25a17;
  font-size: var(--app-fs-xs, 12px);
  line-height: 1.5;
}

.sync-tip :deep(.el-icon) {
  margin-top: 2px;
  flex-shrink: 0;
}

.dialog-btn {
  min-width: 96px;
  height: 38px;
  border-radius: 9px;
  font-size: var(--app-fs-base, 14px);
}

/* ===== 响应式 ===== */
@media (max-width: 1080px) {
  .cat-layout {
    grid-template-columns: 268px 1px minmax(0, 1fr);
  }
}

/* 窄屏：左右改上下，竖线变横线 */
@media (max-width: 860px) {
  .cat-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto 1px auto;
    min-height: 0;
  }

  .pane-divider {
    height: 1px;
  }

  .tree-wrap {
    max-height: 300px;
  }

  .form-pane {
    padding: 16px 16px 18px;
  }

  .pane-actions {
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .icon-select {
    width: 100%;
  }
}
</style>
