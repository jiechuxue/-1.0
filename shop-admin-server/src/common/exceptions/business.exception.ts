import { HttpException, HttpStatus } from '@nestjs/common';
import { BusinessCode } from '../responses/business-code.enum';

/**
 * 业务异常：让调用方能指定**业务码**与附加数据。
 *
 * 为什么需要它：
 *   Nest 自带的 BadRequest / Unauthorized 等异常，业务码由 HttpExceptionFilter
 *   按 HTTP 状态码硬映射（400→1001 / 401→1002 / 403→1003 / 404→1004），
 *   表达不了「账号被禁用(2002)」这类更细的业务语义，而且响应体里的 data 恒为 null ——
 *   想把封禁理由一并带回前端，靠标准异常做不到。
 *
 * 用例（登录时账号被封禁）：
 *   商家端要据此弹出「提交解禁申请」弹窗，并且**不能**被前端当成 1002（登录态失效）
 *   而触发登出跳转，所以必须回一个独立的业务码 2002 + 封禁信息。
 *
 * 实现细节：HTTP 状态码取 200。过滤器里 `httpStatus >= 500` 才走系统错误分支，
 * 200 会落到业务错误分支，再被下面「显式 code 优先」的规则覆盖成自己想要的业务码。
 * 这样既保持了「业务错误一律 HTTP 200 + 业务码」的既有约定，也不用改各调用方的判断。
 */
export class BusinessException extends HttpException {
  constructor(code: BusinessCode, message: string, data: unknown = null) {
    super({ code, message, data }, HttpStatus.OK);
  }
}
