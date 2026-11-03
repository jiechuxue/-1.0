<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { User, Lock, Shop, WarningFilled } from '@element-plus/icons-vue'
import authApi from '@/api/auth'
import unbanApi from '@/api/unbanApplication'
import { applyAccountScope } from '@/config/permissions'
import { saveAuth } from '@/utils/storage'

const router = useRouter()
const route = useRoute()
const formRef = ref(null)
const loading = ref(false)

const loginForm = reactive({
  username: '',
  password: ''
})

const rules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, message: '密码至少6位', trigger: 'blur' }
  ]
}

/* ================= 账号被封禁：提交解禁申请 =================
   商家被封禁后登不进商家端（登录接口回业务码 2002「账号已被封禁」），
   所以在登录页就地承接这条申诉：带着封禁理由弹出对话框，
   用**刚填好的用户名密码**现场核验身份提交，商家不必再输一遍。 */
const unbanVisible = ref(false)
const unbanSubmitting = ref(false)
const unbanFormRef = ref(null)
// 提交时要回传的身份信息（取自登录表单）
const unbanInfo = reactive({ username: '', password: '', banReason: '' })
const unbanForm = reactive({ reason: '', phone: '' })

const unbanRules = {
  reason: [{ required: true, message: '请填写申请说明', trigger: 'blur' }],
  phone: [
    {
      // 选填：空着走后端兜底（用账号手机号）。默认的 pattern 规则会把空串判成不合法
      validator: (_rule, value, callback) => {
        const v = String(value || '').trim()
        if (!v) return callback()
        return /^1[3-9]\d{9}$/.test(v)
          ? callback()
          : callback(new Error('请填写 11 位有效的手机号'))
      },
      trigger: 'blur'
    }
  ]
}

const submitUnban = async () => {
  const valid = await unbanFormRef.value?.validate().catch(() => false)
  if (!valid || unbanSubmitting.value) return
  unbanSubmitting.value = true
  try {
    const res = await unbanApi.apply({
      username: unbanInfo.username,
      password: unbanInfo.password,
      reason: unbanForm.reason.trim(),
      phone: unbanForm.phone.trim() || undefined
    })
    unbanVisible.value = false
    ElMessage.success(
      `解禁申请已提交（单号 ${res?.applicationNo || '—'}），请等待管理员审核`
    )
  } catch (e) {
    // 错误提示由响应拦截器统一处理（如「已提交过申请，请等待审核」）
  } finally {
    unbanSubmitting.value = false
  }
}

const handleLogin = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return
    loading.value = true
    try {
      const res = await authApi.login({
        username: loginForm.username,
        password: loginForm.password,
        clientType: 'merchant'
      })
      // 响应拦截器已解包，res 即 data 字段
      // 统一走 storage 层（带 macher. 前缀），避免与同源买家端的 token 互相覆盖
      saveAuth({
        accessToken: res.accessToken,
        userId: res.user.id,
        // 「有效商家 id」：店主 = 自己，员工账号 = 所属店主。
        // 各页按它拉本店数据（商品/订单/售后/会话），不能用 userId
        merchantId: res.user.merchantId ?? res.user.id,
        username: res.user.username
      })
      // 身份 + 权限：员工据此只看到被授权的模块（店主专属的「店员管理」也只有店主能进）
      applyAccountScope(res.user)
      ElMessage.success('登录成功')
      // 支持 redirect 回跳
      const redirect = route.query.redirect
      router.push(redirect || '/merchant/dashboard')
    } catch (e) {
      // 账号已被封禁（业务码 2002）：带着封禁理由弹出「提交解禁申请」对话框。
      // 2002 在响应拦截器里被刻意跳过红条提示 —— 对话框本身就把话说清楚了。
      if (e?.code === 2002 || e?.data?.banned) {
        unbanInfo.username = loginForm.username
        unbanInfo.password = loginForm.password
        unbanInfo.banReason = e?.data?.banReason || ''
        unbanForm.reason = ''
        unbanForm.phone = ''
        unbanVisible.value = true
        // destroy-on-close 下表单是重新挂载的，清掉上一次可能残留的校验态
        unbanFormRef.value?.clearValidate?.()
      }
    } finally {
      loading.value = false
    }
  })
}

