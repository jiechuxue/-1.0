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
	/* #ifdef H5 */
	page {
		--nav-top: env(safe-area-inset-top);
	}
	/* #endif */

	/* #ifndef H5 */
	page {
		--nav-top: max(var(--status-bar-height), env(safe-area-inset-top));
	}
	/* #endif */

	/* #ifdef H5 */
	/**
	 * 桌面浏览器里限宽居中。
	 *
	 * H5 版是手机页面，但它的布局全是「左侧头像 + 右侧按钮」「列表左文字右箭头」这类
	 * flex 摊开写法 —— 一旦浏览器窗口是 1280px，这些就会被拉到两端，中间空出上千像素，
	 * 看起来就是「错位」（客服卡的立即咨询按钮被甩到屏幕最右边那种）。
	 *
	 * 手机/小程序不受影响：这段只在 H5 且视口够宽时生效。
	 * ⚠ 注意 position: fixed 的元素（底部导航、悬浮按钮）不受这里约束，
	 *   它们要各自加 left/right + margin auto + 同一个 --app-max，见 components/tab-bar.vue。
	 */
	@media screen and (min-width: 600px) {
		html,
		body {
			/* 两侧留白用浅灰，让中间的「手机屏」有边界感 */
			background: #e9edf5;
		}

		uni-app {
			max-width: var(--app-max);
			margin: 0 auto;
			/* 加一点阴影把内容区和背景分开 */
			box-shadow: 0 0 40px rgba(31, 49, 104, 0.08);
			min-height: 100vh;

			/**
			 * ⚠ 必须建立定位上下文（issue：1280 宽屏下 7 个页面白底溢出到 1618px）。
			 *
			 * uni-app 内部的 <uni-page-refresh> 是 position:absolute + width:100%，
			 * 而它的所有祖先默认都是 static —— 绝对定位元素的包含块因此回退到
			 * 「初始包含块」（=视口），width:100% 就按视口宽算（1280 下 1265px），
			 * 可它的 left 又是静态位置（内容列左边缘 352.5px），两者相加 = 1617px，
			 * 整页出现横向滚动条。
			 *
			 * 给 uni-app 加 relative 后，包含块变成 560px 的内容列，
			 * width:100% 正确解析为 560px，与手机端表现完全一致。
			 *
			 * 只在宽屏加：手机端 uni-app 铺满视口，relative 不改变任何表现，
			 * 但没必要让 33 个页面都背上这个定位上下文的风险。
			 */
			position: relative;
		}

		/**
		 * 各页面的「底部固定栏」也要跟着收进来。
		 * 它们是 position: fixed，不看 uni-app 的 max-width，宽屏下会横穿整屏 ——
		 * 内容居中、底栏却铺满，看着更别扭。
		 *
		 * 这里点名而不是逐个改页面：这些栏散在十来个页面里，改文件容易漏；
		 * left/right/width 都写全，无论原来怎么定位都能收住。
		 * （遮罩层 .sheet-mask / .loading-mask 不在列表里 —— 它们本来就该铺满视口。）
		 */
		.addbar,
		.submitbar,
		.bottombar,
		.actionbar,
		.floatbar {
			left: 0;
			right: 0;
			width: auto;
			max-width: var(--app-max);
			margin-left: auto;
			margin-right: auto;
			/* ⚠ 必须加：这些栏自己有左右 padding，默认 content-box 下
			   max-width 只约束内容宽度，加上 padding 后整体会宽出 30 多像素、
			   盖到两侧留白上（实测 592px > 内容区 560px）。 */
			box-sizing: border-box;
		}

		/* ⚠ 「回到顶部」按钮（.back-top）不在这里收口：
		   它的 right 在 pages/index/index.vue 里是 scoped 样式（.back-top[data-v-x]），
		   优先级高于这里的全局选择器，全局写 right 会被盖掉、不生效。
		   所以那个按钮的宽屏偏移写在它自己的页面样式里。 */
		/**
		 * 底部弹层（.sheet）也要收进来。
		 * 遮罩 .sheet-mask 铺满视口是有意为之，但里面的 .sheet 是 width: 100%，
		 * 宽屏下会跟着横穿整屏 —— 表单被拉到 1280px 宽后完全不像手机上的样子
		 * （地址表单里一行「所在地区」横跨整个桌面）。
		 * 收口方式同上：只给 max-width，width 留给各页面自己的规则。
		 */
		.sheet {
			max-width: var(--app-max);
			margin-left: auto;
			margin-right: auto;
			box-sizing: border-box;
		}
	}
	/* #endif */
</style>
