<script setup>
/** 版本号集中在这，改版时只动这一处 */
const APP_VERSION = 'v1.0.0'
const APP_NAME = '购物商城'

const ITEMS = [
  { label: '应用名称', value: APP_NAME },
  { label: '当前版本', value: APP_VERSION },
  { label: '关于我们', value: '一个用于实践的全栈商城项目' },
]
</script>

<template>
  <div class="system-page">
    <div class="settings-header">
      <h2>系统信息</h2>
      <span>关于应用与当前版本</span>
    </div>

    <section class="info-card">
      <div v-for="item in ITEMS" :key="item.label" class="info-row">
        <span class="info-label">{{ item.label }}</span>
        <span class="info-value">{{ item.value }}</span>
      </div>

      <div class="info-row is-link">
        <span class="info-label">服务协议</span>
        <span class="info-value">《用户服务协议》</span>
      </div>
      <div class="info-row is-link">
        <span class="info-label">隐私政策</span>
        <span class="info-value">《隐私保护政策》</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.system-page {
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

.info-card {
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
}

.info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 18px;
  font-size: 14px;
  border-bottom: 1px solid var(--border);
}

.info-row:last-child {
  border-bottom: none;
}

.info-label {
  color: var(--text-2);
}

.info-value {
  color: var(--text-1);
}

.info-row.is-link .info-value {
  color: var(--brand);
}
</style>