// 移动端接口层 —— 与网页端 (vue-project/src/api) 完全同源，同一个后端、同一套路径
//
// ============================================================
// 2026-10-21 修订说明（对着 121.40.180.141 上的后端源码逐条核对过）
// ============================================================
//  ★修复 1【会删错数据】deleteCheckedCart
//    后端已把 `DELETE /cart/checked/:userId` 改成 `DELETE /cart/checked`（userId 取登录态），
//    原因写在 cart.controller.ts 里：老接口路径带 userId 且不校验归属，换个数就能清空别人的车。
//    我们这边还拼着 `/cart/checked/${userId}` → 会命中 `@Delete(':id')`，
//    把 userId 当成购物车行 id 去删。表现：删除选中项失效，甚至删掉不相干的商品。
//
//  ★修复 2  favorites / cart 的几个接口还在往 URL、body 里塞 userId
//    这些模块现在一律 `@CurrentUser('id')` 取登录态，传了也不生效（只是看着像有用）。
//    老 DTO 为了兼容没加 forbidNonWhitelisted，所以不会 400，但会误导排查。
//    本次改成不再传 userId，**函数签名保留**（多传的实参 JS 直接忽略，页面不用改）。
//
//  ★修复 3  端口说明与实测不符
//    原文写「8080 / 8081 不放 /api，别用」—— 2026-10-21 11:00 实测三个端口都有 /api 反代：
//      :80    ✅ 用户端   + /api + /uploads
//      :8080  ✅ 商家端   + /api + /uploads   ← 不是"不放"
//      :8081  ✅ 管理后台 + /api + /uploads   ← 不是"不放"
//      :8082  ⚠️ 本机 200，公网 000（安全组未放行）
//      :3000  ❌ 不对公网开放，只给 nginx 本机反代
//
//  ★修复 4  LAN_HOST 注释写 .37、代码写 .30，两者打架，已统一（换网络改这一行即可）
// ============================================================
//
// API 基址（三端统一，各走各的路）
//   H5 开发调试   → 跟随页面 hostname 直连 :3000（本地 npm run dev:h5 照旧能用）
//   H5 生产构建   → 空串，走同源相对路径 /api，由 nginx 反代到 127.0.0.1:3000
//   App           → 绝对地址，走 nginx 的 80 端口 /api 反代
//   微信小程序    → 绝对地址（必须是 https + 已备案域名，见下方的坑）
//
// ⚠⚠ 真机调试别用 127.0.0.1
//   手机里的 127.0.0.1 指的是「手机自己」，打不到你电脑上跑的后端，
//   表现为 request:fail timeout 或 url not in domain list。
//
// 📌 本机局域网 IP（Windows: WLAN），仅供 H5 / 小程序开发调试兜底
//    换网络后用这个命令查：
//    node -e "console.log(Object.values(require('os').networkInterfaces()).flat().find(i=>i.family==='IPv4'&&!i.internal).address)"
// 2026-11-04 实测：本机 WLAN 已变成 .25（DHCP 重新分配），
// 旧值 .28 连不通（curl 返回 000），改这一行即可。换网络后再用上面的 node 命令查一次。
const LAN_HOST = '192.168.10.25'

// 🔧 APP / 小程序用的服务器地址
//
//    ⚠ 无域名内测方案：公网 IP + nginx 反代，只够 Android 内测。
//    ⚠⚠ 走 **80 端口**，不要写成 :8082 ——
//       8082 的 nginx 是有的（本机 curl 200），但云安全组没放行，
//       外网实测 http_code=000（连不通）。80 端口的 /api 反代才是通的。
//
//    端口可用性（2026-10-21 公网实测）：
//      :80    ✅ 用户端静态站 + /api + /uploads 反代
//      :8080  ✅ 商家端静态站 + /api + /uploads 反代
//      :8081  ✅ 管理后台静态站 + /api + /uploads 反代
//      :8082  ⚠️ H5 站点，本机 200 / 公网 000
//      :3000  ❌ 不对公网开放
//
//    ★ 121.40.180.141 才是跑着 nginx + NestJS 的那台
//      114.55.248.62 上并没有你的后端，别用那个 IP
//
//    正式方案：必须是「已 ICP 备案 + HTTPS」的域名
//      - Android 9+ 默认禁止明文 HTTP（靠 manifest.json 的 usesCleartextTraffic）
//      - iOS ATS 同样限制 http
//      - 微信小程序强制 https 合法域名 —— 当前 MP_HOST 是 http 裸 IP，
//        只有「开发者工具勾了不校验合法域名」的开发版能用，正式版必挂
//    拿到域名并备案通过后，把下面这行换成 `https://app.你的域名.com` 即可
const PROD_ORIGIN = 'http://121.40.180.141'

