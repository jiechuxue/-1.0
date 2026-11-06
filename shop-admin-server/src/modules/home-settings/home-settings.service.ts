import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  FlashSaleSessionDto,
  HomeSettingsDto,
} from './dto/home-settings.dto';
import { HomeSettingsEntity } from './entities/home-settings.entity';

const SETTINGS_KEY = 'homepage';

/** 一场秒杀最多 12 场（与 DTO 的 @ArrayMaxSize 保持一致，服务层再兜一次） */
const MAX_SESSIONS = 12;

/** 「HH:mm」→ 当天第几分钟，用来比较时段先后 / 判重叠 */
const toMinutes = (hhmm: string): number => {
  const [h, m] = String(hhmm).split(':').map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
};

/** 商品 id 去重 + 只留正整数（前端多选可能带回来脏值） */
const cleanIds = (ids: unknown): number[] =>
  [
    ...new Set(
      (Array.isArray(ids) ? ids : [])
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ];

const DEFAULT_SETTINGS: HomeSettingsDto = {
  hot: { enabled: true, productIds: [], hiddenProductIds: [] },
  new: { enabled: true, productIds: [], hiddenProductIds: [], days: 7 },
  sale: {
    enabled: true,
    sessions: [{ startTime: '10:00', endTime: '12:00', productIds: [] }],
  },
  carousel: [],
};

@Injectable()
export class HomeSettingsService {
  constructor(
    @InjectRepository(HomeSettingsEntity)
    private readonly settingsRepository: Repository<HomeSettingsEntity>,
  ) {}

  /**
   * 秒杀配置归一：不管库里存的是新版 sessions 还是老版单场字段，
   * 对外一律给「sessions 数组」，调用方（管理端 / 用户端）只需要认一种结构。
   * 老数据 → 升成一场，起止时间沿用旧的 startTime/endTime。
   *
   * ⚠ 「sessions 是空数组」与「压根没有 sessions 字段」要区别对待：
   *   前者是管理员把场次删光了（写接口应当拒绝），后者才是老数据结构。
   *   两者混在一起处理的话，空列表会被悄悄补成一场默认值，校验就形同虚设。
   */
  private normalizeSale(
    raw: HomeSettingsDto['sale'] | undefined,
  ): { enabled: boolean; sessions: FlashSaleSessionDto[] } {
    const sale: Record<string, any> = (raw as Record<string, any>) ?? {};
    const source: Record<string, any>[] = Array.isArray(sale.sessions)
      ? sale.sessions
      : [
          {
            startTime: sale.startTime || '10:00',
            endTime: sale.endTime || '12:00',
            productIds: sale.productIds || [],
          },
        ];

    const sessions: FlashSaleSessionDto[] = source.map(
      (s: Record<string, any>) => ({
        startTime: String(s.startTime || '10:00'),
        endTime: String(s.endTime || '12:00'),
        productIds: cleanIds(s.productIds),
      }),
    );

    return {
      enabled: sale.enabled !== false,
      sessions: sessions.sort(
        (a, b) => toMinutes(a.startTime) - toMinutes(b.startTime),
      ),
    };
  }

  async getSettings() {
    const record = await this.settingsRepository.findOneBy({ key: SETTINGS_KEY });
    const settings = record?.settings ?? DEFAULT_SETTINGS;
    return {
      // 读的时候归一：管理端拿到的永远是 sessions，不用再判「老数据长什么样」
      settings: { ...settings, sale: this.normalizeSale(settings.sale) },
      configured: Boolean(record),
      updatedAt: record?.updatedAt ?? null,
    };
  }

  /**
   * 保存前校验场次：
   *   1. 至少留一场（全删了用户端秒杀页就没内容，属于配置错误而不是「关闭活动」，
   *      关闭请用 enabled=false）；
   *   2. 结束时间必须晚于开始时间（不支持跨零点，跨天请拆成两场）；
   *   3. 场次之间不许时段重叠 —— 重叠时用户端「当前在抢哪一场」没有确定答案。
   */
  private assertSessions(sessions: FlashSaleSessionDto[]) {
    if (!sessions.length) {
      throw new BadRequestException('至少保留一个秒杀场次');
    }
    if (sessions.length > MAX_SESSIONS) {
      throw new BadRequestException(`最多 ${MAX_SESSIONS} 个秒杀场次`);
    }

    for (const s of sessions) {
      if (toMinutes(s.endTime) <= toMinutes(s.startTime)) {
        throw new BadRequestException(
          `场次 ${s.startTime}-${s.endTime} 的结束时间必须晚于开始时间`,
        );
      }
    }

    for (let i = 1; i < sessions.length; i++) {
      const prev = sessions[i - 1];
      const cur = sessions[i];
      if (toMinutes(cur.startTime) < toMinutes(prev.endTime)) {
        throw new BadRequestException(
          `场次 ${prev.startTime}-${prev.endTime} 与 ${cur.startTime}-${cur.endTime} 时段重叠`,
        );
      }
    }
  }

  async updateSettings(settings: HomeSettingsDto) {
    const sale = this.normalizeSale(settings.sale);
    this.assertSessions(sale.sessions);

    const first = sale.sessions[0];
    const record = this.settingsRepository.create({
      key: SETTINGS_KEY,
      settings: {
        ...settings,
        sale: {
          enabled: sale.enabled,
          sessions: sale.sessions,
          // 回写旧字段（= 第一场）：老版本用户端 / 老缓存读到的仍是能用的数据
          startTime: first.startTime,
          endTime: first.endTime,
          productIds: first.productIds,
        },
      },
    });
    const saved = await this.settingsRepository.save(record);
    return {
      settings: {
        ...saved.settings,
        sale: this.normalizeSale(saved.settings.sale),
      },
      configured: true,
      updatedAt: saved.updatedAt,
    };
  }
}