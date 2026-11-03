import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('📡 HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { method, url } = request;
    const now = new Date();
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;

    this.logger.log(`➡️  ${method.padEnd(7)} ${url}  [${time}]`);

    const startTime = Date.now();
    return next.handle().pipe(
      tap(() => {
        const responseTime = Date.now() - startTime;
        const ms = responseTime < 1000 ? `${responseTime}ms` : `${(responseTime / 1000).toFixed(2)}s`;
        this.logger.log(`⬅️  ${method.padEnd(7)} ${url}  ${ms}`);
      }),
    );
  }
}
