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
  UseInterceptors,
  UploadedFile,
  UploadedFiles,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';
import { multerConfig } from '../../common/config/multer.config';

/**
 * ⚠ 守卫刻意**不挂在类上**，而是逐个挂到写接口。
 *
 * 商品列表与详情是游客也要能看的（未登录先逛、点「立即购买」才跳登录），
 * 而原来类级的 `@UseGuards(JwtAuthGuard)` 会让未登录请求拿到
 * `{ code: 1002, message: 'Token无效或已过期' }`；前端 utils/request.js 收到
 * 1002 会清登录态并**强跳登录页** —— 结果是游客一进首页就被顶去登录，
 * 「不用登录也能看商品」根本不成立。
 *
 * 所以边界是：**读接口公开，写接口仍需登录**。
 *
 * 补充（毛利率收口）：读接口虽然公开，但**带了 token 就用 OptionalJwtAuthGuard
 * 顺便认一下身份** —— 列表 / 详情里的 margin（毛利率，商家的成本口径）只对
 * 管理员与该商品所属商家返回，游客和普通用户拿不到。不带 token 依旧是游客，
 * 不会 401。
 */
@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '创建商品',
    description:
      '创建一个新的商品，merchantId 由服务端自动绑定为当前登录用户（商家隔离）',
  })
  create(
    @Body() createProductDto: CreateProductDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.productsService.create(createProductDto, userId);
  }

  @Post('upload/image')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '上传商品图片',
    description: '上传单个商品图片',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', multerConfig))
  uploadImage(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('请选择要上传的文件');
    }
    return this.productsService.uploadImage(file);
  }

  @Post('upload/images')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '批量上传商品图片',
    description: '批量上传多个商品图片，最多5张',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', 5, multerConfig))
  uploadImages(@UploadedFiles() files: Express.Multer.File[]) {
    if (!files || files.length === 0) {
      throw new BadRequestException('请选择要上传的文件');
    }
    return this.productsService.uploadImages(files);
  }

  @Post(':id/upload/image')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '上传商品主图',
    description: '为指定商品上传主图',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', multerConfig))
  uploadProductImage(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser('id') userId: number,
  ) {
    if (!file) {
      throw new BadRequestException('请选择要上传的文件');
    }
    return this.productsService.uploadProductImage(+id, file, userId);
  }

  @Post(':id/upload/images')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '上传商品多图',
    description: '为指定商品批量上传多张图片',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', 5, multerConfig))
  uploadProductImages(
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
    @CurrentUser('id') userId: number,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('请选择要上传的文件');
    }
    return this.productsService.uploadProductImages(+id, files, userId);
  }

  /**
   * 公开接口：游客可浏览全量商品。
   *
   * 用 OptionalJwtAuthGuard 而不是不挂守卫：带了 token 才认得出身份，
   * 才能决定毛利率要不要下发（游客/普通用户看不到，管理员与店家能看）。
   * 没带 token 一律按游客走，不会 401。
   */
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: '获取商品列表',
    description:
      '分页获取商品列表（**无需登录**，游客可浏览），支持按商家、商品状况、分类和关键词筛选，并附带 merchantName；毛利率仅管理员与该商品所属商家可见',
  })
  findAll(
    @Query() query: QueryProductDto,
    @CurrentUser('id') userId: number | null,
  ) {
    return this.productsService.findAll(query, userId);
  }

  /**
   * 公开接口：热销榜（首页右侧「热销榜」入口用）
   *
   * ⚠ 必须声明在 `@Get(':id')` **之前**：Nest 按声明顺序匹配路由，
   * 放在后面的话 `/products/hot` 会先命中 `:id`，`+id` 变成 NaN 直接查不到商品。
   */
  @Get('hot')
  @ApiOperation({
    summary: '获取热销榜',
    description:
      '按真实成交量（订单 quantity 之和，排除已取消 / 已退款）排序返回在架且有货的商品（**无需登录**）',
  })
  hot(@Query('limit') limit?: string) {
    return this.productsService.hot(limit ? Number(limit) : 3);
  }

  /**
   * 全站销量映射（公开，无需登录）。
   * ⚠ 必须声明在 `@Get(':id')` 之前，否则 `/products/sold-map` 会被当成 id 解析成 NaN。
   */
  @Get('sold-map')
  @ApiOperation({
    summary: '获取全站商品销量映射',
    description:
      '一次查询返回 { [productId]: sold }（orders.quantity 之和，排除已取消 / 已退款），' +
      '供搜索结果页显示「已售 N」并按销量排序；没有成交记录的商品不在映射里。',
  })
  soldMap() {
    return this.productsService.soldMap();
  }

  /** 公开接口：商家店铺资料（游客可看，供前台「店铺页」头部用） */
  @Get('shop/:id')
  @ApiOperation({
    summary: '获取商家店铺资料',
    description:
      '根据商家用户 ID 返回店铺公开资料（店名/头像/签名，**无需登录**），供前台店铺页头部展示',
  })
  getShopInfo(@Param('id') id: string) {
    return this.productsService.getShopInfo(+id);
  }

  /**
   * 商家端自有商品列表（需登录）
   * 店主：看本店全部商品；店员：只看自己上架/编辑的商品。
   * ⚠ 必须声明在 `@Get(':id')` **之前**，否则会被 `:id` 当作数字 id 解析。
   */
  @Get('mine')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '获取商家自有商品列表',
    description:
      '需登录，作用域由服务端按身份收口：店主返回本店全部商品，店员只返回自己上架/编辑的商品',
  })
  findMy(@Query() query: QueryProductDto, @CurrentUser('id') userId: number) {
    return this.productsService.findMy(query, userId);
  }

  /** 公开接口：游客可看商品详情（毛利率同样按身份收口） */
  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: '获取商品详情',
    description:
      '根据 ID 获取单个商品的详细信息（**无需登录**）；毛利率仅管理员与该商品所属商家可见',
  })
  findOne(
    @Param('id') id: string,
    @CurrentUser('id') userId: number | null,
  ) {
    return this.productsService.findOne(+id, userId);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '上架/下架商品',
    description:
      '切换商品状态，status 取 on=上架 / off=下架（商家隔离：仅可操作自家商品）',
  })
  changeStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @CurrentUser('id') userId: number,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    return this.productsService.changeStatus(+id, status, userId);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '更新商品信息',
    description: '根据 ID 更新商品信息（商家隔离：仅可更新自家商品）',
  })
  update(
    @Param('id') id: string,
    @Body() updateProductDto: UpdateProductDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.productsService.update(+id, updateProductDto, userId);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '删除商品',
    description: '根据 ID 删除商品（商家隔离：仅可删除自家商品）',
  })
  remove(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.productsService.remove(+id, userId);
  }
}
