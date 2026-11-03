import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { User } from './entities/user.entity';
import { Product } from '../products/entities/product.entity';
import { Order } from '../orders/entities/order.entity';
import { AfterSale } from '../after-sales/entities/after-sale.entity';
import { MerchantApplication } from '../merchant-applications/entities/merchant-application.entity';

@Module({
  // Product 也注册进来：封禁商家要顺带把该商家在架的商品全部下架
  // （见 UsersService.banMerchant）。只借用 Product 实体，不依赖 ProductsModule，
  // 避免两个模块互相 imports 成环。
  //
  // Order / AfterSale / MerchantApplication 同理，都是被「商家详情聚合统计」
  // （UsersService.getMerchantSummary）借用来做只读 COUNT / SUM 的，
  // 只注册实体、不 import 对应模块。
  imports: [
    TypeOrmModule.forFeature([
      User,
      Product,
      Order,
      AfterSale,
      MerchantApplication,
    ]),
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService, TypeOrmModule],
})
export class UsersModule {}
