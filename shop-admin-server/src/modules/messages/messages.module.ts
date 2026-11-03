import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Message } from './entities/message.entity';
import { Broadcast } from './entities/broadcast.entity';
import { User } from '../users/entities/user.entity';
import { Order } from '../orders/entities/order.entity';
import { AfterSale } from '../after-sales/entities/after-sale.entity';
import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';
import { AiModule } from '../ai/ai.module';

/**
 * 站内消息（用户 ↔ 商家客服会话 + 平台通知广播）
 * 依赖 User（拿用户名称、判定发送方角色）与 Order（算默认商家 = 最近下单的商家）。
 * Broadcast 是管理端「通知公告」的发送记录。
 * AiModule：平台客服会话由 AI 代答，其余商家会话不受影响。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Message, Broadcast, User, Order, AfterSale]),
    AiModule,
  ],
  controllers: [MessagesController],
  providers: [MessagesService],
  // 订单模块的「申请售后」要复用 send() 把售后诉求发给商家，
  // 所以必须导出 —— 否则 OrdersService 注入不到
  exports: [MessagesService],
})
export class MessagesModule {}
