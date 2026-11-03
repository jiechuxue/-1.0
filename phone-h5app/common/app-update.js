/**
 * APP 内更新（整包 APK）—— 只负责「查版本 / 下载 / 安装」这三件脏活。
 *
 * 为什么不做 wgt 热更新：
 *   wgt 只换前端资源，动画一样流畅、体积只有几百 KB，但它**改不了 manifest 里的原生配置**
 *   （权限、SDK、启动图），也不能新增原生插件。本项目改一次权限就得重新出包，
 *   所以老老实实走整包 APK：用户点一次「立即更新」，下载完自动拉起系统安装器。
 *
 * 版本从哪来：
 *   服务器上放一个静态 JSON（跟商品图同一个 /uploads 目录，nginx 直接吐文件，
 *   不用为了一个版本号去改后端、也不用重启服务）：
 *
 *     { "versionCode": 101, "versionName": "1.0.1", "minVersionCode": 100,
 *       "apkUrl": "http://121.40.180.141/uploads/app/youpin-1.0.1.apk",
 *       "size": 26476544,
 *       "changelog": ["修复订单列表偶发空白", "新增…"],
 *       "publishedAt": "2026-10-23" }
 *
 *   ⚠ 发版顺序千万别反：先传 APK，再传 version.json。
 *     反过来的那几秒里，老用户会点到一个 404 的下载地址。
 */
import { API_ORIGIN } from '@/api/request'

/** 版本清单路径（相对 API 源）。换位置只改这一行 */
export const MANIFEST_PATH = '/uploads/app/version.json'

/** 当前是不是跑在 APP（plus）环境里；H5 / 小程序一律不提示更新 */
export const isApp = () => {
	// #ifdef APP-PLUS
	return typeof plus !== 'undefined' && !!plus.runtime
	// #endif
	// #ifndef APP-PLUS
	return false
	// #endif
}

/** 当前系统名（Android / iOS）；非 APP 环境返回空串 */
export function getPlatform() {
	// #ifdef APP-PLUS
	return (plus.os && plus.os.name) || ''
	// #endif
	// #ifndef APP-PLUS
	return ''
	// #endif
}

/** 版本清单地址：带时间戳，避免 nginx / CDN 缓存住旧版本号 */
export function getManifestUrl() {
	const base = API_ORIGIN || ''
	return `${base}${MANIFEST_PATH}?t=${Date.now()}`
}

/**
 * 读本机版本。
 *
 * 两个值各有各的用处，缺一个都不好判断：
 *   versionName —— 展示给人看（1.0.1），iOS 上只能拿到它；
 *   versionCode —— 真正用来比较的（101），单调递增、不会因为命名规则变化翻车。
 *                  Android 只能通过 PackageManager 拿，plus 没直接暴露。
 */
export function getLocalVersion() {
	// #ifndef APP-PLUS
	return Promise.resolve({ versionName: '', versionCode: 0 })
	// #endif
	// #ifdef APP-PLUS
	return new Promise((resolve) => {
		const fallback = { versionName: plus.runtime.version || '', versionCode: 0 }
		let settled = false
		const done = (v) => {
			if (settled) return
			settled = true
			clearTimeout(timer)
			resolve(v)
		}
		/*
		 * ⚠ 兜一个超时：getProperty 的回调在 appid 异常 / 基座初始化未完成时可能**永不触发**，
		 *   那样 Promise 一直挂着，check() 里的 checking 永远为 true，
		 *   用户之后再点「检查更新」会被 `if (this.checking) return` 全部挡掉，表现成「点了没反应」。
		 */
		const timer = setTimeout(() => done(fallback), 3000)
		plus.runtime.getProperty(plus.runtime.appid, (info) => {
			const versionName = (info && info.version) || fallback.versionName
			let versionCode = 0
			if (plus.os.name === 'Android') {
				try {
					const main = plus.android.runtimeMainActivity()
					const pkgInfo = main.getPackageManager().getPackageInfo(main.getPackageName(), 0)
					versionCode = Number(pkgInfo.versionCode) || 0
				} catch (e) {
					// 拿不到不算错：版本号字符串比较也能用，只是没数字比较准
					versionCode = 0
				}
			}
			done({ versionName, versionCode })
		})
	})
	// #endif
}

