/**
 * 平台客服知识库（AI 客服的「事实来源」）
 * ---------------------------------------------------------------------------
 * 这里只写**项目里真实存在**的流程与规则：每个入口都对应 phone 端一个真实页面，
 * 没有做的功能（发票、赔付、改价）就如实说「暂未开通」，不让模型自己编。
 *
 * 两条消费路径：
 *   1. 有模型 key 时，这些条目会被拼进 system prompt，作为回答依据；
 *   2. 没有 key（或模型调用失败）时，直接按关键词命中条目作答 —— 这就是兜底模式，
 *      不依赖任何外部服务也能回话。
 */

/** 平台对外名称（与首页、登录页一致） */
export const PLATFORM_NAME = '优品商城';

/** 人工客服工作时间（平台客服账号的人工值守时段，非 7×24） */
export const HUMAN_SERVICE_HOURS = '每天 9:00 - 21:00';

export interface KbEntry {
  /** 条目标识，仅用于日志排查 */
  id: string;
  /** 命中关键词（任一命中即算，已做去重与长度排序） */
  keywords: string[];
  /** 回答正文。纯文本，前端气泡直接渲染，不要写 markdown */
  answer: string;
  /**
   * 是否要把「该用户近期的真实订单」摘录附在回答后面。
   * 「我的订单发货了吗」这类问题的答案取决于具体订单，光讲规则没用。
   */
  withOrders?: boolean;
}

export const KB: KbEntry[] = [
  {
    id: 'greeting',
    keywords: ['你好', '您好', '在吗', '在么', 'hi', 'hello', '有人吗', '客服'],
    answer:
      `您好，我是${PLATFORM_NAME}的智能客服，很高兴为您服务。` +
      '订单、发货、退款、优惠券、账号等问题都可以直接问我；需要人工时回复「转人工」。',
  },
  {
    id: 'shipping',
    keywords: ['发货', '什么时候发', '多久发', '几天到', '物流', '快递', '到哪了', '运单', '签收'],
    answer:
      '订单付款后由商家在 48 小时内发货（预售商品以商品页说明为准）。发货后可在「我的 → 待收货」里查看物流与运单号。',
    withOrders: true,
  },
  {
    id: 'refund',
    keywords: ['退款', '退货', '售后', '换货', '退钱', '不想要了', '质量问题', '退换'],
    answer:
      '可以在「我的 → 订单 → 订单详情 → 申请售后」提交，三种类型任选：仅退款（未收到货或无需退货）、退货退款（需寄回商品）、换货。' +
      '商家审核通过后按原路退回，到账时间以支付渠道为准。',
    withOrders: true,
  },
  {
    id: 'address',
    keywords: ['地址', '改地址', '收货地址', '换地址', '填错'],
    answer:
      '未发货的订单可以改地址：在「我的 → 收货地址」里维护好新地址后联系商家确认；已发货的订单地址无法修改，请联系快递协商改派。',
    withOrders: true,
  },
  {
    id: 'coupon',
    keywords: ['优惠券', '券', '满减', '折扣', '为什么不能用', '叠加'],
    answer:
      '优惠券在「我的 → 领券中心」领取，下单时在结算页选择使用。一笔订单只能用一张券，且需满足门槛金额与适用商品范围；已过期的券不会显示在可选列表里。',
  },
  {
    id: 'invoice',
    keywords: ['发票', '开票', '报销'],
    answer: '很抱歉，平台目前还没有开通在线开票功能。如需发票，可以回复「转人工」由人工客服协助登记。',
  },
  {
    id: 'pay',
    keywords: ['支付', '付款', '付不了', '支付失败', '重复扣款', '扣款'],
    answer:
      '待付款订单在「我的 → 待付款」里可以继续支付，超时未付会自动关闭。如果出现已扣款但订单仍未付款，请把支付时间与金额发给人工客服核对，回复「转人工」即可。',
  },
  {
    id: 'account',
    keywords: ['密码', '登录', '账号', '登不上', '改密码', '注销', '绑定'],
    answer:
      '修改密码、换绑手机号在「我的 → 设置」里操作。账号注销暂不支持自助办理，需要人工核验身份，请回复「转人工」。',
  },
  {
    id: 'member',
    keywords: ['会员', '积分', '等级', '成长值'],
    answer: '会员等级与积分在「我的 → 会员中心」查看，积分可在会员中心兑换权益。',
  },
  {
    id: 'verify',
    keywords: ['实名', '认证', '身份证'],
    answer: '实名认证入口在「我的 → 实名认证」，提交后由平台审核，审核结果会在页面里更新。',
  },
  {
    id: 'shop',
    keywords: ['关注', '店铺', '收藏', '取消关注'],
    answer: '关注的店铺在「我的 → 关注的店铺」里查看与管理，商品收藏在「我的 → 我的收藏」。',
  },
  {
    id: 'complaint',
    keywords: ['投诉', '举报', '差评', '态度', '骗', '假货'],
    answer:
      '非常抱歉给您带来不好的体验。这类问题需要人工核实，已为您转接人工客服，请稍等；也可以先在「我的 → 意见反馈」提交，方便我们跟进。',
  },
  {
    id: 'thanks',
    keywords: ['谢谢', '感谢', '好的', '知道了', '明白'],
    answer: '不客气，还有其他问题随时问我。祝您购物愉快！',
  },
];

