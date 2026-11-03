<script setup>
import { computed } from 'vue'
import { passwordScore, strengthOf } from '@/utils/account'

/**
 * 密码强度条。注册页与「安全设置 → 修改密码」共用同一份实现与样式，
 * 避免两处各写一份导致评分口径不一致。
 *
 * ⚠ 根元素保留 `.strength` 类名：`.workbuddy/tmp/e2e-profile.mjs` 里有一条断言
 * 靠 `document.querySelector('.strength')` 判断强度提示是否出现。
 */
const props = defineProps({
  password: { type: String, default: '' },
})

const score = computed(() => passwordScore(props.password))
const meta = computed(() => strengthOf(props.password))
</script>

<template>
  <div class="strength">
    <span class="strength-bars">
      <i v-for="n in 4" :key="n" :class="[meta.level, { on: n <= score }]" />
    </span>
    <span class="strength-text" :class="`is-${meta.level}`">{{ meta.text }}</span>
  </div>
</template>

<style scoped>
.strength {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  width: 100%;
}

.strength-bars {
  display: flex;
  gap: 4px;
}

.strength-bars i {
  width: 26px;
  height: 4px;
  border-radius: 2px;
  background: #ebeef5;
  transition: background-color 0.2s ease;
}

.strength-bars i.weak.on {
  background: var(--price);
}

.strength-bars i.fair.on {
  background: var(--warning);
}

.strength-bars i.good.on {
  background: #4d9bff;
}

.strength-bars i.strong.on {
  background: var(--success);
}

.strength-text {
  font-size: 12px;
  color: var(--text-3);
}

.strength-text.is-weak {
  color: var(--price);
}

.strength-text.is-fair {
  color: var(--warning);
}

.strength-text.is-good {
  color: #4d9bff;
}

.strength-text.is-strong {
  color: var(--success);
}
</style>
