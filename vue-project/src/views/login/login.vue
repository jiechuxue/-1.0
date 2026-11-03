<script setup>
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Lock, Phone, User, WarningFilled } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import api from '@/api/auth'
import { useUserStore } from '@/stores/user'
import AuthShell from '@/components/AuthShell.vue'
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  checkAccountField,
  checkPhoneField,
  digitsOnly,
  readRememberedPhone,
  readRememberedUsername,
  writeRememberedPhone,
  writeRememberedUsername,
} from '@/utils/account'
import { safeRedirect } from '@/utils/redirect'
import { saveAuth } from '@/utils/auth'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

/* ================= 两种登录方式 ================= */

/**
 * 'password' 账号密码 / 'sms' 手机号验证码。
 *
 * 为什么做成同页切换而不是两个独立路由：两者的「登录成功后要做的事」完全相同
 * （写凭据 → 清资料缓存 → 回跳），拆成两页就得把这套逻辑复制一遍，
 * 日后改回跳规则必然漏掉一个。
 */
const mode = ref('password')
const MODES = [
  { key: 'password', label: '密码登录' },
  { key: 'sms', label: '验证码登录' },
]

const switchMode = (key) => {
  if (mode.value === key || submitting.value) return
  // 两个表单是 v-if 切换的，切回来时 el-form 会重新挂载，
  // 上一轮残留的红色校验提示随之消失，不需要手动 clearValidate。
  mode.value = key
}

const subtitle = computed(() =>
  mode.value === 'sms'
    ? '未注册的手机号验证后将自动创建账号'
    : '使用账号或注册邮箱登录，继续你的购物车',
)

/* ================= 密码登录 ================= */

const pwdFormRef = ref()
const pwdForm = reactive({ username: '', password: '' })
const remember = ref(false)
const capsOn = ref(false)

/**
 * 与后端 LoginDto 同口径：username 3-32、password 6-32。
 * ⚠ 这个输入框是「账号**或**邮箱」，所以不能只套用户名规则：
 *   邮箱可以到 64 位，只判 3-32 会把长邮箱直接拦在前端（能注册成功却登不进来）。
 *   判定逻辑抽在 utils/account.js 的 checkAccountField 里，两边共用。
 */
const pwdRules = {
  username: [
    { required: true, message: '请输入账号或邮箱', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        const msg = checkAccountField(value)
        return msg ? callback(new Error(msg)) : callback()
      },
      trigger: 'blur',
    },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    {
      min: PASSWORD_MIN,
      max: PASSWORD_MAX,
      message: `密码长度为 ${PASSWORD_MIN}-${PASSWORD_MAX} 位`,
      trigger: 'blur',
    },
  ],
}

/* ================= 验证码登录 ================= */

const smsFormRef = ref()
const smsForm = reactive({ phone: '', code: '' })
const rememberPhone = ref(false)
const sending = ref(false)
/** 重发倒计时（秒），0 表示可以点 */
const countdown = ref(0)
let countdownTimer = null

const smsRules = {
  phone: [
    { required: true, message: '请输入手机号', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        const msg = checkPhoneField(value)
        return msg ? callback(new Error(msg)) : callback()
      },
      trigger: 'blur',
    },
  ],
  code: [
    { required: true, message: '请输入验证码', trigger: 'blur' },
    { pattern: /^\d{6}$/, message: '验证码为 6 位数字', trigger: 'blur' },
  ],
}

/** 粘贴带空格/横线的手机号也能收进来 */
const onPhoneInput = () => {
  const clean = digitsOnly(smsForm.phone)
  if (clean !== smsForm.phone) smsForm.phone = clean
}

const onCodeInput = () => {
  const clean = digitsOnly(smsForm.code, 6)
  if (clean !== smsForm.code) smsForm.code = clean
}

const stopCountdown = () => {
  if (countdownTimer) {
    clearInterval(countdownTimer)
    countdownTimer = null
  }
}

/** 倒计时到 0 自动停表，别让定时器空转到组件卸载 */
const startCountdown = (seconds) => {
  stopCountdown()
  countdown.value = Math.max(1, Math.ceil(Number(seconds) || 60))
  countdownTimer = setInterval(() => {
    countdown.value -= 1
    if (countdown.value <= 0) {
      countdown.value = 0
      stopCountdown()
    }
  }, 1000)
}

