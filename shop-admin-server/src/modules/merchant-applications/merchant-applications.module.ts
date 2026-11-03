import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { MerchantApplicationsService } from './merchant-applications.service';
import { MerchantApplicationsController } from './merchant-applications.controller';
import { MerchantApplication } from './entities/merchant-application.entity';
import { User } from '../users/entities/user.entity';

@Module({
  // ConfigModule：生成专属注册码时要避开环境变量里的全局商家注册码
  imports: [ConfigModule, TypeOrmModule.forFeature([MerchantApplication, User])],
  controllers: [MerchantApplicationsController],
  providers: [MerchantApplicationsService],
  // AuthModule 需要它来解析「申请通过后生成的注册码」，并在注册成功后核销
  exports: [MerchantApplicationsService],
})
export class MerchantApplicationsModule {}
