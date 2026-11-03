import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ShopFollow } from './entities/shop-follow.entity';
import { User } from '../users/entities/user.entity';
import { ShopFollowsController } from './shop-follows.controller';
import { ShopFollowsService } from './shop-follows.service';

/**
 * 店铺关注。
 * 依赖 User（校验店铺账号真实存在 + 出关注列表时的店名/头像）。
 */
@Module({
  imports: [TypeOrmModule.forFeature([ShopFollow, User])],
  controllers: [ShopFollowsController],
  providers: [ShopFollowsService],
})
export class ShopFollowsModule {}