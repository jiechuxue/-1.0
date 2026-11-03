import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { AfterSalesService } from './after-sales.service';
import { QueryAfterSaleDto } from './dto/query-after-sale.dto';
import { ProcessAfterSaleDto } from './dto/process-after-sale.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('AfterSales')
@UseGuards(JwtAuthGuard)
@Controller('after-sales')
export class AfterSalesController {
  constructor(private readonly afterSalesService: AfterSalesService) {}

  /**
   * ⚠ `mine` 两条路由必须声明在 `@Get(':id')` **之前**：
   * Nest 按声明顺序匹配，放在后面的话 `/after-sales/mine` 会先命中 `:id`，
   * `+id` 变成 NaN，买家永远查不到自己的售后单。
   */
  @Get('mine')
  @ApiOperation({
    summary: '获取我的售后列表（买家端）',
    description: '买家查看自己提交的售后单，支持关键词（售后单号/订单号）、类型、状态筛选',
  })
  findMine(
    @Query() query: QueryAfterSaleDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.afterSalesService.findMine(query, userId);
  }

  @Get('mine/:id')
  @ApiOperation({
    summary: '获取我的售后详情（买家端）',
    description: '买家查看自己提交的单条售后单，包含商家的处理意见（打回理由）',
  })
  findMyOne(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.afterSalesService.findMyOne(+id, userId);
  }

  @Get()
  @ApiOperation({
    summary: '获取售后列表',
    description:
      '分页获取售后单列表，支持按关键词（售后单号/订单号/买家）、类型、状态筛选。商家端只返回本店数据',
  })
  findAll(
    @Query() query: QueryAfterSaleDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.afterSalesService.findAll(query, userId);
  }

  @Get(':id')
  @ApiOperation({
    summary: '获取售后详情',
    description: '根据 ID 获取单条售后单详情，商家只能查看本店售后单',
  })
  findOne(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.afterSalesService.findOne(+id, userId);
  }

  @Post(':id/process')
  @ApiOperation({
    summary: '处理售后单（仅商家）',
    description:
      '商家处理本店售后：approve 同意 / reject 打回（必填理由，买家可改完重新申请）/ finish 确认完成 / close 关闭。管理员只读，调用返回 1003',
  })
  process(
    @Param('id') id: string,
    @Body() dto: ProcessAfterSaleDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.afterSalesService.process(+id, dto, userId);
  }
}