/* ================= 从用户端「入驻申请通过」的链接过来 =================
   用户端给的链接指向的是商家端**注册页**（带 ?code=专属注册码&phone=申请手机号）。
   万一有人把地址改成登录页、或链接被中间跳转落到这里，就自动转到注册页并透传参数，
   别让人自己再找一遍入口。 */
const hasApplyCode = computed(() => Boolean(String(route.query.code || '').trim()))

// 「立即注册」也跟着透传申请参数，两个入口行为一致
const registerLink = computed(() => {
  const query = {}
  const code = String(route.query.code || '').trim()
  const phone = String(route.query.phone || '').trim()
  if (code) query.code = code
  if (phone) query.phone = phone
  return { path: '/register', query }
})

onMounted(() => {
  if (hasApplyCode.value) {
    router.replace(registerLink.value)
  }
})
</script>

<template>
  <div class="login-container">
    <div class="auth-shell">
      <aside class="auth-intro">
        <span class="intro-label">商家工作台</span>
        <div class="intro-mark"><el-icon><Shop /></el-icon></div>
        <h2>把每一次经营，<br />都变成增长。</h2>
        <p>订单、商品与店铺数据，<br />在一个清晰的工作台里掌握。</p>
        <div class="intro-line"></div>
        <span class="intro-caption">MERA MERCHANT · 2026</span>
      </aside>
    <div class="login-card">
      <div class="login-header">
        <div class="logo-badge">
          <el-icon><Shop /></el-icon>
        </div>
        <span class="brand-kicker">MERA · MERCHANT</span>
        <h1 class="login-title">商家管理系统</h1>
        <p class="login-subtitle">商家登录入口</p>
      </div>

      <el-form
        ref="formRef"
        :model="loginForm"
        :rules="rules"
        size="large"
        @keyup.enter="handleLogin"
      >
        <el-form-item prop="username">
          <el-input
            v-model="loginForm.username"
            placeholder="请输入用户名"
            :prefix-icon="User"
            clearable
          />
        </el-form-item>
        <el-form-item prop="password">
          <el-input
            v-model="loginForm.password"
            type="password"
            placeholder="请输入密码"
            :prefix-icon="Lock"
            show-password
            clearable
          />
        </el-form-item>
        <el-form-item>
          <el-button
            type="primary"
            class="login-btn"
            :loading="loading"
            @click="handleLogin"
          >
            登 录
          </el-button>
        </el-form-item>
      </el-form>

      <div class="login-footer">
        <span>还没有商家账号？</span>
        <router-link :to="registerLink" class="register-link">立即注册</router-link>
      </div>
    </div>
    </div>

    <!-- 账号被封禁：就地提交解禁申请（弹窗 teleport 到 body，样式见下方 scoped 规则） -->
    <el-dialog
      v-model="unbanVisible"
      width="480px"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
      class="unban-dialog"
    >
      <template #header>
        <div class="unban-header">
          <el-icon class="unban-icon"><WarningFilled /></el-icon>
          <div class="unban-titles">
            <h3>账号已被封禁</h3>
            <p>暂时无法登录商家端，可在此提交解禁申请</p>
          </div>
        </div>
      </template>

      <div class="unban-reason">
        <span class="unban-reason-label">封禁理由</span>
        <p class="unban-reason-text">
          {{ unbanInfo.banReason || '管理员未填写具体理由' }}
        </p>
      </div>

      <el-form
        ref="unbanFormRef"
        :model="unbanForm"
        :rules="unbanRules"
        label-position="top"
      >
        <el-form-item label="申请说明" prop="reason">
          <el-input
            v-model="unbanForm.reason"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
            placeholder="说明整改情况或申诉理由，管理员会据此审核"
          />
        </el-form-item>
        <el-form-item label="联系电话（选填）" prop="phone">
          <el-input
            v-model="unbanForm.phone"
            maxlength="11"
            placeholder="便于管理员联系你，留空则使用账号手机号"
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="unbanVisible = false">关闭</el-button>
        <el-button type="primary" :loading="unbanSubmitting" @click="submitUnban">
          提交解禁申请
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.login-container {
  height: 100vh;
  min-height: 620px;
  padding: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, var(--c-ink-2) 0%, #002140 100%);
  position: relative;
  overflow: hidden;
}

