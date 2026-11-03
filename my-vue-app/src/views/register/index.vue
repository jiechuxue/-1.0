<script setup>
import { ref, reactive, computed } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { User, Lock, Phone, Shop, Key, Ticket, InfoFilled } from '@element-plus/icons-vue'
import authApi from '@/api/auth'

const route = useRoute()
const formRef = ref(null)
const loading = ref(false)

/* 来自用户端「商家入驻申请通过」的链接：?code=专属注册码&phone=申请手机号
   有 code 就把两栏预填好 —— 手机号是申请人身份的唯一锚点（用户端账号与商家端
   账号是两套，用户名对不上），后端会校验它必须与申请时填写的一致。 */
const applyCode = String(route.query.code || '').trim()
const applyPhone = String(route.query.phone || '').trim()

const registerForm = reactive({
  username: '',
  password: '',
  confirmPassword: '',
  // 入驻申请链接会带申请手机号过来，直接预填
  phone: applyPhone,
  registerCode: applyCode,
  // 商家码（选填）：填了就加入该商家（成为员工账号），不填就是自己开店
  merchantCode: ''
})

// 只在「当前填的注册码就是链接带过来那串」时才按「专属码开店」处理：
// 用户手动改成别的码（如全局注册码）后，提示与限制要跟着撤销
const usingApplyCode = computed(
  () => Boolean(applyCode) && registerForm.registerCode.trim() === applyCode
)

// 预填到手机号时锁住输入：这是申请时留下的号码，改了后端也会拒（别让人白折腾）
const phoneLocked = computed(() => usingApplyCode.value && Boolean(applyPhone))

const validatePass2 = (rule, value, callback) => {
  if (value === '') {
    callback(new Error('请再次输入密码'))
  } else if (value !== registerForm.password) {
    callback(new Error('两次输入密码不一致'))
  } else {
    callback()
  }
}

const rules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { min: 3, max: 20, message: '长度 3 到 20 个字符', trigger: 'blur' }
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, message: '密码至少6位', trigger: 'blur' }
  ],
  confirmPassword: [
    { required: true, validator: validatePass2, trigger: 'blur' }
  ],
  phone: [
    { required: true, message: '请输入手机号', trigger: 'blur' },
    { pattern: /^1[3-9]\d{9}$/, message: '手机号格式不正确', trigger: 'blur' }
  ],
  registerCode: [
    { required: true, message: '请输入商家注册码', trigger: 'blur' }
  ]
}

const handleRegister = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return
    loading.value = true
    try {
      await authApi.register({
        username: registerForm.username,
        password: registerForm.password,
        phone: registerForm.phone,
        registerCode: registerForm.registerCode,
        // 选填：填了就加入该商家（成为员工账号）；留空则为独立商家。
        // 用入驻专属码开店时不发这一栏（后端也会拒），免得把已隐藏字段里的残留值带上去
        // ⚠ computed 是 ref，**在 JS 里必须 .value**（模板里才会自动解包）。
        //    曾写成裸变量的 usedApplyCode-less 版：ref 对象恒为真，于是这里永远走到
        //    undefined 分支 —— 商家码一次都没发出去过，填了也照样注册成店主。
        merchantCode: usingApplyCode.value
          ? undefined
          : registerForm.merchantCode.trim() || undefined,
        clientType: 'merchant'
      })
      ElMessage.success('注册成功，请登录')
      /*
       * 跳商家端登录页，带上 redirect=/ —— 登录成功后直接回首页，不用再点一次。
       * 用整页跳转而不是 router.push：注册刚建完账号，顺手把内存里的旧登录态和
       * 页面缓存一起清掉，避免残留脏数据带进下一次登录。
       * 地址形如 http://host:8080/login?redirect=%2F#/login —— 这是 hash 路由，
       * 末尾的 #/login 才是真正的路由，前面的 /login 由 nginx 兜到 index.html。
       * origin 取运行时值，本地 5174 和线上 8080 都能用，不写死 IP。
       */
      window.location.href = `${window.location.origin}/login?redirect=%2F#/login`
    } catch (e) {
      // 拦截器已提示错误
    } finally {
      loading.value = false
    }
  })
}
</script>

