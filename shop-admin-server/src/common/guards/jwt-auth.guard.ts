import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly logger = new Logger('🔐 Auth');

  canActivate(context: ExecutionContext) {
    return super.canActivate(context);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  handleRequest<TUser = any>(err: any, user: TUser, _info: any) {
    if (err || !user) {
      throw err || new UnauthorizedException('Token无效或已过期');
    }
    this.logger.log(
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      `用户认证通过 → username: ${(user as any)?.username}, id: ${(user as any)?.id}`,
    );
    return user as TUser;
  }
}
