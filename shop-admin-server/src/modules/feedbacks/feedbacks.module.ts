import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FeedbacksService } from './feedbacks.service';
import { FeedbacksController } from './feedbacks.controller';
import { Feedback } from './entities/feedback.entity';
import { User } from '../users/entities/user.entity';

@Module({
  // 列表 / 详情要显示提交人与处置人的账号昵称，所以要能读 users 表
  imports: [TypeOrmModule.forFeature([Feedback, User])],
  controllers: [FeedbacksController],
  providers: [FeedbacksService],
  exports: [FeedbacksService, TypeOrmModule],
})
export class FeedbacksModule {}
