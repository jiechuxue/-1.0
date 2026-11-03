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
  // 生产构建放在 /youpin/user/ 子路径；本地 dev 仍用根路径，开发习惯不变
  base: command === 'build' ? '/youpin/user/' : '/',
  server: {
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      }
    },
    /*
     * 忽略临时文件的监听 —— 否则会报 EBUSY 崩掉：
     * dev server 对 amap.js 等文件做原子写入时会生成 `.amap.js.<pid>.<uuid>.tmpdir/amap.js.tmp`，
     * 别的实例（或杀毒软件实时扫描）恰好握着这个文件句柄时，
     * chokidar 去 watch 它就会抛 `EBUSY: resource busy or locked`，
     * 在 vite 8 里这个错误会直接把 dev server 打死。这类临时文件本来也不需要热更新。
     */
    watch: {
      ignored: ['**/*.tmp', '**/*.tmpdir/**', '**/.vite/**']
    }
  }
}))