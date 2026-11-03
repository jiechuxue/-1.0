import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { QueryOrderDto } from './dto/query-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { AfterSaleDto } from './dto/after-sale.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

/** JwtStrategy.validate 的返回结构 */
interface AuthedRequest {
  user: { id: number; username?: string };
}

@ApiTags('Orders')
@UseGuards(JwtAuthGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @ApiOperation({
    summary: '创建订单',
    description: '创建一个新的订单，需包含商家ID、用户ID、商品ID',
  })
  create(@Body() createOrderDto: CreateOrderDto) {
    return this.ordersService.create(createOrderDto);
  }

  @Get()
  @ApiOperation({
    summary: '获取订单列表',
    description: '分页获取订单列表，支持按订单号、用户ID、商家ID、商品ID和状态筛选',
  })
  findAll(@Query() query: QueryOrderDto) {
    return this.ordersService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: '获取订单详情',
    description: '根据 ID 获取单个订单的详细信息',
  })
  findOne(@Param('id') id: string) {
    return this.ordersService.findOne(+id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: '更新订单信息',
    description: '根据 ID 更新订单信息',
  })
  update(
    @Param('id') id: string,
    @Body() updateOrderDto: UpdateOrderDto,
    @CurrentUser() user?: { id: number; role?: string },
  ) {
    // ⚠ 只传「谁在操作」，角色判定交给 service 查库：
    //   JWT 里只有 { sub, username }，没有 role，在这里判 role 永远是 false，
    //   结果 processedBy 从来没被写过（处理人字段一直是空的）。
    return this.ordersService.update(+id, updateOrderDto, user?.id ?? null);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: '更新订单状态',
    description:
      '根据 ID 更新订单状态，支持状态流转校验。转「待收货」时可一并带上 carrier / trackingNo 保存物流',
  })
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user?: { id: number; role?: string },
  ) {
    // 同上：角色由 service 查库判定，这里只交出操作人 id
    return this.ordersService.updateStatus(+id, dto.status, user?.id ?? null, {
      carrier: dto.carrier,
      trackingNo: dto.trackingNo,
    });
  }

  @Delete(':id')
  @ApiOperation({
    summary: '删除订单',
    description: '根据 ID 删除订单',
  })
  remove(@Param('id') id: string) {
    return this.ordersService.remove(+id);
  }

  @Post(':id/after-sale')
  @ApiOperation({
    summary: '申请售后',
    description:
      '买家对某笔订单发起售后：服务端校验订单归属与状态后，把订单信息与售后原因组装成站内消息发给该订单的商家。' +
      '仅「待发货 / 待收货 / 已完成」的订单可用，且只能操作自己的订单（管理员可代发起，' +
      '但消息始终以该订单买家的身份落在「买家 ↔ 商家」的会话里）。',
  })
  applyAfterSale(
    @Param('id') id: string,
    @Body() dto: AfterSaleDto,
    @Req() req: AuthedRequest,
  ) {
    return this.ordersService.applyAfterSale(+id, dto, req.user.id);
  }
}
