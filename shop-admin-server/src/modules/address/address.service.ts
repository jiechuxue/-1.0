import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { Address } from './entities/address.entity';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';
import { QueryAddressDto } from './dto/query-address.dto';
import { ResponseWrapper } from '../../common/responses';

@Injectable()
export class AddressService {
  constructor(
    @InjectRepository(Address)
    private readonly addressRepository: Repository<Address>,
  ) {}

  /**
   * 「设为默认」的作用域。
   *
   * 买家：同一 userId 下只留一条默认（**沿用旧口径、不看 type** —— 用户端的地址
   *   没有发货 / 退货的概念，按 type 分会让「默认」变成每个 type 各一条，
   *   页面上的默认徽标就会冒出两条）。
   * 商家：同一 merchantId + 同一用途下只留一条默认（发货一条、退货一条）。
   */
  private async clearDefaultExcept(
    scope: { userId?: number | null; merchantId?: number | null; type?: string },
  ) {
    if (scope.merchantId) {
      await this.addressRepository.update(
        { merchantId: scope.merchantId, type: scope.type || 'shipping' },
        { isDefault: false },
      );
      return;
    }
    if (scope.userId) {
      await this.addressRepository.update(
        { userId: scope.userId },
        { isDefault: false },
      );
    }
  }

  /**
   * 取一条属于自己的地址，顺带做归属校验。
   *
   * ⚠ ownership 校验放在这里而不是控制器：PATCH/DELETE 的通用路由没有它，
   *   补上商家这一档后，别人家的地址别想改（商家只能碰 merchantId 等于自己的那批）。
   */
  private async findOwned(id: number, owner?: { merchantId?: number }) {
    const address = await this.addressRepository.findOne({ where: { id } });
    if (!address) {
      throw new NotFoundException('地址不存在');
    }
    if (owner?.merchantId && address.merchantId !== owner.merchantId) {
      throw new ForbiddenException('无权操作该地址');
    }
    return address;
  }

  async create(createAddressDto: CreateAddressDto) {
    if (createAddressDto.isDefault) {
      await this.clearDefaultExcept(createAddressDto);
    }
    const address = this.addressRepository.create({
      ...createAddressDto,
      // 未指定用途时落到实体默认值 shipping
      type: createAddressDto.type || 'shipping',
    });
    const saved = await this.addressRepository.save(address);
    return ResponseWrapper.success(saved, '地址创建成功');
  }

  async findAll(query: QueryAddressDto) {
    const { page = 1, pageSize = 10, userId, merchantId, keyword, type } = query;

    const qb = this.addressRepository.createQueryBuilder('address');

    if (userId) {
      qb.andWhere('address.userId = :userId', { userId });
    }

    // 商家地址簿：按店隔离。没有店铺概念的买家链路传的是 userId，两者互斥
    if (merchantId) {
      qb.andWhere('address.merchantId = :merchantId', { merchantId });
    }

    if (type) {
      qb.andWhere('address.type = :type', { type });
    }

    if (keyword) {
      qb.andWhere(
        '(address.name LIKE :kw OR address.phone LIKE :kw OR address.detail LIKE :kw)',
        { kw: `%${keyword}%` },
      );
    }

    qb.orderBy('address.isDefault', 'DESC')
      .addOrderBy('address.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [list, total] = await qb.getManyAndCount();

    return ResponseWrapper.success(
      {
        list,
        total,
        page: Number(page),
        pageSize: Number(pageSize),
      },
      '获取地址列表成功',
    );
  }

  async findOne(id: number) {
    const address = await this.addressRepository.findOne({ where: { id } });
    if (!address) {
      throw new NotFoundException('地址不存在');
    }
    return ResponseWrapper.success(address, '获取地址详情成功');
  }

  async update(
    id: number,
    updateAddressDto: UpdateAddressDto,
    owner?: { merchantId?: number },
  ) {
    const address = await this.findOwned(id, owner);
    if (updateAddressDto.isDefault) {
      await this.clearDefaultExcept({
        userId: address.userId,
        merchantId: address.merchantId,
        type: updateAddressDto.type || address.type,
      });
    }
    await this.addressRepository.update(id, updateAddressDto);
    const updated = await this.addressRepository.findOne({ where: { id } });
    return ResponseWrapper.success(updated, '地址更新成功');
  }

  async remove(id: number, owner?: { merchantId?: number }) {
    const address = await this.findOwned(id, owner);
    await this.addressRepository.remove(address);
    if (address.isDefault) {
      // 删掉的是默认项就把「默认」交给同组的下一条（默认项空着会让发货/收货取不到地址）。
      // 分组口径与 clearDefaultExcept 保持一致：商家按 merchantId + type，买家按 userId。
      const where: FindOptionsWhere<Address> = address.merchantId
        ? { merchantId: address.merchantId, type: address.type }
        : { userId: address.userId ?? undefined };
      const nextAddress = await this.addressRepository.findOne({
        where,
        order: { createdAt: 'DESC' },
      });
      if (nextAddress) {
        await this.addressRepository.update(nextAddress.id, { isDefault: true });
      }
    }
    return ResponseWrapper.success(null, '地址删除成功');
  }
}
