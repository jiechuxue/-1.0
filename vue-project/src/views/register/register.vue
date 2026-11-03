<script setup>
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Lock, Message, Phone, User } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import api from '@/api/auth'
import AuthShell from '@/components/AuthShell.vue'
import PasswordStrength from '@/components/PasswordStrength.vue'
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  PHONE_LEN,
  USERNAME_MAX,
  USERNAME_MIN,
  checkEmailField,
  checkPhoneField,
  digitsOnly,
  writeRememberedUsername,
} from '@/utils/account'

const route = useRoute()
const router = useRouter()

const formRef = ref()
const form = reactive({ username: '', phone: '', email: '', password: '', confirm: '' })
const submitting = ref(false)

/**
 * 与后端 RegisterDto 同口径：username 3-32、password 6-32、email 必须是合法邮箱。
 * ⚠ 邮箱在前端是**必填**（产品要求），但后端 RegisterDto 里仍是 `@IsOptional()` ——
 *   校验口径故意比后端严：页面不允许提交空邮箱，接口层保持宽松以免影响其它客户端。
 *   要真正锁死后端，得把 DTO 的 `@IsOptional()` 摘掉，那是独立的接口契约变更。
 *
 * ⚠ 手机号正好相反：**后端是必填**（`@Matches(/^1[3-9]\d{9}$/)`，没有 `@IsOptional()`），
 *   前端必须一起必填。此前页面压根没有这个字段，导致「填得再对也注册不了」——
 *   后端固定回 code 1001「请输入正确的手机号」。这个字段是补回来的，别删。
 */
const rules = {
  username: [
    { required: true, message: '请输入账号', trigger: 'blur' },
    {
      min: USERNAME_MIN,
      max: USERNAME_MAX,
      message: `账号长度为 ${USERNAME_MIN}-${USERNAME_MAX} 位`,
      trigger: 'blur',
    },
  ],
  phone: [
    { required: true, message: '请输入手机号', trigger: 'blur' },
    {
      // 空值放过，交给上面的 required 提示（同 email 的处理，避免「没填却报格式不对」）
      validator: (_rule, value, callback) => {
        const msg = checkPhoneField(value)
        return msg ? callback(new Error(msg)) : callback()
      },
      trigger: 'blur',
    },
  ],
  email: [
    { required: true, message: '请输入邮箱', trigger: 'blur' },
    {
      // 长度与格式。**空值直接放过**，交给上面的 required 规则给提示 ——
      // 不这么做的话，空邮箱会同时命中这条返回「邮箱格式不正确」，
      // 出现「明明没填，却说过得格式不对」的怪提示。
      // 另外：同一个邮箱不能注册两次（后端回「邮箱已被使用」），这里不重复检测。
      validator: (_rule, value, callback) => {
        const msg = checkEmailField(value)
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
  confirm: [
    { required: true, message: '请再次输入密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) =>
        value === form.password ? callback() : callback(new Error('两次输入的密码不一致')),
      trigger: 'blur',
    },
  ],
}

/** 改了密码要顺带重校验「确认密码」，否则先填确认、再改密码会留下过期的校验状态 */
const onPasswordInput = () => {
  if (form.confirm) formRef.value?.validateField('confirm').catch(() => {})
}

/**
 * 手机号实时清洗：只留数字、截到 11 位。
 * 粘贴 `138 0013 8000`、`138-0013-8000` 这类带分隔符的写法也能收进来；
 * 不清洗的话用户会看着「我明明填了手机号」却被判格式错误，还找不到多了哪个字符。
 * 只在真的变了才回写，避免同值赋值让光标跳回末尾。
 */
const onPhoneInput = () => {
  const clean = digitsOnly(form.phone)
  if (clean !== form.phone) form.phone = clean
}

const onSubmit = async () => {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid || submitting.value) return

  const username = form.username.trim()
  submitting.value = true
  try {
    await api.register({
      username,
      // 手机号：后端必填（见上方 rules 的注释）。校验通过后必然非空，
      // 这里仍 trim 一次，避免把首尾空格写进 users.phone 里。
      phone: form.phone.trim(),
      // 密码不做 trim：首尾空格是密码的一部分，静默裁掉会让用户再也登不上
      password: form.password,
      // 邮箱现在是必填，校验通过后必然非空。保留 trim：粘贴时带的首尾空格要去掉，
      // 否则会存进一个带空格的邮箱（登录时按邮箱查就查不到了）。
      email: form.email.trim(),
      clientType: 'user',
    })

    // 顺手记住用户名，跳回登录页时已填好
    writeRememberedUsername(username)
    ElMessage.success('注册成功，请使用新账号登录')
    router.replace({
      path: '/login',
      query: route.query.redirect ? { redirect: route.query.redirect } : {},
    })
  } catch {
    // 「用户名已存在」「邮箱已被使用」等提示由 utils/request.js 拦截器统一弹出，
    // 这里不再重复弹一次（原来会连弹两条一模一样的）
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthShell
    title="注册账号"
    subtitle="注册后即可同步购物车、下单并管理收货地址"
    headline="加入优品，开启好物之旅"
    desc="账号、手机号、邮箱、密码填好即可加入。注册后可用账号或邮箱登录，购物车、订单与收货地址都会同步到这个账号下。"
  >
    <el-form
      ref="formRef"
      class="auth-form"
      :model="form"
      :rules="rules"
      label-position="top"
      @submit.prevent="onSubmit"
    >
      <el-form-item label="账号" prop="username">
        <el-input
          v-model="form.username"
          size="large"
          placeholder="3-32 位，登录时使用"
          clearable
          autocomplete="username"
          :prefix-icon="User"
        />
      </el-form-item>

      <el-form-item label="手机号" prop="phone">
        <el-input
          v-model="form.phone"
          size="large"
          placeholder="11 位手机号，用于接收订单通知"
          clearable
          autocomplete="tel"
          inputmode="numeric"
          :maxlength="PHONE_LEN"
          :prefix-icon="Phone"
          @input="onPhoneInput"
        />
      </el-form-item>

      <el-form-item label="邮箱" prop="email">
        <el-input
          v-model="form.email"
          size="large"
          placeholder="用于登录与接收订单通知"
          clearable
          autocomplete="email"
          :prefix-icon="Message"
        />
      </el-form-item>

      <el-form-item label="密码" prop="password">
        <el-input
          v-model="form.password"
          size="large"
          type="password"
          placeholder="6-32 位"
          show-password
          autocomplete="new-password"
          :prefix-icon="Lock"
          @input="onPasswordInput"
        />
        <PasswordStrength v-if="form.password" :password="form.password" />
      </el-form-item>

      <el-form-item label="确认密码" prop="confirm">
        <el-input
          v-model="form.confirm"
          size="large"
          type="password"
          placeholder="请再次输入密码"
          show-password
          autocomplete="new-password"
          :prefix-icon="Lock"
        />
      </el-form-item>

      <el-button
        class="auth-submit"
        type="primary"
        size="large"
        native-type="submit"
        :loading="submitting"
      >
        立即注册
      </el-button>
    </el-form>

    <template #footer>
      已有账号？
      <router-link
        class="auth-link"
        :to="{
          path: '/login',
          query: route.query.redirect ? { redirect: route.query.redirect } : {},
        }"
      >
        去登录
      </router-link>
    </template>
  </AuthShell>
</template>
