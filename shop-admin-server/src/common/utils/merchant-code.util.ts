import { randomInt } from 'crypto';

/**
 * 商家码字母表：大写字母 + 数字，剔除 0/O/1/I/L。
 *
 * 这个码是要打印、口头传达、手抄给员工的，先把容易认错的字符去掉，
 * 免得员工照着念一遍、注册时怎么都填不对。
 */
const MERCHANT_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** 商家码长度 */
export const MERCHANT_CODE_LENGTH = 8;

/**
 * 随机生成一个商家码。
 *
 * ⚠ 不保证唯一：调用方拿到后要自己查一次重（users 表上 merchantCode 有 unique 兜底）。
 * 管理员生成与商家自助生成（auth.service / users.service）共用这一份规则，
 * 免得两个入口各写一份、码长或字符集悄悄跑偏。
 */
export function randomMerchantCode(): string {
  let code = '';
  for (let i = 0; i < MERCHANT_CODE_LENGTH; i++) {
    code += MERCHANT_CODE_ALPHABET[randomInt(0, MERCHANT_CODE_ALPHABET.length)];
  }
  return code;
}
