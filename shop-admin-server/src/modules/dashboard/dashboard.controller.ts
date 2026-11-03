import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { GetSalesDto } from './dto/get-sales.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('Dashboard')
@UseGuards(JwtAuthGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('sales')
  @ApiOperation({
    summary: '销售额统计（管理端）',
    description:
      '近 N 天（默认 7，上限 365）逐日销售额与订单数，按创建时间分组、缺失日补 0。仅管理员',
  })
  getSales(
    @Query() query: GetSalesDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.dashboardService.getSales(query.days, userId);
  }
}