const sendText = computed(() => {
  if (sending.value) return '发送中…'
  if (countdown.value > 0) return `${countdown.value}s 后重发`
  return '获取验证码'
})

const onSendCode = async () => {
  if (sending.value || countdown.value > 0) return

  const phone = smsForm.phone.trim()
  if (!phone) {
    ElMessage.warning('请先输入手机号')
    return
  }
  const msg = checkPhoneField(phone)
  if (msg) {
    ElMessage.warning(msg)
    return
  }

  sending.value = true
  try {
    const res = await api.sendSmsCode(phone)
    const payload = res?.data || {}
    startCountdown(payload.resendIn || 60)

    /**
     * 后端未接短信服务商，非生产环境会把验证码放在 devCode 里。
     * 这里自动填入而不是直接提交 —— 让用户自己点「登录」，
     * 否则「点一下验证码就登进去了」会让人以为登录校验形同虚设。
     */
    if (payload.devCode) {
      smsForm.code = String(payload.devCode)
      ElMessage.success(`验证码已发送，开发环境自动填入：${payload.devCode}`)
    } else {
      ElMessage.success('验证码已发送，请注意查收短信')
    }
  } catch {
    // 失败提示（发送过于频繁 / 手机号格式不对）由 request.js 拦截器统一弹出
  } finally {
    sending.value = false
  }
}

/* ================= 提交 ================= */

const submitting = ref(false)

/**
 * 登录成功后回到被守卫拦下的那个页面。
 * 取值交给 safeRedirect：它会挡掉 `?redirect=//evil.com` 这类协议相对地址
 * （浏览器会当成跨站跳转，即开放重定向）。路由守卫用的是同一个函数。
 */
const redirectTarget = () => safeRedirect(route.query.redirect)

/** 两种登录方式成功后的收尾逻辑完全一致，抽出来避免两边走样 */
const finishLogin = (data) => {
  saveAuth(data.accessToken, data.user.id)
  // 换账号登录时必须清掉上一位用户的资料缓存，
  // 否则头部会先闪一下旧的昵称/头像（store 里有内存缓存）
  userStore.clear()

  ElMessage.success('登录成功')
  router.replace(redirectTarget())
}

const onSubmitPassword = async () => {
  const valid = await pwdFormRef.value?.validate().catch(() => false)
  if (!valid || submitting.value) return

  const username = pwdForm.username.trim()
  submitting.value = true
  try {
    const res = await api.login({ username, password: pwdForm.password, clientType: 'user' })
    writeRememberedUsername(remember.value ? username : '')
    finishLogin(res.data)
  } catch {
    // 失败提示由 utils/request.js 的响应拦截器统一弹出。
    // 这里**刻意不再弹一次** —— 原来两处都弹，用户会看到两条一模一样的报错。
  } finally {
    submitting.value = false
  }
}

const onSubmitSms = async () => {
  const valid = await smsFormRef.value?.validate().catch(() => false)
  if (!valid || submitting.value) return

  const phone = smsForm.phone.trim()
  submitting.value = true
  try {
    const res = await api.smsLogin({ phone, code: smsForm.code.trim() })
    writeRememberedPhone(rememberPhone.value ? phone : '')
    finishLogin(res.data)
  } catch {
    // 同上，拦截器已经提示过
  } finally {
    submitting.value = false
  }
}

/** 密码框开着大写锁定时提示一句：这是密码输错最常见的原因 */
const onKey = (event) => {
  if (typeof event?.getModifierState === 'function') {
    capsOn.value = event.getModifierState('CapsLock')
  }
}

/* ================= 初始化 / 清理 ================= */

onMounted(() => {
  // 上次勾了「记住账号」，或刚从注册页过来 —— 用户名直接填好，省得再敲一遍
  const remembered = readRememberedUsername()
  if (remembered) {
    pwdForm.username = remembered
    remember.value = true
  }
  const rememberedPhone = readRememberedPhone()
  if (rememberedPhone) {
    smsForm.phone = rememberedPhone
    rememberPhone.value = true
  }
})

