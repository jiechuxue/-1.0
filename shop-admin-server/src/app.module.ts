import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { UploadModule } from './modules/upload/upload.module';
import { AddressModule } from './modules/address/address.module';
import { ProductsModule } from './modules/products/products.module';
import { OrdersModule } from './modules/orders/orders.module';
import { AfterSalesModule } from './modules/after-sales/after-sales.module';
import { CartModule } from './modules/cart/cart.module';
import { FavoritesModule } from './modules/favorites/favorites.module';
import { CouponsModule } from './modules/coupons/coupons.module';
import { FeedbacksModule } from './modules/feedbacks/feedbacks.module';
import { MessagesModule } from './modules/messages/messages.module';
import { ShopFollowsModule } from './modules/shop-follows/shop-follows.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { HomeSettingsModule } from './modules/home-settings/home-settings.module';
import { LogNotesModule } from './modules/log-notes/log-notes.module';
import { MerchantApplicationsModule } from './modules/merchant-applications/merchant-applications.module';
import { RealNameVerificationsModule } from './modules/real-name-verifications/real-name-verifications.module';
import { UnbanApplicationsModule } from './modules/unban-applications/unban-applications.module';
import { ProductReportsModule } from './modules/product-reports/product-reports.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', 'uploads'),
      serveRoot: '/uploads',
      serveStaticOptions: {
        index: false,
        maxAge: '1d',
      },
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql',
        host: config.get<string>('DB_HOST'),
        port: Number(config.get<string>('DB_PORT') ?? 3306),
        username: config.get<string>('DB_USERNAME'),
        password: config.get<string>('DB_PASSWORD'),
        database: config.get<string>('DB_DATABASE'),
        autoLoadEntities: true,
        synchronize: true, // 生产环境请关闭，使用 migration
        timezone: '+08:00',
        charset: 'utf8mb4',
      }),
    }),
    AuthModule,
    UsersModule,
    UploadModule,
    AddressModule,
    ProductsModule,
    OrdersModule,
    AfterSalesModule,
    CartModule,
    FavoritesModule,
    CouponsModule,
    FeedbacksModule,
    MessagesModule,
    ShopFollowsModule,
    ReviewsModule,
    HomeSettingsModule,
    LogNotesModule,
    MerchantApplicationsModule,
    RealNameVerificationsModule,
    UnbanApplicationsModule,
    ProductReportsModule,
    DashboardModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
