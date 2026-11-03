<script setup>
import { computed, onMounted, ref, reactive } from 'vue'
import { ElMessage } from 'element-plus'
import { Shop, CopyDocument, Clock, CircleCheck, CircleClose, TopRight } from '@element-plus/icons-vue'
import { getScale, setScale, SCALE_PRESETS } from '@/utils/display'
import { getTheme, setTheme } from '@/utils/theme'
import { formatDateTime } from '@/utils/format'
import { CATEGORIES } from '@/config/categories'
import { applyMerchant, getMyMerchantApplications } from '@/api/merchantApplication'
import { buildMerchantLoginUrl } from '@/config/merchantPortal'

/** 当前选中的页面大小档位（0-2 的索引或直接存 value） */
const current = ref(1)
const presetByValue = (v) => SCALE_PRESETS.find((p) => p.value === v) || SCALE_PRESETS[1]

const theme = ref('light')

const THEME_OPTIONS = [
  { label: '浅色', value: 'light' },
  { label: '深色', value: 'dark' },
]

onMounted(() => {
  current.value = presetByValue(getScale()).value
  theme.value = getTheme()
  loadApplications()
})

const onChangeScale = (value) => {
  current.value = value
  setScale(value)
}

const onChangeTheme = (value) => {
  theme.value = setTheme(value)
}

/* ==================== 商家入驻 ==================== */
// 后端 /merchant-applications/mine 按当前账号收口；列表按时间倒序，
// 最新一条就是「当前状态」，历史记录留作痕迹（被驳回后重新提交会新增一条）。
const applications = ref([])
const loadingApps = ref(false)

const latest = computed(() => applications.value[0] || null)

const STATUS_META = {
  pending: { label: '审核中', type: 'warning', icon: Clock },
  approved: { label: '已通过', type: 'success', icon: CircleCheck },
  rejected: { label: '已驳回', type: 'danger', icon: CircleClose },
}

const statusMeta = computed(
  () => STATUS_META[latest.value?.status] || { label: '未申请', type: 'info', icon: Shop },
)

const loadApplications = async () => {
  loadingApps.value = true
  try {
    const res = await getMyMerchantApplications()
    applications.value = Array.isArray(res.data?.list) ? res.data.list : []
  } catch (e) {
    // 拉不到就按「未申请」展示，不打断设置页其他功能
    applications.value = []
  } finally {
    loadingApps.value = false
  }
}

/* ---------- 申请表单 ---------- */
const applyVisible = ref(false)
const submitting = ref(false)
const applyFormRef = ref()

const applyForm = reactive({
  shopName: '',
  contactName: '',
  realName: '',
  phone: '',
  category: '',
  intro: '',
})

const applyRules = {
  shopName: [{ required: true, message: '请填写店铺名称', trigger: 'blur' }],
  contactName: [{ required: true, message: '请填写联系人', trigger: 'blur' }],
  // 实名：开店主体本人的真实姓名，审核通过后注册成店主时会带到店主账号上，
  // 管理端核对身份看的就是它 —— 所以是必填，且跟着后端同一套规则校验
  realName: [
    { required: true, message: '请填写实名', trigger: 'blur' },
    { min: 2, max: 20, message: '实名 2 ~ 20 个字', trigger: 'blur' },
    {
      pattern: /^[\u4e00-\u9fa5a-zA-Z·\s]+$/,
      message: '实名请填写中文或英文真实姓名',
      trigger: 'blur',
    },
  ],
  phone: [
    { required: true, message: '请填写联系电话', trigger: 'blur' },
    // 后端 @Matches(/^1[3-9]\d{9}$/)：前端先兜住，别让用户白跑一趟接口
    { pattern: /^1[3-9]\d{9}$/, message: '请输入 11 位有效的手机号', trigger: 'blur' },
  ],
  category: [{ required: true, message: '请选择主营类目', trigger: 'change' }],
}

