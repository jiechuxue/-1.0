/**
 * 短信验证码的内存存储。
 *
 * 为什么放内存而不是建表：
 *   ① 验证码是**短命数据**（5 分钟），落库要额外写清理逻辑，收益极低；
 *   ② 本项目没接短信服务商，先让「手机号验证码登录」这条链路能跑通，
 *      等真的接上阿里云/腾讯云短信，把 `send()` 换成 SDK 调用即可，存储不用动。
 *
 * ⚠ 单机内存：多实例部署时不同实例互相看不到验证码。
 *   真要上多实例，把这里换成 Redis（`SETEX sms:<phone> 300 <code>`）即可，
 *   接口形状不用变。
 */

export interface SmsCodeRecord {
  /** 6 位数字验证码 */
  code: string;
  /** 绝对过期时间戳（ms） */
  expiresAt: number;
  /** 发送时间戳（ms）：用于 60 秒重发间隔 */
  sentAt: number;
  /** 已校验失败次数：超过上限就作废，防止 6 位数字被穷举 */
  tries: number;
}

/** 验证码有效期：5 分钟 */
export const SMS_CODE_TTL_MS = 5 * 60 * 1000;
/** 同一手机号重发间隔：60 秒 */
export const SMS_RESEND_GAP_MS = 60 * 1000;
/** 最多允许输错 5 次，超过即作废重发 */
export const SMS_MAX_TRIES = 5;

const store = new Map<string, SmsCodeRecord>();

/**
 * 最近一次发送时间，与验证码记录**分开存**。
 *
 * 为什么不能共用 `SmsCodeRecord.sentAt`：验证码登录成功后会立刻删掉记录，
 * 若重发间隔也从这条记录里算，删完之后限流就失效了 ——
 * 60 秒冷静期必须比验证码本身活得久。
 */
const lastSentAt = new Map<string, number>();

export const smsCodeStore = {
  get(phone: string): SmsCodeRecord | undefined {
    return store.get(phone);
  },

  /**
   * 写入一条新验证码。
   * 顺手清理同一手机号的旧记录 —— 重发即视为「上一码作废」。
   */
  set(phone: string, code: string): SmsCodeRecord {
    const now = Date.now();
    const rec: SmsCodeRecord = {
      code,
      expiresAt: now + SMS_CODE_TTL_MS,
      sentAt: now,
      tries: 0,
    };
    store.set(phone, rec);
    lastSentAt.set(phone, now);
    return rec;
  },

  /** 距上次发送过了多少毫秒；从没发过返回 Infinity */
  msSinceLastSent(phone: string): number {
    const at = lastSentAt.get(phone);
    return at === undefined ? Infinity : Date.now() - at;
  },

  remove(phone: string): void {
    store.delete(phone);
  },

  /**
   * 惰性清理：每次读写顺手扫掉过期项。
   *
   * 没有定时器 —— 验证码只在用户主动请求时产生，量极小，
   * 为它养一个 setInterval 反而要处理「进程退出/热重载」时的句柄泄漏。
   */
  sweep(): void {
    const now = Date.now();
    for (const [phone, rec] of store) {
      if (rec.expiresAt <= now) store.delete(phone);
    }
    for (const [phone, at] of lastSentAt) {
      if (now - at > SMS_RESEND_GAP_MS) lastSentAt.delete(phone);
    }
  },

  /** 仅供调试/测试观察，业务代码别依赖它 */
  size(): number {
    return store.size;
  },
};

/** 生成 6 位数字验证码（首位可以是 0，所以用 padStart 而不是随机数取整） */
export function randomSmsCode(): string {
  const n = Math.floor(Math.random() * 1_000_000);
  return String(n).padStart(6, '0');
}
