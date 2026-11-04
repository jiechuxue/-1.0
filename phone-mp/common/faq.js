// 帮助中心常见问题 —— 前端静态配置
//
// ⚠ 后端**没有** FAQ 表（库里 18 张表都没有），所以这里的问题与答案写在前端。
//   这些不是「编造的数据」，而是这个项目**真实支持的业务流程**：
//   每一条答案都对着代码核实过（售后类型白名单、结算页只能选一张券、订单状态流转…），
//   项目里没有的能力（发票、快递单号、积分获取）就如实写「暂未开通」，不编答案。
//
// action 是答案下面可点的那一步操作，指向真实存在的页面。

/** 问题分类（对应设计图 4 个宫格） */
export const FAQ_CATS = [
	{ key: 'pay', label: '购买付款', icon: '🛒', bg: '#e8f0ff' },
	{ key: 'ship', label: '配送售后', icon: '📦', bg: '#fff1e2' },
	{ key: 'member', label: '会员优惠', icon: '👑', bg: '#fff7e0' },
	{ key: 'account', label: '账号安全', icon: '🔒', bg: '#f2ecff' },
]

/**
 * 常见问题。
 *  answer 里用「」括起来的是页面上的操作路径；action 是可点的下一步。
 */
export const FAQS = [
	{
		id: 'refund',
		cat: 'ship',
		q: '怎么申请退款 / 退货退款？',
		a: '进入「我的订单」→ 选择订单点「申请售后」→ 选择「仅退款」或「退货退款」→ 填写原因提交即可。审核通过后款项按原支付方式退回。',
		action: { label: '去我的订单', url: '/pages/order/index' },
	},
	{
		id: 'coupon-stack',
		cat: 'member',
		q: '优惠券为什么不能叠加使用？',
		a: '每笔订单只能使用一张优惠券。结算页会显示当前选中的那张，金额在总价里直接抵扣；想换一张，先点「不使用优惠券」再重新选。',
	},
	{
		id: 'address',
		cat: 'ship',
		q: '怎么修改收货地址？',
		a: '地址簿里的地址随时可以在「收货地址」里新增或编辑；但订单一旦提交，收货地址就不能自行修改了，需要联系在线客服协助处理。',
		action: { label: '管理收货地址', url: '/pages/address/index' },
	},
	{
		id: 'ship-time',
		cat: 'ship',
		q: '订单什么时候发货？',
		a: '订单状态由商家更新：提交后是「待付款」，付款后变「待发货」，商家发货后变「待收货」，确认收货后变「已完成」。具体发货时效以商家为准。',
		action: { label: '查看订单状态', url: '/pages/order/index' },
	},
	{
		id: 'pay',
		cat: 'pay',
		q: '下单后还能付款吗？',
		a: '可以。待付款订单在「我的订单 → 待付款」里点开，走收银台确认支付即可；不想买了也可以在那里取消订单。',
		action: { label: '去待付款订单', url: '/pages/order/index' },
	},
	{
		id: 'logistics',
		cat: 'ship',
		q: '怎么查看物流 / 配送进度？',
		a: '订单详情页能看到当前状态和收货地址。平台暂未接入快递单号查询，想了解具体配送情况可以直接联系商家客服。',
		action: { label: '联系客服', url: '/pages/support/index' },
	},
	{
		id: 'growth',
		cat: 'member',
		q: '会员成长值怎么计算？',
		a: '成长值 = 已完成订单实付金额（1 元 = 1 点）+ 每完成一单额外 +10 点。等级门槛：白银 0 / 黄金 500 / 铂金 1000 / 钻石 3000。',
		action: { label: '查看会员中心', url: '/pages/member/index' },
	},
	{
		id: 'invoice',
		cat: 'pay',
		q: '发票什么时候可以开具？',
		a: '平台暂未开通发票服务，主体功能上线后会在这里说明。如果确有开票需求，可以先联系在线客服登记。',
		action: { label: '联系客服', url: '/pages/support/index' },
	},
	{
		id: 'account',
		cat: 'account',
		q: '怎么修改手机号或密码？',
		a: '在「设置 → 个人信息 / 手机号」里可以修改联系方式；忘记密码可以在登录页走「忘记密码」用手机号或邮箱重置。',
		action: { label: '去设置', url: '/pages/settings/index' },
	},
	{
		id: 'login-fail',
		cat: 'account',
		q: '登录不上怎么办？',
		a: '先确认账号密码是否输入正确；忘记密码用「忘记密码」重置。如果提示账号被限制，可以提交反馈说明情况，审核后会解除。',
		action: { label: '提交意见反馈', url: '/pages/feedback/index' },
	},
]
