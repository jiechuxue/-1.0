import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'

/**
 * 这个项目要同时支持两种启动方式：
 *
 *   HBuilderX  → 源码在**项目根**（main.js / pages.json / manifest.json 都在根目录），
 *                它用自带编译器，**不读这个文件**，所以加这个文件不影响 HBuilderX 使用。
 *   uni CLI    → 默认只认 **src/** 目录，会因为找不到 src/manifest.json 直接报错。
 *
 * 解决办法：命令行把 UNI_INPUT_DIR 指回项目根（见 package.json 的 scripts，
 * 已经用 cross-env 写好了），同一份源码两边都能编译，**不需要把代码挪进 src/**。
 *
 * ⚠ 必须在**启动命令**里设这个变量，不能只写在下面：
 *   uni CLI 在读 vite.config.js **之前**就要用 UNI_INPUT_DIR 去定位 manifest.json，
 *   写在配置里太晚了（实测会报 ENOENT: src/manifest.json）。
 *   下面这一段只是兜底：让「直接跑 vite build」这种绕开 npm script 的用法也能工作。
 */
if (!process.env.UNI_INPUT_DIR) {
  process.env.UNI_INPUT_DIR = process.cwd()
}

export default defineConfig({
  plugins: [uni()],
  server: {
    /**
     * ⚠ `host: true` = 监听所有网卡（0.0.0.0），手机/微信小程序才能用
     * 「http://192.168.x.x:5173」打开调试。
     * 不加的话 dev server 只绑 localhost，启动日志会写
     * 「Network: use --host to expose」，局域网访问直接连不上。
     *
     * ⚠ HBuilderX 用自己的编译器，不读这个文件 —— 只影响 npm run dev:h5 / dev:mp-weixin。
     */
    host: true,
    /**
     * ⚠ 固定端口的原因：`backend`（Web 管理后台）的 vite **长期占着 5173**，
     *   不指定的话 phone 每次启动都会往后跳（5174 → 5175 …），
     *   手机调试的访问地址跟着变、还容易以为是地址写错了。
     *   5173 = backend，**5175 = 本项目**，各占各的。
     *   ⚠ 真被占了仍会自动往后找，只是不常见。
     */
    port: 5175,
    // 输入目录是项目根，默认会把整个仓库都监听上：
    // node_modules / unpackage / .workbuddy（临时验证目录）里的文件变动会触发无谓的重新编译。
    watch: {
      ignored: [
        '**/node_modules/**',
        '**/unpackage/**',
        '**/dist/**',
        '**/.workbuddy/**',
        '**/.git/**',
      ],
    },
  },
})
