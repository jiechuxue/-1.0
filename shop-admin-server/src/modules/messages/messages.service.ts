import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Message } from './entities/message.entity';
import { Broadcast } from './entities/broadcast.entity';
import { User } from '../users/entities/user.entity';
import { Order } from '../orders/entities/order.entity';
import { AfterSale } from '../after-sales/entities/after-sale.entity';
import { CreateMessageDto } from './dto/create-message.dto';
import { BroadcastDto } from './dto/broadcast.dto';
import { AdminReplyDto, AdminReadDto } from './dto/admin-message.dto';
import { isHandoffReply, isHandoffText } from '../ai/platform-knowledge';
import { AiService } from '../ai/ai.service';

/** 单条消息长度上限（与 dto 的 @MaxLength 保持一致，服务层再兜一次） */
const MAX_CONTENT_LENGTH = 1000;

/** 一次最多回多少条历史（够看即可，不做分页；消息量小） */
const HISTORY_LIMIT = 300;

/**
 * 平台通知会话的哨兵 merchantId。
 * messages 表里 merchantId 指向真实商家（users.id），平台通知没有对应商家，
 * 统一用 0 表示「平台通知」这一路会话 —— 该值不会与真实用户 id 冲突。
 */
const PLATFORM_CONV_ID = 0;

/** 平台通知会话在用户端会话列表里的展示名 */
const PLATFORM_NAME = '平台通知';

/** 新用户注册时的默认欢迎通知（照公告样式：标题 + 正文两段） */
const WELCOME_TITLE = '欢迎加入';
const WELCOME_CONTENT =
  '这里是平台官方通知中心，商家上新、平台活动与订单等重要提醒都会通过这里发送给您，请留意查收。';

/** 广播对象 → 命中的用户 role 数组（product 之外的管理员不被广播） */
const BROADCAST_TARGET_ROLES: Record<string, string[]> = {
  buyers: ['user'],
  merchants: ['merchant'],
  all: ['user', 'merchant'],
};

/** 广播对象 → 管理端历史列表里可读的文案 */
const BROADCAST_TARGET_LABELS: Record<string, string> = {
  buyers: '普通用户',
  merchants: '商家',
  all: '全部账号',
};

@Injectable()
export class MessagesService {
  constructor(
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    @InjectRepository(Broadcast)
    private readonly broadcastRepo: Repository<Broadcast>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(AfterSale)
    private readonly afterSaleRepo: Repository<AfterSale>,
    private readonly aiService: AiService,
  ) {}

  /**
   * 展示名：昵称优先，没有就退到登录名。
   * 商家端「显示用户名称」用的就是这个 —— 注册时没填昵称的账号会显示成
   * 手机号式登录名（如 138****0000），所以列表里另外附了手机号/ID 便于区分。
   */
  private displayName(user?: User | null): string {
    if (!user) return '未知用户';
    const nick = user.nickname?.trim();
    if (nick) return nick;
    return user.username || `用户${user.id}`;
  }

  /** 取当前调用者账号（越权校验用） */
  private async getViewer(viewerId: number): Promise<User> {
    const viewer = await this.userRepo.findOne({ where: { id: viewerId } });
    if (!viewer) throw new BadRequestException('当前登录账号不存在');
    return viewer;
  }

  /**
   * 会话归属收口：role=user 的调用者只能落到**自己**的会话上。
   * 静默改写成自己的 id 而不是报错 —— 不泄露「别人的会话是否存在」，
   * 且用户端本来就只会传自己的 id，正常路径无感。
   * 商家 / 管理员保留跨用户能力（客服面板天生需要）。
   */
  private async scopeUserId(userId: number, viewerId?: number): Promise<number> {
    if (!viewerId) return userId;
    const viewer = await this.getViewer(viewerId);
    // 买家：一律以自己为准，忽略前端传的 userId（防止越权看别人的会话）
    if (viewer.role === 'user') return viewer.id;
    /**
     * 商家 / 管理员：userId 参数是「按某个买家看会话」的可选作用域。
     * 没传（买家端带的是自己的 token，压根不会传）时**回落到自己**，
     * 不能返回 undefined —— 那会让 defaultMerchant / history 一路抛
     * 「缺少 userId」，表现为买家端消息中心弹一条看不懂的后端报错。
     */
    const n = Number(userId);
    return Number.isInteger(n) && n > 0 ? n : viewer.id;
  }

