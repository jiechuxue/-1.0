<!-- src/views/settings/Feedback/index.vue
     意见反馈（设置页第 7 项）：提交表单 + 我的反馈记录。

     反馈与「商品举报」是两条不同的线：举报针对某件商品（有 productId），
     这里是买家对商城本身的建议 / 问题（没有 productId）。 -->
<script lang="ts" setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { submitFeedback, getMyFeedbacks } from '@/api/feedback'
import { uploadFile } from '@/api/upload'
import { formatDateTime } from '@/utils/format'

/* ========== 类型字典（与后端 FEEDBACK_TYPES 一致） ========== */
const TYPE_OPTIONS = [
  { value: 'bug', label: '功能异常', desc: '页面报错、数据不对等' },
  { value: 'suggest', label: '产品建议', desc: '希望增加或改进某个功能' },
  { value: 'purchase', label: '购买问题', desc: '下单、支付、售后相关' },
  { value: 'other', label: '其他', desc: '说不清归到哪类的问题' },
]

const STATUS_META: Record<string, { text: string; cls: string }> = {
  pending: { text: '待处理', cls: 'pending' },
  processing: { text: '处理中', cls: 'processing' },
  done: { text: '已处理', cls: 'done' },
}

const MAX_IMAGES = 4

const form = reactive({
  type: 'other',
  content: '',
  contact: '',
})
const images = ref<string[]>([])
const uploadList = ref<any[]>([])
const submitting = ref(false)
const uploading = ref(false)

const list = ref<any[]>([])
const listLoading = ref(false)

const typeLabel = (v: string) => TYPE_OPTIONS.find((t) => t.value === v)?.label || '其他'

const canSubmit = computed(() => form.content.trim().length > 0 && form.content.trim().length <= 500)

const parseImages = (raw: unknown): string[] => {
  if (!raw) return []
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw
    return Array.isArray(arr) ? arr.filter((u) => typeof u === 'string' && u) : []
  } catch {
    return []
  }
}

const loadList = async () => {
  listLoading.value = true
  try {
    const res: any = await getMyFeedbacks({ page: 1, pageSize: 20 })
    const rows = Array.isArray(res.data?.list) ? res.data.list : []
    list.value = rows.map((r) => ({
      ...r,
      typeText: typeLabel(r.type),
      statusText: STATUS_META[r.status]?.text || r.status || '未知',
      statusCls: STATUS_META[r.status]?.cls || 'pending',
      imageList: parseImages(r.images),
      createTime: formatDateTime(r.createdAt, ''),
      replyTime: formatDateTime(r.repliedAt, ''),
    }))
  } catch {
    list.value = []
  } finally {
    listLoading.value = false
  }
}

const beforeUpload = (file: File) => {
  if (file.size > 10 * 1024 * 1024) {
    ElMessage.warning('图片不能超过 10MB')
    return false
  }
  return true
}

const handleUpload = async (options: any) => {
  uploading.value = true
  try {
    const res: any = await uploadFile(options.file, (p: number) => {
      options.onProgress?.({ percent: p })
    })
    const url = res?.data?.url
    if (!url) throw new Error('上传成功但没有拿到图片地址')
    images.value.push(url)
    options.onSuccess(res)
  } catch (err: any) {
    options.onError?.(err)
    if (!err?.response) ElMessage.error(err?.message || '图片上传失败')
  } finally {
    uploading.value = false
  }
}

const handleImageRemove = (file: any) => {
  const url = file?.response?.data?.url
  if (!url) return
  const i = images.value.indexOf(url)
  if (i > -1) images.value.splice(i, 1)
}

const handleExceed = () => {
  ElMessage.warning(`最多上传 ${MAX_IMAGES} 张截图`)
}

