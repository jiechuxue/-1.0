<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useUserStore } from '@/stores/user'
import { verifyPassword } from '@/api/auth'
import PasswordStrength from '@/components/PasswordStrength.vue'

const router = useRouter()
const userStore = useUserStore()

const loading = ref(false)

/** 空字符串 → null：后端 @IsOptional() 不放过空串，清空字段必须传 null */
const blankToNull = (value) => {
  if (value === null || value === undefined) return null
  const s = String(value).trim()
  return s === '' ? null : s
}

const isApiError = (err) => !!err && typeof err === 'object' && ('code' in err || 'response' in err)

/* ================= 手机号 ================= */
const phoneFormRef = ref()
const phoneForm = reactive({ phone: '' })
/** ⚠ 必须是 ref：phoneDirty 是 computed，普通 let 变量不会触发重算，保存后按钮不会复位 */
const phoneSnapshot = ref(null)
const savingPhone = ref(false)

const phoneRules = {
  phone: [
    {
      trigger: 'blur',
      validator: (_rule, value, callback) => {
        const v = blankToNull(value)
        if (v === null) return callback() // 允许留空（= 解绑）
        // 后端这条字段只有 @IsString() + @MaxLength(20)，没有任何格式校验，
        // 「abc」也能存进去 —— 所以格式必须由前端兜住。
        if (!/^1[3-9]\d{9}$/.test(v)) return callback(new Error('请输入 11 位有效的手机号'))
        return callback()
      },
    },
  ],
}

const syncPhone = () => {
  phoneForm.phone = userStore.profile?.phone ?? ''
  phoneSnapshot.value = blankToNull(phoneForm.phone)
}

const phoneDirty = computed(() => blankToNull(phoneForm.phone) !== phoneSnapshot.value)

const savePhone = async () => {
  const valid = await phoneFormRef.value?.validate().catch(() => false)
  if (!valid || savingPhone.value) return

  savingPhone.value = true
  try {
    await userStore.patchProfile({ phone: blankToNull(phoneForm.phone) })
    syncPhone()
    ElMessage.success('手机号已保存')
  } catch (err) {
    if (!isApiError(err)) ElMessage.error(err?.message || '保存手机号失败')
  } finally {
    savingPhone.value = false
  }
}

/* ================= 邮箱 =================
   邮箱原本放在「基本资料」页，和手机号隔着两个页面 ——
   现在移到这里，与手机号同属"联系方式"，便于对照，也避免同一字段两页各存一份。 */
const emailFormRef = ref()
const emailForm = reactive({ email: '' })
/** 同 phoneSnapshot：脏检查基线必须放在 ref 里，否则保存后按钮不复位 */
const emailSnapshot = ref(null)
const savingEmail = ref(false)

const emailRules = {
  email: [
    {
      trigger: 'blur',
      validator: (_rule, value, callback) => {
        const v = blankToNull(value)
        if (v === null) return callback() // 允许留空（= 解绑）
        // 后端这条字段是 @IsOptional() + @IsEmail()，没有长度上限，
        // 所以这里不加 maxlength，只做格式校验，保证前端放行的后端一定接受。
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return callback(new Error('请输入正确的邮箱地址'))
        return callback()
      },
    },
  ],
}

const syncEmail = () => {
  emailForm.email = userStore.profile?.email ?? ''
  emailSnapshot.value = blankToNull(emailForm.email)
}

const emailDirty = computed(() => blankToNull(emailForm.email) !== emailSnapshot.value)

const saveEmail = async () => {
  const valid = await emailFormRef.value?.validate().catch(() => false)
  if (!valid || savingEmail.value) return

  savingEmail.value = true
  try {
    await userStore.patchProfile({ email: blankToNull(emailForm.email) })
    syncEmail()
    ElMessage.success('邮箱已保存')
  } catch (err) {
    if (!isApiError(err)) ElMessage.error(err?.message || '保存邮箱失败')
  } finally {
    savingEmail.value = false
  }
}

/* ================= 修改密码 =================
   后端没有「校验原密码 / 修改密码」的专用接口，只有一个通用的 PATCH /users/:id，
   而它接受裸的 password 字段 —— 也就是说谁坐在你的电脑前都能直接改掉密码。
   这里补上「当前密码」验证：拿账号去调一次 /auth/login，通过才允许改。
   （该调用刻意绕开了 utils/request 的拦截器，见 api/auth.js 的说明。） */
const pwdFormRef = ref()
const pwdForm = reactive({ current: '', next: '', confirm: '' })
const savingPwd = ref(false)

const passwordRules = {
  current: [{ required: true, message: '请输入当前密码', trigger: 'blur' }],
  next: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 6, max: 32, message: '密码长度需为 6-32 位', trigger: 'blur' },
    {
      trigger: 'blur',
      validator: (_rule, value, callback) => {
        if (value && value === pwdForm.current) {
          return callback(new Error('新密码不能与当前密码相同'))
        }
        // 新密码变化后，确认框的校验结果需要重算
        if (pwdForm.confirm) pwdFormRef.value?.validateField('confirm').catch(() => {})
        return callback()
      },
    },
  ],
  confirm: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      trigger: 'blur',
      validator: (_rule, value, callback) => {
        if (value !== pwdForm.next) return callback(new Error('两次输入的密码不一致'))
        return callback()
      },
    },
  ],
}

