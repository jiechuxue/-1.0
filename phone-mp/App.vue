<script>
	import { BASE_URL, getApiOriginInfo } from '@/api/request'

	export default {
		onLaunch: function() {
			// 排查「登录失败」的第一现场：APP 里实际打的是哪个地址。
			// 期望 http://121.40.180.141/api（不是 192.168.x.x:3000，也不是 :8082）
			const info = getApiOriginInfo()
			console.log('[API]', BASE_URL, '| source:', info.source)
			if (info.source === 'storage') {
				console.log('[API] 热配置已生效，默认值是', info.default)
			}
		},
		onShow: function() {
			console.log('App Show')
		},
		onHide: function() {
			console.log('App Hide')
		}
	}
</script>

<style lang="scss">
	/* 全局公共样式：设计令牌集中放在 common/theme.scss，各页面直接引用变量 */
	@import '@/common/theme.scss';

	page {
		background: var(--bg-page);
		color: var(--text-1);
		font-size: 28rpx;
		font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', 'PingFang SC',
			'Microsoft YaHei', sans-serif;
		-webkit-font-smoothing: antialiased;
	}

	/**
	 * 顶部安全距离 --nav-top：自绘导航栏必须自己让开状态栏。
	 *
	 * 全站 33 处页面头部原来都写 `calc(Nrpx + env(safe-area-inset-top))`，
	 * 这在两处翻车：
	 *   1. **Android 微信小程序里 env(safe-area-inset-top) 恒等于 0**
	 *      —— 它不是「状态栏高度」，是「刘海屏安全区」，只有 iOS 刘海机才有值。
	 *      Android 于是只剩那点 Nrpx，自绘导航栏直接顶进状态栏，
	 *      和系统的时间/信号/电量叠在一起 —— 就是「跑小程序错位」的真凶。
	 *   2. H5 桌面浏览器同样为 0，可浏览器没有系统状态栏压着，
	 *      所以本地看起来一切正常，问题只在真机/模拟器上暴露。
	 *
	 * 统一收到这个变量里，分端取值：
	 *   - H5：维持 env()，桌面为 0、iOS Safari 刘海屏有值，与改前完全一致。
	 *   - 小程序 / App：uni 注入的 --status-bar-height 是小程序端的固定值 25px
	 *     （Android 状态栏正是这个量级），iOS 刘海机真实状态栏更高（iPhone 15 Pro Max 实测 47px），
	 *     靠 env() 补足 —— 两者取大，谁准用谁。
	 */

	page {
		--nav-top: max(var(--status-bar-height), env(safe-area-inset-top));
	}

</style>