  private toVO(message: Message) {
    return {
      id: message.id,
      userId: message.userId,
      merchantId: message.merchantId,
      senderRole: message.senderRole,
      title: message.title ?? null,
      content: message.content,
      isRead: message.isRead,
      /** 前端据此在气泡上标「AI」；老数据该列为 0，即真人/系统消息 */
      isAi: !!message.isAi,
      createdAt: message.createdAt,
    };
  }

  /**
   * 发送消息
   * -------------------------------------------------------------------------
   * 发送方与角色全部由登录态推导：
   *   - role=merchant 的账号发送 → senderRole=merchant，merchantId 就是自己，
   *     会话对象由 dto.userId 指定；
   *   - 其余账号（user / admin）发送 → senderRole=user，userId 就是自己，
   *     会话对象由 dto.merchantId 指定。
   * 这样客户端无法伪造身份，也不需要把 role 传上来。
   */
  async send(dto: CreateMessageDto, currentUserId: number) {
    const sender = await this.userRepo.findOne({ where: { id: currentUserId } });
    if (!sender) throw new BadRequestException('当前登录账号不存在');

    const content = (dto.content ?? '').trim();
    if (!content) throw new BadRequestException('消息内容不能为空');
    if (content.length > MAX_CONTENT_LENGTH) {
      throw new BadRequestException(`单条消息最多 ${MAX_CONTENT_LENGTH} 字`);
    }

    const isMerchantSide = sender.role === 'merchant';
    const userId = isMerchantSide ? Number(dto.userId) : currentUserId;
    // 商家端发消息一律落在「有效商家」名下：员工账号回复的也必须是本店的会话，
    // 否则会按自己的账号 id 另开一条，店主那边根本收不到
    const merchantId = isMerchantSide
      ? (sender.merchantId ?? sender.id)
      : Number(dto.merchantId);

    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('缺少 userId（商家端发送时必须指定对话的用户）');
    }
    if (!Number.isInteger(merchantId) || merchantId <= 0) {
      throw new BadRequestException('缺少 merchantId（用户端发送时必须指定商家）');
    }

    // 对面那个账号得真实存在，否则会写出一条永远没人能看到的孤儿消息
    const peerId = isMerchantSide ? userId : merchantId;
    const peer = await this.userRepo.findOne({ where: { id: peerId } });
    if (!peer) throw new BadRequestException('对话对象不存在');

    const saved = await this.messageRepo.save(
      this.messageRepo.create({
        userId,
        merchantId,
        // 标题选填：普通聊天没有标题，平台/商家公告才有
        title: (dto.title ?? '').trim() || null,
        content,
        senderRole: isMerchantSide ? 'merchant' : 'user',
        isRead: false,
      }),
    );

    /**
     * AI 客服代答
     * ---------------------------------------------------------------------
     * 只对「平台客服」这一路会话生效（AiService 内部按账号判定，其余商家返回 null）：
     * 买家发出消息后立刻生成一条 senderRole=merchant 的回复，落库并随本次响应返回，
     * 前端可以直接渲染，不必等 6 秒一轮的轮询。
     *
     * ⚠ AI 出任何问题都不能连累"发消息"本身 —— 消息已经落库了，
     *   这里再抛错会让前端以为没发出去，然后用户重发一遍，变成两条。
     */
    if (!isMerchantSide) {
      try {
        const auto = await this.aiService.autoReply({ userId, merchantId, question: content });
        if (auto) {
          const reply = await this.messageRepo.save(
            this.messageRepo.create({
              userId,
              merchantId,
              senderRole: 'merchant',
              content: auto.content,
              isAi: true,
              // 回复跟着这次响应一起回到前端，用户此刻就在会话里，
              // 直接标已读，别让他退出去还看到一条"未读"
              isRead: true,
            }),
          );
          return { ...this.toVO(saved), aiReply: this.toVO(reply), aiHandoff: auto.handoff };
        }
      } catch (e) {
        console.warn('[AI 客服] 代答失败，仅返回用户消息：', (e as Error).message);
      }
    }