<template>
  <div class="register-container">
    <div class="auth-shell">
      <aside class="auth-intro">
        <span class="intro-label">商家工作台</span>
        <div class="intro-mark"><el-icon><Shop /></el-icon></div>
        <h2>从今天开始，<br />认真经营生意。</h2>
        <p>创建你的商家账号，<br />让每一笔订单都井然有序。</p>
        <div class="intro-line"></div>
        <span class="intro-caption">MERA MERCHANT · 2026</span>
      </aside>
    <div class="register-card">
      <div class="register-header">
        <div class="logo-badge">
          <el-icon><Shop /></el-icon>
        </div>
        <span class="brand-kicker">MERA · MERCHANT</span>
        <h1 class="register-title">商家注册</h1>
        <p class="register-subtitle">创建商家账号，开启经营之旅</p>
      </div>

      <!-- 从用户端「入驻申请通过」的链接进来：说明这次开的是自己的店 -->
      <div v-if="usingApplyCode" class="apply-notice">
        <el-icon class="apply-notice-icon"><InfoFilled /></el-icon>
        <span>
          你正在使用<strong>入驻申请专属注册码</strong>开店，手机号须与申请时填写的一致，
          注册成功后你就是<strong>本店店主</strong>。
        </span>
      </div>

      <el-form
        ref="formRef"
        :model="registerForm"
        :rules="rules"
        size="large"
      >
        <el-form-item prop="username">
          <el-input
            v-model="registerForm.username"
            placeholder="请输入用户名"
            :prefix-icon="User"
            clearable
          />
        </el-form-item>
        <el-form-item prop="password">
          <el-input
            v-model="registerForm.password"
            type="password"
            placeholder="请输入密码"
            :prefix-icon="Lock"
            show-password
            clearable
          />
        </el-form-item>
        <el-form-item prop="confirmPassword">
          <el-input
            v-model="registerForm.confirmPassword"
            type="password"
            placeholder="请确认密码"
            :prefix-icon="Lock"
            show-password
            clearable
          />
        </el-form-item>
        <el-form-item prop="phone">
          <el-input
            v-model="registerForm.phone"
            :placeholder="phoneLocked ? '已按入驻申请自动填入，不可修改' : '请输入手机号'"
            :prefix-icon="Phone"
            :readonly="phoneLocked"
            :clearable="!phoneLocked"
          />
        </el-form-item>
        <el-form-item prop="registerCode">
          <el-input
            v-model="registerForm.registerCode"
            placeholder="请输入商家注册码（入驻申请通过的专属码也可用）"
            :prefix-icon="Key"
            clearable
          />
        </el-form-item>
        <!-- 用专属注册码开店时不再显示：店主不能挂靠在别人店下当员工，
             后端也会直接拒（「无需填写商家码」） -->
        <el-form-item v-if="!usingApplyCode" prop="merchantCode">
          <el-input
            v-model="registerForm.merchantCode"
            placeholder="请输入商家码（选填，填入即加入该店铺成为员工）"
            :prefix-icon="Ticket"
            clearable
          />
        </el-form-item>
        <el-form-item>
          <el-button
            type="primary"
            class="register-btn"
            :loading="loading"
            @click="handleRegister"
          >
            注 册
          </el-button>
        </el-form-item>
      </el-form>

      <div class="register-footer">
        <span>已有商家账号？</span>
        <router-link to="/login" class="login-link">返回登录</router-link>
      </div>
    </div>
    </div>
  </div>
</template>

<style scoped>
.register-container {
  height: 100vh;
  min-height: 700px;
  padding: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, var(--c-ink-2) 0%, #002140 100%);
  position: relative;
  overflow: hidden;
}

