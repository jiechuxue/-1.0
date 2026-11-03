<template>
  <router-view />
</template>

<script setup>
</script>

<style>
* {
  box-sizing: border-box;
}

html,
body,
#app {
  height: 100%;
  margin: 0;
  padding: 0;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC',
    'Hiragino Sans GB', 'Microsoft YaHei', Roboto, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  /* 比原来的 #f0f2f5 更柔和、略偏冷的底色，和认证页的深靛蓝同源 */
  background: #f3f6fb;
  color: #16233a;
}

::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(125, 139, 158, 0.32);
  border-radius: 4px;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(125, 139, 158, 0.55);
}
.el-menu::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.15);
}
</style>
