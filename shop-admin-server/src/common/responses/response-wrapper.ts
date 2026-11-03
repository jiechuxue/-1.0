import {
  IResponse,
  IPaginatedResponse,
  IPaginatedData,
} from './response.interface';
import { BusinessCode } from './business-code.enum';

/**
 * 响应包装工具类
 */
export class ResponseWrapper {
  /**
   * 成功响应
   */
  static success<T>(data: T, message = '操作成功'): IResponse<T> {
    return {
      data,
      code: BusinessCode.SUCCESS,
      message,
    };
  }

  /**
   * 分页响应
   */
  static paginated<T>(
    list: T[],
    total: number,
    page: number,
    pageSize: number,
    message = '获取列表成功',
  ): IPaginatedResponse<T> {
    return {
      data: {
        list,
        total,
        page,
        pageSize,
      },
      code: BusinessCode.SUCCESS,
      message,
    };
  }

  /**
   * 错误响应（业务错误）
   * 业务错误不抛异常，直接返回包装后的错误响应
   */
  static error(code: BusinessCode, message: string): IResponse<null> {
    return {
      data: null,
      code,
      message,
    };
  }

  /**
   * 常用错误响应
   */
  static badRequest(message = '参数错误'): IResponse<null> {
    return this.error(BusinessCode.BAD_REQUEST, message);
  }

  static unauthorized(message = '未授权'): IResponse<null> {
    return this.error(BusinessCode.UNAUTHORIZED, message);
  }

  static forbidden(message = '禁止访问'): IResponse<null> {
    return this.error(BusinessCode.FORBIDDEN, message);
  }

  static notFound(message = '资源不存在'): IResponse<null> {
    return this.error(BusinessCode.NOT_FOUND, message);
  }

  static loginFailed(message = '登录失败'): IResponse<null> {
    return this.error(BusinessCode.LOGIN_FAILED, message);
  }

  static accountDisabled(message = '账号已被禁用'): IResponse<null> {
    return this.error(BusinessCode.ACCOUNT_DISABLED, message);
  }

  static accountExists(message = '账号已存在'): IResponse<null> {
    return this.error(BusinessCode.ACCOUNT_EXISTS, message);
  }

  static accountNotFound(message = '账号不存在'): IResponse<null> {
    return this.error(BusinessCode.ACCOUNT_NOT_FOUND, message);
  }

  static operationFailed(message = '操作失败'): IResponse<null> {
    return this.error(BusinessCode.OPERATION_FAILED, message);
  }
}
