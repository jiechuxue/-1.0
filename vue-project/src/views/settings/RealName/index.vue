<!-- src/views/settings/RealName/index.vue
     买家实名认证（设置页第 6 项）。

     四态必须分清 —— 这是本页最关键的事：
       未提交 / 待审核 / 已通过 / 已驳回
     「已通过」是终态，只读展示；「已驳回」要显示理由并允许在原记录上重新提交。
     后端明确：已通过或审核中不可重复提交。 -->
<script lang="ts" setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { getMyRealName, submitRealName } from '@/api/realName'
import { uploadFile } from '@/api/upload'
import { formatDateTime } from '@/utils/format'

/* ========== 状态字典（与后端 REAL_NAME_STATUSES 一致） ========== */
const STATUS_META: Record<string, { text: string; cls: string; hint: string }> = {
  pending: { text: '审核中', cls: 'pending', hint: '资料已提交，平台正在核验，请耐心等待' },
  approved: { text: '已通过', cls: 'approved', hint: '你已完成实名认证' },
  rejected: { text: '已驳回', cls: 'rejected', hint: '认证未通过，请按驳回理由修改后重新提交' },
}

const record = ref<any>(null)
const loading = ref(false)
const submitting = ref(false)
const uploading = ref(false)

/** 提交表单 */
const form = reactive({
  realName: '',
  idCardNo: '',
  idCardFront: '',
  idCardBack: '',
})
/* 人像面 / 国徽面各一个上传列表：共用一个的话 limit 与删除都会互相干扰 */
const frontList = ref<any[]>([])
const backList = ref<any[]>([])

const status = computed(() => record.value?.status || '')
const statusMeta = computed(
  () => STATUS_META[status.value] || { text: '未认证', cls: 'none', hint: '提交资料后进入审核' }
)

/** 未提交 / 已驳回 才允许提交；审核中与已通过是只读 */
const canSubmit = computed(() => !status.value || status.value === 'rejected')

/** 操作日志：后端在每次提交 / 审核时追加一条 */
const logs = computed(() => (Array.isArray(record.value?.logs) ? record.value.logs : []))

const LOG_TEXT: Record<string, string> = {
  submit: '提交实名认证',
  resubmit: '修改后重新提交',
  approve: '审核通过',
  reject: '审核驳回',
}

const load = async () => {
  loading.value = true
  try {
    const res: any = await getMyRealName()
    record.value = res.data?.record || null
    // 驳回后回填上次填过的内容，改起来省事
    if (record.value?.status === 'rejected') {
      form.realName = record.value.realName || ''
      form.idCardNo = ''
      form.idCardFront = record.value.idCardFront || ''
      form.idCardBack = record.value.idCardBack || ''
    }
  } catch {
    record.value = null
  } finally {
    loading.value = false
  }
}

const beforeUpload = (file: File) => {
  if (file.size > 10 * 1024 * 1024) {
    ElMessage.warning('图片不能超过 10MB')
    return false
  }
  return true
}

/**
 * 自定义上传。
 *
 * ⚠ 用 el-upload 的默认 http-request 时，Element 内部会调 onSuccess，
 *   但**不会**触发组件的 `on-success` prop —— 所以这里在拿到 url 后
 *   直接写回表单字段，不依赖 on-success 回调。
 */
const makeUploader = (field: 'idCardFront' | 'idCardBack') => async (options: any) => {
  uploading.value = true
  try {
    const res: any = await uploadFile(options.file, (p: number) => {
      options.onProgress?.({ percent: p })
    })
    const url = res?.data?.url
    if (!url) throw new Error('上传成功但没有拿到图片地址')
    form[field] = url
    options.onSuccess(res)
  } catch (err: any) {
    options.onError?.(err)
    if (!err?.response) ElMessage.error(err?.message || '图片上传失败')
  } finally {
    uploading.value = false
  }
}

const uploadFront = makeUploader('idCardFront')
const uploadBack = makeUploader('idCardBack')

const handleFrontRemove = (file: any) => {
  const url = file?.response?.data?.url
  if (url && form.idCardFront === url) form.idCardFront = ''
}

const handleBackRemove = (file: any) => {
  const url = file?.response?.data?.url
  if (url && form.idCardBack === url) form.idCardBack = ''
}

