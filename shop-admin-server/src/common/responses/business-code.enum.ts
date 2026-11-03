/**
 * 业务状态码枚举
 * 所有业务相关的状态码都在这里定义
 */
export enum BusinessCode {
  /** 成功 */
  SUCCESS = 200,

  // === 通用错误 (1xxx) ===
  /** 参数错误 */
  BAD_REQUEST = 1001,
  /** 未授权 */
  UNAUTHORIZED = 1002,
  /** 禁止访问 */
  FORBIDDEN = 1003,
  /** 资源不存在 */
  NOT_FOUND = 1004,
  /** 服务器内部错误 */
  INTERNAL_ERROR = 1005,

  // === 认证相关 (2xxx) ===
  /** 登录失败 */
  LOGIN_FAILED = 2001,
  /** 账号被禁用 */
  ACCOUNT_DISABLED = 2002,
  /** 账号已存在 */
  ACCOUNT_EXISTS = 2003,
  /** 账号不存在 */
  ACCOUNT_NOT_FOUND = 2004,
  /** Token 无效或过期 */
  TOKEN_INVALID = 2005,
  /** 权限不足 */
  PERMISSION_DENIED = 2006,

  // === 业务相关 (3xxx) ===
  /** 操作失败 */
  OPERATION_FAILED = 3001,
  /** 数据不存在 */
  DATA_NOT_FOUND = 3002,
  /** 数据已存在 */
  DATA_EXISTS = 3003,
  /** 数据被占用 */
  DATA_IN_USE = 3004,
  /** 重复操作 */
  DUPLICATE_OPERATION = 3005,
}
