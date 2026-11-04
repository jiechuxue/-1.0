/**
 * 聊天会话偏好（拉黑 / 免打扰 / 置顶）的本地存储层。
 *
 * 为什么单独抽一个文件：
 *   1. 「拉黑」原来只按会话写了一个布尔键 `chat_blocked_<merchantId>`，
 *      能判断"这个人拉黑了没有"，但**取不出店铺名**——设置页里的黑名单
 *      列表需要「头像 + 店名 + 拉黑时间 + 解除按钮」，光有 id 渲染不出来。
 *   2. 现在黑名单是唯一数据源（一份数组），会话页判断、消息中心过滤、
 *      设置页统计、黑名单页展示都读它，不会再出现"某处说拉黑了、某处没有"。
 *   3. 后端 messages 表没有这些字段，也不为一个单机偏好加表 —— 本地存即可，
 *      但每个开关都必须有可验证的真实行为。
 */

const LIST_KEY = 'chat_block_list'
const LEGACY_KEY = (id) => 'chat_blocked_' + id

/** uni storage 的读写都走 try：存储异常不该让页面白屏 */
function read(key) {
	try {
		return uni.getStorageSync(key)
	} catch (e) {
		return ''
	}
}

function write(key, value) {
	try {
		uni.setStorageSync(key, value)
	} catch (e) {
		/* 存储不可用就当本次不生效，不影响会话本身 */
	}
}

/**
 * 读黑名单数组：[{ id, name, avatar, at }]。
 * 顺带把老版本按会话写的 `chat_blocked_<id>` 迁移进来（名字先用「商家 <id>」占位，
 * 进过黑名单页解除一次即可），迁移完就把旧键删掉，避免两套数据打架。
 */
export function getBlockList() {
	let list = read(LIST_KEY)
	if (!Array.isArray(list)) list = []
	let migrated = false
	try {
		const info = uni.getStorageInfoSync()
		const keys = (info && info.keys) || []
		keys.forEach((k) => {
			if (!k || k.indexOf('chat_blocked_') !== 0) return
			const id = Number(k.slice('chat_blocked_'.length))
			if (id > 0 && !!read(k) && !list.some((it) => Number(it.id) === id)) {
				list.push({ id, name: '商家 ' + id, avatar: '', at: Date.now() })
				migrated = true
			}
			uni.removeStorageSync(k)
		})
	} catch (e) {
		/* 拿不到 keys 就只用新数据 */
	}
	if (migrated) write(LIST_KEY, list)
	return list.sort((a, b) => Number(b.at || 0) - Number(a.at || 0))
}

/** 该商家是否被拉黑（会话页 / 消息中心 / 黑名单页共用这一个判断） */
export function isBlocked(merchantId) {
	const id = Number(merchantId)
	if (!id) return false
	return getBlockList().some((it) => Number(it.id) === id)
}

/**
 * 拉黑。name / avatar 用来在黑名单页展示 —— 会话页能拿到商家名就顺手存下来，
 * 拿不到就给「商家 <id>」兜底，至少能认出是哪一家。
 */
export function blockMerchant(merchantId, info = {}) {
	const id = Number(merchantId)
	if (!id) return
	const list = getBlockList().filter((it) => Number(it.id) !== id)
	list.unshift({
		id,
		name: String(info.name || '').trim() || '商家 ' + id,
		avatar: String(info.avatar || ''),
		at: Date.now(),
	})
	write(LIST_KEY, list)
	// 旧键顺手清掉：迁移靠它，新逻辑不再用它
	uni.removeStorageSync(LEGACY_KEY(id))
}

/** 解除拉黑：从黑名单里移除，会话与发消息能力立即恢复 */
export function unblockMerchant(merchantId) {
	const id = Number(merchantId)
	if (!id) return
	write(
		LIST_KEY,
		getBlockList().filter((it) => Number(it.id) !== id)
	)
	uni.removeStorageSync(LEGACY_KEY(id))
}

/** 黑名单数量（设置页那一行显示用，不必把整张列表拿出来） */
export function blockCount() {
	return getBlockList().length
}