const openApply = () => {
  applyForm.shopName = ''
  applyForm.contactName = ''
  applyForm.realName = ''
  applyForm.phone = ''
  applyForm.category = ''
  applyForm.intro = ''
  applyVisible.value = true
}

const submitApply = async () => {
  const valid = await applyFormRef.value?.validate().catch(() => false)
  if (!valid || submitting.value) return

  submitting.value = true
  try {
    const res = await applyMerchant({
      shopName: applyForm.shopName.trim(),
      contactName: applyForm.contactName.trim(),
      realName: applyForm.realName.trim(),
      phone: applyForm.phone.trim(),
      category: applyForm.category,
      // 空串不发：后端 @IsOptional + @Transform，传 undefined 最干净
      intro: applyForm.intro.trim() || undefined,
    })
    ElMessage.success(res?.message || '申请已提交，请等待管理员审核')
    applyVisible.value = false
    await loadApplications()
  } catch (e) {
    // 失败提示（含「已有申请在审核中」这类）由响应拦截器统一弹出
  } finally {
    submitting.value = false
  }
}

/* ---------- 复制注册码 ---------- */
const copyCode = async (code) => {
  if (!code) return
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(code)
    } else {
      const input = document.createElement('textarea')
      input.value = code
      input.style.position = 'fixed'
      input.style.opacity = '0'
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      document.body.removeChild(input)
    }
    ElMessage.success(`注册码已复制：${code}`)
  } catch (e) {
    ElMessage.warning('复制失败，请手动选中复制')
  }
}

/* ---------- 去商家端登录 ---------- */
// 申请通过后给一个直达链接：落到商家端登录页。商家从登录页底部「立即注册」入口
// 继续完成开店注册（注册时手机号必须与申请时填写的保持一致，后端强校验）。
const loginUrl = buildMerchantLoginUrl()

const openMerchantLogin = () => {
  const url = loginUrl.value
  // 新窗口打开，用户端这页不丢；被浏览器拦截时退回当前窗口跳转
  const opened = window.open(url, '_blank', 'noopener')
  if (!opened) window.location.href = url
}
</script>

