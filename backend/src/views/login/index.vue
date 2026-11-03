<script lang="js" setup>
import { ref } from 'vue'
import { Lock, Unlock, User } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import api from '@/api/auth'
import { useRouter } from 'vue-router'
import { saveAuth } from '@/utils/storage'

const router = useRouter()

const UserName = ref('')
const UserPass = ref('')

const handleHome = async () => {
    // 前端长度校验
    if (!UserName.value || !UserPass.value) {
        ElMessage.warning('账号密码不能为空')
        return
    }
    if (UserName.value.length < 3) {
        ElMessage.warning('账号长度至少3位')
        return
    }
    if (UserPass.value.length < 6) {
        ElMessage.warning('密码不能少于6位')
        return
    }

    try {
        const sendData = {
            username: String(UserName.value),
            password: String(UserPass.value),
            clientType: 'admin'
        }

        // 响应拦截器已解包 res.data，这里直接拿到 { accessToken, expiresIn, user }
        const res = await api.login(sendData)

        ElMessage.success('登录成功')
        // 统一走 admin. 前缀（见 utils/storage.js）：同域下与用户端 / 商家端隔离，
        // 否则谁后登录谁覆盖 token，另一端会被顶下线
        saveAuth({
            accessToken: res.accessToken,
            userId: res.user.id,
            username: res.user.username,
            nickname: res.user.nickname || '',
            role: res.user.role || ''
        })
        router.push('/admin/dashboard')
    } catch (err) {
        // 错误已由响应拦截器统一提示
        console.error('登录接口异常：', err)
    }
}

const handleRegister = () => {
    router.push('/register')
}

</script>

<template>
    <!-- 全屏登录容器 -->
    <div class="login-page">
        <div class="login-shell">
            <aside class="brand-panel">
                <div class="brand-mark">A</div>
                <p class="brand-kicker">ABA COMMERCE / ADMIN</p>
                <h1>掌控每一次经营，<br /><em>从容做出决策。</em></h1>
                <p class="brand-copy">商品、订单、用户与经营数据，集中在一个可靠的管理中枢。</p>
                <div class="brand-line"></div>
                <span class="brand-meta">SUPER ADMIN CONSOLE · 2026</span>
            </aside>

        <!-- 登录卡片容器 -->
        <div class="login-card">
            <div class="login-title">
                <span class="title-kicker">SECURE ACCESS</span>
                <h2>管理员登录</h2>
                <p>登录 ABA Commerce 管理控制台</p>
            </div>
            <form @submit.prevent="handleHome">
                <!-- 账号输入项 -->
                <div class="form-item">
                    <span class="label">账号</span>
                    <el-input v-model="UserName" placeholder="请输入账号" style="width: 100%" clearable autocomplete="username">
                        <template #prefix>
                            <el-icon color="#909399">
                                <User />
                            </el-icon>
                        </template>
                    </el-input>
                </div>

                <!-- 密码输入项 -->
                <div class="form-item">
                    <span class="label">密码</span>
                    <el-input v-model="UserPass" type="password" placeholder="请输入密码" style="width: 100%" show-password autocomplete="current-password">
                        <!-- 自定义密码显隐图标 -->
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
                </div>

                <!-- 登录按钮 -->
                <div class="submit-btn">
                    <el-button @click="handleHome" type="primary" size="large" style="width: 100%">
                        立即登录
                    </el-button>
                </div>
            </form>
            <!-- 底部小字（可选） -->
            <div class="login-tips">
                <span>还没有账号？</span>
                <button type="button" @click="handleRegister">创建一个账号 <span aria-hidden="true">↗</span></button>
            </div>
        </div>
        </div>
    </div>
</template>

<style scoped>
/* 全屏页面渐变背景，垂直水平居中 */
.login-page {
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

.login-shell {
    width: min(100%, 1040px);
    min-height: 650px;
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

.login-card {
    width: 100%;
    align-self: stretch;
    padding: 92px clamp(38px, 7vw, 92px) 54px;
    background: #ffffff;
}

/* 登录标题 */
.login-title {
    margin-bottom: 42px;
    text-align: left;
}

.title-kicker { display: block; margin-bottom: 14px; color: #2563eb; }
.login-title h2 { margin: 0 0 10px; color: #1f2937; font: 600 34px/1.15 'Avenir Next', 'PingFang SC', sans-serif; }
.login-title p { margin: 0; color: #8a8c88; font-size: 14px; }

/* 表单项统一间距 */
.form-item {
    margin-bottom: 22px;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.label {
    font-size: 14px;
    color: #404040;
    font-weight: 500;
}

/* 登录按钮区域 */
.submit-btn { margin-top: 30px; }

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
.login-tips {
    display: flex;
    justify-content: center;
    gap: 5px;
    margin-top: 24px;
    color: #9a9b96;
    font-size: 13px;
}
.login-tips button { padding: 0; border: 0; color: #2563eb; background: none; cursor: pointer; font: inherit; }
.login-tips button:hover { color: #1d4ed8; }

/* 深度修改element输入框样式 */
:deep(.el-input__wrapper) {
    min-height: 50px;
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
    .login-page { padding: 16px; }
    .login-shell { display: block; min-height: auto; border-radius: 20px; }
    .brand-panel { min-height: 190px; padding: 32px; }
    .brand-mark { top: 28px; left: 32px; }
    .brand-panel h1, .brand-copy, .brand-line, .brand-meta { display: none; }
    .brand-kicker { margin: auto 0 0; }
    .login-card { padding: 42px 28px 34px; }
}
</style>