// 小程序用的地址（当前无域名，先跟 APP 共用 IP；有域名后换成 https）
const MP_HOST = PROD_ORIGIN

// ============================================================
// APP 端「服务器地址」热配置
//   IP 变了不必重新打包：APP 里改一次、重启即可（见 setApiOrigin）
//   优先级：storage 里的 api_origin  >  PROD_ORIGIN
// ============================================================
const ORIGIN_STORAGE_KEY = 'api_origin'

let origin = `http://${LAN_HOST}:3000`



// 开发版（dev:mp-weixin）走本机后端：开发者工具里关掉 urlCheck 后，
// 局域网 IP + :3000 可以直接连。生产构建才用 MP_HOST。
//
// ⚠ 默认必须用**局域网 IP**，不能用 127.0.0.1：
//   模拟器的请求由电脑发出，两者都通；但**真机预览**时 127.0.0.1 指的是手机自己，
//   连过去就是 ERR_CONNECTION_REFUSED（表现为「微信登录失败 / request:fail」）。
//   LAN_HOST 随网络变化，换网络后用注释里的 node 命令查一下改这一行；
//   storage 里的过期地址会被下面的校验自动丢弃，不会再"卡住"旧 IP。
origin = process.env.NODE_ENV === 'development' ? `http://${LAN_HOST}:3000` : MP_HOST

/**
 * 当前地址的来源：'default'（代码里的默认值）或 'storage'（被热配置覆盖）。
 * ⚠ 必须单独记一个变量：以前 getApiOriginInfo() 里写死 'default'，
 *   热配置明明生效了，App.vue 的启动日志还是打印 default，排查时会被这条假日志带偏。
 */
