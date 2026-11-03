import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { Order } from '../orders/entities/order.entity';
import { Message } from '../messages/entities/message.entity';
import { AiService } from './ai.service';

/**
 * AI 客服模块
 * ---------------------------------------------------------------------------
 * 需要读用户资料（昵称）、订单（回答"我的订单发货了吗"这类具体问题）、
 * 以及历史消息（让模型理解上下文）。
 *
 * 只导出 AiService，由 MessagesService 在发送消息后调用 ——
 * AI 不直接对外暴露接口，避免被当成免费聊天入口刷。
 */
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([User, Order, Message])],
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}
