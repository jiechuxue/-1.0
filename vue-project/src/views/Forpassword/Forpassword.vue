<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { InfoFilled, Key, Lock, User } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import api from '@/api/auth'
import AuthShell from '@/components/AuthShell.vue'
import PasswordStrength from '@/components/PasswordStrength.vue'
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  checkAccountField,
  writeRememberedUsername,
} from '@/utils/account'

/**
 * 找回密码：「管理员生成一次性验证码 → 用户拿码自助重设」。
 *
 * 本演示环境没有接入短信 / 邮件通道，做不了「点一下就发验证码到你邮箱」，
 * 所以验证码改由管理员在后台「用户管理 → 重置码」现场生成，线下告知用户，
 * 后端 `POST /auth/reset-password` 负责校验（6 位数字、30 分钟、用后即废）。
 *
 * ⚠ 这一页曾经是**说明页**（刻意不是表单）：因为当时后端确实没有重置接口，
 *   填完只会 `location.replace('/login')` —— 用户以为改掉了密码，其实什么都没发生。
 *   后端接口补齐后，这里换回了真表单。
 */
const router = useRouter()

const formRef = ref()
const form = reactive({ account: '', code: '', password: '', confirm: '' })
const submitting = ref(false)

const rules = {
  account: [
    { required: true, message: '请输入账号或邮箱', trigger: 'blur' },
    {
      // 与登录页同一口径：带 @ 按邮箱校验，否则按账号长度。
      // 直接套账号规则会把超过 32 位的邮箱拦在前端（能注册却找不回）。
      validator: (_rule, value, callback) => {
        const msg = checkAccountField(value)
        return msg ? callback(new Error(msg)) : callback()
      },
      trigger: 'blur',
    },
  ],
  code: [
    { required: true, message: '请输入管理员提供的验证码', trigger: 'blur' },
    { pattern: /^\d{6}$/, message: '验证码是 6 位数字', trigger: 'blur' },
  ],
  password: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    {
      min: PASSWORD_MIN,
      max: PASSWORD_MAX,
      message: `密码长度为 ${PASSWORD_MIN}-${PASSWORD_MAX} 位`,
      trigger: 'blur',
    },
  ],
  confirm: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) =>
        value === form.password ? callback() : callback(new Error('两次输入的密码不一致')),
      trigger: 'blur',
    },
  ],
}

/** 改了新密码要顺带重校验「确认新密码」，否则先填确认、再改密码会留下过期的校验状态 */
const onPasswordInput = () => {
  if (form.confirm) formRef.value?.validateField('confirm').catch(() => {})
}

const onSubmit = async () => {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid || submitting.value) return

  const account = form.account.trim()
  submitting.value = true
  try {
    await api.resetPassword({
      account,
      code: form.code.trim(),
      // 新密码不 trim：首尾空格是密码的一部分，静默裁掉会让人此后都登不上
      newPassword: form.password,
    })

    // 顺带记住账号名，跳回登录页时已填好（邮箱不写进「记住账号」）
    if (!account.includes('@')) writeRememberedUsername(account)

    ElMessage.success('密码已重置，请用新密码登录')
    router.replace('/login')
  } catch {
    // 「验证码不正确 / 已过期 / 账号不存在」等提示由 utils/request.js 拦截器统一弹出，
    // 这里不重复弹。
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthShell
    title="找回密码"
    subtitle="用管理员提供的验证码，重设一个新的登录密码"
    headline="密码忘了也别慌"
    desc="优品商城没有接入短信或邮件通道，做不到「点一下就把验证码发到你邮箱」。改为由站点管理员生成一个一次性验证码，你拿到后在这里重设即可。"
    :features="['验证码由管理员生成', '30 分钟内有效，用过即失效', '重设后立刻能用它登录']"
  >
    <div class="auth-note">
      <p class="auth-note-title">
        <el-icon><InfoFilled /></el-icon>
        验证码从哪来
      </p>
      <ol>
        <li>
          请联系站点管理员，在后台「用户管理」里找到你的账号，点右侧的<strong>「重置码」</strong>生成。
        </li>
        <li>
          他会拿到一串 <strong>6 位数字</strong>，让他告诉你（30 分钟内有效，用过一次即作废）。
        </li>
        <li>拿到后填在下面，连同新密码一起提交即可。</li>
      </ol>
    </div>

    <el-form
      ref="formRef"
      class="auth-form"
      :model="form"
      :rules="rules"
      label-position="top"
      @submit.prevent="onSubmit"
    >
      <el-form-item label="账号或邮箱" prop="account">
        <el-input
          v-model="form.account"
          size="large"
          placeholder="注册时用的账号，也可以填邮箱"
          clearable
          autocomplete="username"
          :prefix-icon="User"
        />
      </el-form-item>

      <el-form-item label="重置验证码" prop="code">
        <el-input
          v-model="form.code"
          size="large"
          placeholder="管理员给你的 6 位数字"
          maxlength="6"
          autocomplete="one-time-code"
          :prefix-icon="Key"
        />
      </el-form-item>

      <el-form-item label="新密码" prop="password">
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

      <el-form-item label="确认新密码" prop="confirm">
        <el-input
          v-model="form.confirm"
          size="large"
          type="password"
          placeholder="请再次输入新密码"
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
        重置密码
      </el-button>
    </el-form>

    <template #footer>
      想起密码了？
      <router-link class="auth-link" to="/login">返回登录</router-link>
    </template>
  </AuthShell>
</template>