<template>
  <div class="general-page">
    <div class="settings-header">
      <h2>通用设置</h2>
      <span>显示与界面偏好</span>
    </div>

    <section class="pref-card">
      <div class="pref-row">
        <div class="pref-text">
          <strong>页面大小</strong>
          <span>调整整个页面的显示比例，设置后立即生效</span>
        </div>
        <el-radio-group v-model="current" @change="onChangeScale">
          <el-radio-button v-for="p in SCALE_PRESETS" :key="p.value" :value="p.value">
            {{ p.label }}
          </el-radio-button>
        </el-radio-group>
      </div>

      <div class="pref-row is-split">
        <div class="pref-text">
          <strong>深色模式</strong>
          <span>切换页面深色 / 浅色外观</span>
        </div>
        <el-radio-group v-model="theme" @change="onChangeTheme">
          <el-radio-button v-for="t in THEME_OPTIONS" :key="t.value" :value="t.value">
            {{ t.label }}
          </el-radio-button>
        </el-radio-group>
      </div>
    </section>

    <!-- ============ 商家入驻 ============ -->
    <section class="merchant-card">
      <div class="card-head">
        <div class="card-head-text">
          <strong>商家入驻</strong>
          <span>申请开店铺，审核通过后凭注册码到商家端完成注册</span>
        </div>
        <el-tag :type="statusMeta.type" effect="light" size="small">{{ statusMeta.label }}</el-tag>
      </div>

      <div v-loading="loadingApps" class="card-body">
        <!-- ① 还没申请过 -->
        <template v-if="!latest">
          <p class="card-line">
            你可以申请成为入驻商家：提交店铺资料后由管理员审核，通过后会发放一枚专属注册码，
            用它到<strong>商家端注册页</strong>完成注册即可开店。
          </p>
          <el-button type="primary" :icon="Shop" @click="openApply">申请注册商家</el-button>
        </template>

        <!-- ② 审核中 -->
        <template v-else-if="latest.status === 'pending'">
          <ul class="info-list">
            <li><span>申请单号</span><b class="mono">{{ latest.applicationNo }}</b></li>
            <li><span>店铺名称</span><b>{{ latest.shopName }}</b></li>
            <li><span>实名</span><b>{{ latest.realName || '—' }}</b></li>
            <li><span>提交时间</span><b>{{ formatDateTime(latest.createdAt) }}</b></li>
          </ul>
          <p class="card-note is-wait">管理员正在审核，结果出来后这里会显示注册码，也会出现在你的消息里。</p>
        </template>

        <!-- ③ 已通过 -->
        <template v-else-if="latest.status === 'approved'">
          <div class="code-box">
            <div class="code-label">你的商家注册码</div>
            <div class="code-row">
              <span class="code-value">{{ latest.grantedCode }}</span>
              <el-button
                type="primary"
                link
                :icon="CopyDocument"
                @click="copyCode(latest.grantedCode)"
              >
                复制
              </el-button>
            </div>
            <p v-if="latest.codeUsedAt" class="code-used">
              该注册码已于 {{ formatDateTime(latest.codeUsedAt) }} 使用，一次性码用后即失效。
            </p>
            <p v-else class="code-tip">
              一次性注册码，仅限<strong>申请人本人</strong>使用 —— 注册时校验申请手机号，请勿外传。
            </p>
          </div>

          <!-- 码还没用掉才给入口：用过之后点进去只会撞「注册码不正确」 -->
          <div v-if="!latest.codeUsedAt" class="portal-row">
            <el-button type="primary" :icon="TopRight" @click="openMerchantLogin">
              去商家端登录
            </el-button>
            <span class="portal-hint">前往商家端登录页</span>
          </div>

          <ul class="steps">
            <li>点上面的按钮打开<strong>商家端登录页</strong>，从「立即注册」入口继续</li>
            <li>
              填写注册码与手机号完成开店，手机号必须与申请时的
              <strong>{{ latest.phone }}</strong> 一致，否则无法通过校验
            </li>
            <li>
              设置用户名与密码提交，该账号即为<strong>本店店主</strong>，之后即可直接登录商家端管理店铺
            </li>
          </ul>
        </template>

        <!-- ④ 已驳回 -->
        <template v-else>
          <ul class="info-list">
            <li><span>申请单号</span><b class="mono">{{ latest.applicationNo }}</b></li>
            <li><span>店铺名称</span><b>{{ latest.shopName }}</b></li>
            <li><span>实名</span><b>{{ latest.realName || '—' }}</b></li>
            <li><span>审核时间</span><b>{{ formatDateTime(latest.reviewedAt) }}</b></li>
          </ul>
          <div class="reject-box">
            <span class="reject-label">驳回理由</span>
            <p class="reject-text">{{ latest.reviewRemark || '未填写理由' }}</p>
          </div>
          <el-button type="primary" plain :icon="Shop" @click="openApply">修改资料重新申请</el-button>
        </template>
      </div>
    </section>

    <!-- 申请表单弹窗 -->
    <el-dialog
      v-model="applyVisible"
      title="申请注册商家"
      width="520px"
      align-center
      destroy-on-close
      class="apply-dialog"
    >
      <p class="apply-intro">
        填写店铺资料提交申请，管理员审核通过后会给你一枚专属注册码，凭码到商家端完成注册。
      </p>
      <el-form
        ref="applyFormRef"
        :model="applyForm"
        :rules="applyRules"
        label-width="88px"
        class="apply-form"
      >
        <el-form-item label="店铺名称" prop="shopName">
          <el-input v-model="applyForm.shopName" maxlength="50" placeholder="例如：星河数码专营店" />
        </el-form-item>
        <el-form-item label="联系人" prop="contactName">
          <el-input v-model="applyForm.contactName" maxlength="20" placeholder="请填写联系人姓名" />
        </el-form-item>
        <!-- 实名：与「联系人」不是一回事 —— 联系人是「有事找谁」，实名是开店这个人，
             审核通过后注册成店主时会自动带到店主账号上（管理端据此核对身份） -->
        <el-form-item label="实名" prop="realName">
          <el-input v-model="applyForm.realName" maxlength="20" placeholder="请填写本人真实姓名" />
        </el-form-item>
        <el-form-item label="联系电话" prop="phone">
          <el-input v-model="applyForm.phone" maxlength="11" placeholder="11 位手机号" />
        </el-form-item>
        <el-form-item label="主营类目" prop="category">
          <el-select v-model="applyForm.category" placeholder="请选择主营类目" style="width: 100%">
            <el-option v-for="c in CATEGORIES" :key="c.name" :label="c.short" :value="c.short" />
          </el-select>
        </el-form-item>
        <el-form-item label="店铺简介" prop="intro">
          <el-input
            v-model="applyForm.intro"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            placeholder="选填：经营品类、货源优势等"
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="applyVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitApply">提交申请</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.general-page {
  width: 100%;
}

