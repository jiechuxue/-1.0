import {
  Body,
  Controller,
  Get,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { HomeSettingsDto } from './dto/home-settings.dto';
import { HomeSettingsService } from './home-settings.service';

@ApiTags('Home Settings')
@Controller('home-settings')
export class HomeSettingsController {
  constructor(private readonly homeSettingsService: HomeSettingsService) {}

  @Get()
  @ApiOperation({ summary: '获取用户端首页运营配置（公开）' })
  getSettings() {
    return this.homeSettingsService.getSettings();
  }

  @Patch()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '更新用户端首页运营配置' })
  updateSettings(@Body() settings: HomeSettingsDto) {
    return this.homeSettingsService.updateSettings(settings);
  }
}