.login-container::before {
  content: '';
  position: absolute;
  inset: 0;
  opacity: 0.24;
  background-image: linear-gradient(rgba(255, 255, 255, 0.1) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.1) 1px, transparent 1px);
  background-size: 46px 46px;
  mask-image: linear-gradient(135deg, black, transparent 72%);
}

.login-container::after {
  content: '';
  position: absolute;
  width: 620px;
  height: 620px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 184, 108, 0.24), transparent 66%);
  bottom: -310px;
  right: -230px;
}

.login-card {
  width: min(100%, 430px);
  padding: 48px 46px 34px;
  background: var(--surface);
  border: 1px solid rgba(255, 255, 255, 0.65);
  border-radius: 24px;
  box-shadow: 0 26px 70px rgba(0, 21, 41, 0.3);
  position: relative;
  z-index: 1;
  animation: card-in 0.6s ease both;
}

.auth-shell {
  display: flex;
  width: min(100%, 850px);
  min-height: 548px;
  border-radius: 28px;
  overflow: hidden;
  box-shadow: 0 26px 70px rgba(6, 35, 30, 0.3);
  animation: card-in 0.6s ease both;
}

.auth-intro {
  width: 390px;
  padding: 48px 42px;
  color: #fffdf9;
  background: var(--c-ink);
  position: relative;
  overflow: hidden;
}

.auth-intro::after {
  content: '';
  position: absolute;
  width: 260px;
  height: 260px;
  right: -100px;
  bottom: -85px;
  border: 1px solid rgba(64, 158, 255, 0.42);
  border-radius: 50%;
  box-shadow: 0 0 0 22px rgba(64, 158, 255, 0.08), 0 0 0 44px rgba(64, 158, 255, 0.06);
}

.intro-label, .intro-caption {
  font-size: calc(10px * var(--fs-scale));
  font-weight: 800;
  letter-spacing: 2px;
  color: #7cc4ff;
}