const onSubmit = async () => {
  const content = form.content.trim()
  if (!content) {
    ElMessage.warning('请填写问题描述')
    return
  }
  if (uploading.value) {
    ElMessage.warning('截图还在上传，请稍候')
    return
  }

  submitting.value = true
  try {
    const res: any = await submitFeedback({
      type: form.type,
      content,
      images: images.value.length ? [...images.value] : undefined,
      contact: form.contact.trim() || undefined,
    })
    ElMessage.success(res?.message || '反馈已提交，感谢你的建议')
    form.content = ''
    form.contact = ''
    images.value = []
    uploadList.value = []
    await loadList()
  } catch {
    // 错误由拦截器提示
  } finally {
    submitting.value = false
  }
}

onMounted(loadList)
</script>

<template>
  <div class="fb-page">
    <header class="page-head">
      <div>
        <h1 class="fb-title">意见反馈</h1>
        <p class="fb-sub">你的每条建议我们都会看，处理结果会显示在下方</p>
      </div>
    </header>

    <!-- 提交表单 -->
    <section class="card">
      <h2 class="card-title">我要反馈</h2>

      <div class="field">
        <span class="label">反馈类型</span>
        <div class="type-list">
          <button
            v-for="t in TYPE_OPTIONS"
            :key="t.value"
            type="button"
            class="type-item"
            :class="{ active: form.type === t.value }"
            @click="form.type = t.value"
          >
            <b>{{ t.label }}</b>
            <small>{{ t.desc }}</small>
          </button>
        </div>
      </div>

      <div class="field">
        <span class="label">问题描述（必填）</span>
        <el-input
          v-model="form.content"
          type="textarea"
          :rows="4"
          maxlength="500"
          show-word-limit
          placeholder="请描述你遇到的问题或建议，越具体越好"
        />
      </div>

      <div class="field">
        <span class="label">截图（选填，最多 {{ MAX_IMAGES }} 张）</span>
        <el-upload
          v-model:file-list="uploadList"
          :http-request="handleUpload"
          :before-upload="beforeUpload"
          :on-remove="handleImageRemove"
          :limit="MAX_IMAGES"
          :on-exceed="handleExceed"
          list-type="picture-card"
          accept="image/jpeg,image/png,image/gif,image/webp"
        >
          <el-icon v-if="uploadList.length < MAX_IMAGES"><Plus /></el-icon>
        </el-upload>
      </div>

      <div class="field">
        <span class="label">联系方式（选填）</span>
        <el-input v-model="form.contact" maxlength="50" placeholder="手机号或邮箱，方便我们回访" />
      </div>

      <button
        class="btn primary submit-btn"
        :disabled="!canSubmit || submitting || uploading"
        @click="onSubmit"
      >
        {{ submitting ? '提交中...' : '提交反馈' }}
      </button>
    </section>

    <!-- 我的反馈 -->
    <section class="card">
      <div class="list-head">
        <h2 class="card-title">我的反馈</h2>
        <button class="refresh-btn" :disabled="listLoading" @click="loadList">
          {{ listLoading ? '加载中...' : '刷新' }}
        </button>
      </div>

      <div v-if="listLoading && !list.length" class="skeleton-wrap">
        <el-skeleton v-for="i in 2" :key="i" :rows="2" animated />
      </div>

      <div v-else-if="!list.length" class="empty">
        <p class="empty-title">还没有提交过反馈</p>
      </div>

      <ul v-else class="fb-list">
        <li v-for="row in list" :key="row.id" class="fb-item">
          <div class="fb-item-head">
            <span class="fb-type">{{ row.typeText }}</span>
            <span class="fb-status" :class="row.statusCls">{{ row.statusText }}</span>
          </div>
          <p class="fb-content">{{ row.content }}</p>
          <p v-if="row.contact" class="fb-meta">联系方式：{{ row.contact }}</p>
          <p class="fb-meta">提交于 {{ row.createTime }}</p>

          <div v-if="row.imageList.length" class="fb-images">
            <el-image
              v-for="(url, i) in row.imageList"
              :key="i"
              :src="url"
              :preview-src-list="row.imageList"
              :initial-index="i"
              fit="cover"
              class="fb-image"
              preview-teleported
            />
          </div>

          <!-- 客服回复：只有管理员结案（status=done）时才有 -->
          <div v-if="row.reply" class="fb-reply">
            <b>客服回复</b>
            <p>{{ row.reply }}</p>
            <span v-if="row.replyTime" class="fb-meta">{{ row.replyTime }}</span>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.fb-page {
  padding: 4px 0 24px;
}

