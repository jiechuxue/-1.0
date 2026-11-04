import App from './App'


import {
	createSSRApp
} from 'vue'

/**
 * 小程序端状态栏高度必须走运行时 API。
 *
 * uni-app 的 CSS 变量 --status-bar-height 在微信小程序里是**编译期写死的 25px**
 * （uni-app 官方文档注明），而 iOS 刘海机真实状态栏是 47~59px：
 *   - 自绘导航（navigationStyle: custom）直接用 25px，头部会顶进状态栏；
 *   - 右上角胶囊按钮由微信按真实状态栏定位，两者中线对不齐，就是「顶部错位」。
 *
 * 这里用运行时拿到的精确值，由各页面通过 <page-meta :page-style> 写进 --nav-top。
 * 微信没有全局改 page 样式的 API，page-meta 是官方唯一入口。
 */
let navTopPx = 25
try {
	const info = typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync()
	navTopPx = Number(info && info.statusBarHeight) || 25
} catch (e) {
	navTopPx = 25
}

export function createApp() {
	const app = createSSRApp(App)
	// 全局注入 navTopPx：所有页面都能在模板里直接使用
	app.mixin({
		data() {
			return { navTopPx }
		}
	})
	return {
		app
	}
}
