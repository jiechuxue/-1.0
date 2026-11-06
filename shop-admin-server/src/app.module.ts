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
import { BrandsModule } from './modules/brands/brands.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { MenusModule } from './modules/menus/menus.module';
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
      useFactory: (config: ConfigService) => {
        // 线上开关：DB_USE_REMOTE=true 且 DB_HOST_REMOTE 填了地址 → 连线上库，账号/密码/库名复用本地
        const useRemote =
          config.get<string>('DB_USE_REMOTE') === 'true' &&
          !!(config.get<string>('DB_HOST_REMOTE') || '').trim();
        // 连线上库时关闭自动同步，避免误改线上表结构；本地开发保持 synchronize 方便
        const synchronize = !useRemote;
        return {
          type: 'mysql' as const,
          host: useRemote
            ? (config.get<string>('DB_HOST_REMOTE') as string)
            : config.get<string>('DB_HOST'),
          port: Number(config.get<string>('DB_PORT') ?? 3306),
          username: config.get<string>('DB_USERNAME'),
          password: config.get<string>('DB_PASSWORD'),
          database: config.get<string>('DB_DATABASE'),
          autoLoadEntities: true,
          synchronize,
          timezone: '+08:00',
          charset: 'utf8mb4',
        };
      },
    }),
    AuthModule,
    UsersModule,
    UploadModule,
    AddressModule,
    ProductsModule,
    BrandsModule,
    CategoriesModule,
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
    MenusModule,
    DashboardModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
