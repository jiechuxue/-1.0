/**
 * 商品无图时的占位：纯灰底，别让卡片塌成一块空白。
 * ⚠ 不用在线占位图服务 —— 无网 / 微信校验域名时它本身就加载不出来，
 *   那就等于「为了兜底引入了一个新的失败点」。纯色块永远是安全的。
 */
export const FALLBACK_IMG =
	'data:image/svg+xml;utf8,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="225"><rect width="100%" height="100%" fill="#eef2f7"/></svg>'
	)