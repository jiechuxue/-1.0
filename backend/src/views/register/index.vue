<script lang="js" setup>
import { ref, reactive } from 'vue'
import { Lock, Unlock, User, Iphone } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useRouter } from 'vue-router'
import authApi from '@/api/auth'

const router = useRouter()
const registerFormRef = ref()
const loading = ref(false)

const registerForm = reactive({
    username: '',
    password: '',
    confirmPassword: '',
    phone: ''
})

// 确认密码自定义校验
const validateConfirmPassword = (rule, value, callback) => {
    if (value !== registerForm.password) {
        callback(new Error('两次输入的密码不一致'))
    } else {
        callback()
    }
}

// 手机号准入校验：仅允许指定号码注册
const ALLOWED_PHONE = '15888283664'
const validatePhone = (rule, value, callback) => {
    if (!value || !String(value).trim()) {
        callback(new Error('请输入手机号'))
        return
    }
    if (String(value).trim() !== ALLOWED_PHONE) {
        // 注意：提示语里不要回显正确的手机号，避免把准入号码直接暴露在页面上
        callback(new Error('手机号不正确，请询问管理员'))
        return
    }
    callback()
}

// 表单校验规则：账号 >= 3 位，密码 >= 6 位，确认密码须一致，手机号必填且仅限指定号码
const registerRules = reactive({
    username: [
        { required: true, message: '请输入账号', trigger: 'blur' },
        { min: 3, message: '账号长度至少 3 位', trigger: 'blur' }
    ],
    password: [
        { required: true, message: '请输入密码', trigger: 'blur' },
        { min: 6, message: '密码不能小于 6 位', trigger: 'blur' }
    ],
    confirmPassword: [
        { required: true, message: '请再次输入密码', trigger: 'blur' },
        { validator: validateConfirmPassword, trigger: 'blur' }
    ],
    phone: [
        { required: true, message: '请输入手机号', trigger: 'blur' },
        { validator: validatePhone, trigger: 'blur' }
    ]
})

const handleRegister = async () => {
    if (!registerFormRef.value) return
    try {
        await registerFormRef.value.validate()
    } catch {
        return
    }
    loading.value = true
    try {
        await authApi.register({
            username: registerForm.username,
            password: registerForm.password,
            phone: registerForm.phone,
            clientType: 'admin'
        })
        ElMessage.success('注册成功，请登录')
        router.push('/')
    } catch (err) {
        // 错误信息已由 axios 响应拦截器统一提示
    } finally {
        loading.value = false
    }
}

const handleBackLogin = () => {
    router.push('/')
}
</script>


<template>
    <!-- 全屏注册容器 -->
    <div class="register-page">
        <div class="register-shell">
            <aside class="brand-panel">
                <div class="brand-mark">A</div>
                <p class="brand-kicker">ABA COMMERCE / ADMIN</p>
                <h1>建立你的权限，<br /><em>开启高效管理。</em></h1>
                <p class="brand-copy">创建管理员账号，进入商品、订单和用户数据的统一控制台。</p>
                <div class="brand-line"></div>
                <span class="brand-meta">SUPER ADMIN CONSOLE · 2026</span>
            </aside>

        <!-- 注册卡片容器 -->
        <div class="register-card">
            <!-- 标题区域 -->
            <div class="register-title">
                <span class="title-kicker">ADMIN ONBOARDING</span>
                <h2>创建管理员账号</h2>
                <p>完成注册后即可进入商城管理控制台</p>
            </div>
            <el-form
                ref="registerFormRef"
                :model="registerForm"
                :rules="registerRules"
                label-position="top"
                @keyup.enter="handleRegister"
            >
                <!-- 账号输入项 -->
                <el-form-item label="账号" prop="username">
                    <el-input
                        v-model="registerForm.username"
                        placeholder="请输入账号（至少 3 位）"
                        style="width: 100%"
                        clearable
                        autocomplete="off"
                    >
                        <template #prefix>
                            <el-icon color="#909399">
                                <User />
                            </el-icon>
                        </template>
                    </el-input>
                </el-form-item>

                <!-- 密码输入项 -->
                <el-form-item label="密码" prop="password">
                    <el-input
                        v-model="registerForm.password"
                        type="password"
                        placeholder="请输入密码（至少 6 位）"
                        style="width: 100%"
                        show-password
                        autocomplete="new-password"
                    >
                        <template #password-icon="{ visible }">
                            <el-icon size="16" color="#909399">
                                <Unlock v-if="visible" />
                                <Lock v-else />
                            </el-icon>
                        </template>
                        <template #prefix>
                            <el-icon color="#909399">
                                <Lock />
                            </el-icon>
                        </template>
                    </el-input>
                </el-form-item>

                <!-- 确认密码输入项 -->
                <el-form-item label="确认密码" prop="confirmPassword">
                    <el-input
                        v-model="registerForm.confirmPassword"
                        type="password"
                        placeholder="请再次输入密码"
                        style="width: 100%"
                        show-password
                        autocomplete="new-password"
                    >
                        <template #password-icon="{ visible }">
                            <el-icon size="16" color="#909399">
                                <Unlock v-if="visible" />
                                <Lock v-else />
                            </el-icon>
                        </template>
                        <template #prefix>
                            <el-icon color="#909399">
                                <Lock />
                            </el-icon>
                        </template>
                    </el-input>
                </el-form-item>

                <!-- 手机号输入项（必填，且仅限指定号码） -->
                <el-form-item label="手机号" prop="phone">
                    <el-input
                        v-model="registerForm.phone"
                        placeholder="请输入手机号"
                        style="width: 100%"
                        maxlength="11"
                        clearable
                        autocomplete="off"
                    >
                        <template #prefix>
                            <el-icon color="#909399">
                                <Iphone />
                            </el-icon>
                        </template>
                    </el-input>
                </el-form-item>

                <!-- 注册按钮 -->
                <div class="submit-btn">
                    <el-button
                        :loading="loading"
                        @click="handleRegister"
                        type="primary"
                        size="large"
                        style="width: 100%"
                    >
                        立即注册
                    </el-button>
                </div>
            </el-form>
            <!-- 底部小字 -->
            <div class="register-tips">
                <span>已经有账号？</span>
                <button type="button" @click="handleBackLogin">返回登录 <span aria-hidden="true">↗</span></button>
            </div>
        </div>
        </div>
    </div>
