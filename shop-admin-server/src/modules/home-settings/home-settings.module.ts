import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HomeSettingsController } from './home-settings.controller';
import { HomeSettingsEntity } from './entities/home-settings.entity';
import { HomeSettingsService } from './home-settings.service';

@Module({
  imports: [TypeOrmModule.forFeature([HomeSettingsEntity])],
  controllers: [HomeSettingsController],
  providers: [HomeSettingsService],
})
export class HomeSettingsModule {}