// 倒计时是 setInterval，离开页面必须清掉，否则会一直跑（组件已卸载还在改 ref）
onUnmounted(stopCountdown)
</script>

<template>
  <AuthShell
    title="登录"
    :subtitle="subtitle"
    headline="好物精选，一站购齐"
    desc="全品类精选、正品直营、极速发货。登录后可同步购物车、订单与收货地址。"
  >
    <!-- 登录方式切换 -->
    <div class="auth-tabs" role="tablist" aria-label="登录方式">
      <button
        v-for="item in MODES"
        :key="item.key"
        type="button"
        role="tab"
        class="auth-tab"
        :class="{ active: mode === item.key }"
        :aria-selected="mode === item.key"
        @click="switchMode(item.key)"
      >
        {{ item.label }}
      </button>
    </div>

    <!-- 账号密码 -->
    <el-form
      v-if="mode === 'password'"
      ref="pwdFormRef"
      class="auth-form"
      :model="pwdForm"
      :rules="pwdRules"
      label-position="top"
      @submit.prevent="onSubmitPassword"
    >
      <el-form-item label="账号 / 邮箱" prop="username">
        <el-input
          v-model="pwdForm.username"
          size="large"
          placeholder="请输入账号或邮箱"
          clearable
          autocomplete="username"
          :prefix-icon="User"
        />
      </el-form-item>

      <el-form-item label="密码" prop="password">
        <el-input
          v-model="pwdForm.password"
          size="large"
          type="password"
          placeholder="请输入密码"
          show-password
          autocomplete="current-password"
          :prefix-icon="Lock"
          @keydown="onKey"
          @keyup="onKey"
        />
        <p v-if="capsOn" class="auth-caps">
          <el-icon><WarningFilled /></el-icon>
          大写锁定已开启
        </p>
      </el-form-item>

      <div class="auth-row">
        <el-checkbox v-model="remember">记住账号</el-checkbox>
        <router-link class="auth-link" to="/for-password">忘记密码？</router-link>
      </div>

      <el-button
        class="auth-submit"
        type="primary"
        size="large"
        native-type="submit"
        :loading="submitting"
      >
        立即登录
      </el-button>
    </el-form>

    <!-- 手机号验证码 -->
    <el-form
      v-else
      ref="smsFormRef"
      class="auth-form"
      :model="smsForm"
      :rules="smsRules"
      label-position="top"
      @submit.prevent="onSubmitSms"
    >
      <el-form-item label="手机号" prop="phone">
        <el-input
          v-model="smsForm.phone"
          size="large"
          placeholder="请输入 11 位手机号"
          clearable
          maxlength="11"
          autocomplete="tel"
          :prefix-icon="Phone"
          @input="onPhoneInput"
        />
      </el-form-item>

      <el-form-item label="验证码" prop="code">
        <div class="auth-code-row">
          <el-input
            v-model="smsForm.code"
            size="large"
            placeholder="6 位验证码"
            maxlength="6"
            inputmode="numeric"
            autocomplete="one-time-code"
            @input="onCodeInput"
          />
          <button
            type="button"
            class="auth-code-btn"
            :disabled="sending || countdown > 0"
            @click="onSendCode"
          >
            {{ sendText }}
          </button>
        </div>
      </el-form-item>

      <div class="auth-row">
        <el-checkbox v-model="rememberPhone">记住手机号</el-checkbox>
        <router-link class="auth-link" to="/for-password">无法登录？</router-link>
      </div>

      <el-button
        class="auth-submit"
        type="primary"
        size="large"
        native-type="submit"
        :loading="submitting"
      >
        登录 / 注册
      </el-button>

      <p class="auth-tip">
        未注册的手机号验证通过后将自动创建账号，并视为同意
        <span class="auth-tip-strong">《用户协议》</span>与
        <span class="auth-tip-strong">《隐私政策》</span>
      </p>
    </el-form>

    <template #footer>
      还没有账号？
      <router-link
        class="auth-link"
        :to="{
          path: '/register',
          query: route.query.redirect ? { redirect: route.query.redirect } : {},
        }"
      >
        立即注册
      </router-link>
    </template>
  </AuthShell>
</template>
