/**
 * 「退款/订单详情」卡片消息的文本解析。
 *
 * 消息表只有 content 文本字段，没有消息类型 —— 所以「顾客发给店铺的
 * 退款详情卡片」完全靠 content 的约定格式驱动：
 *
 *   【订单详情】
 *   订单号：OD2026...
 *   商品：魅族22（12GB+256GB · 星际灰）× 1
 *   订单金额：￥3999.00
 *   退款金额：￥3999.00
 *   退款类型：仅退款
 *   退款原因：商品与描述不符
 *   售后单号：AS2026...
 *   售后状态：待处理
 *   申请时间：2026-10-19 09:30
 *   商品图：/uploads/xxx.jpg
 *
 *   【售后申请】          ← 另一种前缀（订单页/退款进度页发的申请消息）
 *   订单号：ORD2026...
 *   商品：星曜·全能本 Pro 16 × 1
 *   售后类型：仅退款
 *   售后原因：质量问题
 *   申请时间：2026-10-20 08:57
 *
 * ⚠ 两种前缀都要认：只认【订单详情】时，【售后申请】消息会退化成一大坨
 * 裸文本气泡（实测 290×244px，整屏都是灰字），看着就像「气泡被撑大」。
 *
 * 生成方是 refund-progress-sheet 的 buildOrderContent；
 * 消费方是聊天页（pages/service）的 cardOf()。
 * 两边只通过本文件的格式约定耦合，改格式时同步注释。
 */

/** 判断并解析 content；不是卡片消息返回 null */
export function parseAfterSaleContent(content) {
	if (!content) return null
	const text = String(content)
	const isApply = text.indexOf('【售后申请】') === 0
	if (!isApply && text.indexOf('【订单详情】') !== 0) return null

	const map = {}
	text.split('\n').forEach((line) => {
		const idx = line.indexOf('：')
		if (idx > 0) map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
	})
	if (!Object.keys(map).length) return null

	// 商品行：`名称（规格）× 数量`，规格与数量都可缺省
	let productName = map['商品'] || ''
	let specName = ''
	let quantity = 0
	const mSpec = productName.match(/^(.*?)（(.+?)）(?:\s*×\s*(\d+))?$/)
	if (mSpec) {
		productName = mSpec[1]
		specName = mSpec[2]
		quantity = Number(mSpec[3] || 0)
	} else {
		const mQty = productName.match(/^(.*?)\s*×\s*(\d+)$/)
		if (mQty) {
			productName = mQty[1]
			quantity = Number(mQty[2])
		}
	}

	// 旧版只有一行 `售后：仅退款 · 待处理（单号 AS2026...）`，逐段兼容拆出
	let type = map['退款类型'] || ''
	let status = map['售后状态'] || ''
	let afterSaleNo = map['售后单号'] || ''
	if (map['售后']) {
		const parts = map['售后'].split('·')
		if (!type && parts[0]) type = parts[0].replace(/（.*/, '').trim()
		if (!status && parts[1]) status = parts[1].replace(/（.*/, '').trim()
		if (!afterSaleNo) {
			const mNo = map['售后'].match(/单号\s*([A-Za-z0-9]+)/)
			if (mNo) afterSaleNo = mNo[1]
		}
	}

	const price = map['订单金额'] || map['金额'] || ''
	const refundAmount = map['退款金额'] || ''

	return {
		/** 'detail' =【订单详情】（退款进度弹窗发的详情卡）；'apply' =【售后申请】（订单页发的申请） */
		kind: isApply ? 'apply' : 'detail',
		orderNo: map['订单号'] || '',
		/** 订单 id：卡片「查看详情」跳订单详情页的依据；老消息没这行 → 0，调用方再用订单号回查 */
		orderId: Number(map['订单ID'] || map['订单id'] || 0) || 0,
		/** 商品 id：旧版卡片跳商品详情页用；新版跳订单详情页 */
		productId: Number(map['商品ID'] || map['商品id'] || 0) || 0,
		productName: productName.trim(),
		specName,
		quantity,
		// 旧版叫「金额」，新版拆成订单金额/退款金额两个口径
		price,
		refundAmount,
		/** 两个口径都没有金额时（如【售后申请】）→ 卡片不渲染金额区，不硬凑一个 ￥-- */
		hasAmount: !!(refundAmount || price),
		type,
		/** 明细行左侧标签跟消息原文走：申请消息写「售后类型」，详情卡写「退款类型」 */
		typeLabel: map['退款类型'] ? '退款类型' : (map['售后类型'] ? '售后类型' : '退款类型'),
		reason: map['退款原因'] || map['售后原因'] || '',
		reasonLabel: map['退款原因'] ? '退款原因' : (map['售后原因'] ? '售后原因' : '退款原因'),
		afterSaleNo,
		status,
		image: map['商品图'] || '',
		createdAt: map['申请时间'] || '',
	}
}
