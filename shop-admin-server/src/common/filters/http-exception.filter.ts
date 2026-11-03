import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { IResponse } from '../responses/response.interface';
import { BusinessCode } from '../responses/business-code.enum';

/**
 * HTTP 异常过滤器
 * 业务错误返回 HTTP 200，但业务码 code 非 200
 * 系统错误返回对应的 HTTP 状态码
 */
@Catch()
export class HttpExceptionFilter<T> implements ExceptionFilter {
  catch(exception: T, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.OK; // 默认 HTTP 200
    let code = BusinessCode.INTERNAL_ERROR;
    let message = '服务器内部错误';
    let isSystemError = false;
    // 业务异常可以带上附加数据（见 common/exceptions/business.exception.ts）：
    // 例如「账号被封禁」要把封禁理由带回商家端，让商家知道该怎么写解禁申请。
    // 标准 Nest 异常没有这个字段，所以默认 null，不影响既有行为。
    let data: unknown = null;

    // ========== 新增：单独捕获JSON语法解析错误，屏蔽底层原生报错 ==========
    if (exception instanceof SyntaxError && exception.message.includes('Unexpected token')) {
      const errorResponse: IResponse<null> = {
        data: null,
        code: BusinessCode.INTERNAL_ERROR,
        message: '服务内部数据解析异常，请联系后端开发人员',
      };
      return response.status(HttpStatus.OK).json(errorResponse);
    }

    // 处理 NestJS HttpException
    if (exception instanceof HttpException) {
      const exceptionResponse = exception.getResponse();
      const httpStatus = exception.getStatus();

      if (httpStatus >= 500) {
        // 系统错误，返回对应的 HTTP 状态码
        isSystemError = true;
        status = httpStatus;
        message = this.getErrorMessage(exceptionResponse);
      } else {
        // 业务错误（400-499），HTTP 保持 200
        status = HttpStatus.OK;
        code = this.mapHttpStatusToBusinessCode(httpStatus);
        message = this.getErrorMessage(exceptionResponse);

        // 显式业务码优先：BusinessException 会把 { code, message, data } 一起抛上来。
        // 只在对方真的给了数字 code 时才覆盖，避免影响 ValidationPipe 等
        // 自带 `statusCode`（而非 `code`）字段的标准异常。
        if (
          typeof exceptionResponse === 'object' &&
          exceptionResponse !== null
        ) {
          const payload = exceptionResponse as Record<string, unknown>;
          if (typeof payload.code === 'number') {
            code = payload.code as BusinessCode;
          }
          if ('data' in payload) {
            data = payload.data;
          }
        }
      }
    } else if (exception instanceof Error) {
      // 其他未捕获的系统异常
      isSystemError = true;
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = exception.message || '服务器内部错误';
    }

    const errorResponse: IResponse<unknown> = {
      data,
      code,
      message,
    };

    // 业务错误返回 HTTP 200，系统错误返回对应的 HTTP 状态码
    response.status(isSystemError ? status : HttpStatus.OK).json(errorResponse);
  }

  /**
   * 从异常响应中提取错误信息
   */
  private getErrorMessage(exceptionResponse: any): string {
    if (typeof exceptionResponse === 'string') {
      return exceptionResponse;
    }
    if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      if (exceptionResponse.message) {
        if (Array.isArray(exceptionResponse.message)) {
          return exceptionResponse.message.join(', ');
        }
        return exceptionResponse.message;
      }
      if (exceptionResponse.error) {
        return exceptionResponse.error;
      }
    }
    return '请求处理失败';
  }

  /**
   * 将 HTTP 状态码映射到业务码
   */
  private mapHttpStatusToBusinessCode(httpStatus: number): BusinessCode {
    switch (httpStatus) {
      case HttpStatus.BAD_REQUEST:
        return BusinessCode.BAD_REQUEST;
      case HttpStatus.UNAUTHORIZED:
        return BusinessCode.UNAUTHORIZED;
      case HttpStatus.FORBIDDEN:
        return BusinessCode.FORBIDDEN;
      case HttpStatus.NOT_FOUND:
        return BusinessCode.NOT_FOUND;
      default:
        return BusinessCode.INTERNAL_ERROR;
    }
  }
}