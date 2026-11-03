import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UnbanApplicationsService } from './unban-applications.service';
import { UnbanApplicationsController } from './unban-applications.controller';
import { UnbanApplication } from './entities/unban-application.entity';
import { User } from '../users/entities/user.entity';
import { UsersModule } from '../users/users.module';

@Module({
  // 只有 UsersModule 是「真 import」：审核通过要复用 UsersService.unbanMerchant
  // 去解封并恢复商品，不能自己再写一遍那套事务（两条路走岔迟早出问题）。
  // User 实体另行注册，供本模块自己查账号快照用。
  imports: [TypeOrmModule.forFeature([UnbanApplication, User]), UsersModule],
  controllers: [UnbanApplicationsController],
  providers: [UnbanApplicationsService],
})
export class UnbanApplicationsModule {}