const onSubmit = async () => {
  const realName = form.realName.trim()
  const idCardNo = form.idCardNo.trim()

  if (!realName) {
    ElMessage.warning('请输入真实姓名')
    return
  }
  if (!/^[\u4e00-\u9fa5·]{2,20}$/.test(realName)) {
    ElMessage.warning('请输入 2-20 位中文姓名')
    return
  }
  if (!/^\d{17}[\dXx]$/.test(idCardNo)) {
    ElMessage.warning('请输入 18 位有效的身份证号码')
    return
  }
  if (!form.idCardFront || !form.idCardBack) {
    ElMessage.warning('请上传身份证人像面与国徽面照片')
    return
  }
  if (uploading.value) {
    ElMessage.warning('证件照还在上传，请稍候')
    return
  }

  submitting.value = true
  try {
    const res: any = await submitRealName({
      realName,
      idCardNo,
      idCardFront: form.idCardFront,
      idCardBack: form.idCardBack,
    })
    ElMessage.success(res?.message || '提交成功，等待审核')
    await load()
  } catch {
    // 错误由拦截器提示
  } finally {
    submitting.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="rn-page">
    <header class="page-head">
      <div>
        <h1 class="rn-title">实名认证</h1>
        <p class="rn-sub">{{ statusMeta.hint }}</p>
      </div>
      <span class="rn-badge" :class="statusMeta.cls">{{ statusMeta.text }}</span>
    </header>

    <div v-if="loading" class="skeleton-wrap">
      <el-skeleton :rows="4" animated />
    </div>

    <template v-else>
      <!-- 已提交记录 -->
      <section v-if="record" class="card">
        <h2 class="card-title">认证信息</h2>
        <ul class="info-list">
          <li><span>真实姓名</span><b>{{ record.realName }}</b></li>
          <li><span>身份证号</span><b>{{ record.idCardNo || '—' }}</b></li>
          <li>
            <span>提交次数</span><b>{{ record.submitCount }} 次</b>
          </li>
          <li>
            <span>最近提交</span><b>{{ formatDateTime(record.lastSubmittedAt) }}</b>
          </li>
          <li v-if="record.reviewedAt">
            <span>审核时间</span><b>{{ formatDateTime(record.reviewedAt) }}</b>
          </li>
        </ul>

        <!-- 驳回理由：必须显眼，用户要照着改 -->
        <div v-if="status === 'rejected' && record.reviewRemark" class="reject-box">
          <b>驳回原因</b>
          <p>{{ record.reviewRemark }}</p>
        </div>

        <!-- 证件照 -->
        <div class="photo-row">
          <div class="photo-item">
            <span>人像面</span>
            <el-image
              v-if="record.idCardFront"
              :src="record.idCardFront"
              :preview-src-list="[record.idCardFront]"
              fit="cover"
              class="photo"
              preview-teleported
            />
            <span v-else class="photo-empty">未上传</span>
          </div>
          <div class="photo-item">
            <span>国徽面</span>
            <el-image
              v-if="record.idCardBack"
              :src="record.idCardBack"
              :preview-src-list="[record.idCardBack]"
              fit="cover"
              class="photo"
              preview-teleported
            />
            <span v-else class="photo-empty">未上传</span>
          </div>
        </div>

        <!-- 进度时间线 -->
        <div v-if="logs.length" class="timeline">
          <h3 class="tl-title">处理进度</h3>
          <ol class="tl-list">
            <li v-for="(l, i) in logs" :key="i" class="tl-item">
              <span class="tl-dot" :class="`is-${l.action}`"></span>
              <div class="tl-body">
                <b>{{ LOG_TEXT[l.action] || l.action }}</b>
                <span v-if="l.actorName" class="tl-actor">{{ l.actorName }}</span>
                <p v-if="l.remark" class="tl-remark">{{ l.remark }}</p>
              </div>
              <span class="tl-time">{{ formatDateTime(l.at) }}</span>
            </li>
          </ol>
        </div>
      </section>

      <!-- 提交表单 -->
      <section v-if="canSubmit" class="card">
        <h2 class="card-title">{{ record ? '重新提交认证资料' : '提交认证资料' }}</h2>

        <div class="field">
          <span class="label">真实姓名（必填）</span>
          <el-input v-model="form.realName" placeholder="请输入与身份证一致的姓名" maxlength="20" />
        </div>

        <div class="field">
          <span class="label">身份证号码（必填）</span>
          <el-input v-model="form.idCardNo" placeholder="18 位身份证号码" maxlength="18" />
        </div>

        <div class="field">
          <span class="label">身份证人像面（必填）</span>
          <el-upload
            v-model:file-list="frontList"
            :http-request="uploadFront"
            :before-upload="beforeUpload"
            :on-remove="handleFrontRemove"
            :limit="1"
            list-type="picture-card"
            accept="image/jpeg,image/png,image/gif,image/webp"
          >
            <el-icon><Plus /></el-icon>
          </el-upload>
          <p class="hint">先上传人像面，再上传国徽面；两张都要传。</p>
        </div>

        <div class="field">
          <span class="label">身份证国徽面（必填）</span>
          <el-upload
            v-model:file-list="backList"
            :http-request="uploadBack"
            :before-upload="beforeUpload"
            :on-remove="handleBackRemove"
            :limit="1"
            list-type="picture-card"
            accept="image/jpeg,image/png,image/gif,image/webp"
          >
            <el-icon><Plus /></el-icon>
          </el-upload>
        </div>

        <p class="tip">
          实名信息仅用于身份核验，平台会对证件照脱敏展示。审核通过后不可撤销。
        </p>

        <button class="btn primary submit-btn" :disabled="submitting || uploading" @click="onSubmit">
          {{ submitting ? '提交中...' : '提交认证' }}
        </button>
      </section>

      <!-- 审核中 / 已通过：只读提示 -->
      <section v-else class="card readonly">
        <p class="ro-text">
          {{
            status === 'approved'
              ? '你的实名认证已通过，无需再次提交。'
              : '资料正在审核中，暂不能重复提交。审核结果会在这里更新。'
          }}
        </p>
        <button class="btn default" @click="load">刷新状态</button>
      </section>
    </template>
  </div>
</template>

<style scoped>
.rn-page {
  padding: 4px 0 24px;
}

.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}

.rn-title {
  margin: 0;
  font-size: 20px;
  color: var(--text-1);
}

.rn-sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--text-3);
  line-height: 1.6;
}

