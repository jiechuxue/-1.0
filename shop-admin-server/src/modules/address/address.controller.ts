import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { AddressService } from './address.service';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';
import { QueryAddressDto } from './dto/query-address.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('地址管理')
@UseGuards(JwtAuthGuard)
@Controller('addresses')
export class AddressController {
  constructor(private readonly addressService: AddressService) {}

  /* ===== 商家地址簿（店铺设置 → 发货 / 退货地址）=====
   * ⚠ 这几条必须声明在 `@Get(':id')` / `@Patch(':id')` **之前**：'merchant/list'
   *   与 ':id' 都是同层路径段，晚声明就会被 ':id' 抢先匹配（ /products/hot 那个坑）。
   *
   * 归属 merchantId 一律由服务端按当前登录账号回填，不信客户端传的值 ——
   * 否则改一个 query 参数就能翻到别人家的地址簿。
   */

  @Get('merchant/list')
  @ApiOperation({
    summary: '获取本店地址簿',
    description: '按当前登录商家隔离的发货 / 退货地址列表',
  })
  findMerchantList(
    @CurrentUser('id') merchantId: number,
    @Query() query: QueryAddressDto,
  ) {
    return this.addressService.findAll({ ...query, merchantId });
  }

  @Post('merchant')
  @ApiOperation({
    summary: '新增本店地址',
    description: '新建一条发货 / 退货地址，归属强制绑定为当前登录商家',
  })
  createMerchant(
    @Body() dto: CreateAddressDto,
    @CurrentUser('id') merchantId: number,
  ) {
    return this.addressService.create({
      ...dto,
      merchantId,
      userId: undefined,
      // 区县字典前端没给（只有省 → 市两级），而 district 是 NOT NULL 列，
      // 不兜的话写入会因为列没默认值报 500。商家地址用空串占位，不当/退回也不影响。
      district: dto.district ?? '',
    });
  }

  @Patch('merchant/:id')
  @ApiOperation({
    summary: '更新本店地址',
    description: '仅可更新归属本店的地址（越权会返 403）',
  })
  updateMerchant(
    @Param('id') id: string,
    @Body() dto: UpdateAddressDto,
    @CurrentUser('id') merchantId: number,
  ) {
    // ⚠ 归属两列只允许服务端填：客户端可以在 body 里夹带 merchantId/userId，
    //   不剥掉的话「改自己的地址顺手把它挪到别人的店」就成立（删同理走 PATCH）。
    const patch: UpdateAddressDto = { ...dto };
    delete patch.merchantId;
    delete patch.userId;
    return this.addressService.update(+id, patch, { merchantId });
  }

  @Delete('merchant/:id')
  @ApiOperation({
    summary: '删除本店地址',
    description: '仅可删除归属本店的地址（越权会返 403）',
  })
  removeMerchant(
    @Param('id') id: string,
    @CurrentUser('id') merchantId: number,
  ) {
    return this.addressService.remove(+id, { merchantId });
  }

  @Post()
  @ApiOperation({
    summary: '创建地址',
    description: '创建一个新的收货地址',
  })
  create(@Body() createAddressDto: CreateAddressDto) {
    return this.addressService.create(createAddressDto);
  }

  @Get()
  @ApiOperation({
    summary: '获取地址列表',
    description: '分页获取地址列表，支持按用户ID和关键词筛选',
  })
  findAll(@Query() query: QueryAddressDto) {
    return this.addressService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: '获取地址详情',
    description: '根据 ID 获取单个地址的详细信息',
  })
  findOne(@Param('id') id: string) {
    return this.addressService.findOne(+id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: '更新地址信息',
    description: '根据 ID 更新地址信息',
  })
  update(@Param('id') id: string, @Body() updateAddressDto: UpdateAddressDto) {
    return this.addressService.update(+id, updateAddressDto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: '删除地址',
    description: '根据 ID 删除地址',
  })
  remove(@Param('id') id: string) {
    return this.addressService.remove(+id);
  }
}
