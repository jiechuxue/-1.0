import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

export default defineConfig(({ command }) => ({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src')
    }
  },
  // 生产构建放在 /youpin/admin/ 子路径（原来是独立 8082 端口，现并入 80）；本地 dev 仍用根路径
  base: command === 'build' ? '/youpin/admin/' : '/',
  server: {
    proxy: {
      '/api': {
        // 替换成你后端真实运行地址
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      }
    }
  }
}))