.settings-header {
  margin-bottom: 22px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--border);
}

.settings-header h2 {
  margin: 0;
  font-size: 21px;
  line-height: 1.4;
  color: var(--text-1);
}

.settings-header span {
  display: block;
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-3);
}

.pref-card {
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 6px 0;
}

.pref-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 16px 18px;
}

.pref-text strong {
  display: block;
  font-size: 14px;
  color: var(--text-1);
}

.pref-text span {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-3);
}

.pref-row.is-split {
  border-top: 1px solid var(--border);
}

/* ===== 商家入驻卡 ===== */
.merchant-card {
  margin-top: 20px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  background: var(--brand-soft);
  border-bottom: 1px solid var(--border);
}

.card-head-text {
  min-width: 0;
}

.card-head-text strong {
  display: block;
  font-size: 14px;
  color: var(--text-1);
}

.card-head-text span {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-3);
}

.card-body {
  padding: 16px 18px 18px;
  /* 加载态骨架高度约为一行，避免切换时高度跳动 */
  min-height: 96px;
}

.card-line {
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.8;
  color: var(--text-2);
}

.card-line strong {
  color: var(--text-1);
}

.card-note {
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-3);
}

.card-note.is-wait {
  color: #b88230;
}

.info-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.info-list li {
  display: flex;
  gap: 10px;
  padding: 5px 0;
  font-size: 13px;
}

.info-list span {
  flex: 0 0 72px;
  color: var(--text-3);
}

.info-list b {
  min-width: 0;
  font-weight: 500;
  color: var(--text-1);
  word-break: break-all;
}

.mono {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  letter-spacing: 0.5px;
}

/* 注册码块 */
.code-box {
  padding: 12px 14px;
  border-radius: var(--radius);
  background: var(--brand-soft);
  border: 1px dashed rgba(37, 99, 235, 0.35);
}

.code-label {
  font-size: 12px;
  color: var(--text-3);
}

.code-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 4px;
}

.code-value {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 2px;
  color: var(--brand);
  word-break: break-all;
}

.code-tip,
.code-used {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}

.code-used {
  color: #b88230;
}

.steps {
  margin: 14px 0 0;
  padding-left: 18px;
  font-size: 13px;
  line-height: 1.9;
  color: var(--text-2);
}

.steps strong {
  color: var(--text-1);
}

/* 去商家端注册：按钮 + 一行说明（窄屏自动换行，不撑宽容器） */
.portal-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
}

.portal-hint {
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}

/* 驳回理由 */
.reject-box {
  margin: 12px 0 14px;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: rgba(245, 108, 108, 0.08);
  border-left: 3px solid var(--price);
}

.reject-label {
  font-size: 12px;
  color: var(--text-3);
}

.reject-text {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-1);
  word-break: break-all;
}

.apply-intro {
  margin: 0 0 16px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-3);
}

@media (max-width: 520px) {
  .pref-row {
    align-items: flex-start;
    flex-direction: column;
  }

  .card-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .info-list span {
    flex-basis: 64px;
  }
}
</style>