let originSource = 'default'
try {
	const saved = String(uni.getStorageSync(ORIGIN_STORAGE_KEY) || '').replace(/\/+$/, '')
	if (saved) {
		/**
		 * 开发版只认两种覆盖值：本机回环，或「本机当前局域网 IP」。
		 *
		 * ⚠ 为什么要有这层校验：storage 里的 api_origin 优先级最高，
		 *   换网络 / 重启路由后旧 IP 还留在里面，就会一直盖掉默认值 ——
		 *   表现为满屏 request:fail（ERR_CONNECTION_REFUSED 或 timeout），
		 *   而且看代码根本看不出问题（代码里明明是 127.0.0.1）。
		 *   这里直接把过期地址丢掉，用户不必再手动 wx.removeStorageSync。
		 */
		const isLoopback = /\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(saved)
		// 任意内网地址都放行（192.168.x / 10.x / 172.16-31.x）：
		// 电脑 IP 由 DHCP 分配、换网络就变，让用户能在真机上直接填当前 IP，不必改源码重编
		const isPrivateLan = /\/\/(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(saved)
		const isCurrentLan = saved.indexOf('//' + LAN_HOST) === 0
		// 云端地址也放行：局域网连不上时（真机 + 防火墙），手动切云端是最快的兜底
		const isCloud = saved.indexOf(MP_HOST) === 0
		if (process.env.NODE_ENV !== 'development' || isLoopback || isPrivateLan || isCurrentLan || isCloud) {
			origin = saved
			originSource = 'storage'
		} else {
			uni.removeStorageSync(ORIGIN_STORAGE_KEY)
			console.warn('[api] 已丢弃过期的服务器地址：', saved, '→ 改用', origin)
		}
	}
} catch (e) {
	// 读 storage 失败不致命，继续用上面的默认值
}

/**
 * 当前生效的 API 基址。
 *
 * ⚠ 不用 `const BASE_URL` 固定下来：小程序开发版需要「局域网连不上时自动回退本机回环」，
 *   基址必须能在运行时被改写（见 canFallbackToLoopback）。
 */
let baseOrigin = origin
const apiBase = () => `${baseOrigin}/api`

/** 兼容旧引用（本项目内部已全部改用 apiBase()） */
export const BASE_URL = `${origin}/api`

/**
 * 当前生效的服务器地址（不含 /api）。
 * 排查「登录失败」时先把它打到日志里看一眼 —— 见 App.vue onLaunch。
 */
export const API_ORIGIN = origin

/**
 * 运行时修改服务器地址（仅 APP / H5 有效，小程序不生效）。
 * 地址变了不用重新打包，改完**重启 APP** 即可。
 * @param {string} next 形如 http://1.2.3.4 或 https://app.example.com
 * @returns {boolean} 是否保存成功
 */
export function setApiOrigin(next) {
	const value = String(next || '').trim().replace(/\/+$/, '')
	if (!/^https?:\/\/[^/\s]+$/i.test(value)) {
		uni.showToast({ title: '地址格式不对，示例 http://1.2.3.4', icon: 'none' })
		return false
	}
	try {
		uni.setStorageSync(ORIGIN_STORAGE_KEY, value)
		uni.showToast({ title: '已保存，请重启 APP 生效', icon: 'none' })
		return true
	} catch (e) {
		uni.showToast({ title: '保存失败', icon: 'none' })
		return false
	}
}

/** 恢复默认服务器地址（清掉热配置） */
export function resetApiOrigin() {
	try {
		uni.removeStorageSync(ORIGIN_STORAGE_KEY)
		uni.showToast({ title: '已恢复默认，请重启 APP 生效', icon: 'none' })
		return true
	} catch (e) {
		return false
	}
}

/** 当前服务器地址（含来源，便于排查） */
export function getApiOriginInfo() {
	// baseOrigin 可能被 loopback 回退改写过，返回它才是「此刻真正在打的地址」
	return { origin: baseOrigin, source: originSource, default: PROD_ORIGIN }
}

// 上传后的图片、商品图都是 /uploads/xxx 这种相对路径，非 H5 端需要补全域名
/**
 * @deprecated 只是模块加载那一刻的快照，**不要再用它拼地址**。
 *   基址会在运行时被改写（storage 热配置 / 局域网回退），用快照拼出来的图片会指向旧地址 ——
 *   典型症状是「接口通了、图全裂」。拼图片一律用 fullImage()。
 */
export const UPLOAD_BASE = origin

/**
 * 把后端返回的相对图片地址补成完整地址；已经是完整地址的原样返回。
 *
 * ⚠ 必须读 `baseOrigin`（可变）而不是 `UPLOAD_BASE`（快照）：
 *   以前这里用的是快照，一旦基址在运行时变了（真机切云端 / 模拟器回退 127.0.0.1），
 *   接口请求会跟着变、图片却还指向旧主机，于是「数据正常、图片全白」。
 */
export const fullImage = (path) => {
  if (!path) return ''
  const value = String(path)
  if (/^https?:\/\//i.test(value)) return value
  return baseOrigin + (value.startsWith('/') ? value : '/' + value)
}

/**
 * 请求参数归一：把 `userId` 统一转成数字。
 *
 * ⚠ 老接口（地址、订单等）的 DTO 里 userId 还是 `@IsNumber() @IsPositive()`，
 *   而 uni storage 里的 userId 可能是**字符串**（老版本写入 / 原生层写入 / 直接
 *   在 localStorage 里塞过 "66"）。类型不对时 class-validator 会把整个请求打回，
 *   用户看到的是「userId must be a number conforming to the specified constraints」
 *   这种纯后端术语的报错 —— 明明已登录，地址却拉不出来。
 *
 * 放在请求出口统一处理，而不是每个调用点各写一遍：调用点有二十多处，漏一处
 * 就会在某个页面复现同一个 bug。
 */
const normalizeUserId = (data) => {
	if (!data || typeof data !== 'object' || Array.isArray(data)) return data
	if (data.userId === undefined || data.userId === null || data.userId === '') return data
	const n = Number(data.userId)
	return Number.isFinite(n) ? { ...data, userId: n } : data
}

/**
 * 统一请求封装。
 * uni.request 没有 Promise 语义，这里包一层；同时按网页端的约定
 * 剥掉 { code, data, message } 外壳，业务层直接拿 data。
 */
/**
 * 运行环境判定：微信开发者工具模拟器 / 真实手机。
 *
 * ⚠ 这个区分很关键：真机上的 127.0.0.1 指的是**手机自己**，回退过去必然
 *   ERR_CONNECTION_REFUSED —— 以前不加判断，真机连不上时会先等 10s 超时、
 *   再花 10s 回退一个注定失败的地址，用户看到的是「点登录后转 20 秒才报错」。
 */
const isDevtools = (() => {
	try {
		const info = typeof uni.getSystemInfoSync === 'function' ? uni.getSystemInfoSync() : {}
		return (info && info.platform) === 'devtools'
	} catch (e) {
		return false
	}
})()

/**
 * 小程序开发版：局域网地址连不上（超时 / 拒绝）时，自动切到 127.0.0.1 再试一次。
 *
 * 场景：电脑连的是「公用网络」，Windows 防火墙默认拦入站 —— 开发者工具的请求
 * 由电脑发出，所以回环 127.0.0.1 永远通；真机没这个待遇（回环是手机自己），
 * 因此只在**模拟器**里回退，真机直接报可操作的错误。
 * 只在开发版生效，生产构建（走 MP_HOST）不受影响。
 */
const canFallbackToLoopback = (errMsg, retried) => {
  if (retried) return false
  if (process.env.NODE_ENV !== 'development') return false
  if (!isDevtools) return false
  if (/127\.0\.0\.1|localhost/.test(baseOrigin)) return false
  return /timeout|refused|ERR_CONNECTION/i.test(errMsg)
}

export const request = (options) => doRequest(options, false)

const doRequest = (options, retried) => {
  const { url, method = 'GET', data, header = {}, silent = false } = options

  // 已登录则带上 JWT（下单 / 拉地址等受保护接口依赖它）
  // ★ 注意：cart / favorites / coupons / messages 这些模块现在是**只认 JWT**，
  //   URL 和 body 里的 userId 一律被忽略，所以鉴权头必须带对。
  const token = uni.getStorageSync('token')
  const authHeader = token ? { Authorization: `Bearer ${token}` } : {}

  return new Promise((resolve, reject) => {
    uni.request({
      url: apiBase() + url,
      method,
      data: normalizeUserId(data),
      header: { 'Content-Type': 'application/json', ...authHeader, ...header },
      timeout: 10000,
      success: (res) => {
        const body = res.data
        if (!body || typeof body !== 'object') {
          if (!silent) uni.showToast({ title: '服务端返回数据为空', icon: 'none' })
          return reject(new Error('服务端返回数据为空'))
        }
        if (body.code === 200 || body.code === 0) return resolve(body.data)

        if (!silent) uni.showToast({ title: body.message || '请求失败', icon: 'none' })
        reject(new Error(body.message || '请求失败'))
      },
      fail: (err) => {
        // ⚠ uni.request 的 fail 只给 errMsg，没有 message。
        //   以前直接 reject(err)，页面 catch 里 `e.message` 恒为 undefined，
        //   于是所有网络错误都退化成一个笼统的「登录失败」——
        //   分不清是 IP 不对、端口不通、明文被拦还是超时。这里把原因带出去。
        const errMsg = (err && err.errMsg) || 'request:fail'

        // 局域网不可达 → 切本机回环重试一次（仅小程序开发版）
        if (canFallbackToLoopback(errMsg, retried)) {
          baseOrigin = 'http://127.0.0.1:3000'
          console.warn('[api] 局域网不可达，已自动切到', baseOrigin, '重试；errMsg=', errMsg)
          return resolve(doRequest(options, true))
        }

        let reason = '网络异常，请稍后重试'
        if (/timeout/i.test(errMsg)) {
          // 真机连不上局域网，八成是「不在同一 WiFi」或「电脑防火墙拦了 3000」，直接把话说明白
          reason = process.env.NODE_ENV === 'development' && !isDevtools
            ? `手机连不上电脑（${baseOrigin}）：确认手机与电脑在同一 WiFi，且电脑防火墙放行 3000 端口`
            : `连接超时，请检查服务器地址：${baseOrigin}`
        } else if (/domain list|not in domain/i.test(errMsg)) {
          // 开发版一定是「开发者工具里的域名校验没关」，正式版才是域名没进白名单
          reason = process.env.NODE_ENV === 'development'
            ? '开发版未关闭域名校验：开发者工具 → 详情 → 本地设置'
            : '域名未加入小程序合法域名列表'
        } else if (/abort/i.test(errMsg)) {
          reason = '请求已取消'
        } else if (/ssl|cleartext|not permitted/i.test(errMsg)) {
          reason = '明文 HTTP 被系统拦截（需开启 usesCleartextTraffic）'
        }
        if (!silent) uni.showToast({ title: reason, icon: 'none' })

        const error = new Error(reason)
        error.errMsg = errMsg
        error.url = apiBase() + url
        // 控制台留一条完整的，方便真机连 adb logcat / 开发者工具看
        console.error('[API FAIL]', error.url, errMsg)
        reject(error)
      },
    })
  })
}

/** 商品列表：一次性拉全量（网页端已取消分页，前端不再翻页） */
const PRODUCTS_TTL = 30 * 1000
// 内存热缓存：短时间内的商品列表重复读直接命中，避免首页/搜索/店铺/人气每页各拉一次 1000 条
const productCache = new Map() // key(参数串) -> { at, data }
const productInflight = new Map() // key(参数串) -> 进行中 Promise：并发去重，同一请求未返回前复用同一次

export const getProductList = (params = {}) => {
  const key = JSON.stringify(params || {})
  const hit = productCache.get(key)
  if (hit && Date.now() - hit.at < PRODUCTS_TTL) return Promise.resolve(hit.data)

  const inflight = productInflight.get(key)
  if (inflight) return inflight

  const p = request({ url: '/products', data: { pageSize: 1000, ...params } })
    .then((data) => {
      productCache.set(key, { at: Date.now(), data })
      productInflight.delete(key)
      return data
    })
    .catch((err) => {
      productCache.delete(key)
      productInflight.delete(key)
      throw err
    })
  productInflight.set(key, p)
  return p
}

/** 热销榜：后端按真实成交量排序，只回在架且有货的商品 */
export const getHotProducts = (limit = 3) =>
  request({ url: '/products/hot', data: { limit } })

/**
 * 全站销量映射（公开）：{ [productId]: 已售件数 }。
 * ⚠ 不要用 getHotProducts 拿销量 —— `/products/hot` 的 limit 上限是 10，只覆盖热销前 10 件。
 */
export const getSoldMap = () => request({ url: '/products/sold-map' })

/** 批量好评率映射（公开）：{ [productId]: { total, good, avg } }，没有评价的商品不在其中 */
export const getRatingMap = () => request({ url: '/reviews/rating-map' })

/** 商品详情 */
export const getProductDetail = (id) => request({ url: `/products/${id}` })

/* ===== 店铺（公开） ===== */

/** 店铺信息（公开）：:id 是商家的用户 id，返回 { id, name, username, avatar, bio, address, openTime, closeTime, isVerified } */
/**
 * silent：商家注销后老订单还挂着它的 id，每次进店铺页都会 404。
 * 不静默的话每次都给用户弹一个「店铺不存在」的 toast，而页面本身另有空态可读。
 */
export const getShopInfo = (id) => request({ url: `/products/shop/${id}`, silent: true })

/* ===== 店铺关注（需登录） ===== */

/** 我有没有关注这家店 + 这家店总关注数 → { followed, followers } */
export const getShopFollowStatus = (merchantId) =>
  request({ url: `/shop-follows/${merchantId}` })

/** 关注店铺（重复关注不报错，后端返回「已经关注过了」）*/
export const followShop = (merchantId) =>
  request({ url: `/shop-follows/${merchantId}`, method: 'POST' })

/** 取消关注（没关注过也不报错）*/
export const unfollowShop = (merchantId) =>
  request({ url: `/shop-follows/${merchantId}`, method: 'DELETE' })

/** 我关注的店铺列表 */
export const getFollowedShops = () => request({ url: '/shop-follows' })

/* ===== 消息 / 客服（需登录） ===== */

/** 可联系客服的商家列表（需登录）：[{ merchantId, name, avatar }] */
export const getMerchants = () => request({ url: '/messages/merchants' })

/** 某用户与某商家的消息历史（正序）：params: { merchantId, userId } */
export const getMessagesHistory = (params = {}) =>
  request({ url: '/messages/history', data: params })

/** 发送消息（需登录）：{ content, merchantId: 商家ID }，角色由服务端判定 */
export const sendMessage = (data) => request({ url: '/messages', method: 'POST', data })

/** 标记会话已读：把对方发来的未读标成已读 */
export const markConversationRead = (data) =>
  request({ url: '/messages/read', method: 'PATCH', data })

/**
 * AI 客服运行状态（需登录）：{ enabled, mode, model, csMerchantId }
 * mode=llm 接了大模型；mode=kb 是知识库兜底。
 * 会话页用它判断「当前这位是不是 AI 客服」，从而显示 AI 标识与"正在回复"气泡。
 */
export const getAiStatus = () => request({ url: '/messages/ai/status', silent: true })

/**
 * 我的会话列表（需登录，消息中心用）：
 * [{ merchantId, name, avatar, lastMessage, lastRole, lastAt, unread }]，按最近活跃排序
 */
export const getMyConversations = () => request({ url: '/messages/my-conversations' })

/** 我的未读消息总数（需登录，底部聊天红点用）：会话未读 + 平台通知未读 */
export const getUnreadCount = () => request({ url: '/messages/unread-count', silent: true })

/**
 * 默认商家（平台客服入口用）。
 * silent：这是「列表里补一条客服入口」的增强信息，失败不该给用户弹裸的后端报错
 * （比如商家身份打开消息中心时的「缺少 userId」），页面对它本来就是 try/catch 可缺省。
 */
export const getDefaultMerchant = () => request({ url: '/messages/default-merchant', silent: true })

/* ===== 商家入驻（需登录） ===== */

/**
 * 提交入驻申请（需登录）：
 * { shopName 店铺名称, contactName 联系人, realName 实名, phone 手机号, category 主营类目, intro? 店铺简介 }
 * ⚠ 后端 category 是**单值字符串**，所以页面上的类目是单选，不是多选。
 */
export const createMerchantApplication = (data) =>
  request({ url: '/merchant-applications', method: 'POST', data })

/** 我的入驻申请（需登录）：按时间倒序的申请记录（含状态与审核意见） */
export const getMyMerchantApplication = () => request({ url: '/merchant-applications/mine' })

/* ===== 实名认证（需登录） ===== */

/**
 * 我的实名认证状态。
 * 返回 data = { record }，record 为 null 表示从未提交过（页面渲染「未认证」空态）。
 * record.idCardNo 是**脱敏**后的（前 6 后 4），完整号后端不下发。
 */
export const getMyRealNameVerification = () =>
  request({ url: '/real-name-verifications/mine' })

/**
 * 提交 / 重新提交实名认证。
 * 一账号一条记录：首次新建；被驳回后在原记录上覆盖重提（后端追加日志）。
 * 已通过或审核中重复提交会被 400 挡下，前端据此提示。
 * @param {{realName:string,idCardNo:string,idCardFront:string,idCardBack:string,faceVerified?:boolean}} data
 */
export const submitRealNameVerification = (data) =>
  request({ url: '/real-name-verifications', method: 'POST', data })

/* ===== 评价（公开：游客也能看） ===== */

/**
 * 商品评价列表（公开接口）。
 * 返回 data = { list, total, totalCount, avgRating, tier, tiers:{all,good,mid,bad}, page, pageSize }
 *  - totalCount / avgRating / tiers 为全量口径（切档位不变）；total 为当前档位条数
 */
export const getProductReviews = (id, params = {}) =>
  request({ url: `/reviews/product/${id}`, data: { page: 1, pageSize: 20, ...params } })

/** 首页运营配置（轮播图 / 三张活动卡开关） */
export const getHomeSettings = () => request({ url: '/home-settings' })

/* ===== 登录鉴权 ===== */

/** 账号密码登录：成功后返回 { accessToken, expiresIn, user }，调用方自行持久化 token */
export const login = (data) => request({ url: '/auth/login', method: 'POST', data })

/** 注册（用户端）：返回新账号用户信息；成功后回登录页 */
export const register = (data) => request({ url: '/auth/register', method: 'POST', data })

/**
 * 小程序微信登录。
 * code 来自 `uni.login({ provider: 'weixin' })`，只有小程序端拿得到；
 * 后端用它换 openid（首次登录会自动建号并补一条欢迎通知）。
 * H5 / App 端没有 code，调用方应先判断环境再调这里。
 */
export const wechatLogin = (data) =>
  request({ url: '/auth/wechat-login', method: 'POST', data })

/**
 * 手机号登录 · 发送短信验证码。
 *
 * 返回 { expiresIn, resendIn, devCode? }：
 *   - `resendIn` 是后端给的冷却秒数，前端倒计时用它，别写死 60；
 *   - `devCode` 只有后端未接短信服务商（非生产环境）时才返回，
 *     前端在页面上提示出来，方便测试。生产环境不会有这个字段。
 */
export const sendSmsCode = (data) =>
  request({ url: '/auth/sms-code', method: 'POST', data, silent: true })

/**
 * 手机号 + 验证码登录。
 * 手机号没注册过时后端会自动建号，所以「注册」与「登录」是同一个入口。
 * 返回结构与 /auth/login 一致：{ accessToken, expiresIn, user }。
 */
export const smsLogin = (data) => request({ url: '/auth/sms-login', method: 'POST', data })

/* ===== 评价（发布需登录） ===== */

/** 发布评价：userId 由服务端绑定为当前登录用户，只需传 productId + rating(+content) */
export const createReview = (data) => request({ url: '/reviews', method: 'POST', data })

/** 找回密码：管理员发放的 6 位验证码 + 新密码，公开接口 */
export const resetPassword = (data) => request({ url: '/auth/reset-password', method: 'POST', data })

/** 当前登录用户信息（需登录）：返回 { id, username, nickname, phone, email, avatar, role, realName, address } */
export const getProfile = () => request({ url: '/auth/profile' })

/**
 * 更新当前登录账号的资料。
 * ⚠ 后端只接受这四个字段：nickname / phone / email / address
 *   （role、merchantId、密码、实名都不给自助改）。
 * 语义：**不传 = 保持原值，传空串 = 清空**。
 */
export const updateProfile = (data) => request({ url: '/auth/profile', method: 'PATCH', data })

/**
 * 注销账号（需登录，仅买家）。
 * 服务端做的是停用 + 匿名化，历史订单保留；成功后当前 token 立即失效，
 * 调用方必须清本地登录态并回登录页。
 */
export const deleteAccount = () => request({ url: '/auth/account', method: 'DELETE' })

/* ===== 收货地址（需登录） ===== */

/** 地址列表：按 userId 拉取当前买家的收货地址 */
export const getAddressList = (params = {}) =>
  request({ url: '/addresses', data: { page: 1, pageSize: 100, ...params } })

/** 新增地址 */
export const createAddress = (data) => request({ url: '/addresses', method: 'POST', data })

/* ===== 订单（需登录） ===== */

/** 下单：服务端在事务里扣库存并落订单，返回订单实体 */
export const createOrder = (data) => request({ url: '/orders', method: 'POST', data })

/** 订单列表 */
export const getOrderList = (params = {}) =>
  request({ url: '/orders', data: { page: 1, pageSize: 50, ...params } })

/** 订单详情：返回订单实体 + address + user */
export const getOrderDetail = (id) => request({ url: `/orders/${id}` })

/** 更新订单（含状态/支付方式）：下单即建「待付款」，假支付成功后置「待发货」 */
export const updateOrder = (id, data) => request({ url: `/orders/${id}`, method: 'PATCH', data })

/**
 * 只改订单状态。
 * 后端有流转白名单（见 orders.service.validateStatusTransition）：
 *   待付款 → 待发货 / 已取消
 *   待发货 → 待收货 / 已取消 / 已退款
 *   待收货 → 已完成 / 已退款
 *   已完成 → 已退款
 *   已取消、已退款 是终态
 * 乱跳会被 400 挡下，所以按钮只放白名单里的下一步。
 */
export const updateOrderStatus = (id, status) =>
  request({ url: `/orders/${id}/status`, method: 'PATCH', data: { status } })

/** 删除订单（已取消 / 已退款这类终态订单才给买家删） */
export const deleteOrder = (id) => request({ url: `/orders/${id}`, method: 'DELETE' })

/**
 * 申请售后：服务端校验订单归属与状态后，把订单信息 + 售后诉求组装成站内消息发给商家。
 * data: { reason(≤50，必填), detail?(≤200), type?: 'refund'|'return'|'exchange' }
 */
export const applyAfterSale = (id, data) =>
  request({ url: `/orders/${id}/after-sale`, method: 'POST', data })

/* ===== 售后（需登录） ===== */

/**
 * 我的售后单列表（买家端）。
 * 服务端按当前登录用户过滤（buyerId），返回 { list, total, page, pageSize }。
 * 「我的」页用它统计售后入口的数字。
 */
export const getMyAfterSales = (params = {}) =>
  request({ url: '/after-sales/mine', data: { page: 1, pageSize: 50, ...params } })

/* ===== 购物车（需登录） ===== */

/**
 * 购物车列表：服务端按 JWT 里的 userId 过滤（URL 里的 userId 已不生效），
 * 返回 { list, total, page, pageSize }（平铺，前端按 merchantId 分组）
 */
export const getCartList = (params = {}) =>
  request({ url: '/cart', data: { page: 1, pageSize: 200, ...params } })

/**
 * 加入购物车：同商品同规格已存在时服务端会**累加数量**。
 * productNo 是必填（商品编号，SP 开头那串），不是数字主键。
 */
export const addToCart = (data) => request({ url: '/cart', method: 'POST', data })

/** 改数量 */
export const updateCartQuantity = (id, quantity) =>
  request({ url: `/cart/${id}/quantity`, method: 'PATCH', data: { quantity } })

/** 单项勾选 / 取消勾选 */
export const updateCartChecked = (id, checked) =>
  request({ url: `/cart/${id}/checked`, method: 'PATCH', data: { checked } })

/**
 * 全选 / 取消全选。
 * ★ userId 已不再需要：后端 `PATCH /cart/all/checked` 只读 body.checked，
 *   归属取登录态。形参保留只为不动页面调用点。
 * @deprecated 第一个参数 userId 传了也没用，建议逐步改成 updateCartAllChecked(checked)
 */
export const updateCartAllChecked = (userId, checked) =>
  request({ url: '/cart/all/checked', method: 'PATCH', data: { checked } })

/** 删除单项 */
export const deleteCartItem = (id) => request({ url: `/cart/${id}`, method: 'DELETE' })

/**
 * 删除所有已勾选的商品。
 *
 * ★★ 修复重点 ★★
 * 后端已改成 `DELETE /cart/checked`（userId 取登录态），
 * 老写法 `/cart/checked/${userId}` 会命中 `@Delete(':id')`，
 * 把 userId 当成购物车行 id —— 轻则 404「购物车条目不存在」，重则删掉不相干的商品。
 *
 * @deprecated 第一个参数 userId 传了也没用，建议逐步改成 deleteCheckedCart()
 */
export const deleteCheckedCart = (userId) =>
  request({ url: '/cart/checked', method: 'DELETE' })

/* ===== 收藏（需登录） ===== */

/**
 * 收藏 / 取消收藏（服务端 toggle）：同一用户同一商品已收藏则取消，否则新增。
 * 收藏针对商品本身（不区分品种）。成功返回 { favorited }。
 * data 只需 { productId }；带 userId 也不会生效（后端取登录态）。
 */
export const toggleFavorite = (data) =>
  request({ url: '/favorites', method: 'POST', data })

/**
 * 查询是否已收藏某商品：返回 { favorited }。
 * ★ 后端 `GET /favorites/status` 只读 productId，userId 由 JWT 决定。
 * @deprecated 第一个参数 userId 已无用，建议逐步改成 getFavoriteStatus2(productId) 或直接传 productId
 */
export const getFavoriteStatus = (userId, productId) =>
  request({ url: `/favorites/status?productId=${productId}` })

/**
 * 收藏列表：服务端按 JWT 过滤，返回 { list, total }。
 * @deprecated 第一个参数 userId 已无用，建议逐步改成 getFavorites()
 */
export const getFavorites = (userId) =>
  request({ url: '/favorites', data: { page: 1, pageSize: 200 } })

/**
 * 收藏数量：按 JWT 统计，返回 { total }。
 * @deprecated 第一个参数 userId 已无用，建议逐步改成 getFavoriteCount()
 */
export const getFavoriteCount = (userId) =>
  request({ url: '/favorites/count' })

/** 取消收藏（收藏列表页用）：data: { productId } */
export const removeFavorite = (data) =>
  request({ url: '/favorites', method: 'DELETE', data })

/* ===== 地址补充 ===== */

/** 修改地址 */
export const updateAddress = (id, data) =>
  request({ url: `/addresses/${id}`, method: 'PATCH', data })

/** 删除地址 */
export const deleteAddress = (id) => request({ url: `/addresses/${id}`, method: 'DELETE' })

/* ===== 上传 ===== */

/**
 * 上传一张图片（multipart/form-data），成功后返回后端记录（含完整 url）。
 * 上传接口是 `POST /upload/file`，字段名固定为 `file`，需要登录态。
 * 售后凭证、头像等场景都用它。
 */
export const uploadImage = (filePath) =>
  new Promise((resolve, reject) => {
    const token = uni.getStorageSync('token')
    uni.uploadFile({
      url: apiBase() + '/upload/file',
      filePath,
      name: 'file',
      header: token ? { Authorization: `Bearer ${token}` } : {},
      success: (res) => {
        let body = null
        try {
          body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
        } catch (e) {
          body = null
        }
        if (body && (body.code === 200 || body.code === 0)) return resolve(body.data)
        reject(new Error((body && body.message) || '上传失败'))
      },
      fail: (err) => {
        const errMsg = (err && err.errMsg) || 'upload:fail'
        console.error('[UPLOAD FAIL]', apiBase() + '/upload/file', errMsg)
        reject(new Error(`上传失败（${errMsg}），请检查网络或服务器地址`))
      },
    })
  })

/* ===== 优惠券 ===== */

/** 可领取的券（公开接口；带 userId 会额外返回「我已领几张」） */
export const getAvailableCoupons = (userId) =>
  request({ url: '/coupons', data: userId ? { userId } : {} })

/** 我的券：返回 { list, total, counts: { usable, used, expired } } */
export const getMyCoupons = (userId, status) =>
  request({ url: '/coupons/mine', data: status ? { userId, status } : { userId } })

/** 领取一张券 */
export const claimCoupon = (couponId, data) =>
  request({ url: `/coupons/${couponId}/claim`, method: 'POST', data })

/** 兑换码兑换 */
export const redeemCoupon = (data) =>
  request({ url: '/coupons/redeem', method: 'POST', data })

/* ===== 意见反馈 ===== */

/**
 * 提交反馈。
 * type 白名单：bug 功能异常 / suggest 产品建议 / purchase 购买问题 / other 其他；
 * content 必填 ≤500；images 最多 4 张（先走 uploadImage 拿到 url）；contact 选填。
 */
export const createFeedback = (data) =>
  request({ url: '/feedbacks', method: 'POST', data })

/**
 * 我的反馈：返回 { list, total, page, pageSize }，新的在前。
 * ⚠ 归属由登录态（后端从 JWT 取 id）决定，这里**不再传 userId** ——
 * 以前靠 query 传参，换个数字就能翻到别人的反馈。
 */
export const getMyFeedbacks = (pageSize = 20) =>
  request({ url: '/feedbacks/mine', data: { pageSize } })
