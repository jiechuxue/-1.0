import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BrandsService } from './brands.service';
import { BrandsController } from './brands.controller';
import { Brand } from '../products/entities/brand.entity';
import { User } from '../users/entities/user.entity';
import { MerchantApplication } from '../merchant-applications/entities/merchant-application.entity';

@Module({
  // MerchantApplication：驳回随入驻申请创建的品牌时，要同步把那条入驻申请一起驳回
  imports: [TypeOrmModule.forFeature([Brand, User, MerchantApplication])],
  controllers: [BrandsController],
  providers: [BrandsService],
  exports: [BrandsService],
})
export class BrandsModule {}