/** 转人工的触发词（命中就不再让 AI 代答，避免"人工"被当成普通问题回答） */
export const HANDOFF_KEYWORDS = ['转人工', '人工客服', '真人', '找人工', '要人工', '人工'];

/**
 * 一段买家话术是否属于「转人工」请求。
 * AiService 用它决定要不要停掉 AI 改走人工，MessagesService 用它决定
 * 「这条会话是否已转人工、该不该出现在管理端消息中心」—— 两处共用同源判断。
 */
export function isHandoffText(text: string): boolean {
  const q = (text || '').toLowerCase();
  if (!q) return false;
  return HANDOFF_KEYWORDS.some((kw) => q.includes(kw));
}

/** 命中转人工时回的固定文案（这条也由 AI 账号发出，但语气是"已转接"） */
export const HANDOFF_REPLY =
  `好的，已为您转接人工客服。人工在线时间 ${HUMAN_SERVICE_HOURS}，` +
  '客服看到消息后会尽快回复，期间您可以把问题补充在这里。';

/** 一条都没命中、又没有模型可用时的兜底话术 */
export const FALLBACK_REPLY =
  '这个问题我暂时没有把握回答准确，已为您转接人工客服，请稍等。' +
  '您也可以换个说法再描述一下，比如「退款怎么申请」「订单什么时候发货」。';

/**
 * 模型「已经转接」的说法。
 * 不能只匹配「人工客服」—— 模型在正常答复里经常顺口提一句"如需发票请找人工客服"，
 * 那只是建议，不是已经转接。误判的代价是：界面顶栏变成"已转人工"、AI 静默 30 分钟，
 * 用户却根本等不到真人。
 */
export const HANDOFF_DONE = /已(为|帮)?您?转接|已转人工|正在(为您)?转接/;

/**
 * 一条 **商家侧**（AI 发的）消息是不是「已转人工」的转接话术。
 * 命中即认为这一刻之后是人工会话，三种来源都算：
 *   1. 买家要求转人工后 AI 回的固定文案 HANDOFF_REPLY；
 *   2. 知识库没命中时的兜底文案 FALLBACK_REPLY；
 *   3. 模型自己判断答不了、顺手写的一句"已为您转接人工客服…"（措辞不固定，按正则认）。
 *
 * AiService 用它决定 AI 要不要闭嘴，MessagesService 用它切分人工 / AI 两段会话 ——
 * 判断同源，避免出现「AI 已经说转接了，管理端收件箱却认为还没转」。
 */
export function isHandoffReply(content: string): boolean {
  const text = (content ?? '').trim();
  if (!text) return false;
  if (text === HANDOFF_REPLY || text === FALLBACK_REPLY) return true;
  return HANDOFF_DONE.test(text);
}

/** 把知识库拼成给模型看的「事实清单」 */
export function knowledgeForPrompt(): string {
  return KB.map((k) => `- ${k.answer}`).join('\n');
}

/**
 * 关键词命中：按关键词长度倒序匹配，避免「发货」被更短的「货」抢先。
 * 返回命中的条目，没命中返回 null。
 */
export function matchKnowledge(question: string): KbEntry | null {
  const q = (question || '').toLowerCase();
  if (!q) return null;

  let best: { entry: KbEntry; len: number } | null = null;
  for (const entry of KB) {
    for (const kw of entry.keywords) {
      if (q.includes(kw.toLowerCase()) && (!best || kw.length > best.len)) {
        best = { entry, len: kw.length };
      }
    }
  }
  return best ? best.entry : null;
}