const changePassword = async () => {
  const valid = await pwdFormRef.value?.validate().catch(() => false)
  if (!valid || savingPwd.value) return

  // 后端 /auth/login 的 username 字段同时接受用户名或邮箱；这里用用户名
  const username = userStore.profile?.username
  if (!username) {
    ElMessage.error('账号信息未加载完成，请刷新页面重试')
    return
  }

  savingPwd.value = true
  try {
    await verifyPassword(username, pwdForm.current, userStore.profile?.role)

    await userStore.patchProfile({ password: pwdForm.next })

    pwdForm.current = ''
    pwdForm.next = ''
    pwdForm.confirm = ''
    pwdFormRef.value?.clearValidate()
    ElMessage.success('密码已修改，下次登录请使用新密码')
  } catch (err) {
    if (err?.verifyFailed) {
      // 原密码校验未通过。注意后端业务失败也返回 HTTP 200，所以只能认这个标记
      ElMessage.error(err.message || '当前密码不正确')
    } else if (!isApiError(err)) {
      // isApiError 的情况（改密接口走 request 实例）拦截器已经弹过提示，不重复弹
      ElMessage.error(err?.message || '修改密码失败，请稍后重试')
    }
    // 校验失败立刻清空当前密码，避免用户反复用错的密码重试
    pwdForm.current = ''
  } finally {
    savingPwd.value = false
  }
}

onMounted(async () => {
  if (!userStore.isLogin) {
    ElMessage.error('请先登录')
    router.push('/login')
    return
  }
  loading.value = true
  try {
    await userStore.fetchProfile(true)
    syncPhone()
    syncEmail()
  } catch (err) {
    if (!isApiError(err)) ElMessage.error('获取用户信息失败')
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="safe-page">
    <div class="settings-header">
      <h2>安全设置</h2>
      <span>管理绑定的手机号、邮箱与登录密码</span>
    </div>

    <el-skeleton v-if="loading" :rows="6" animated />

    <template v-else>
      <!-- 手机号 -->
      <section class="block">
        <h3 class="block-title">绑定手机号</h3>
        <p class="block-hint">用于接收订单与物流通知。</p>
        <el-form ref="phoneFormRef" :model="phoneForm" :rules="phoneRules" label-position="top" class="narrow-form">
          <el-form-item label="手机号" prop="phone">
            <el-input v-model="phoneForm.phone" maxlength="20" clearable placeholder="11 位手机号，留空表示解绑" />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" :loading="savingPhone" :disabled="!phoneDirty" @click="savePhone">
              {{ phoneDirty ? '保存手机号' : '暂无修改' }}
            </el-button>
          </el-form-item>
        </el-form>
      </section>

      <!-- 邮箱 -->
      <section class="block">
        <h3 class="block-title">绑定邮箱</h3>
        <p class="block-hint">用于接收订单通知与账号找回。</p>
        <el-form ref="emailFormRef" :model="emailForm" :rules="emailRules" label-position="top" class="narrow-form">
          <el-form-item label="邮箱" prop="email">
            <el-input v-model="emailForm.email" clearable placeholder="常用邮箱，留空表示解绑" />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" :loading="savingEmail" :disabled="!emailDirty" @click="saveEmail">
              {{ emailDirty ? '保存邮箱' : '暂无修改' }}
            </el-button>
          </el-form-item>
        </el-form>
      </section>

      <!-- 修改密码 -->
      <section class="block">
        <h3 class="block-title">修改登录密码</h3>
        <p class="block-hint">
          修改前需要验证当前密码。
          <span class="muted">修改成功后当前登录状态仍然有效，不会被迫重新登录。</span>
        </p>
        <el-form ref="pwdFormRef" :model="pwdForm" :rules="passwordRules" label-position="top" class="narrow-form">
          <el-form-item label="当前密码" prop="current">
            <el-input v-model="pwdForm.current" type="password" show-password autocomplete="current-password" placeholder="请输入正在使用的密码" />
          </el-form-item>
          <el-form-item label="新密码" prop="next">
            <el-input v-model="pwdForm.next" type="password" show-password autocomplete="new-password" placeholder="6-32 位" />
            <PasswordStrength v-if="pwdForm.next" :password="pwdForm.next" />
          </el-form-item>
          <el-form-item label="确认新密码" prop="confirm">
            <el-input v-model="pwdForm.confirm" type="password" show-password autocomplete="new-password" placeholder="再次输入新密码" />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" :loading="savingPwd" @click="changePassword">确认修改</el-button>
          </el-form-item>
        </el-form>
      </section>
    </template>
  </div>
</template>

<style scoped>
.safe-page {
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

.block + .block {
  margin-top: 26px;
  padding-top: 22px;
  border-top: 1px solid var(--border);
}

.block-title {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
}

.block-hint {
  margin-bottom: 16px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-2);
}

.block-hint .muted {
  color: var(--text-3);
}

/* ---------- 表单 ---------- */
.narrow-form {
  /* 输入框不铺满整个内容区，否则超宽屏下输入行过长、不易阅读 */
  max-width: 380px;
}

.narrow-form :deep(.el-form-item__label) {
  color: var(--text-2);
  font-weight: 500;
}

.narrow-form :deep(.el-button) {
  border-radius: 8px;
}

/* 密码强度条的样式已随组件搬到 components/PasswordStrength.vue（注册页共用同一份） */
</style>
