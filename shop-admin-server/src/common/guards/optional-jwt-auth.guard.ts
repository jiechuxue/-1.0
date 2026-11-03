import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * 可选登录守卫。
 *
 * 与 JwtAuthGuard 的唯一区别：**没带 token、token 过期、token 非法都不报 401**，
 * 只是让 `req.user` 留空（视作游客）。
 *
 * 用于「游客也能访问，但登录后能看到更多」的公开接口 —— 商品列表 / 详情就是这种：
 * 游客能逛，但毛利率（商家的成本口径）只对管理员和该商品所属商家返回。
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  handleRequest<TUser = any>(err: any, user: TUser, _info: any): TUser | null {
    // 有错、或 passport 没解出用户，都当游客处理，不抛异常
    if (err || !user) return null;
    return user;
  }
}
