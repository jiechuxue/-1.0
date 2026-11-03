<script setup>
/**
 * 商家码
 * ---------------------------------------------------------------------------
 * 把商家码发给员工 → 员工在商家端「注册」时填入 → 成为本店员工账号，
 * 可管理本店的商品 / 订单 / 售后（与店主同一份数据）。
 *
 * 与「商家注册码」是两个不同的码，别混：
 *  - 商家注册码（必填）：全站统一的注册门槛，由管理员分发；
 *  - 商家码（选填，本页）：每家店一个，填了才归属到这家店。
 */
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { CopyDocument, Refresh, Ticket, Key } from '@element-plus/icons-vue'
import authApi from '@/api/auth'

const loading = ref(false)
const generating = ref(false)
const merchantCode = ref('')
const merchantName = ref('')

const load = async () => {
  loading.value = true
  try {
    const res = await authApi.getMyMerchantCode()
    merchantCode.value = res?.merchantCode || ''
    merchantName.value = res?.merchantName || ''
  } catch {
    // 错误已由响应拦截器统一提示
  } finally {
    loading.value = false
  }
}

const copy = async () => {
  if (!merchantCode.value) return
  try {
    await navigator.clipboard.writeText(merchantCode.value)
    ElMessage.success('商家码已复制')
  } catch {
    ElMessage.warning('复制失败，请手动选中复制')
  }
}

const generate = async () => {
  // 码只在「还没生成」时给一次：生成后即为本店固定标识，不会再变（后端也会拦）
  generating.value = true
  try {
    const res = await authApi.generateMyMerchantCode()
    merchantCode.value = res?.merchantCode || ''
    ElMessage.success('商家码已生成')
  } catch {
    // 拦截器已提示
  } finally {
    generating.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="shopcode-page">
    <header class="page-head">
      <h2 class="page-title">商家码</h2>
      <p class="page-sub">
        把商家码发给你的员工，他们在商家端注册时填入即可加入本店，一起管理商品、订单与售后。
      </p>
    </header>

    <section class="code-card" v-loading="loading">
      <div class="code-icon">
        <el-icon><Ticket /></el-icon>
      </div>
      <p class="code-label">
        {{ merchantName ? merchantName + ' 的商家码' : '本店商家码' }}
      </p>

      <template v-if="merchantCode">
        <div class="code-value-row">
          <span class="code-value">{{ merchantCode }}</span>
          <el-button text :icon="CopyDocument" @click="copy">复制</el-button>
        </div>
      </template>
      <!-- 码只给一次：生成后就是本店固定标识，不再提供「重新生成」 -->
      <template v-else>
        <p class="code-empty">还没有生成商家码</p>
        <el-button
          type="primary"
          class="gen-btn"
          :icon="Refresh"
          :loading="generating"
          @click="generate"
        >
          生成商家码
        </el-button>
      </template>
    </section>

    <section class="tip-card">
      <div class="tip-title">
        <el-icon><Key /></el-icon>
        <span>两个「码」别搞混</span>
      </div>
      <ul class="tip-list">
        <li>
          <strong>商家注册码</strong>：注册商家时<strong>必填</strong>，全站统一，由管理员分发；
        </li>
        <li>
          <strong>商家码</strong>（本页）：注册时<strong>选填</strong>，每家店一个。填了就加入这家店，
          不填则自己开店；
        </li>
        <li>商家码生成后<strong>不可更改</strong>，请妥善保存后再发给员工。</li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.shopcode-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.page-title {
  margin: 0 0 6px;
  font-size: calc(20px * var(--fs-scale));
  color: var(--c-ink-2);
}

.page-sub {
  margin: 0;
  color: #89948f;
  font-size: calc(13px * var(--fs-scale));
  line-height: 1.7;
}

.code-card {
  padding: 34px 24px 26px;
  text-align: center;
  background: #fff;
  border-radius: 14px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.code-icon {
  width: 56px;
  height: 56px;
  margin: 0 auto 14px;
  display: grid;
  place-items: center;
  border-radius: 17px 17px 17px 6px;
  color: #fff;
  font-size: calc(26px * var(--fs-scale));
  background: linear-gradient(135deg, var(--c-brand-bright), #28b4ff);
  box-shadow: 6px 6px 0 #ffd19b;
}

.code-label {
  margin: 0 0 12px;
  color: #5b6b66;
  font-size: calc(13px * var(--fs-scale));
}

.code-value-row {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 22px;
  padding: 8px 12px 8px 20px;
  background: #f5f8ff;
  border: 1px dashed #a8c8ff;
  border-radius: 12px;
}

.code-value {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: calc(24px * var(--fs-scale));
  font-weight: 700;
  letter-spacing: 4px;
  color: var(--c-brand);
}

.code-empty {
  margin: 0 0 22px;
  color: #b0b8b5;
  font-size: calc(14px * var(--fs-scale));
}

.gen-btn {
  height: 42px;
  padding: 0 26px;
  border: none;
  border-radius: 12px;
  font-weight: 700;
  letter-spacing: 1px;
  background: linear-gradient(135deg, var(--c-brand-bright), var(--c-brand));
}

.tip-card {
  padding: 18px 20px;
  background: #fff;
  border-radius: 14px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
}

.tip-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  color: var(--c-ink-2);
  font-weight: 700;
  font-size: calc(14px * var(--fs-scale));
}

.tip-list {
  margin: 0;
  padding-left: 18px;
  color: #6b7671;
  font-size: calc(13px * var(--fs-scale));
  line-height: 2;
}

.tip-list strong {
  color: var(--c-brand);
}
</style>