.page-head {
  margin-bottom: 18px;
}

.fb-title {
  margin: 0;
  font-size: 20px;
  color: var(--text-1);
}

.fb-sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--text-3);
}

.card {
  background: var(--bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 20px 22px;
  margin-bottom: 16px;
}

.card-title {
  margin: 0 0 14px;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
}

.list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.list-head .card-title {
  margin: 0;
}

.refresh-btn {
  padding: 6px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--text-2);
  font-size: 12px;
  cursor: pointer;
}

.refresh-btn:hover:not(:disabled) {
  border-color: var(--brand);
  color: var(--brand);
}

.field {
  margin-bottom: 18px;
}

.label {
  display: block;
  margin-bottom: 7px;
  font-size: 13px;
  color: var(--text-2);
}

/* ===== 类型选择 ===== */
.type-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}

.type-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 11px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md, 8px);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: all 0.2s;
}

.type-item b {
  font-size: 14px;
  color: var(--text-1);
}

.type-item small {
  font-size: 12px;
  color: var(--text-3);
}

.type-item.active {
  border-color: var(--brand);
  background: rgba(37, 99, 235, 0.06);
}

.type-item.active b {
  color: var(--brand);
}

.btn {
  padding: 9px 22px;
  border-radius: var(--radius-pill);
  font-size: 14px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.2s;
}

.btn.primary {
  background: var(--brand);
  color: #fff;
}

.btn.primary:hover:not(:disabled) {
  opacity: 0.9;
}

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.submit-btn {
  width: 100%;
}

/* ===== 我的反馈 ===== */
.skeleton-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.empty {
  padding: 34px 0;
  text-align: center;
}

.empty-title {
  margin: 0;
  font-size: 14px;
  color: var(--text-3);
}

.fb-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.fb-item {
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md, 8px);
}

.fb-item-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.fb-type {
  padding: 2px 10px;
  border-radius: var(--radius-pill);
  background: rgba(37, 99, 235, 0.1);
  color: var(--brand);
  font-size: 12px;
  font-weight: 600;
}

.fb-status {
  padding: 2px 10px;
  border-radius: var(--radius-pill);
  font-size: 12px;
  font-weight: 600;
  background: rgba(148, 163, 184, 0.18);
  color: var(--text-2);
}

.fb-status.pending {
  background: rgba(245, 158, 11, 0.14);
  color: #b45309;
}

.fb-status.processing {
  background: rgba(59, 130, 246, 0.14);
  color: #1d4ed8;
}

.fb-status.done {
  background: rgba(34, 197, 94, 0.14);
  color: #15803d;
}

.fb-content {
  margin: 0 0 6px;
  font-size: 14px;
  color: var(--text-1);
  line-height: 1.7;
  white-space: pre-wrap;
}

.fb-meta {
  margin: 0 0 3px;
  font-size: 12px;
  color: var(--text-3);
}

.fb-images {
  display: flex;
  gap: 8px;
  margin: 8px 0;
}

.fb-image {
  width: 72px;
  height: 72px;
  border-radius: 6px;
}

.fb-reply {
  margin-top: 10px;
  padding: 11px 13px;
  background: var(--bg-card-strong);
  border-left: 3px solid var(--brand);
  border-radius: var(--radius-md, 8px);
}

.fb-reply b {
  font-size: 13px;
  color: var(--text-1);
}

.fb-reply p {
  margin: 5px 0 4px;
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.7;
  white-space: pre-wrap;
}
</style>