    return this.toVO(saved);
  }

  /**
   * 商家端会话列表：按用户分组，带用户名称、最后一条、未读条数。
   * 先聚合出「每个用户的最后一条消息 id」，再拿这批 id 回表取内容 ——
   * 避免把全部消息捞回内存里分组（消息一多就是全表扫描）。
   */
  async conversations(merchantId: number, limit = 50, viewerId?: number) {
    // 会话列表是「商家视角」的数据，只允许商家本人查看本店的，
    // 否则任何登录用户 (包括普通买家) 都能把店里的对话翻出来
    if (viewerId) {
      const viewer = await this.getViewer(viewerId);
      // 员工账号看的是本店（所属店主）的会话，所以比对的是「有效商家 id」
      const scopeId = viewer.merchantId ?? viewer.id;
      if (viewer.role !== 'merchant' || scopeId !== Number(merchantId)) {
        throw new BadRequestException('无权查看该商家的会话列表');
      }
    }

    return this.listConversationCore(merchantId, limit);
  }

  private async listConversationCore(merchantId: number, limit = 50) {
    const rows = await this.messageRepo
      .createQueryBuilder('m')
      .select('m.userId', 'userId')
      .addSelect('MAX(m.id)', 'lastId')
      .addSelect(
        'SUM(CASE WHEN m.senderRole = :fromRole AND m.isRead = 0 THEN 1 ELSE 0 END)',
        'unread',
      )
      .setParameter('fromRole', 'user')
      .where('m.merchantId = :merchantId', { merchantId })
      .groupBy('m.userId')
      .limit(Number(limit) > 0 ? Number(limit) : 50)
      .getRawMany<{ userId: number; lastId: number; unread: string }>();

    if (!rows.length) return [];

    const lastIds = rows.map((r) => Number(r.lastId));
    const userIds = rows.map((r) => Number(r.userId));

    const [lastMessages, users] = await Promise.all([
      this.messageRepo.findBy({ id: In(lastIds) }),
      this.userRepo.findBy({ id: In(userIds) }),
    ]);
    const lastMap = new Map(lastMessages.map((m) => [m.id, m]));
    const userMap = new Map(users.map((u) => [u.id, u]));

    return rows
      .map((r) => {
        const userId = Number(r.userId);
        const last = lastMap.get(Number(r.lastId));
        const user = userMap.get(userId);
        return {
          userId,
          // 商家端列表里显示的就是这个字段
          name: this.displayName(user),
          username: user?.username ?? null,
          phone: user?.phone ?? null,
          avatar: user?.avatar ?? null,
          lastMessage: last?.content ?? '',
          lastRole: last?.senderRole ?? null,
          lastAt: last?.createdAt ?? null,
          unread: Number(r.unread ?? 0),
        };
      })
      .sort((a, b) => new Date(b.lastAt ?? 0).getTime() - new Date(a.lastAt ?? 0).getTime());
  }

  /**
   * 管理端 · 平台客服会话收件箱（消息中心 · 客服会话）
   * ---------------------------------------------------------------------------
   * 列表与商家端 conversations() 同构（按买家分组、带名称/末条/未读），但聚焦到
   * 「平台客服」这一路，且只对 admin 开放。管理员在此查看买家发来的咨询，
   * 可手动接替 AI 回复；这里的「未读」= 买家发来但管理员还没看的消息，
   * 侧边栏消息中心红点按它汇总。
   */
  async adminConversations(viewerId: number) {
    const viewer = await this.getViewer(viewerId);
    if (viewer.role !== 'admin') {
      throw new ForbiddenException('仅平台管理员可查看客服会话');
    }
    // 客服会话中心带出真实客服账号 id：前端拉 history 要用它来定位会话
    const csId = await this.aiService.resolveCsMerchantId();
    if (!csId) return { csMerchantId: 0, list: [] };

    // 只保留「已转人工」的会话：买家先问，AI 先答；等买家发「转人工」、
    // 或 AI 自己转人工、或管理员已回过话，才进入人工收件箱。其余靠 AI 在答的，
    // 不进管理端，避免管理员被一堆还没轮到人工处理的对话刷屏。
    const all = await this.listConversationCore(csId);
    if (!all.length) return { csMerchantId: csId, list: [] };
    const humanHandled = await this.csHandedOffUserIds(
      csId,
      all.map((c) => c.userId),
    );
    return { csMerchantId: csId, list: all.filter((c) => humanHandled.has(c.userId)) };
  }

  /**
   * 一条消息算不算「转人工」的信号。三条，命中任一即算：
   *   1. 买家自己发过「转人工/人工客服/真人…」这类话术；
   *   2. AI 已写过转接话术（固定文案 HANDOFF_REPLY / FALLBACK_REPLY，或模型自己
   *      说的"已为您转接人工客服…" —— 统一走 isHandoffReply，与 AiService 同源）；
   *   3. 管理员/真人已回过话（商家侧 isAi=false 的消息）。
   *
   * 收件箱入围（csHandedOffUserIds）与「人工会话从哪条开始切」（handoffSplitIndex）
   * 共用这一个判断 —— 两处各写一份的话，列表里列出来的会话点进去可能切不出起点。
   */
  private isHandoffSignal(
    m: Pick<Message, 'senderRole' | 'isAi' | 'content'>,
  ): boolean {
    const buyerAsk = m.senderRole === 'user' && isHandoffText(m.content);
    const humanReplied = m.senderRole === 'merchant' && !m.isAi;
    const aiHandedOff =
      m.senderRole === 'merchant' && m.isAi && isHandoffReply(m.content);
    return buyerAsk || humanReplied || aiHandedOff;
  }

  /** 这批买家在平台客服会话里「是否已转人工」（口径见 isHandoffSignal） */
  private async csHandedOffUserIds(
    csId: number,
    userIds: number[],
  ): Promise<Set<number>> {
    const ids = [...new Set(userIds.filter((n) => Number.isFinite(n) && n > 0))];
    if (!ids.length) return new Set();

    const rows = await this.messageRepo.find({
      where: { merchantId: csId, userId: In(ids) },
      select: ['userId', 'senderRole', 'isAi', 'content'],
    });

    const handed = new Set<number>();
    for (const m of rows) {
      if (handed.has(m.userId)) continue;
      if (this.isHandoffSignal(m)) handed.add(m.userId);
    }
    return handed;
  }

  /**
   * 「人工会话」在正序消息里的起点下标。返回 -1 = 这段会话还没转人工（全程 AI 在答）。
   *
   * 取最早的那条信号作为分界：
   *   · 买家说了转人工 —— 从这句开始算人工会话，管理员得看到客户是怎么被转过来的；
   *   · 真人已经回过话    —— 从这句开始算，之前的都还是 AI 在答；
   *   · AI 自己判断答不了、发了固定转接话术 —— 回退到**它前面那句买家提问**再切，
   *     否则管理员点进来只看到一句"已转接人工"，客户问的是什么完全丢失。
   */
  private handoffSplitIndex(list: Message[]): number {
    const trigger = list.findIndex((m) => this.isHandoffSignal(m));
    if (trigger < 0) return -1;

    const m = list[trigger];
    if (m.senderRole === 'merchant' && m.isAi) {
      for (let i = trigger - 1; i >= 0; i--) {
        if (list[i].senderRole === 'user') return i;
      }
    }
    return trigger;
  }

  /**
   * 管理端 · 手动回复平台客服会话
   * ---------------------------------------------------------------------------
   * 管理员以「平台客服」的身份给某位买家回一条真人消息（merchant 侧），
   * isAi=false。写入后 does先让 AI 闭嘴 30 分钟（人工已接手判定见 AiService），
   * 避免管理员回着回着 AI 又插嘴。
   */
  async adminReply(dto: AdminReplyDto, adminId: number) {
    const admin = await this.getViewer(adminId);
    if (admin.role !== 'admin') {
      throw new ForbiddenException('仅平台管理员可回复客服会话');
    }

    const content = (dto.content ?? '').trim();
    if (!content) throw new BadRequestException('回复内容不能为空');
    if (content.length > MAX_CONTENT_LENGTH) {
      throw new BadRequestException(`单条回复最多 ${MAX_CONTENT_LENGTH} 字`);
    }

    const csId = await this.aiService.resolveCsMerchantId();
    if (!csId) throw new BadRequestException('未找到平台客服账号，暂无法回复');

    const userId = Number(dto.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('缺少 userId');
    }
    // 买家账号得真实存在，否则会回出一条永远没人能看到的孤儿消息
    const buyer = await this.userRepo.findOne({ where: { id: userId } });
    if (!buyer) throw new BadRequestException('对话对象不存在');

    const saved = await this.messageRepo.save(
      this.messageRepo.create({
        userId,
        merchantId: csId,
        content,
        senderRole: 'merchant',
        isAi: false,
        isRead: false,
      }),
    );
    return this.toVO(saved);
  }

  /**
   * 管理端 · 标记平台客服会话已读
   * ---------------------------------------------------------------------------
   * 管理员打开某位买家的会话时，把「买家发来的未读」标成已读，侧边栏红点随之递减。
   * 只动 senderRole='user' 的买家发出消息 —— 不影响买家自己那侧的未读口径
   * （买家只数 merchant/system），所以纯是管理端的收件箱标记。
   */
  async adminRead(dto: AdminReadDto, adminId: number) {
    const admin = await this.getViewer(adminId);
    if (admin.role !== 'admin') {
      throw new ForbiddenException('仅平台管理员可标记客服会话已读');
    }
    const csId = await this.aiService.resolveCsMerchantId();
    if (!csId) return { updated: 0 };

    const userId = Number(dto.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('缺少 userId');
    }

    const result = await this.messageRepo.update(
      { merchantId: csId, userId, senderRole: 'user', isRead: false },
      { isRead: true },
    );
    return { updated: result.affected ?? 0 };
  }

  /** 某条会话的历史消息（按时间正序返回，最新的在最后） */
  async history(merchantId: number, userId: number, viewerId?: number) {
    const targetUserId = await this.scopeUserId(userId, viewerId);
    // 先按倒序取最近 N 条，再翻正 —— 直接正序 + take 会拿到最老的 N 条
    const list = await this.messageRepo.find({
      where: { merchantId, userId: targetUserId },
      order: { id: 'DESC' },
      take: HISTORY_LIMIT,
    });
    const vos = list.reverse().map((m) => this.toVO(m));
    // 售后申请消息在库里只是一段【售后申请】文本，商家端要渲染成可点的卡片，
    // 就得带上结构化售后单 —— 按 messageId 批量回填（一次 IN 查询，不做 N+1）
    const afterSaleMap = await this.findAfterSaleMap(vos.map((v) => v.id));
    return vos.map((v) =>
      afterSaleMap[v.id] ? { ...v, afterSale: afterSaleMap[v.id] } : v,
    );
  }

  /**
   * 管理端 · 客服会话详情（消息中心 → 客服会话）
   * ---------------------------------------------------------------------------
   * 与 history() 的区别：这里按「转人工」这条线把同一段会话切成两截返回，
   * 前端就不用自己拿内容去猜哪句是 AI 时代发的了。
   *
   *   list     转人工之后的消息 —— 聊天框只显示这一段（管理员真正要接的活）
   *   aiList   转人工之前的消息 —— 买家与 AI 的问答，「查看AI聊天」弹窗的正文
   *
   * 两段首尾相接、不重不漏；handedOff=false 表示这段会话压根没转人工
   * （正常不会出现在收件箱里，手工传 userId 时才可能遇到），此时 AI 问答
   * 整段都给 aiList、list 留空 —— AI 对话不落进人工聊天框。
   * 只对 admin 开放 —— 里面是买家与平台客服的完整对话。
   */
  async adminHistory(userId: number, adminId: number) {
    const admin = await this.getViewer(adminId);
    if (admin.role !== 'admin') {
      throw new ForbiddenException('仅平台管理员可查看客服会话');
    }

    const buyerId = Number(userId);
    if (!Number.isInteger(buyerId) || buyerId <= 0) {
      throw new BadRequestException('缺少 userId');
    }

    const csId = await this.aiService.resolveCsMerchantId();
    if (!csId) {
      return {
        csMerchantId: 0,
        handedOff: false,
        handoffAt: null,
        list: [],
        aiList: [],
      };
    }

    // 与 history() 同样的取法：先倒序取最近 N 条再翻正，别只拿到最老的 N 条
    const rows = await this.messageRepo.find({
      where: { merchantId: csId, userId: buyerId },
      order: { id: 'DESC' },
      take: HISTORY_LIMIT,
    });
    const asc = rows.reverse();

    const split = this.handoffSplitIndex(asc);
    // 聊天框只放「人工接替后的真人会话」；转人工前的买家⇄AI 问答一律收进弹窗（aiList）。
    // 没转人工的会话整段都没有真人部分，同样归到 aiList，聊天框留空，
    // 不能让买家⇄AI 的对话漏进人工聊天框里。
    const humanRows = split < 0 ? [] : asc.slice(split);
    const aiRows = split < 0 ? asc : asc.slice(0, split);

    return {
      csMerchantId: csId,
      handedOff: split >= 0,
      handoffAt: split >= 0 ? (humanRows[0]?.createdAt ?? null) : null,
      list: humanRows.map((m) => this.toVO(m)),
      aiList: aiRows.map((m) => this.toVO(m)),
    };
  }

  /**
   * messageId → 售后单 快照映射。
   * 只回卡片要用的字段：文案里的订单号/商品名给「人看」，这里是「给界面用」的。
   * images 在库里是 JSON 字符串（历史原因），统一在这里解析成数组，别让前端各自猜格式。
   */
  private async findAfterSaleMap(messageIds: number[]) {
    const ids = [...new Set(messageIds.filter((id) => Number.isFinite(id)))];
    const map: Record<number, any> = {};
    if (!ids.length) return map;
    const rows = await this.afterSaleRepo.find({ where: { messageId: In(ids) } });
    for (const a of rows) {
      if (a.messageId == null) continue;
      let images: string[] = [];
      if (a.images) {
        try {
          const parsed = JSON.parse(a.images);
          if (Array.isArray(parsed)) images = parsed.filter((u) => typeof u === 'string');
        } catch {
          // 脏数据按「无凭证」处理，不让一条坏 JSON 拖垮整段会话
        }
      }
      map[a.messageId] = {
        id: a.id,
        afterSaleNo: a.afterSaleNo,
        orderId: a.orderId,
        orderNo: a.orderNo,
        productId: a.productId,
        productName: a.productName,
        specName: a.specName,
        type: a.type,
        reason: a.reason,
        detail: a.detail,
        images,
        amount: Number(a.amount) || 0,
        status: a.status,
        reply: a.reply,
        createdAt: a.createdAt,
      };
    }
    return map;
  }

  /**
   * 标记已读：谁在读，就把「对方发的」未读标成已读。
   * 用一次条件更新完成，不做「先查再改」。
   */
  async markRead(merchantId: number, userId: number, readerId: number) {
    const reader = await this.getViewer(readerId);

    // 平台通知（merchantId=0）：单方广播、不可回复，读的人把收到的 system 消息标已读
    if (Number(merchantId) === PLATFORM_CONV_ID) {
      const result = await this.messageRepo.update(
        { merchantId: PLATFORM_CONV_ID, userId: reader.id, senderRole: 'system', isRead: false },
        { isRead: true },
      );
      return { updated: result.affected ?? 0 };
    }

    const fromRole = reader.role === 'merchant' ? 'user' : 'merchant';
    // 买家只能标自己那条会话；商家才有按 userId 打开任意买家会话的能力
    const targetUserId = reader.role === 'merchant' ? userId : reader.id;
    const result = await this.messageRepo.update(
      { merchantId, userId: targetUserId, senderRole: fromRole, isRead: false },
      { isRead: true },
    );
    return { updated: result.affected ?? 0 };
  }

  /**
   * 平台广播（管理端 · 通知公告）
   * ---------------------------------------------------------------------------
   * 按 target 即时扇出：给每个命中的账号在 messages 表落一条
   * { userId, merchantId=PLATFORM_CONV_ID, senderRole='system', content }，
   * 移动端由 (userId, merchantId=0) 派生「平台通知」会话自动收进列表。
   * 另在 broadcasts 表记一条「发送动作 + 送达数」，供管理端历史列表展示。
   * 仅 admin 账号可调用，否则抛 ForbiddenException。
   */
  async broadcast(dto: BroadcastDto, adminId: number) {
    const admin = await this.getViewer(adminId);
    if (admin.role !== 'admin') {
      throw new ForbiddenException('仅平台管理员可发送平台通知');
    }

    const content = (dto.content ?? '').trim();
    if (!content) throw new BadRequestException('通知内容不能为空');
    if (content.length > MAX_CONTENT_LENGTH) {
      throw new BadRequestException(`单条通知最多 ${MAX_CONTENT_LENGTH} 字`);
    }

    const roles = BROADCAST_TARGET_ROLES[dto.target] ?? ['user', 'merchant'];
    const targets = await this.userRepo.find({
      where: { role: In(roles), isActive: true },
      order: { id: 'ASC' },
    });

    if (!targets.length) return { sent: 0 };

    const title = (dto.title ?? '').trim() || null;

    await this.messageRepo.save(
      targets.map((u) =>
        this.messageRepo.create({
          userId: u.id,
          merchantId: PLATFORM_CONV_ID,
          senderRole: 'system',
          title,
          content,
          isRead: false,
        }),
      ),
    );

    await this.broadcastRepo.save(
      this.broadcastRepo.create({
        content,
        target: dto.target,
        adminId,
        sentCount: targets.length,
      }),
    );

    return { sent: targets.length };
  }

  /** 平台广播历史（管理端）：最新 50 条，附 target 的可读文案与发送人 */
  async listBroadcasts(adminId: number) {
    const admin = await this.getViewer(adminId);
    if (admin.role !== 'admin') {
      throw new ForbiddenException('仅平台管理员可查看广播记录');
    }
    const list = await this.broadcastRepo.find({
      order: { id: 'DESC' },
      take: 50,
    });

    // 发送人：实体只存 adminId，历史列表要显示「谁发的」。
    // 一次 IN 查询把 50 条涉及的管理员全捞出来，别逐条查库。
    const senderIds = [...new Set(list.map((b) => Number(b.adminId)).filter((n) => n > 0))];
    const senders = senderIds.length
      ? await this.userRepo.find({ where: { id: In(senderIds) } })
      : [];
    const senderMap = new Map(senders.map((u) => [Number(u.id), u]));

    return list.map((b) => ({
      id: b.id,
      content: b.content,
      target: b.target,
      targetLabel: BROADCAST_TARGET_LABELS[b.target] ?? b.target,
      sentCount: b.sentCount,
      // 发送人：名字查得到就给名字，查不到（账号已删）前端退回显示 ID
      adminId: b.adminId,
      adminName: b.adminId ? this.displayName(senderMap.get(Number(b.adminId))) : '',
      createdAt: b.createdAt,
    }));
  }

  /**
   * 新用户注册成功时写入一条欢迎平台通知（merchantId=0）。
   *
   * 平台通知会话是靠 messages 表里 (userId, merchantId=0) 的数据派生出来的，
   * 新账号如果一条没收到过，用户端会话列表就会是空态、看不到「平台通知」。
   * 注册时补这一条，让聊天框里「平台通知」默认可见、点开还有欢迎内容。
   * 幂等：已经收过平台通知（比如被管理员广播过）就不再重复写。
   */
  async sendWelcomeNotification(userId: number) {
    const existing = await this.messageRepo.findOne({
      where: { userId, merchantId: PLATFORM_CONV_ID },
      select: ['id'],
    });
    if (existing) return;
    await this.messageRepo.save(
      this.messageRepo.create({
        userId,
        merchantId: PLATFORM_CONV_ID,
        senderRole: 'system',
        title: WELCOME_TITLE,
        content: WELCOME_CONTENT,
        isRead: false,
      }),
    );
  }

  /**
   * 用户端会话列表：按商家分组，带商家名称、最后一条与未读条数。
   * 与商家端的 conversations() 互为镜像：那边按 userId 分组，这边按 merchantId 分组；
   * 数据只落在调用者本人的 userId 上，不需要额外的越权参数。
   */
  async myConversations(viewerId: number) {
    const viewer = await this.getViewer(viewerId);

    const rows = await this.messageRepo
      .createQueryBuilder('m')
      .select('m.merchantId', 'merchantId')
      .addSelect('MAX(m.id)', 'lastId')
      .addSelect(
        'SUM(CASE WHEN m.senderRole = :fromRole AND m.isRead = 0 THEN 1 ELSE 0 END)',
        'unread',
      )
      .setParameter('fromRole', 'merchant')
      .where('m.userId = :userId', { userId: viewer.id })
      // 平台通知（merchantId=0）下面会单独构造一条，这里必须排掉，
      // 否则它会被加两次 —— 页面上就出现两行一模一样的「平台通知」。
      .andWhere('m.merchantId != :platformId', { platformId: PLATFORM_CONV_ID })
      .groupBy('m.merchantId')
      .getRawMany<{ merchantId: number; lastId: number; unread: string }>();

    const list: Array<Record<string, any>> = [];

    // 平台通知会话（merchantId=0）：任何收到过 system 广播的用户都可能有这一桶
    const platformLast = await this.messageRepo.findOne({
      where: { userId: viewer.id, merchantId: PLATFORM_CONV_ID },
      order: { id: 'DESC' },
    });
    if (platformLast) {
      const unread = await this.messageRepo.count({
        where: { userId: viewer.id, merchantId: PLATFORM_CONV_ID, senderRole: 'system', isRead: false },
      });
      list.push({
        merchantId: PLATFORM_CONV_ID,
        name: PLATFORM_NAME,
        avatar: null,
        lastMessage: platformLast.content ?? '',
        lastRole: platformLast.senderRole ?? null,
        lastAt: platformLast.createdAt ?? null,
        unread: Number(unread ?? 0),
      });
    }

    if (rows.length) {
      const lastIds = rows.map((r) => Number(r.lastId));
      const merchantIds = rows.map((r) => Number(r.merchantId));

      const [lastMessages, merchants] = await Promise.all([
        this.messageRepo.findBy({ id: In(lastIds) }),
        this.userRepo.findBy({ id: In(merchantIds) }),
      ]);
      const lastMap = new Map(lastMessages.map((m) => [m.id, m]));
      const merchantMap = new Map(merchants.map((m) => [m.id, m]));

      list.push(
        ...rows.map((r) => {
          const merchantId = Number(r.merchantId);
          const last = lastMap.get(Number(r.lastId));
          const merchant = merchantMap.get(merchantId);
          return {
            merchantId,
            name: this.displayName(merchant),
            avatar: merchant?.avatar ?? null,
            lastMessage: last?.content ?? '',
            lastRole: last?.senderRole ?? null,
            lastAt: last?.createdAt ?? null,
            unread: Number(r.unread ?? 0),
          };
        }),
      );
    }

    return list.sort(
      (a, b) => new Date(b.lastAt ?? 0).getTime() - new Date(a.lastAt ?? 0).getTime(),
    );
  }

  /**
   * 用户端「我的未读消息总数」：底部 TabBar 的聊天红点用。
   * 只数**别人发给我的**未读 —— 商家会话的 senderRole=merchant，平台通知
   * （merchantId=0）是 senderRole=system；AI 回复也是 merchant，一并计入。
   * 自己发的（senderRole=user）不算未读，那不是"新消息"。
   */
  async unreadCount(viewerId: number) {
    const viewer = await this.getViewer(viewerId);
    return this.messageRepo.count({
      where: {
        userId: viewer.id,
        senderRole: In(['merchant', 'system']),
        isRead: false,
      },
    });
  }

  /** 用户端：该用户默认联系哪个商家 —— 最近一次下单的商家，没有订单则回落到第一个商家 */  async defaultMerchant(userId: number, viewerId?: number) {
    const targetUserId = await this.scopeUserId(userId, viewerId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      throw new BadRequestException('缺少 userId');
    }

    const lastOrder = await this.orderRepo.findOne({
      where: { userId: targetUserId },
      order: { id: 'DESC' },
    });

    if (lastOrder) {
      const merchant = await this.userRepo.findOne({ where: { id: lastOrder.merchantId } });
      if (merchant) {
        return {
          merchantId: merchant.id,
          name: this.displayName(merchant),
          source: 'order' as const,
        };
      }
    }

    const fallback = await this.userRepo.findOne({
      where: { role: 'merchant', isActive: true },
      order: { id: 'ASC' },
    });
    if (!fallback) throw new BadRequestException('暂无可联系的商家');

    return {
      merchantId: fallback.id,
      name: this.displayName(fallback),
      source: 'default' as const,
    };
  }

  /** 用户端：可切换的商家列表 */
  async merchants() {
    const list = await this.userRepo.find({
      where: { role: 'merchant', isActive: true },
      order: { id: 'ASC' },
    });
    return list.map((m) => ({
      merchantId: m.id,
      name: this.displayName(m),
      avatar: m.avatar ?? null,
    }));
  }

  /**
   * AI 客服运行状态：联调与排障用（返回里**不含**任何密钥）。
   * mode=llm 表示接了大模型；mode=kb 表示没配 key，走平台知识库兜底。
   */
  async aiStatus() {
    const csMerchantId = await this.aiService.resolveCsMerchantId();
    return { ...this.aiService.status, csMerchantId };
  }
}