.register-container::before {
  content: '';
  position: absolute;
  inset: 0;
  opacity: 0.24;
  background-image: linear-gradient(rgba(255, 255, 255, 0.1) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.1) 1px, transparent 1px);
  background-size: 46px 46px;
  mask-image: linear-gradient(135deg, black, transparent 72%);
}

.register-container::after {
  content: '';
  position: absolute;
  width: 620px;
  height: 620px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 184, 108, 0.24), transparent 66%);
  bottom: -310px;
  right: -230px;
}

.register-card {
  width: min(100%, 430px);
  padding: 40px 46px 30px;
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
  min-height: 620px;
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
  margin: 122px 0 24px;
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

.register-header {
  text-align: center;
  margin-bottom: 25px;
}

.logo-badge {
  width: 52px;
  height: 52px;
  margin: 0 auto 15px;
  border-radius: 17px 17px 17px 6px;
  background: linear-gradient(135deg, var(--c-brand-bright), #28b4ff);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: calc(26px * var(--fs-scale));
  box-shadow: 6px 6px 0 #ffd19b;
}

.brand-kicker {
  display: block;
  color: var(--c-brand);
  font-size: calc(10px * var(--fs-scale));
  font-weight: 800;
  letter-spacing: 2.6px;
  margin-bottom: 8px;
}

.register-title {
  font-size: calc(26px * var(--fs-scale));
  line-height: 1.2;
  color: var(--c-ink-2);
  margin: 0 0 7px;
  letter-spacing: 1px;
}

.register-subtitle {
  font-size: calc(14px * var(--fs-scale));
  color: #89948f;
  margin: 0;
}

/* 专属注册码提示条（仅从入驻申请链接进来时出现） */
.apply-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 16px;
  padding: 11px 13px;
  border-radius: 12px;
  background: rgba(64, 158, 255, 0.1);
  border: 1px solid rgba(64, 158, 255, 0.28);
  font-size: calc(12.5px * var(--fs-scale));
  line-height: 1.7;
  color: #2f5c8a;
}

.apply-notice strong {
  color: var(--c-ink-2);
}

.apply-notice-icon {
  flex-shrink: 0;
  margin-top: 2px;
  font-size: calc(15px * var(--fs-scale));
  color: var(--c-brand);
}

.register-card :deep(.el-form-item) {
  margin-bottom: 15px;
}

.register-card :deep(.el-input__wrapper) {
  min-height: 45px;
  padding: 1px 15px;
  background: #f5f7fa;
  border: 1px solid transparent;
  border-radius: 12px;
  box-shadow: none;
  transition: 0.2s ease;
}

.register-card :deep(.el-input__wrapper:hover),
.register-card :deep(.el-input__wrapper.is-focus) {
  background: #fff;
  border-color: var(--c-brand-bright);
  box-shadow: 0 0 0 3px rgba(64, 158, 255, 0.12);
}

.register-card :deep(.el-input__inner) {
  color: var(--c-ink-2);
}

.register-btn {
  width: 100%;
  background: linear-gradient(135deg, var(--c-brand-bright), var(--c-brand));
  border: none;
  height: 48px;
  border-radius: 12px;
  font-size: calc(16px * var(--fs-scale));
  letter-spacing: 4px;
  font-weight: 700;
  transition: 0.25s ease;
}

.register-btn:hover {
  transform: translateY(-2px);
  background: var(--c-brand);
  box-shadow: 0 10px 22px rgba(47, 128, 237, 0.3);
}

.register-footer {
  text-align: center;
  font-size: calc(14px * var(--fs-scale));
  color: #89948f;
  margin-top: 18px;
}

.login-link {
  color: var(--c-brand);
  text-decoration: none;
  margin-left: 4px;
  font-weight: 700;
}

.login-link:hover {
  text-decoration: underline;
}

@keyframes card-in {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (max-width: 520px) {
  .register-container { padding: 16px; }
  .auth-shell { min-height: auto; }
  .auth-intro { display: none; }
  .register-card { padding: 32px 24px 25px; }
}
</style>
