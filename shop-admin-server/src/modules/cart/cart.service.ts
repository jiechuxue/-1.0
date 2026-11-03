import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cart } from './entities/cart.entity';
import { CreateCartDto } from './dto/create-cart.dto';
import { UpdateCartDto } from './dto/update-cart.dto';
import { QueryCartDto } from './dto/query-cart.dto';
import { ResponseWrapper } from '../../common/responses';

@Injectable()
export class CartService {
  constructor(
    @InjectRepository(Cart)
    private readonly cartRepository: Repository<Cart>,
  ) {}

  async create(createCartDto: CreateCartDto) {
    // 同一用户同一商品**且同一品种**只允许有一条记录，已存在则累加数量。
    // 加了 specName：同一商品的两种不同品种是两条独立记录，避免了品种不同却把数量叠加到一起
    const existing = await this.cartRepository.findOne({
      where: {
        userId: createCartDto.userId,
        productId: createCartDto.productId,
        specName: createCartDto.specName ?? '',
      },
    });

    if (existing) {
      existing.quantity += createCartDto.quantity ?? 1;
      const updated = await this.cartRepository.save(existing);
      return ResponseWrapper.success(updated, '购物车商品数量已更新');
    }

    const cart = this.cartRepository.create({
      ...createCartDto,
      specName: createCartDto.specName ?? '',
      quantity: createCartDto.quantity ?? 1,
      checked: true,
    });
    const saved = await this.cartRepository.save(cart);
    return ResponseWrapper.success(saved, '商品已加入购物车');
  }

  async findAll(query: QueryCartDto) {
    const { userId, merchantId, productId } = query;

    const qb = this.cartRepository.createQueryBuilder('cart');

    if (userId) {
      qb.andWhere('cart.userId = :userId', { userId });
    }

    if (merchantId) {
      qb.andWhere('cart.merchantId = :merchantId', { merchantId });
    }

    if (productId) {
      qb.andWhere('cart.productId = :productId', { productId });
    }

    qb.orderBy('cart.createdAt', 'DESC');

    const list = await qb.getMany();
    const total = list.length;
    const checkedCount = list.filter((i) => i.checked).length;
    const totalPrice = list
      .filter((i) => i.checked)
      .reduce((sum, i) => sum + i.price * i.quantity, 0);

    return ResponseWrapper.success(
      { list, total, checkedCount, totalPrice },
      '获取购物车列表成功',
    );
  }

  async findOne(id: number, userId: number) {
    const cart = await this.cartRepository.findOne({ where: { id } });
    if (!cart) {
      throw new NotFoundException('购物车商品不存在');
    }
    this.assertOwner(cart, userId);
    return ResponseWrapper.success(cart, '获取购物车商品详情成功');
  }

  async update(id: number, updateCartDto: UpdateCartDto, userId: number) {
    const cart = await this.cartRepository.findOne({ where: { id } });
    if (!cart) {
      throw new NotFoundException('购物车商品不存在');
    }
    this.assertOwner(cart, userId);

    Object.assign(cart, updateCartDto);
    const updated = await this.cartRepository.save(cart);
    return ResponseWrapper.success(updated, '购物车商品更新成功');
  }

  async updateQuantity(id: number, quantity: number, userId: number) {
    const cart = await this.cartRepository.findOne({ where: { id } });
    if (!cart) {
      throw new NotFoundException('购物车商品不存在');
    }
    this.assertOwner(cart, userId);

    if (quantity < 1) {
      throw new BadRequestException('商品数量不能小于1');
    }

    if (cart.stock > 0 && quantity > cart.stock) {
      throw new BadRequestException('商品数量不能超过库存');
    }

    cart.quantity = quantity;
    const updated = await this.cartRepository.save(cart);
    return ResponseWrapper.success(updated, '商品数量更新成功');
  }

  async updateChecked(id: number, checked: boolean, userId: number) {
    const cart = await this.cartRepository.findOne({ where: { id } });
    if (!cart) {
      throw new NotFoundException('购物车商品不存在');
    }
    this.assertOwner(cart, userId);

    cart.checked = checked;
    const updated = await this.cartRepository.save(cart);
    return ResponseWrapper.success(updated, '勾选状态更新成功');
  }

  async updateAllChecked(userId: number, checked: boolean) {
    await this.cartRepository.update({ userId }, { checked });
    return ResponseWrapper.success(
      { userId, checked },
      '全选状态更新成功',
    );
  }

  async remove(id: number, userId: number) {
    const cart = await this.cartRepository.findOne({ where: { id } });
    if (!cart) {
      throw new NotFoundException('购物车商品不存在');
    }
    this.assertOwner(cart, userId);
    await this.cartRepository.remove(cart);
    return ResponseWrapper.success({ id }, '购物车商品已删除');
  }

  async removeChecked(userId: number) {
    const items = await this.cartRepository.find({
      where: { userId, checked: true },
    });
    if (items.length === 0) {
      return ResponseWrapper.success(
        { count: 0 },
        '没有选中的商品',
      );
    }
    await this.cartRepository.remove(items);
    return ResponseWrapper.success(
      { count: items.length },
      `已删除 ${items.length} 件选中商品`,
    );
  }

  /**
   * 归属校验：购物车条目必须属于当前登录账号。
   * 以前单条操作（改数量 / 改勾选 / 删除）只按 id 查记录，不校验归属 ——
   * 任意登录用户猜到 id 就能改别人的购物车。与 userId 收口一起补上。
   */
  private assertOwner(cart: Cart, userId: number) {
    if (Number(cart.userId) !== Number(userId)) {
      throw new NotFoundException('购物车商品不存在');
    }
  }

  async clearCart(userId: number) {
    const items = await this.cartRepository.find({ where: { userId } });
    if (items.length === 0) {
      return ResponseWrapper.success({ count: 0 }, '购物车已经是空的');
    }
    await this.cartRepository.remove(items);
    return ResponseWrapper.success(
      { count: items.length },
      `已清空购物车 ${items.length} 件商品`,
    );
  }
}
