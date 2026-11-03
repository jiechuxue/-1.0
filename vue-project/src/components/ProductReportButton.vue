<script setup lang="ts">
/**
 * 举报商品 —— 悬浮工具组里位于「客服」上方的那颗（见 FloatingTools.vue）。
 * ---------------------------------------------------------------------------
 * 点一下弹「举报商品」的对话框：买家就违规商品（虚假宣传 / 假冒 / 违禁品等）
 * 选一个类型、可填补充说明后提交。仅在商品详情页（/Detail?id=...）出现，
 * productId 直接取自 URL。未登录先走登录，登录完成仍落回详情页。
 */
import { useRoute, useRouter } from 'vue-router'
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Warning } from '@element-plus/icons-vue'
import { submitProductReport } from '@/api/productReport'
import { isLoggedIn, loginTarget } from '@/utils/auth'

const route = useRoute()
const router = useRouter()

// 举报类型白名单 —— 必须与后端 CreateProductReportDto 的 PRODUCT_REPORT_REASONS 保持一致。
// 中文短文案直接落库展示，别在两端各维护一套 key→label 映射。
const REPORT_REASONS = [
  '虚假宣传/与描述不符',
  '假冒/侵权',
  '违禁品',
  '违法违规内容',
  '欺诈/诱导交易',
  '其他',
]

const reportVisible = ref(false)
const reportSubmitting = ref(false)
// 已举报过：灰掉按钮，避免反复刷单（后端也有 same-pending 校验兜底）
const reported = ref(false)
const reportForm = reactive({ reason: '', detail: '' })

const productId = () => Number(route.query.id)

const openReport = () => {
  if (!isLoggedIn()) {
    ElMessage.warning('请先登录后再操作')
    router.push(loginTarget(route.fullPath))
    return
  }
  if (reported.value) {
    ElMessage.info('你已举报过该商品，请等待工作人员处理')
    return
  }
  if (!productId()) {
    ElMessage.warning('商品信息有误，无法举报')
    return
  }
  reportForm.reason = ''
  reportForm.detail = ''
  reportVisible.value = true
}

const submitReport = async () => {
  if (!reportForm.reason) {
    ElMessage.warning('请选择举报类型')
    return
  }
  reportSubmitting.value = true
  try {
    const res: any = await submitProductReport({
      productId: productId(),
      reason: reportForm.reason,
      // 空串不发：后端 @IsOptional + @Transform 兜底，前端也保持干净
      detail: reportForm.detail.trim() || undefined,
    })
    ElMessage.success(res?.message || '举报已提交')
    reported.value = true
    reportVisible.value = false
  } catch (err: any) {
    // 业务错误已由请求拦截器统一弹出；网络异常这里兜一层
    if (!err?.response) ElMessage.error(err?.message || '举报提交失败')
  } finally {
    reportSubmitting.value = false
  }
}
</script>

<template>
  <!-- 外观不在这里写：圆形、白底、描边、hover / active / 焦点环统一由
       FloatingTools 的 .tool-btn 提供；is-reported 态由下面的本地样式接管 -->
  <button
    type="button"
    class="tool-btn"
    :class="{ 'is-reported': reported }"
    :aria-label="reported ? '已举报该商品' : '举报该商品'"
    :title="reported ? '已举报' : '举报'"
    @click="openReport"
  >
    <el-icon :size="18"><Warning /></el-icon>
  </button>

  <!-- 举报商品弹窗（teleport 到 body） -->
  <el-dialog
    v-model="reportVisible"
    title="举报商品"
    width="480px"
    align-center
    destroy-on-close
    class="report-dialog"
  >
    <div class="report-write">
      <p class="report-tip">
        如遇虚假宣传、假冒伪劣、违禁品等违规情况，请如实反映，工作人员会尽快核实处理。
      </p>
      <div class="rw-row rw-col">
        <span class="rw-label">举报类型</span>
        <div class="report-reasons">
          <button
            v-for="r in REPORT_REASONS"
            :key="r"
            type="button"
            class="report-reason"
            :class="{ active: reportForm.reason === r }"
            @click="reportForm.reason = r"
          >
            {{ r }}
          </button>
        </div>
      </div>
      <div class="rw-row rw-col">
        <span class="rw-label">补充说明</span>
        <el-input
          v-model="reportForm.detail"
          type="textarea"
          :rows="4"
          maxlength="500"
          show-word-limit
          placeholder="选填：简单描述具体情况（最多 500 字）"
        />
      </div>
    </div>
    <template #footer>
      <el-button @click="reportVisible = false">取消</el-button>
      <el-button
        type="danger"
        :loading="reportSubmitting"
        :disabled="reportSubmitting"
        @click="submitReport"
      >
        提交举报
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.report-write {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.rw-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.rw-row.rw-col {
  align-items: flex-start;
  flex-direction: column;
  gap: 8px;
}

.rw-label {
  flex: none;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
}

.report-tip {
  margin: 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(239, 68, 68, 0.06);
  border: 1px solid rgba(239, 68, 68, 0.16);
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.7;
}

.report-reasons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.report-reason {
  padding: 6px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-pill);
  background: var(--bg-card-strong);
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.5;
  cursor: pointer;
  transition: color 0.2s, border-color 0.2s, background 0.2s;
}

.report-reason:hover {
  color: var(--price);
  border-color: var(--price);
}

.report-reason.active {
  color: #fff;
  background: var(--price);
  border-color: var(--price);
  font-weight: 600;
}

.report-reason:focus-visible {
  outline: 2px solid var(--price);
  outline-offset: 2px;
}

/* 已举报：灰化禁用（覆盖 FloatingTools 的 .tool-btn hover 上浮） */
.tool-btn.is-reported {
  color: var(--border-strong);
  cursor: not-allowed;
  box-shadow: none;
  border-color: var(--border);
}

.tool-btn.is-reported:hover {
  color: var(--border-strong);
  border-color: var(--border);
  box-shadow: none;
  transform: none;
}

.tool-btn.is-reported:active {
  transform: none;
}
</style>