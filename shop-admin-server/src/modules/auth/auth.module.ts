import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { User } from '../users/entities/user.entity';
import { JwtStrategy } from '../../common/strategies';
import { MerchantApplicationsModule } from '../merchant-applications/merchant-applications.module';
// 注册新用户后要补一条「欢迎平台通知」，让聊天框里的平台通知默认可见
import { MessagesModule } from '../messages/messages.module';
// 注册新用户后要自动派发「新客专享券」进他的券包
import { CouponsModule } from '../coupons/coupons.module';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([User]),
    // 商家注册时要用「申请通过后生成的专属注册码」——由它解析并核销
    MerchantApplicationsModule,
    MessagesModule,
    // 发新客券：注册成功后把「新客自动发放券」塞进新用户的券包
    CouponsModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET', 'your-secret-key'),
        signOptions: {
          expiresIn: configService.get<string>(
            'JWT_EXPIRES_IN',
            '7d',
          ) as `${number}${'s' | 'm' | 'h' | 'd' | 'w' | 'y'}`,
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