.intro-mark {
  width: 44px;
  height: 44px;
  margin: 102px 0 24px;
  display: grid;
  place-items: center;
  color: #ffffff;
  background: linear-gradient(135deg, var(--c-brand-bright), #28b4ff);
  border-radius: 14px 14px 14px 4px;
  font-size: calc(23px * var(--fs-scale));
}

.auth-intro h2 {
  margin: 0;
  color: #fffdf9;
  font-size: calc(31px * var(--fs-scale));
  line-height: 1.35;
  letter-spacing: 1px;
}

.auth-intro p {
  margin: 20px 0 0;
  color: rgba(255, 253, 249, 0.72);
  font-size: calc(14px * var(--fs-scale));
  line-height: 1.9;
}

.intro-line {
  width: 42px;
  height: 3px;
  margin: 34px 0 16px;
  background: var(--c-brand-bright);
}

.login-header {
  text-align: center;
  margin-bottom: 30px;
}

.logo-badge {
  width: 58px;
  height: 58px;
  margin: 0 auto 18px;
  border-radius: 18px 18px 18px 6px;
  background: linear-gradient(135deg, var(--c-brand-bright), #28b4ff);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: calc(29px * var(--fs-scale));
  box-shadow: 7px 7px 0 #ffd19b;
}

.brand-kicker {
  display: block;
  color: var(--c-brand);
  font-size: calc(10px * var(--fs-scale));
  font-weight: 800;
  letter-spacing: 2.6px;
  margin-bottom: 10px;
}

.login-title {
  font-size: calc(27px * var(--fs-scale));
  line-height: 1.2;
  color: var(--c-ink-2);
  margin: 0 0 9px;
  letter-spacing: 1px;
}

.login-subtitle {
  font-size: calc(14px * var(--fs-scale));
  color: #89948f;
  margin: 0;
}

:deep(.el-form-item) {
  margin-bottom: 21px;
}

:deep(.el-input__wrapper) {
  min-height: 48px;
  padding: 1px 15px;
  background: #f5f7fa;
  border: 1px solid transparent;
  border-radius: 12px;
  box-shadow: none;
  transition: 0.2s ease;
}

:deep(.el-input__wrapper:hover),
:deep(.el-input__wrapper.is-focus) {
  background: #fff;
  border-color: var(--c-brand-bright);
  box-shadow: 0 0 0 3px rgba(64, 158, 255, 0.12);
}

:deep(.el-input__inner) {
  color: var(--c-ink-2);
}

.login-btn {
  width: 100%;
  margin-top: 4px;
  background: linear-gradient(135deg, var(--c-brand-bright), var(--c-brand));
  border: none;
  height: 50px;
  border-radius: 12px;
  font-size: calc(16px * var(--fs-scale));
  letter-spacing: 4px;
  font-weight: 700;
  transition: 0.25s ease;
}

.login-btn:hover {
  transform: translateY(-2px);
  background: var(--c-brand);
  box-shadow: 0 10px 22px rgba(47, 128, 237, 0.3);
}

.login-footer {
  text-align: center;
  font-size: calc(14px * var(--fs-scale));
  color: #89948f;
  margin-top: 23px;
}

.register-link {
  color: var(--c-brand);
  text-decoration: none;
  margin-left: 4px;
  font-weight: 700;
}

.register-link:hover {
  text-decoration: underline;
}

@keyframes card-in {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}

/* ---------- 账号被封禁 / 解禁申请弹窗 ----------
   弹窗虽然 teleport 到 body，但下面这些类都写在模板里，
   编译期会带上本组件的 data-v 属性，所以 scoped 依然命中；
   只有 Element 组件内部的类（如 .el-dialog__header）需要全局样式兜底，
   这里刻意不去改它们，用默认观感。 */
.unban-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.unban-icon {
  font-size: calc(30px * var(--fs-scale));
  color: #e8544f;
  flex-shrink: 0;
}

.unban-titles {
  min-width: 0;
}

.unban-titles h3 {
  margin: 0 0 3px;
  font-size: calc(17px * var(--fs-scale));
  font-weight: 700;
  color: var(--c-ink-2);
}

.unban-titles p {
  margin: 0;
  font-size: calc(12.5px * var(--fs-scale));
  color: #89948f;
}

.unban-reason {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px 14px;
  margin-bottom: 18px;
  border-radius: 10px;
  background: #fef5f4;
  border: 1px solid #fbdcd8;
}

.unban-reason-label {
  flex-shrink: 0;
  font-size: calc(12.5px * var(--fs-scale));
  font-weight: 700;
  color: #d94a44;
  line-height: 1.6;
}

.unban-reason-text {
  margin: 0;
  font-size: calc(12.5px * var(--fs-scale));
  color: #7a4a47;
  line-height: 1.6;
  word-break: break-word;
}

@media (max-width: 520px) {
  .login-container { padding: 0 16px; align-items: flex-start; }
  .auth-shell { min-height: auto; }
  .auth-intro { display: none; }
  .login-card { margin-top: 15vh; padding: 38px 24px 28px; }
}
</style>
