import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CouponsService } from './coupons.service';
import { CouponsController } from './coupons.controller';
import { Coupon } from './entities/coupon.entity';
import { UserCoupon } from './entities/user-coupon.entity';
import { User } from '../users/entities/user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Coupon, UserCoupon, User])],
  controllers: [CouponsController],
  providers: [CouponsService],
  // OrdersModule 下单时要校验并核销券，所以把 service 与仓储一起导出
  exports: [CouponsService, TypeOrmModule],
})
export class CouponsModule {}
