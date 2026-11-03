import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { User } from '../users/entities/user.entity';
import { Order } from '../orders/entities/order.entity';
import { Message } from '../messages/entities/message.entity';
import {
  FALLBACK_REPLY,
  HANDOFF_REPLY,
  KbEntry,
  PLATFORM_NAME,
  isHandoffReply,
  isHandoffText,
  knowledgeForPrompt,
  matchKnowledge,
} from './platform-knowledge';

/** 带给模型的最近上下文条数（一问一答算两条，够判断"它/那个"指代谁） */
const AI_HISTORY_LIMIT = 12;

/** 模型调用超时：超时直接退到知识库，不让用户对着"发送中"干等 */
const DEFAULT_TIMEOUT_MS = 12000;

/** 转人工 / 人工已接手后的静默期：这段时间内 AI 不再抢答 */
const HUMAN_PAUSE_MS = 30 * 60 * 1000;

/** 平台客服账号的登录名（与库里 seed 的账号一致） */
const CS_USERNAME = 'pingtaikefu';
const CS_NICKNAME = '平台客服';

/** 模型拒绝 system 角色的报错特征（qwen-mt-* 等翻译模型） */
const ROLE_REJECT = /role must be in|system.*(not supported|unsupported)|invalid_parameter/i;

export interface AiReplyResult {
  content: string;
  /** llm=模型生成，kb=知识库命中，handoff=转人工话术 */
  source: 'llm' | 'kb' | 'handoff';
  model?: string;
  /** 是否已转人工（前端据此提示） */
  handoff: boolean;
}

interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeout: number;
}

interface UserContext {
  nickname: string;
  orders: Order[];
  history: Array<{ senderRole: string; content: string }>;
}