</template>

<style scoped>
/* 全屏页面渐变背景，垂直水平居中 */
.register-page {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 32px;
    box-sizing: border-box;
    background: #f0f2f5;
    background-image: linear-gradient(135deg, rgba(37, 99, 235, 0.06) 1px, transparent 1px), linear-gradient(45deg, rgba(96, 165, 250, 0.06) 1px, transparent 1px);
    background-size: 42px 42px;
}

.register-shell {
    width: min(100%, 1040px);
    min-height: 720px;
    display: grid;
    grid-template-columns: 0.93fr 1.07fr;
    overflow: hidden;
    border-radius: 12px;
    background: #ffffff;
    box-shadow: 0 26px 80px rgba(15, 23, 42, 0.18);
}

.brand-panel {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    padding: 52px;
    overflow: hidden;
    color: #f5f2ea;
    background: #0f172a;
    background-image: linear-gradient(145deg, #1e3a8a, #0f172a 72%);
}

.brand-panel::before,
.brand-panel::after {
    content: '';
    position: absolute;
    width: 260px;
    height: 260px;
    border: 1px solid rgba(96, 165, 250, 0.22);
    border-radius: 50%;
}

.brand-panel::before { top: -100px; right: -100px; }
.brand-panel::after { top: -60px; right: -60px; }

.brand-mark {
    position: absolute;
    top: 48px;
    left: 52px;
    display: grid;
    width: 42px;
    height: 42px;
    place-items: center;
    border: 1px solid rgba(245, 242, 234, 0.55);
    border-radius: 12px;
    color: #60a5fa;
    font: 700 22px Georgia, serif;
}

.brand-kicker,
.brand-meta,
.title-kicker {
    margin: 0;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 2.4px;
}

.brand-kicker { margin-bottom: 18px; color: #60a5fa; }
.brand-panel h1 { margin: 0; font: 400 clamp(34px, 4vw, 50px)/1.12 Georgia, serif; letter-spacing: -1px; }
.brand-panel h1 em { color: #60a5fa; font-style: italic; }
.brand-copy { max-width: 290px; margin: 26px 0 0; color: rgba(245, 242, 234, 0.7); font-size: 14px; line-height: 1.9; }
.brand-line { width: 42px; height: 1px; margin: 40px 0 18px; background: #60a5fa; }
.brand-meta { color: rgba(245, 242, 234, 0.42); font-size: 9px; letter-spacing: 1.8px; }

.register-card {
    width: 100%;
    align-self: stretch;
    padding: 72px clamp(38px, 7vw, 92px) 42px;
    background: #ffffff;
}

/* 注册标题 */
.register-title {
    margin-bottom: 32px;
    text-align: left;
}

.title-kicker { display: block; margin-bottom: 14px; color: #2563eb; }
.register-title h2 { margin: 0 0 10px; color: #1f2937; font: 600 32px/1.15 'Avenir Next', 'PingFang SC', sans-serif; }
.register-title p { margin: 0; color: #8a8c88; font-size: 14px; }

/* 注册按钮区域 */
.submit-btn {
    margin-top: 26px;
}

.submit-btn .el-button--primary {
    height: 52px;
    border-radius: 10px;
    font-size: 15px;
    letter-spacing: 2px;
    background: #2563eb;
    border: none;
    transition: transform 0.2s ease, background 0.2s ease;
}

.submit-btn .el-button--primary:hover {
    background: #1d4ed8;
    transform: translateY(-2px);
}

/* 底部提示文字 */
.register-tips {
    display: flex;
    justify-content: center;
    gap: 5px;
    margin-top: 20px;
    color: #9a9b96;
    font-size: 13px;
}

.register-tips button { padding: 0; border: 0; color: #2563eb; background: none; cursor: pointer; font: inherit; }
.register-tips button:hover { color: #1d4ed8; }

/* 表单项标签去掉默认下方间距 */
:deep(.el-form-item) {
    margin-bottom: 18px;
}

:deep(.el-form-item__label) {
    font-size: 14px;
    color: #42515a;
    font-weight: 500;
    padding-bottom: 4px;
}

/* 深度修改element输入框样式 */
:deep(.el-input__wrapper) {
    min-height: 48px;
    border-radius: 10px;
    background: #f4f7f6;
    box-shadow: 0 0 0 1px transparent;
    padding: 0 15px;
    transition: all 0.25s ease;
}

:deep(.el-input__wrapper:hover) {
    box-shadow: 0 0 0 1px #60a5fa;
}

:deep(.el-input__wrapper.is-focus) {
    box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.2);
}

:deep(.el-input__inner) {
    font-size: 15px;
}

@media (max-width: 720px) {
    .register-page { padding: 16px; }
    .register-shell { display: block; min-height: auto; border-radius: 20px; }
    .brand-panel { min-height: 190px; padding: 32px; }
    .brand-mark { top: 28px; left: 32px; }
    .brand-panel h1, .brand-copy, .brand-line, .brand-meta { display: none; }
    .brand-kicker { margin: auto 0 0; }
    .register-card { padding: 42px 28px 34px; }
}
</style>
