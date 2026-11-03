import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrdersService } from './orders.service';
import { OrdersController } from './orders.controller';
import { Order } from './entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { Address } from '../address/entities/address.entity';
import { User } from '../users/entities/user.entity';
import { MessagesModule } from '../messages/messages.module';
import { AfterSalesModule } from '../after-sales/after-sales.module';
import { CouponsModule } from '../coupons/coupons.module';

@Module({
  // 下单要扣商品库存（ProductsModule 已 forFeature 过一次，
  // 这里再声明一次是为了让 OrdersModule 自己表明对 Product 的依赖）；
  // Address 用于订单详情回显买家收货地址，User 用于回显买家账号信息；
  // MessagesModule 提供 MessagesService —— 「申请售后」要把诉求发给商家；
  // AfterSalesModule 提供 AfterSalesService —— 「申请售后」同时落一条结构化售后单；
  // CouponsModule 提供 CouponsService —— 下单校验/核销优惠券，取消订单时退回。
  imports: [
    TypeOrmModule.forFeature([Order, Product, Address, User]),
    MessagesModule,
    AfterSalesModule,
    CouponsModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService, TypeOrmModule],
})
export class OrdersModule {}