/**
 * AI 客服
 * ---------------------------------------------------------------------------
 * 只负责「平台客服」这一路会话的自动答复，商家店铺的会话一律不碰 ——
 * 店家与买家的对话是店家的私域，平台无权也不该代答。
 *
 * 两条回答路径，优先级从高到低：
 *   1. 大模型（OpenAI 兼容接口，DeepSeek / 通义 / Kimi / Ollama 等都能直连）
 *   2. 平台知识库（关键词命中 + 真实订单数据拼接）
 *
 * 之所以保留第 2 条：模型 key 是外部依赖，漏配/欠费/超时都会让"客服"直接失声。
 * 有了兜底，最差情况也能回答退款、发货、地址这类高频问题，而不是装死。
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  /** 会话静默期（key = userId:merchantId，value = 恢复时间戳） */
  private readonly pausedUntil = new Map<string, number>();

  /** 平台客服账号 id 只查一次 */
  private csMerchantIdCache: number | null = null;

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
  ) {}

  /** 总开关：AI_ENABLED 显式为 false 时彻底关闭（例如人工全量接管期间） */
  private get enabled(): boolean {
    return String(this.config.get('AI_ENABLED') ?? 'true').toLowerCase() !== 'false';
  }

  /** 模型配置：没配 key 就返回 null，自动走知识库 */
  private llmConfig(): LlmConfig | null {
    const apiKey = (this.config.get<string>('AI_API_KEY') ?? '').trim();
    if (!apiKey) return null;

    const rawBase = (this.config.get<string>('AI_BASE_URL') ?? 'https://api.deepseek.com/v1').trim();
    const baseUrl = rawBase.replace(/\/+$/, '');
    const url = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;

    return {
      baseUrl: url,
      apiKey,
      model: (this.config.get<string>('AI_MODEL') ?? 'deepseek-chat').trim(),
      timeout: Number(this.config.get<string>('AI_TIMEOUT_MS') ?? DEFAULT_TIMEOUT_MS),
    };
  }

  /** 供 /messages/ai/status 展示，便于确认「现在是模型还是兜底在答」 */
  get status() {
    const llm = this.llmConfig();
    return {
      enabled: this.enabled,
      mode: llm ? 'llm' : 'kb',
      model: llm?.model ?? null,
      provider: llm?.baseUrl ?? null,
      csMerchantId: this.csMerchantIdCache,
    };
  }

  /**
   * 解析「平台客服」账号 id。
   * 优先用 AI_CS_MERCHANT_ID 显式指定，否则按登录名找 —— 不写死数字，
   * 库里重建数据后 id 会变，写死必然错位。
   */
  async resolveCsMerchantId(): Promise<number | null> {
    if (this.csMerchantIdCache) return this.csMerchantIdCache;

    const fromEnv = Number(this.config.get<string>('AI_CS_MERCHANT_ID') ?? 0);
    if (Number.isInteger(fromEnv) && fromEnv > 0) {
      this.csMerchantIdCache = fromEnv;
      return fromEnv;
    }

    const byUsername = await this.userRepo.findOne({ where: { username: CS_USERNAME } });
    let cs = byUsername ?? (await this.userRepo.findOne({ where: { nickname: CS_NICKNAME } }));
    /**
     * ⚠ 自愈：新部署的库里常常没有这个 seed 账号（生产库不跑本地 seed），
     * 老逻辑直接返回 null → AI 客服永远不接管任何会话 → 买家端表现为
     * 「AI 客服连接不了」（顶栏也不显示 AI 标识，发消息直接报 merchantId 不合法）。
     * 这里缺就补建一个：账号只用于挂会话，密码是随机串，没人需要登录它。
     */
    if (!cs) {
      try {
        cs = await this.userRepo.save(
          this.userRepo.create({
            username: CS_USERNAME,
            password: await bcrypt.hash(randomBytes(16).toString('hex'), 10),
            nickname: CS_NICKNAME,
            role: 'merchant',
            isActive: true,
            bio: '平台官方客服（AI 智能接待）',
          }),
        );
        this.logger.log(`库里没有平台客服账号，已自动创建 id=${cs.id}`);
      } catch (e) {
        this.logger.error(
          `自动创建平台客服账号失败：${(e as Error)?.message || e}，AI 客服将不可用`,
        );
        return null;
      }
    }
    this.csMerchantIdCache = cs.id;
    return cs.id;
  }

  /** 这条会话是否归 AI 管（只有平台客服这一路） */
  async isCsConversation(merchantId: number): Promise<boolean> {
    const csId = await this.resolveCsMerchantId();
    return csId !== null && Number(merchantId) === csId;
  }

  /**
   * 生成自动回复。
   * 返回 null = 这次不该 AI 说话（非平台客服会话 / AI 关闭 / 人工正在接手）。
   */
  async autoReply(params: {
    userId: number;
    merchantId: number;
    question: string;
  }): Promise<AiReplyResult | null> {
    const { userId, merchantId, question } = params;
    if (!this.enabled) return null;
    if (!(await this.isCsConversation(merchantId))) return null;
    if (await this.shouldStaySilent(userId, merchantId)) return null;

    // 明确要人工：不再让模型"猜着答"，直接回一句转接说明并静默一段时间
    if (this.isHandoffRequest(question)) {
      this.pause(userId, merchantId);
      return { content: HANDOFF_REPLY, source: 'handoff', handoff: true };
    }

    const ctx = await this.loadContext(userId, question);
    const llm = this.llmConfig();

    if (llm) {
      try {
        const content = await this.callLlm(llm, this.buildMessages(ctx, question));
        if (content) {
          // 模型有时会自己说要转人工 —— 认它这句，随后静默，避免人工接手了 AI 还在抢答。
          // 判断与 MessagesService 切分「AI / 人工」两段会话共用 isHandoffReply
          const handoff = isHandoffReply(content);
          if (handoff) this.pause(userId, merchantId);
          return { content, source: 'llm', model: llm.model, handoff };
        }
        this.logger.warn('模型返回空内容，退到知识库应答');
      } catch (e) {
        // 模型挂了不能让用户晾着：记一条日志，继续走知识库
        this.logger.warn(`模型调用失败，改走知识库：${(e as Error).message}`);
      }
    }

    const reply = this.kbReply(question, ctx);
    if (reply.handoff) this.pause(userId, merchantId);
    return reply;
  }

  // ---------------------------------------------------------------------------
  // 静默判定
  // ---------------------------------------------------------------------------

  private pause(userId: number, merchantId: number): void {
    this.pausedUntil.set(`${userId}:${merchantId}`, Date.now() + HUMAN_PAUSE_MS);
  }

  /**
   * 该不该闭嘴：
   *   - 刚转过人工（静默期内）；
   *   - 人工客服最近 30 分钟内回过话 —— 说明真人已经在跟，AI 再插嘴会变成
   *     "一人一句"的混乱对话。
   */
  private async shouldStaySilent(userId: number, merchantId: number): Promise<boolean> {
    const until = this.pausedUntil.get(`${userId}:${merchantId}`);
    if (until && until > Date.now()) return true;

    const lastHuman = await this.messageRepo
      .createQueryBuilder('m')
      .where('m.userId = :userId', { userId })
      .andWhere('m.merchantId = :merchantId', { merchantId })
      .andWhere("m.senderRole = 'merchant'")
      .andWhere('(m.isAi IS NULL OR m.isAi = 0)')
      .orderBy('m.id', 'DESC')
      .getOne();

    if (!lastHuman) return false;
    return Date.now() - new Date(lastHuman.createdAt).getTime() < HUMAN_PAUSE_MS;
  }

  private isHandoffRequest(question: string): boolean {
    // 「人工」两个字太常见（"人工客服电话"也要转），命中即转；其余是同义补充。
    // 与 platform-knowledge 的 isHandoffText 同源（管理端消息中心也在用同一判断）
    return isHandoffText(question);
  }

  // ---------------------------------------------------------------------------
  // 上下文
  // ---------------------------------------------------------------------------

  private async loadContext(userId: number, question: string): Promise<UserContext> {
    const [user, orders, history] = await Promise.all([
      this.userRepo.findOne({ where: { id: userId } }),
      this.orderRepo.find({ where: { userId }, order: { id: 'DESC' }, take: 3 }),
      this.messageRepo.find({
        where: { userId },
        order: { id: 'DESC' },
        take: AI_HISTORY_LIMIT,
      }),
    ]);

    // 倒序取回来要翻正；最后一条就是刚发出的这句问题，去掉避免重复提问
    const asc = history.reverse().map((m) => ({ senderRole: m.senderRole, content: m.content }));
    if (asc.length && asc[asc.length - 1].content === question) asc.pop();

    return {
      nickname: user?.nickname || user?.username || '用户',
      orders,
      history: asc,
    };
  }

  private orderLine(o: Order): string {
    const at = new Date(o.createdAt);
    const when = Number.isNaN(at.getTime())
      ? ''
      : `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
    const amount = Number(o.totalAmount ?? 0).toFixed(2);
    return `订单 ${o.orderNo}｜${o.productName}｜状态：${o.status}｜实付 ¥${amount}${when ? `｜下单 ${when}` : ''}`;
  }

  /** 把模型需要的事实拼成一段文本（订单是真实数据，模型不许改） */
  private contextBlock(ctx: UserContext): string {
    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const orders = ctx.orders.length
      ? ctx.orders.map((o) => `- ${this.orderLine(o)}`).join('\n')
      : '- 该用户暂无订单';

    return [
      `当前时间：${stamp}`,
      `用户昵称：${ctx.nickname}`,
      '',
      '用户最近 3 笔订单（真实数据）：',
      orders,
    ].join('\n');
  }

  private buildMessages(ctx: UserContext, question: string) {
    const system = [
      `你是「${PLATFORM_NAME}」的在线客服，名字叫「小优」。`,
      '回答要求：',
      '1. 只回答与本平台购物相关的问题（订单、发货、退款售后、优惠券、账号、支付、会员等）。',
      '2. 涉及具体订单时，**只能**依据下面给出的真实订单数据；数据里没有就说查不到，不要编造订单状态、物流单号、金额或时间。',
      '3. 不要承诺赔偿金额、不要承诺具体到货时间、不要说"我帮您改地址/改价"这类你做不到的事。',
      '4. 没有把握、或用户情绪激烈要求人工时，明确说"已为您转接人工客服"，不要硬答。',
      '5. 输出纯文本：不要用 markdown（不要 **、#、- 列表），不要分段编号；整段话控制在 120 字以内，口语化、亲切。',
      '',
      '平台已知流程（回答依据，不要与之矛盾）：',
      knowledgeForPrompt(),
      '',
      this.contextBlock(ctx),
    ].join('\n');

    const history = ctx.history
      .filter((m) => m.senderRole === 'user' || m.senderRole === 'merchant')
      .map((m) => ({
        role: m.senderRole === 'user' ? ('user' as const) : ('assistant' as const),
        content: m.content,
      }));

    return [{ role: 'system' as const, content: system }, ...history, { role: 'user' as const, content: question }];
  }

  // ---------------------------------------------------------------------------
  // 模型调用（OpenAI 兼容 /chat/completions）
  // ---------------------------------------------------------------------------

  private async callLlm(llm: LlmConfig, messages: Array<{ role: string; content: string }>): Promise<string> {
    try {
      return await this.requestLlm(llm, messages);
    } catch (e) {
      // 少数模型（如通义 qwen-mt-* 系列）只接受 user/assistant，遇到 system 直接 400。
      // 这类模型不兼容就没法用，但把 system 合进首条提问后仍能正常对话 —— 重试一次再放弃。
      if (ROLE_REJECT.test((e as Error).message)) {
        this.logger.warn(`模型 ${llm.model} 不接受 system 角色，合并进首条提问后重试`);
        return await this.requestLlm(llm, this.mergeSystem(messages));
      }
      throw e;
    }
  }

  /** 把 system 内容合并进首条 user 消息（给不支持 system 角色的模型兜底） */
  private mergeSystem(messages: Array<{ role: string; content: string }>): Array<{ role: string; content: string }> {
    const system = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const rest = messages.filter((m) => m.role !== 'system');
    if (!system) return rest;

    let merged = false;
    const out = rest.map((m) => {
      if (!merged && m.role === 'user') {
        merged = true;
        return { role: m.role, content: `${system}\n\n用户问题：${m.content}` };
      }
      return m;
    });
    // 一条 user 都没有（异常调用）时补一条，否则请求必失败
    return merged ? out : [...out, { role: 'user', content: system }];
  }

  private async requestLlm(
    llm: LlmConfig,
    messages: Array<{ role: string; content: string }>,
  ): Promise<string> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), llm.timeout);
    try {
      const res = await fetch(llm.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${llm.apiKey}`,
        },
        body: JSON.stringify({
          model: llm.model,
          messages,
          temperature: 0.3,
          max_tokens: 400,
          stream: false,
        }),
        signal: ctrl.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${text.slice(0, 160)}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data?.choices?.[0]?.message?.content ?? '';
      return this.sanitize(content);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * 模型常自作主张加 markdown 与表情，而聊天气泡是纯文本 —— 这里统一洗一遍，
   * 顺便卡长度，免得一条回复把屏幕占满。
   */
  private sanitize(text: string): string {
    return text
      .replace(/\*\*/g, '')
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/^[-*]\s+/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 400);
  }

  // ---------------------------------------------------------------------------
  // 知识库兜底
  // ---------------------------------------------------------------------------

  private kbReply(question: string, ctx: UserContext): AiReplyResult {
    const entry: KbEntry | null = matchKnowledge(question);

    // 一条都没命中：不硬编，直接承认不知道并转人工
    if (!entry) {
      return { content: FALLBACK_REPLY, source: 'handoff', handoff: true };
    }

    let content = entry.answer;

    // 「我的订单到哪了」这类问题，光讲规则没用 —— 先把最新一单的真实状态说清楚，
    // 再补规则。否则用户手里那单还没付款，客服却在讲"48 小时发货"，答非所问。
    const hint = this.orderStateHint(entry.id, ctx.orders);
    if (hint) content = `${hint}\n\n${content}`;

    if (entry.withOrders && ctx.orders.length > 1 && entry.id !== 'shipping') {
      const lines = ctx.orders.slice(0, 2).map((o) => this.orderLine(o));
      content += `\n\n您最近的订单：\n${lines.join('\n')}`;
    }
    return { content, source: 'kb', handoff: false };
  }

  /**
   * 按最新一单的状态给一句"贴脸"的说明。
   * 只有发货/物流与退款两类问题需要 —— 其它问题（优惠券、账号）跟订单状态无关。
   */
  private orderStateHint(entryId: string, orders: Order[]): string {
    const o = orders[0];
    if (!o) return '';

    const name = o.productName.length > 12 ? `${o.productName.slice(0, 12)}…` : o.productName;
    const ref = `（订单 ${o.orderNo}，${name}）`;

    if (entryId === 'shipping') {
      switch (o.status) {
        case '待付款':
          return `您最近这笔订单${ref}还是待付款状态，付款后商家才会安排发货，可在「我的 → 待付款」里继续支付。`;
        case '待发货':
          return `您最近这笔订单${ref}已付款，商家正在备货，发货后可在「我的 → 待收货」查看物流。`;
        case '待收货': {
          // 有单号就直接把真单号说出来（这是 AI 客服最有价值的一句）；
          // 商家还没填就直说没填，别让买家去页面里扑空
          const logistics = [o.carrier, o.trackingNo].filter(Boolean).join(' ');
          return logistics
            ? `您最近这笔订单${ref}已经发出，物流：${logistics}，也可在「我的 → 待收货」查看。`
            : `您最近这笔订单${ref}已经发出，商家暂未填写运单号，可在「我的 → 待收货」查看更新。`;
        }
        case '已完成':
          return `您最近这笔订单${ref}已签收完成。`;
        case '已取消':
          return `您最近这笔订单${ref}已取消，不会发货。`;
        case '已退款':
          return `您最近这笔订单${ref}已退款，不再发货。`;
        default:
          return '';
      }
    }

    if (entryId === 'refund' && o.status === '待付款') {
      return `您最近这笔订单${ref}还没付款，直接取消订单即可，无需申请退款。`;
    }
    if (entryId === 'refund' && o.status === '已退款') {
      return `您最近这笔订单${ref}已经退款到账，无需重复申请。`;
    }
    return '';
  }
}
