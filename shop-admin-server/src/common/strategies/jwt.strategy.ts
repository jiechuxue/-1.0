import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { User } from '../../modules/users/entities/user.entity';

export interface JwtPayload {
  sub: number;
  username: string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') || 'your-secret-key',
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload.sub) {
      throw new UnauthorizedException('Token payload无效');
    }

    /**
     * 只查一件事：这个账号是不是**已注销**。
     *
     * 注销后 token 默认还能用满 7 天（JWT 无状态），那等于"注销了个寂寞"——
     * 拿着旧 token 仍能看订单。所以这里补一次主键查询，命中 deletedAt 直接拒。
     *
     * ⚠ 刻意**不**在这里拦 isActive=false：那是封禁，商家被封后还要能调
     *   profile 拿到封禁理由去提解禁申请，拦在这里会把那条路堵死。
     */
    const user = await this.dataSource.getRepository(User).findOne({
      where: { id: payload.sub },
      select: ['id', 'username', 'deletedAt'],
    });
    if (!user) {
      throw new UnauthorizedException('账号不存在');
    }
    if (user.deletedAt) {
      throw new UnauthorizedException('账号已注销');
    }

    return { id: user.id, username: user.username };
  }
}
