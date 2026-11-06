<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Shop, CopyDocument, Clock, CircleCheck, CircleClose, TopRight } from '@element-plus/icons-vue'
import { getScale, setScale, SCALE_PRESETS } from '@/utils/display'
import { getTheme, setTheme } from '@/utils/theme'
import { formatDateTime } from '@/utils/format'
import { getMyMerchantApplications } from '@/api/merchantApplication'
import { buildMerchantLoginUrl } from '@/config/merchantPortal'

const router = useRouter()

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

/* ---------- 申请入口 ---------- */
// 申请表单已拆到独立页面：/set/merchant-apply（原弹窗内容原样搬过去）
const openApply = () => router.push('/set/merchant-apply')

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
// 申请通过后给一个直达链接：落到商家端登录页。申请人用**提交申请时的用户账号**登录，
// 系统识别到入驻申请后，现场校验注册码并设置新的商家账号（原账号保持不变、两账号自动绑定）。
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
          <span>申请开店铺，审核通过后用申请账号登录商家端完成开通</span>
        </div>
        <el-tag :type="statusMeta.type" effect="light" size="small">{{ statusMeta.label }}</el-tag>
      </div>

      <div v-loading="loadingApps" class="card-body">
        <!-- ① 还没申请过 -->
        <template v-if="!latest">
          <p class="card-line">
            你可以申请成为入驻商家：提交店铺资料后由管理员审核，通过后会发放一枚专属注册码，
            用提交申请时的账号登录<strong>商家端</strong>，按提示校验注册码即可开通商家。
          </p>
          <el-button type="primary" :icon="Shop" @click="openApply">申请注册商家</el-button>
        </template>

        <!-- ② 审核中 -->
        <template v-else-if="latest.status === 'pending'">
          <ul class="info-list">
            <li><span>申请单号</span><b class="mono">{{ latest.applicationNo }}</b></li>
            <li><span>店铺名称</span><b>{{ latest.shopName }}</b></li>
            <li><span>信用代码</span><b class="mono">{{ latest.creditCode || '—' }}</b></li>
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
              一次性注册码，仅限<strong>申请人本人</strong>使用 —— 开通时校验注册码，请勿外传。
            </p>
          </div>

          <!-- 码还没用掉才给入口：用过之后就是普通用户账号，登录商家端会提示无权限 -->
          <div v-if="!latest.codeUsedAt" class="portal-row">
            <el-button type="primary" :icon="TopRight" @click="openMerchantLogin">
              去商家端登录
            </el-button>
            <span class="portal-hint">前往商家端登录页</span>
          </div>

          <ul class="steps">
            <li>点上面的按钮打开<strong>商家端登录页</strong>，用提交申请时的用户账号登录</li>
            <li>
              登录后系统识别到入驻申请，<strong>密码框下方会出现注册码输入框</strong>，填入
              <strong>{{ latest.grantedCode }}</strong>
            </li>
            <li>
              校验通过后自动开通商家账号（系统生成新的商家登录名，密码沿用原账号）；
              <strong>原用户账号保持不变</strong>，仍可登录用户端，两个账号自动绑定
            </li>
          </ul>
        </template>

        <!-- ④ 已驳回 -->
        <template v-else>
          <ul class="info-list">
            <li><span>申请单号</span><b class="mono">{{ latest.applicationNo }}</b></li>
            <li><span>店铺名称</span><b>{{ latest.shopName }}</b></li>
            <li><span>信用代码</span><b class="mono">{{ latest.creditCode || '—' }}</b></li>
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