.rn-badge {
  flex: none;
  padding: 4px 14px;
  border-radius: var(--radius-pill);
  font-size: 12px;
  font-weight: 600;
}

.rn-badge.none {
  background: rgba(148, 163, 184, 0.18);
  color: var(--text-2);
}

.rn-badge.pending {
  background: rgba(245, 158, 11, 0.14);
  color: #b45309;
}

.rn-badge.approved {
  background: rgba(34, 197, 94, 0.14);
  color: #15803d;
}

.rn-badge.rejected {
  background: rgba(239, 68, 68, 0.12);
  color: #dc2626;
}

/* 父级 Settingslayout 的 .content 已经是一张卡片，这里不再叠一层：
   只做扁平分组，多个区块之间用分割线隔开 */
.card {
  background: transparent;
  border-radius: 0;
  box-shadow: none;
  padding: 0;
  margin-bottom: 0;
}

.card + .card {
  margin-top: 26px;
  padding-top: 24px;
  border-top: 1px solid var(--border);
}

.card-title {
  margin: 0 0 14px;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
}

.skeleton-wrap {
  padding: 0;
}

.info-list {
  list-style: none;
  margin: 0 0 16px;
  padding: 0;
}

.info-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 9px 0;
  border-bottom: 1px solid var(--border);
  font-size: 14px;
}

.info-list li:last-child {
  border-bottom: none;
}

.info-list span {
  color: var(--text-3);
}

.info-list b {
  color: var(--text-1);
  font-weight: 500;
}

.reject-box {
  padding: 12px 14px;
  margin-bottom: 16px;
  background: rgba(239, 68, 68, 0.07);
  border-left: 3px solid #ef4444;
  border-radius: var(--radius-md, 8px);
}

.reject-box b {
  font-size: 13px;
  color: #dc2626;
}

.reject-box p {
  margin: 5px 0 0;
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.6;
}

.photo-row {
  display: flex;
  gap: 20px;
  margin-bottom: 16px;
}

.photo-item {
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 13px;
  color: var(--text-3);
}

.photo {
  width: 168px;
  height: 106px;
  border-radius: var(--radius-md, 8px);
}

.photo-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 168px;
  height: 106px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-md, 8px);
  background: var(--bg-card-strong);
  font-size: 12px;
}

/* ===== 时间线 ===== */
.tl-title {
  margin: 0 0 12px;
  font-size: 14px;
  color: var(--text-1);
}

.tl-list {
  list-style: none;
  margin: 0;
  padding: 0 0 0 4px;
}

.tl-item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 0 0 16px 18px;
  border-left: 2px solid var(--border);
}

.tl-item:last-child {
  border-left-color: transparent;
  padding-bottom: 0;
}

.tl-dot {
  position: absolute;
  left: -6px;
  top: 4px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--border);
}

.tl-dot.is-approve {
  background: #22c55e;
}

.tl-dot.is-reject {
  background: #ef4444;
}

.tl-dot.is-submit,
.tl-dot.is-resubmit {
  background: var(--brand);
}

.tl-body {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  color: var(--text-1);
}

.tl-actor {
  margin-left: 8px;
  font-size: 12px;
  color: var(--text-3);
}

.tl-remark {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-2);
  line-height: 1.6;
}

.tl-time {
  flex: none;
  font-size: 12px;
  color: var(--text-3);
}

/* ===== 表单 ===== */
.field {
  margin-bottom: 18px;
}

.label {
  display: block;
  margin-bottom: 7px;
  font-size: 13px;
  color: var(--text-2);
}

.hint {
  margin: 7px 0 0;
  font-size: 12px;
  color: var(--text-3);
}

.tip {
  margin: 0 0 16px;
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.6;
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

.btn.default {
  border-color: var(--border);
  background: transparent;
  color: var(--text-2);
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.submit-btn {
  width: 100%;
}

.readonly .ro-text {
  margin: 0 0 14px;
  font-size: 14px;
  color: var(--text-2);
  line-height: 1.6;
}
</style>