/** 拉服务器上的版本清单；失败（断网 / 404 / JSON 坏）返回 null，不抛错 */
export function fetchLatestVersion() {
	return new Promise((resolve) => {
		uni.request({
			url: getManifestUrl(),
			method: 'GET',
			timeout: 8000,
			// 清单是纯 JSON，别走统一的 request()（那套会弹 toast、还带 JWT，没必要）
			success: (res) => {
				const body = res.data
				if (res.statusCode !== 200) return resolve(null)
				if (typeof body === 'string') {
					try {
						return resolve(JSON.parse(body))
					} catch (e) {
						return resolve(null)
					}
				}
				resolve(body && typeof body === 'object' ? body : null)
			},
			fail: () => resolve(null),
		})
	})
}

/** 1.2.10 > 1.2.9（按段比数字，不能直接字符串比，否则 "1.10.0" 会小于 "1.9.0"） */
function compareVersionName(a, b) {
	const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0)
	const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0)
	const len = Math.max(pa.length, pb.length)
	for (let i = 0; i < len; i += 1) {
		const x = pa[i] || 0
		const y = pb[i] || 0
		if (x !== y) return x > y ? 1 : -1
	}
	return 0
}

/** 服务器上的版本是否比本机新 */
export function isNewerVersion(local, remote) {
	if (!remote) return false
	const lc = Number(local && local.versionCode) || 0
	const rc = Number(remote.versionCode) || 0
	// 两边都有 versionCode 才用数字比 —— 只拿到一边时数字没有可比性
	if (lc > 0 && rc > 0) return rc > lc
	return compareVersionName(remote.versionName, local && local.versionName) > 0
}

/**
 * 是否强制更新：本机版本低于清单里的 minVersionCode。
 * 常见场景是后端接口不兼容老版本了（比如下单参数改了），不更新就用不了。
 */
export function isForceUpdate(local, remote) {
	if (!remote) return false
	if (remote.force === true) return true
	const lc = Number(local && local.versionCode) || 0
	const min = Number(remote.minVersionCode) || 0
	return lc > 0 && min > 0 && lc < min
}

/**
 * 下载 APK。
 * @returns {{ promise: Promise<string>, abort: Function }} abort 供「取消」按钮用
 */
export function downloadApk(url, onProgress) {
	let task = null
	const promise = new Promise((resolve, reject) => {
		task = uni.downloadFile({
			url,
			success: (res) => {
				if (res.statusCode !== 200) return reject(new Error(`下载失败（HTTP ${res.statusCode}）`))
				if (!res.tempFilePath) return reject(new Error('下载失败：没有拿到文件'))
				resolve(res.tempFilePath)
			},
			fail: (err) => {
				const msg = (err && err.errMsg) || ''
				if (/abort/i.test(msg)) return reject(new Error('已取消更新'))
				reject(new Error(/timeout/i.test(msg) ? '下载超时，请检查网络后重试' : '下载失败，请检查网络'))
			},
		})
		if (task && typeof task.onProgressUpdate === 'function' && onProgress) {
			task.onProgressUpdate((p) => {
				const total = Number(p.totalBytesExpectedToWrite) || 0
				const now = Number(p.totalBytesWritten) || 0
				onProgress({
					// total 为 0 时（部分服务器不给 Content-Length）只报已下载字节
					percent: total > 0 ? Math.min(100, Math.floor((now / total) * 100)) : 0,
					received: now,
					total,
				})
			})
		}
	})
	return { promise, abort: () => task && task.abort && task.abort() }
}

