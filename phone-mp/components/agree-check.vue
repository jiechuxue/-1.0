<template>
	<!-- 协议勾选行：登录页 / 注册页共用，文案与跳转只在这里维护一份。
	     ⚠ 类名统一带 ac- 前缀：组件根节点会继承父页面的 scoped 作用域，
	       用 .row / .box 这种通用名会被父页面的同名规则命中（实测被塞了 margin-top:16px，
	       底部协议行整体下移、和 UI 图对不齐）。 -->
	<view class="ac-row" :class="{ 'is-center': center }">
		<view class="ac-hit" @click="toggle">
			<view class="ac-box" :class="{ 'is-on': modelValue }">
				<view v-if="modelValue" class="ac-tick"></view>
			</view>
		</view>
		<view class="ac-txt">
			<!-- 点文字也算勾选：拇指点 17px 的小方块太难了 -->
			<text class="ac-plain" @click="toggle">我已阅读并同意</text>
			<text class="ac-link" @click.stop="open('user')">《用户协议》</text>
			<text class="ac-plain" @click="toggle">与</text>
			<text class="ac-link" @click.stop="open('privacy')">《隐私政策》</text>
		</view>
	</view>
</template>

<script>
export default {
	name: 'AgreeCheck',
	props: {
		modelValue: { type: Boolean, default: false },
		/**
		 * 是否整行居中（登录 / 注册页底部协议区用）。
		 * ⚠ 必须用 prop 而不是让父页面传 class="is-center"：
		 *   小程序里父级传的 class 落在 <agree-check> 这个外层标签上，
		 *   组件内部的 .ac-row 匹配不到 → 居中失效，勾选框被留在最左边、
		 *   和文字之间空一大截（H5 恰好正常，所以很容易漏掉）。
		 */
		center: { type: Boolean, default: false },
	},
	emits: ['update:modelValue'],
	methods: {
		toggle() {
			this.$emit('update:modelValue', !this.modelValue)
		},
		open(type) {
			// from=consent：告诉协议页「是从勾选流程进来的」，点同意才会回写标记
			uni.navigateTo({
				url: `/pages/agreement/index?type=${type}&from=consent`,
				fail: () => uni.showToast({ title: '打开协议页失败', icon: 'none' }),
			})
		},
	},
}
</script>

<style lang="scss" scoped>
.ac-row {
	display: flex;
	align-items: flex-start;
	gap: 10rpx;
	/* 不放内边距：这一行的高度直接决定底部协议区占多高，多 3px 都会把上面的
	   「其他登录方式」整体顶上去，和 UI 图对不齐 */
	margin: 0;
	padding: 0;
}

/* 小程序端：勾选框贴紧右侧文字。必须写在本组件里——微信自定义组件样式隔离，
   页面用 ::v-deep 穿透不进来；#ifdef 保证只动小程序，H5/APP 逐像素不变。 */
.ac-row {
	gap: 4rpx;
}

/* 放在页面底部时用居中排版（登录 / 注册页的协议区）：
   此时不再需要撑满宽度，文字按内容宽度居中即可 */
.ac-row.is-center {
	justify-content: center;
}

.ac-row.is-center .ac-txt {
	flex: none;
}

.ac-hit {
	/* 小方块的点击热区：视觉 34rpx，热区撑到 44rpx，不改变排版 */
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 44rpx;
	height: 44rpx;
	margin-left: -8rpx;
}

.ac-box {
	box-sizing: border-box;
	width: 34rpx;
	height: 34rpx;
	border-radius: 10rpx;
	border: 3rpx solid #cfd4e2;
	background: #fff;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: background 0.15s ease, border-color 0.15s ease;
}

.ac-box.is-on {
	background: linear-gradient(135deg, #4a6ff5, #7d5bee);
	border-color: transparent;
}

/* 对勾用两条边框旋转画，和登录页「记住账号」的勾同一套画法 */
.ac-tick {
	width: 15rpx;
	height: 8rpx;
	border-left: 3rpx solid #fff;
	border-bottom: 3rpx solid #fff;
	transform: rotate(-45deg) translate(1rpx, -1rpx);
}

.ac-txt {
	flex: 1;
	min-width: 0;
	font-size: 23rpx;
	line-height: 44rpx;
	color: #a8aebf;
}

.ac-plain {
	font-size: 23rpx;
	line-height: 44rpx;
	color: #a8aebf;
}

.ac-link {
	font-size: 23rpx;
	line-height: 44rpx;
	color: #4a6ff5;
}
</style>
