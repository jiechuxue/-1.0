import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RealNameVerificationsService } from './real-name-verifications.service';
import { RealNameVerificationsController } from './real-name-verifications.controller';
import { RealNameVerification } from './entities/real-name-verification.entity';
import { User } from '../users/entities/user.entity';

/**
 * 买家实名认证模块。
 *
 * 只注册实体、不动 UsersModule —— 审核通过回写 users.realName 是**一列单字段更新**，
 * 直接用 User 仓储 update 即可，没必要为了走一遍 UsersService 把它整个 import 进来
 * （unban 那个模块需要 UsersService 是因为「解封」要复用一整套事务逻辑，场景不同）。
 */
@Module({
  imports: [TypeOrmModule.forFeature([RealNameVerification, User])],
  controllers: [RealNameVerificationsController],
  providers: [RealNameVerificationsService],
  exports: [RealNameVerificationsService],
})
export class RealNameVerificationsModule {}