/**
 * 保证交到安装器手里的是一个 `.apk` 文件。
 *
 * 坑在哪：uni.downloadFile 的临时文件名来自 URL 最后一段，如果 apkUrl 带了
 * `?t=xxx` 之类的查询串、或者服务器没给规范的扩展名，下下来的临时文件就可能
 * 没有 .apk 后缀，`plus.runtime.install` 会以 `InstallError` 失败 ——
 * 报错信息里完全看不出是「后缀不对」。
 * 所以这里补一刀：不是 .apk 就复制一份规范命名的到 _downloads 再用。
 */
function ensureApkPath(tempPath) {
	// #ifndef APP-PLUS
	return Promise.resolve(tempPath)
	// #endif
	// #ifdef APP-PLUS
	if (/\.apk$/i.test(tempPath)) return Promise.resolve(tempPath)
	return new Promise((resolve) => {
		const fallback = () => resolve(tempPath)
		try {
			plus.io.resolveLocalFileSystemURL(
				tempPath,
				(entry) => {
					plus.io.resolveLocalFileSystemURL(
						'_downloads',
						(dir) => {
							// 固定文件名：重复下载时直接覆盖，不会越堆越多
							entry.copyTo(
								dir,
								'youpin-update.apk',
								() => resolve('_downloads/youpin-update.apk'),
								fallback
							)
						},
						fallback
					)
				},
				fallback
			)
		} catch (e) {
			fallback()
		}
	})
	// #endif
}

/**
 * 拉起系统安装器。
 *
 * 成功后**不要**以为应用已经更新了 —— 安装器还在前台等用户点「安装」，
 * 这里 resolve 只代表「安装器拉起成功」。所以调用方要么提示「请在系统弹窗里点安装」，
 * 要么直接 restart（用户装完回来会看到新版本）。
 */
export function installApk(filePath) {
	// #ifndef APP-PLUS
	return Promise.reject(new Error('当前环境不支持安装'))
	// #endif
	// #ifdef APP-PLUS
	return ensureApkPath(filePath).then(
		(path) =>
			new Promise((resolve, reject) => {
				plus.runtime.install(
					path,
					{ force: false },
					() => resolve(true),
					(err) => reject(new Error((err && err.message) || '安装失败，请检查安装权限'))
				)
			})
	)
	// #endif
}

/**
 * 有没有「安装未知应用」的权限（Android 8.0+ 才需要）。
 * iOS / 低版本 Android 恒为 true。
 */
export function canInstallPackages() {
	// #ifdef APP-PLUS
	if (plus.os.name !== 'Android') return true
	const version = parseInt(plus.os.version, 10) || 0
	if (version < 8) return true
	try {
		const main = plus.android.runtimeMainActivity()
		return !!main.getPackageManager().canRequestPackageInstalls()
	} catch (e) {
		// 机型 ROM 差异大，取不到就当没权限，让用户去设置里开一次（比直接失败强）
		return false
	}
	// #endif
	// #ifndef APP-PLUS
	return true
	// #endif
}

/**
 * 跳到「安装未知应用」授权页（Android 8.0+）。
 * 用户从设置页回来后要重新点「立即更新」—— 系统不会自动回到我们这。
 */
export function openInstallPermissionSetting() {
	// #ifdef APP-PLUS
	if (plus.os.name !== 'Android') return false
	try {
		const main = plus.android.runtimeMainActivity()
		const Intent = plus.android.importClass('android.content.Intent')
		const Settings = plus.android.importClass('android.provider.Settings')
		const Uri = plus.android.importClass('android.net.Uri')
		const intent = new Intent(
			Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
			Uri.parse(`package:${main.getPackageName()}`)
		)
		main.startActivity(intent)
		return true
	} catch (e) {
		return false
	}
	// #endif
	// #ifndef APP-PLUS
	return false
	// #endif
}

/** 字节转 "26.4 MB"，清单里没写 size 也能用下载进度里的总数 */
export function formatSize(bytes) {
	const n = Number(bytes) || 0
	if (!n) return ''
	if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
	return `${(n / 1024 / 1024).toFixed(1)} MB`
}
