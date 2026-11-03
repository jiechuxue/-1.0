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
import { CartService } from './cart.service';
import { CreateCartDto } from './dto/create-cart.dto';
import { UpdateCartDto } from './dto/update-cart.dto';
import { QueryCartDto } from './dto/query-cart.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

/**
 * 购物车（买家端，整类需登录）。
 *
 * ⚠ `userId` **一律取登录态**，不接受 body / query / 路径传值。
 * 以前这里信任客户端传的 userId（尤其 `DELETE /cart/checked/:userId` 与
 * `DELETE /cart/clear/:userId` 把 userId 放在 URL 路径里），结果任意登录用户
 * 只要把路径里的 userId 换成别人的，就能清空别人的购物车 —— 与 coupons 模块
 * 曾经踩过的坑一模一样。现在统一按 @CurrentUser('id') 收口。
 * DTO 里的 userId 降级为可选（传了也不生效），旧客户端不会被 400。
 */
@ApiTags('Cart')
@UseGuards(JwtAuthGuard)
@Controller('cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Post()
  @ApiOperation({ summary: '加入购物车', description: '将商品添加到购物车，如已存在则累加数量' })
  create(
    @Body() createCartDto: CreateCartDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.cartService.create({ ...createCartDto, userId });
  }

  @Get()
  @ApiOperation({ summary: '获取购物车列表', description: '按当前登录账号获取购物车商品列表' })
  findAll(@Query() query: QueryCartDto, @CurrentUser('id') userId: number) {
    return this.cartService.findAll({ ...query, userId });
  }

  @Get(':id')
  @ApiOperation({ summary: '获取购物车商品详情' })
  findOne(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.cartService.findOne(+id, userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: '更新购物车商品信息' })
  update(
    @Param('id') id: string,
    @Body() updateCartDto: UpdateCartDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.cartService.update(+id, updateCartDto, userId);
  }

  @Patch(':id/quantity')
  @ApiOperation({ summary: '更新商品数量', description: '单独更新购物车中某商品的数量' })
  updateQuantity(
    @Param('id') id: string,
    @Body('quantity') quantity: number,
    @CurrentUser('id') userId: number,
  ) {
    return this.cartService.updateQuantity(+id, quantity, userId);
  }

  @Patch('all/checked')
  @ApiOperation({ summary: '全选/取消全选', description: '按当前登录账号全选或取消全选购物车商品' })
  updateAllChecked(
    @Body('checked') checked: boolean,
    @CurrentUser('id') userId: number,
  ) {
    return this.cartService.updateAllChecked(userId, checked);
  }

  @Patch(':id/checked')
  @ApiOperation({ summary: '更新勾选状态', description: '单独更新某商品的勾选状态' })
  updateChecked(
    @Param('id') id: string,
    @Body('checked') checked: boolean,
    @CurrentUser('id') userId: number,
  ) {
    return this.cartService.updateChecked(+id, checked, userId);
  }

  /**
   * ⚠ `checked` / `clear` 必须声明在 `@Delete(':id')` **之前**：
   * Nest 按声明顺序匹配路由，`/cart/checked` 只有一个路径段，
   * 放后面的话会先命中 `:id`（id = 'checked' → +id 变成 NaN）。
   *
   * 这两个接口原先是 `DELETE /cart/checked/:userId` 与 `DELETE /cart/clear/:userId`，
   * userId 放在 URL 路径里且后端不校验归属 —— 任意登录用户换个 userId
   * 就能清空别人的购物车。现在 userId 一律取登录态，路径里不再带它。
   */
  @Delete('checked')
  @ApiOperation({ summary: '删除选中的商品', description: '删除当前登录账号购物车中所有已勾选的商品' })
  removeChecked(@CurrentUser('id') userId: number) {
    return this.cartService.removeChecked(userId);
  }

  @Delete('clear')
  @ApiOperation({ summary: '清空购物车', description: '清空当前登录账号的整个购物车' })
  clearCart(@CurrentUser('id') userId: number) {
    return this.cartService.clearCart(userId);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除购物车商品' })
  remove(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.cartService.remove(+id, userId);
  }
}
