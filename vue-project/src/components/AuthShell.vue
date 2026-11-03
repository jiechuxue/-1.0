<script setup>
import { useRouter } from 'vue-router'
import { Check } from '@element-plus/icons-vue'
import '@/styles/auth.css'

/**
 * 认证页外壳 —— 登录 / 注册 / 找回密码三页共用的骨架。
 *
 * 左边是品牌栏（渐变 + 光晕 + 卖点），右边是表单卡片。
 * 表单字段由各页面通过默认插槽提供，底部切换链接走 footer 插槽。
 *
 * ⚠ 骨架之外的**表单类名**（.auth-form / .auth-row / .auth-submit…）都在
 *   src/styles/auth.css 里，是全局样式。原因见那个文件的头部注释：
 *   scoped 样式管不到插槽内容。改样式请去那里改，不要在这里加 <style scoped>。
 */
const props = defineProps({
  /** 右侧卡片主标题，如「登录」 */
  title: { type: String, required: true },
  /** 主标题下的一句说明 */
  subtitle: { type: String, default: '' },
  /** 左侧品牌栏大标题 */
  headline: { type: String, default: '好物精选，一站购齐' },
  /** 左侧品牌栏说明段落 */
  desc: { type: String, default: '' },
  /** 左侧卖点列表 */
  features: {
    type: Array,
    default: () => ['全品类精选 · 正品直营', '极速发货 · 七天无理由退货', '会员专享价 · 下单立减'],
  },
})

const router = useRouter()
const goHome = () => router.push('/Main/home')
</script>

<template>
  <div class="auth-page">
    <div class="auth-shell">
      <!-- 品牌栏 -->
      <aside class="auth-brand">
        <span class="auth-brand-glow auth-brand-glow-a" aria-hidden="true" />
        <span class="auth-brand-glow auth-brand-glow-b" aria-hidden="true" />

        <button type="button" class="auth-brand-logo" title="回到首页" @click="goHome">
          <span class="auth-brand-mark">优</span>
          <span class="auth-brand-name">优品商城</span>
        </button>

        <h2 class="auth-brand-title">{{ headline }}</h2>
        <p v-if="desc" class="auth-brand-desc">{{ desc }}</p>

        <ul class="auth-brand-list">
          <li v-for="item in features" :key="item">
            <el-icon><Check /></el-icon>
            <span>{{ item }}</span>
          </li>
        </ul>

        <p class="auth-brand-foot">优品商城 · 品质生活优选平台</p>
      </aside>

      <!-- 表单区 -->
      <main class="auth-panel">
        <header class="auth-panel-head">
          <h1>{{ title }}</h1>
          <p v-if="subtitle">{{ subtitle }}</p>
        </header>

        <slot />

        <footer v-if="$slots.footer" class="auth-panel-foot">
          <slot name="footer" />
        </footer>
      </main>
    </div>
  </div>
</template>
