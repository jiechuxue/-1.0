import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AfterSalesService } from './after-sales.service';
import { AfterSalesController } from './after-sales.controller';
import { AfterSale } from './entities/after-sale.entity';
import { User } from '../users/entities/user.entity';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';

@Module({
  // User 用于判定调用者角色（管理员可跨商家，商家只能看自己）；
  // Order 用于售后处理完成时联动订单状态（退款完成 → 订单置为「已退款」）；
  // Product 用于列表补全商品首图（售后单只快照了商品名/规格，没存图）
  imports: [TypeOrmModule.forFeature([AfterSale, User, Order, Product])],
  controllers: [AfterSalesController],
  providers: [AfterSalesService],
  // OrdersModule 需要注入它，在买家「申请售后」时同步落一条售后单
  exports: [AfterSalesService],
})
export class AfterSalesModule {}
