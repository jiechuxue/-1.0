import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { IResponse } from '../responses/response.interface';
import { BusinessCode } from '../responses/business-code.enum';

@Injectable()
export class TransformInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(
      map((data) => {
        // 如果已经是 IResponse 格式，直接返回
        if (
          data &&
          typeof data === 'object' &&
          'code' in data &&
          'message' in data &&
          'data' in data
        ) {
          return data;
        }

        // 根据不同的响应类型进行包装
        return this.wrapResponse(data);
      }),
    );
  }

  /**
   * 包装响应数据
   */
  private wrapResponse(data: any): IResponse<any> {
    // 分页数据
    if (data && typeof data === 'object' && 'list' in data && 'total' in data) {
      return {
        data,
        code: BusinessCode.SUCCESS,
        message: '获取列表成功',
      };
    }

    // 普通数据
    return {
      data,
      code: BusinessCode.SUCCESS,
      message: '操作成功',
    };
  }
}
