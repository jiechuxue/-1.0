import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProductReportsService } from './product-reports.service';
import { ProductReportsController } from './product-reports.controller';
import { ProductReport } from './entities/product-report.entity';
import { User } from '../users/entities/user.entity';
import { Product } from '../products/entities/product.entity';

@Module({
  imports: [
    // 提交时要读商品做快照 + 校验是否存在；审核心验证管理员，User/Product 都是关联表
    TypeOrmModule.forFeature([ProductReport, User, Product]),
  ],
  controllers: [ProductReportsController],
  providers: [ProductReportsService],
})
export class ProductReportsModule {}