/**
 * 客户端类型：区分账号归属端
 * - ADMIN:    管理后台端，注册/登录仅限后台管理员账号（role=admin）
 * - MERCHANT: 商家端，注册/登录仅限商家账号（role=merchant）
 * - USER:     用户端，注册/登录仅限普通用户账号（role=user）
 *
 * 三端账号互不相通：
 *  - 管理后台端注册产生 role='admin'，仅可在管理后台端登录
 *  - 商家端注册产生 role='merchant'，仅可在商家端登录
 *  - 用户端注册产生 role='user'，仅可在用户端登录
 */
export enum ClientType {
  ADMIN = 'admin',
  MERCHANT = 'merchant',
  USER = 'user',
}
