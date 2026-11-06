import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, MoreThan, ObjectLiteral, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import { User } from './entities/user.entity';
import { Product } from '../products/entities/product.entity';
import { Order } from '../orders/entities/order.entity';
import { AfterSale } from '../after-sales/entities/after-sale.entity';
import { MerchantApplication } from '../merchant-applications/entities/merchant-application.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { QueryUserDto } from './dto/query-user.dto';
import { BanUserDto } from './dto/ban-user.dto';
import { UpdateStaffPermissionsDto } from './dto/update-staff-permissions.dto';
import { UpdateStaffProfileDto } from './dto/update-staff-profile.dto';
import { SetStaffActiveDto } from './dto/set-staff-active.dto';
import { ResponseWrapper } from '../../common/responses';
import { randomMerchantCode } from '../../common/utils/merchant-code.util';
import {
  ALL_STAFF_PERMISSIONS,
  isShopOwner,
  normalizeStaffPermissions,
} from '../../common/utils/staff-permissions.util';

/** 重置验证码有效期（分钟）：够管理员通知到用户，又不至于长期挂着一个可改密码的凭据 */
const RESET_CODE_TTL_MINUTES = 30;

/**
 * 「成交额」的统计口径：**已付过款**的订单状态。
 * 刻意不含「待付款」（钱还没到账）与「已取消 / 已退款」（钱不是收入），
 * 否则商家详情里的成交额会比实收虚高一截。
 */
const PAID_ORDER_STATUSES = ['待发货', '待收货', '已完成'];

/**
 * 管理员「重置密码」写死的初始密码。
 * 刻意做成常量、而不是让管理员自己填：后台这一步是兜底（用户进不去、或需要立刻收回账号），
 * 所有人统一一个初始值更好口头传达，也免得管理员随手设一个自己都记不住的密码。
 */
export const DEFAULT_RESET_PASSWORD = '123456';

/**
 * 用户列表的一行。除实体字段外，**员工账号**还会额外挂上「所属店主」的商家码与店铺名：
 * 商家码属于「店」而不是「账号」（员工自己没有码），列表的「商家码」列要能直接看到，
 * 否则管理员看到一个「—」还得先翻到店主账号去拿码。见 findAll。
 */
type UserListRow = Partial<User> & {
  ownerMerchantCode?: string;
  ownerShopName?: string;
  /** 仅 role=merchant 有值：true = 店主，false = 店员（挂在别人店下） */
  isOwner?: boolean;
};

/** 经纬度兜底：列是 double，但老数据可能是 null / 空串 / NaN，统一归一成 number | null */
const toCoord = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * 店铺位置（后台商家详情里的那一格 + 地图标点）。
 *
 * ⚠ 地址有**两个来源列**，口径必须写死，不然拼出来要么重复要么漏：
 *   - `storeAddress` 店铺专用列（买家端店铺页 = province + city + 它）
 *   - `address`     用户详细地址；商家端「店铺设置」页目前写的就是这一列
 * 所以先取 storeAddress，为空再退到 address，两个都空才算「未填位置」。
 *
 * 省市区只拼**地址串里缺的那几段**：商家手填的地址可能自带完整省市区，
 * 无脑拼会出现「广东省深圳市广东省深圳市…」。判断用 includes 而不是 startsWith，
 * 因为「中国广东省深圳市…」这种把省放在中间的写法也得能认出来。
 */
const buildShopLocation = (u: User) => {
  const detail = (u.storeAddress || u.address || '').trim();
  const prefix = [u.province, u.city, u.district]
    .map((s) => (s || '').trim())
    .filter((s) => s && !detail.includes(s))
    .join('');

  let latitude = toCoord(u.latitude);
  let longitude = toCoord(u.longitude);

  // 经纬度**填反**的脏数据纠正：纬度物理上不可能超过 ±90°，经度可以到 ±180°。
  // 库里就有这种店（存成 lat=113.95 / lng=22.535，其实是深圳的 lng 113.95 / lat 22.535）。
  // 判据只看「哪一列越界」，不猜用户意图：纬度越界、经度合法 → 两列对调。
  // 对调后 coordsSwapped = true，前端要在界面上标出来，别让人以为是精确到米的定位。
  let coordsSwapped = false;
  if (latitude !== null && longitude !== null) {
    const latOk = Math.abs(latitude) <= 90;
    const lngOk = Math.abs(longitude) <= 180;
    if (!latOk && lngOk) {
      [latitude, longitude] = [longitude, latitude];
      coordsSwapped = true;
    }
  }

  // (0, 0) 是「坐标没填」的历史占位（几内亚湾外海），不是真位置，按未填处理
  const hasCoords =
    latitude !== null && longitude !== null && !(latitude === 0 && longitude === 0);

  return {
    /** 拼好的完整地址；空就是空串，由前端显示「未填写」 */
    text: prefix + detail,
    /** 地址取自哪一列 —— 前端标出来源，管理员才分得清是店铺地址还是个人地址 */
    source: (u.storeAddress ? 'storeAddress' : u.address ? 'address' : null) as
      | 'storeAddress'
      | 'address'
      | null,
    latitude,
    longitude,
    /** 两个坐标都在才算真定位；只有地址文本时前端会走高德正向地理编码再标点 */
    hasCoords,
    /** 原库里的两列是反的，已按合法值对调 */
    coordsSwapped,
  };
};

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    // 下面三个仓储只服务于 getMerchantSummary（商家详情的只读聚合统计），
    // 一律只做 COUNT / SUM，不在这里写业务数据
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(AfterSale)
    private readonly afterSaleRepository: Repository<AfterSale>,
    @InjectRepository(MerchantApplication)
    private readonly applicationRepository: Repository<MerchantApplication>,
    // 封禁要「同时」改 users 与 products 两张表，用事务保证不会只成功一半
    private readonly dataSource: DataSource,
  ) {}

  /**
   * 摘掉只该留在服务端的字段。
   *
   * ⚠ 本项目**没有启用 `ClassSerializerInterceptor`**，所以实体上的
   *   `@Exclude()` 只是个声明、并不生效 —— 不手动剔除的话，
   *   任何 `/users*` 响应都会把 `password`（bcrypt 哈希）和重置验证码一起发出去。
   *   统一在这里过一道，比逐个接口记得删更不容易漏。
   */
  private stripSecret(user: User): Partial<User> {
    if (!user) return user;
    // 微信三件套（openid / unionid / sessionKey）同为凭据类字段：
    // 后端任何 /users* 响应都不该带出去，后台详情弹窗也不需要展示原文。
    const {
      password,
      resetCode,
      resetCodeExpiresAt,
      openid,
      unionid,
      sessionKey,
      ...rest
    } = user;
    return rest;
  }

  /**
   * 老账号的注册方式兜底：`registerMethod` 列在功能上线前建的账号上都是空，
   * 用现有字段推测一个最可能的来源（**只用于展示，不改库**）。
   *
   * 优先级自上而下：
   *   ① 已存真实值 → 直接返回；
   *   ② 有 openid → 微信登录（只有微信登录会写 openid）；
   *   ③ 管理员 / 商家按身份给固定档（商家再用 merchantId 分员工/店主）；
   *   ④ 有手机号、或用户名本身是 11 位手机号 → 手机号注册/登录自动建号；
   *   ⑤ 其余按账号密码注册处理。
   *
   * ⚠ 是近似值：一个「账号密码注册、后来又补了手机号」的账号会被归为手机号，
   *   但在展示层可接受 —— 总比一律「历史账号」有用。
   */
  private inferRegisterMethod(u: User): string | null {
    if (u.registerMethod) return u.registerMethod;
    if (u.openid) return 'wechat';
    if (u.role === 'admin') return 'admin_create';
    if (u.role === 'merchant') return u.merchantId ? 'merchant_staff' : 'merchant_code';
    if (u.phone || /^1[3-9]\d{9}$/.test(u.username || '')) return 'phone';
    return 'password';
  }

  /**
   * 按某列对一张表做 GROUP BY 计数，返回「列值 → 行数」的映射。
   * 仅用于只读统计（店员业务量）。传入空数组直接返回空映射。
   */
  private async countGrouped<T extends ObjectLiteral>(
    repo: Repository<T>,
    alias: string,
    column: string,
    values: number[],
  ): Promise<Map<number, number>> {
    const map = new Map<number, number>();
    if (!values.length) return map;
    const rows = await repo
      .createQueryBuilder(alias)
      .select(`${alias}.${column}`, 'who')
      .addSelect('COUNT(*)', 'cnt')
      .where(`${alias}.${column} IN (:...values)`, { values })
      .groupBy(`${alias}.${column}`)
      .getRawMany<{ who: string | number; cnt: string }>();
    rows.forEach((row) => map.set(Number(row.who), Number(row.cnt) || 0));
    return map;
  }

  /** 读某用户的角色；查不到返回 null。用于 service 内的管理员判定 */
  private async findUserRole(userId: number): Promise<string | null> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'role'],
    });
    return user?.role ?? null;
  }

  async create(
    createUserDto: CreateUserDto,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    // 检查用户名或邮箱是否已存在
    const existing = await this.userRepository.findOne({
      where: [
        { username: createUserDto.username },
        { email: createUserDto.email },
      ],
    });
    if (existing) {
      throw new BadRequestException('用户名或邮箱已存在');
    }
    // 加密密码
    const hashedPassword = await bcrypt.hash(createUserDto.password, 10);
    const user = this.userRepository.create({
      ...createUserDto,
      password: hashedPassword,
      registerMethod: 'admin_create',
    });
    const saved = await this.userRepository.save(user);
    return ResponseWrapper.success(this.stripSecret(saved), '用户创建成功');
  }

  async findAll(
    query: QueryUserDto,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const { page = 1, pageSize = 10, role, keyword, merchantId, status, isOwner } =
      query;

    const qb = this.userRepository.createQueryBuilder('user');

    if (role) {
      qb.andWhere('user.role = :role', { role });
    }

    if (merchantId) {
      qb.andWhere('user.merchantId = :merchantId', { merchantId });
    }

    // 商家再拆「店主 / 店员」：店主=码挂自己身上（merchantId 为空）、店员=挂靠在店主下
    // （merchantId 非空）。只对商家列表有意义，列表/详情页是两个独立菜单，各带各的过滤
    if (typeof isOwner === 'boolean') {
      if (isOwner) {
        qb.andWhere('user.merchantId IS NULL');
      } else {
        qb.andWhere('user.merchantId IS NOT NULL');
      }
    }

    // 状态筛选：active=正常、banned=已封禁（封禁就是 isActive=false）。
    // 不传则不筛 —— 空串也要放过，否则前端「全部状态」那一档会被当成无效值。
    if (status === 'active') {
      qb.andWhere('user.isActive = :isActive', { isActive: true });
    } else if (status === 'banned') {
      qb.andWhere('user.isActive = :isActive', { isActive: false });
    }

    if (keyword) {
      qb.andWhere('(user.username LIKE :kw OR user.nickname LIKE :kw)', {
        kw: `%${keyword}%`,
      });
    }

    qb.orderBy('user.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [list, total] = await qb.getManyAndCount();

    const safeList: UserListRow[] = list.map((u) => {
      const row = this.stripSecret(u);
      // 老账号没有 registerMethod 值：用现有字段推断一个（只影响展示，不改库）
      row.registerMethod = this.inferRegisterMethod(u);
      return row;
    });

    // 「角色」只有 admin / merchant / user 三档，光看它分不出谁是一店之主、
    // 谁是用商家码加进来的员工 —— 商家这一档再派生出 isOwner（店主 / 店员），
    // 列表与详情才不用各自拿 merchantId 猜一遍
    for (const row of safeList) {
      if (row.role === 'merchant') {
        row.isOwner = isShopOwner(row);
      }
    }

    // 员工账号自己没有商家码（码属于店、存在店主那条记录上），列表里把所属店主那一张
    // 一并带上 —— 本页涉及的店主用一次 IN 查齐，不让它退化成逐行 N+1。
    const ownerIds = [
      ...new Set(
        list.filter((u) => u.merchantId).map((u) => u.merchantId as number),
      ),
    ];
    if (ownerIds.length) {
      const owners = await this.userRepository.find({
        where: { id: In(ownerIds) },
        select: ['id', 'username', 'nickname', 'merchantCode'],
      });
      const ownerMap = new Map(owners.map((o) => [o.id, o]));
      for (const row of safeList) {
        const owner = row.merchantId ? ownerMap.get(row.merchantId) : undefined;
        if (!owner) continue;
        row.ownerMerchantCode = owner.merchantCode ?? '';
        row.ownerShopName = owner.nickname || owner.username;
      }
    }

    return ResponseWrapper.success(
      {
        list: safeList,
        total,
        page: Number(page),
        pageSize: Number(pageSize),
      },
      '获取用户列表成功',
    );
  }

  async findOne(id: number): Promise<typeof ResponseWrapper.success.arguments> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    const row: UserListRow = this.stripSecret(user);
    // 与列表同口径：老账号没有 registerMethod 时按现有字段推断
    row.registerMethod = this.inferRegisterMethod(user);

    // 与列表同口径补出「店主 / 店员」；店员再带出所属店铺名 ——
    // 详情弹窗「所属商家」那格只有一个编号的话，管理员还得自己翻一遍店主是谁
    if (row.role === 'merchant') {
      row.isOwner = isShopOwner(row);
      if (!row.isOwner && row.merchantId) {
        const owner = await this.userRepository.findOne({
          where: { id: row.merchantId },
          select: ['id', 'username', 'nickname', 'merchantCode'],
        });
        if (owner) {
          row.ownerShopName = owner.nickname || owner.username;
          row.ownerMerchantCode = owner.merchantCode ?? '';
        }
      }
    }

    return ResponseWrapper.success(row, '获取用户详情成功');
  }

  async update(
    id: number,
    updateUserDto: UpdateUserDto,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    // 如果更新了用户名或邮箱，检查是否与其他用户冲突
    if (updateUserDto.username && updateUserDto.username !== user.username) {
      const existing = await this.userRepository.findOne({
        where: { username: updateUserDto.username },
      });
      if (existing) {
        throw new BadRequestException('用户名已存在');
      }
    }
    if (updateUserDto.email && updateUserDto.email !== user.email) {
      const existing = await this.userRepository.findOne({
        where: { email: updateUserDto.email },
      });
      if (existing) {
        throw new BadRequestException('邮箱已存在');
      }
    }
    // 如果更新了密码，需要加密
    if (updateUserDto.password) {
      updateUserDto.password = await bcrypt.hash(updateUserDto.password, 10);
    }
    // 「启用 / 停用」不走这个通用更新口：停用商家必须留理由（见 banMerchant），
    // 而这里如果能直接传 isActive: false，就等于留了一条「封了但说不出为什么」的后门。
    // 状态变更只有「封禁 / 解封」两条路径，理由与操作人一定会被记下。
    delete updateUserDto.isActive;
    Object.assign(user, updateUserDto);
    const updated = await this.userRepository.save(user);
    return ResponseWrapper.success(this.stripSecret(updated), '用户更新成功');
  }

  async remove(id: number): Promise<typeof ResponseWrapper.success.arguments> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    await this.userRepository.remove(user);
    return ResponseWrapper.success({ id }, '用户删除成功');
  }

  /**
   * 生成一次性「重置密码验证码」（仅管理员可用）。
   *
   * 为什么不做「用户自助申请、系统发验证码到邮箱」：本项目没接短信 / 邮件通道，
   * 假装发了只会给用户一个永远收不到的期望。所以走「管理员生成 → 线下告知用户」，
   * 前台页面也照实说明这一点。
   *
   * ⚠ 权限判定必须在这里做：`src/common/guards/roles.guard.ts` 是**空实现**（永远返回 true），
   *   `@Roles()` 目前不产生任何约束，不能拿它当管理员校验。
   * ⚠ 用 `crypto.randomInt` 而不是 `Math.random()` —— 后者可被预测，
   *   而这个码等价于一次改密码的授权。
   */
  async generateResetCode(
    userId: number,
    operatorId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const operatorRole = await this.findUserRole(operatorId);
    if (operatorRole !== 'admin') {
      throw new ForbiddenException('仅管理员可以生成重置验证码');
    }

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    if (user.role !== 'user') {
      throw new BadRequestException(
        user.role === 'admin'
          ? '后台管理员账号不能在前台找回密码，请用另一个管理员账号重置'
          : '商家账号请到商家端找回密码',
      );
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MINUTES * 60 * 1000);

    user.resetCode = code;
    user.resetCodeExpiresAt = expiresAt;
    await this.userRepository.save(user);

    return ResponseWrapper.success(
      {
        userId: user.id,
        username: user.username,
        code,
        expiresAt,
        ttlMinutes: RESET_CODE_TTL_MINUTES,
      },
      '重置验证码已生成',
    );
  }

  /**
   * 封禁商家（仅管理员，且**必须给出理由**）。
   *
   * 为什么单开接口、不复用 `PATCH /users/:id`：
   *   1) 「封禁」是一次带原因的处置，不是字段编辑 —— 理由要强制填；
   *   2) 复用通用更新的话，`isActive` 能被任何调用方随手写成 false 且不留痕迹，
   *      事后翻到「已停用」也不知道为什么（上面 update 里已经把这条路堵掉了）。
   * 理由落库后，商家详情页能直接看到「为什么被封、什么时候、谁操作的」。
   *
   * 封禁的实现就是 `isActive: false` —— 登录处（auth.service）本来就会拦住停用账号，
   * 客服会话取商家列表时也只要 `isActive: true`，所以不必各处再补判断。
   *
   * 同时把该商家**在架的商品全部下架**：只停账号的话，前台商品列表里那批货还挂着、
   * 还能下单，买家会对着一个已经没人管的店铺付钱。下架由后端在同一个事务里完成，
   * 不指望管理员记得手动去商品页点一遍。
   *
   * ⚠ 权限必须在 service 里判：`src/common/guards/roles.guard.ts` 是**空实现**，
   *   `@Roles()` 不产生任何约束（与 generateResetCode 同一个理由）。
   */
  async banMerchant(
    userId: number,
    dto: BanUserDto,
    operatorId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const operatorRole = await this.findUserRole(operatorId);
    if (operatorRole !== 'admin') {
      throw new ForbiddenException('仅管理员可以封禁商家');
    }

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    // 刻意限定到商家：管理员之间互相封禁会直接把后台锁死，普通用户也没有「店铺」可关
    if (user.role !== 'merchant') {
      throw new BadRequestException('只能封禁商家账号');
    }
    if (!user.isActive) {
      throw new BadRequestException('该商家已被封禁，无需重复操作');
    }

    // DTO 已校验非空，这里再 trim 一次兜底：`"   "` 能过 @IsNotEmpty，但它不是个理由
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('请填写封禁理由');
    }

    user.isActive = false;
    user.banReason = reason;
    user.bannedAt = new Date();
    user.bannedBy = operatorId;

    // 停用账号 + 下架商品必须一起成功：只停账号会留下「看得到买不到」的僵尸商品，
    // 只下架商品又等于商家没被封。两条写在同一个事务里。
    const { saved, delistedCount } = await this.dataSource.transaction(
      async (manager) => {
        // 只处理「在架」的行：已经下架的本身就是下架状态，不必刷 updatedAt，
        // 也让它保留原本的下架时间；affected 就是「本次真正下架了几件」
        // 同时打上 delistedByBan 标记：解封时据此把这批原样恢复上架，
        // 而商家自己下架的商品（没有标记）不会被误恢复
        const updateResult = await manager.getRepository(Product).update(
          { merchantId: user.id, status: 'on' },
          { status: 'off', delistedByBan: true },
        );
        const savedUser = await manager.getRepository(User).save(user);
        return {
          saved: savedUser,
          delistedCount: updateResult.affected ?? 0,
        };
      },
    );

    return ResponseWrapper.success(
      { ...this.stripSecret(saved), delistedCount },
      delistedCount > 0
        ? `商家已封禁，同时下架了 ${delistedCount} 件在架商品`
        : '商家已封禁（该商家当前没有在架商品）',
    );
  }

  /**
   * 解封商家（仅管理员）。
   * 理由 / 时间 / 操作人一并清空 —— 留着旧的封禁理由会让详情页出现
   * 「已启用 + 挂着封禁原因」这种自相矛盾的状态。
   *
   * **同时把封禁时牵连下架的商品恢复上架**，封禁/解封这才算一对对称的操作。
   * 只恢复带 `delistedByBan` 标记的那批（见 banMerchant 与 Product 实体）：
   * 商家自己下架的（缺货、暂停售卖）保持原样，不被强行翻上来。
   *
   * 库存为 0 的商品恢复不了（`products.service` 的规则：上架必须有货），
   * 这类计入 `skippedCount` 报给管理员，由商家补货后自行上架 ——
   * 静默跳过会让人以为「解封没生效」。
   */
  async unbanMerchant(
    userId: number,
    operatorId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const operatorRole = await this.findUserRole(operatorId);
    if (operatorRole !== 'admin') {
      throw new ForbiddenException('仅管理员可以解封商家');
    }

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    if (user.role !== 'merchant') {
      throw new BadRequestException('只能解封商家账号');
    }
    if (user.isActive) {
      throw new BadRequestException('该商家未被封禁，无需解封');
    }

    user.isActive = true;
    user.banReason = null;
    user.bannedAt = null;
    user.bannedBy = null;

    // 解封 + 恢复商品必须一起成功：只解封不恢复，商家进来会发现货架空着；
    // 只恢复不解封，商家又登不进来。两条写在同一个事务里。
    const { saved, restoredCount, skippedCount } =
      await this.dataSource.transaction(async (manager) => {
        const productRepo = manager.getRepository(Product);

        // 恢复前先数一遍「挂着封禁标记且仍下架」的总数，用来倒推有货/没货
        const pendingBefore = await productRepo.count({
          where: { merchantId: user.id, status: 'off', delistedByBan: true },
        });
        const restoreResult = await productRepo.update(
          {
            merchantId: user.id,
            status: 'off',
            delistedByBan: true,
            stock: MoreThan(0),
          },
          { status: 'on', delistedByBan: false, shelfAt: new Date() },
        );
        const restored = restoreResult.affected ?? 0;

        // 剩下还挂着标记的（库存为 0，恢复不了）把标记清掉：
        // 留着它，下次解封时又会被当成「本次封禁牵连」而重复尝试
        await productRepo.update(
          { merchantId: user.id, delistedByBan: true },
          { delistedByBan: false },
        );

        const savedUser = await manager.getRepository(User).save(user);
        return {
          saved: savedUser,
          restoredCount: restored,
          skippedCount: Math.max(0, pendingBefore - restored),
        };
      });

    // 仍处于下架的件数 = 商家自己下架的 + 库存为 0 没能恢复的
    const stillOff = await this.productRepository.count({
      where: { merchantId: user.id, status: 'off' },
    });

    // 把「恢复了多少 / 还剩多少没回来」讲清楚，否则管理员只会看到一句「已解封」
    let detail = '';
    if (restoredCount > 0 && skippedCount > 0) {
      detail = `已自动上架 ${restoredCount} 件，另有 ${skippedCount} 件因库存为 0 未恢复`;
    } else if (restoredCount > 0) {
      detail = `已自动恢复上架 ${restoredCount} 件商品`;
    } else if (skippedCount > 0) {
      detail = `${skippedCount} 件商品因库存为 0 未能恢复上架`;
    }

    return ResponseWrapper.success(
      {
        ...this.stripSecret(saved),
        restoredCount,
        skippedCount,
        offShelfCount: stillOff,
      },
      detail ? `商家已解封，${detail}` : '商家已解封',
    );
  }

  /**
   * 管理员直接把账号密码重置为固定初始密码（`DEFAULT_RESET_PASSWORD`）。
   *
   * 与 `generateResetCode` 的分工：那条通道是「生成一次性验证码、由用户自己在前台
   * 找回密码页改」，前提是还能联系上用户；这里是管理员代为兜底重置，
   * 用于用户彻底进不去、或需要立刻收回账号的场合。
   *
   * 重置的同时作废尚未使用的重置验证码 —— 否则手里那张旧码在有效期内还能再改一次密码，
   * 等于绕过了这次重置。权限同样在 service 里判（`roles.guard.ts` 是空实现）。
   */
  async resetPassword(
    userId: number,
    operatorId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const operatorRole = await this.findUserRole(operatorId);
    if (operatorRole !== 'admin') {
      throw new ForbiddenException('仅管理员可以重置密码');
    }

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    user.password = await bcrypt.hash(DEFAULT_RESET_PASSWORD, 10);
    user.resetCode = null;
    user.resetCodeExpiresAt = null;
    const saved = await this.userRepository.save(user);

    // 不回 password 哈希（stripSecret 已剔），只把「重置成了什么」这个固定值告诉前端，
    // 免得前后端各写一份 123456、改一处漏一处
    return ResponseWrapper.success(
      {
        id: saved.id,
        username: saved.username,
        password: DEFAULT_RESET_PASSWORD,
      },
      `密码已重置为 ${DEFAULT_RESET_PASSWORD}`,
    );
  }

  /**
   * 管理员为商家生成「商家码」（字段见 user.entity 的 merchantCode）。
   *
   * 与全局的「商家注册码」不是一回事：那是所有商家注册共用的门槛码（环境变量
   * MERCHANT_REGISTER_CODE，注册必填）；这里**每家店一个**，注册时**选填**填入，
   * 填了就成为该店的员工账号。
   *
   * 三条硬约束（业务口径「一个店只有一个码、生成后不变」）：
   *   ① 只允许对「店主」生成：员工账号不持有码（它的 merchantId 指向店主），
   *      否则一间店会冒出好几个码、谁也说不清该发哪一个；
   *   ② 已经有码就不再生成 —— 码是这家店的固定标识，换码会把还没注册的员工
   *      手里的旧码一并作废，因此只提供「生成」，不提供「重新生成」；
   *   ③ 码生成后永久有效，没有失效时间。
   *
   * ⚠ 权限在 service 里判：`src/common/guards/roles.guard.ts` 是空实现，`@Roles()` 不生效。
   */
  async generateMerchantCode(
    userId: number,
    operatorId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const operatorRole = await this.findUserRole(operatorId);
    if (operatorRole !== 'admin') {
      throw new ForbiddenException('仅管理员可以生成商家码');
    }

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    if (user.role !== 'merchant') {
      throw new BadRequestException('只能为商家账号生成商家码');
    }
    if (user.merchantId) {
      throw new BadRequestException(
        '该账号是员工账号，商家码属于其所属店主，请在店主账号上生成',
      );
    }
    if (user.merchantCode) {
      throw new BadRequestException('该商家已有商家码，生成后不可更改');
    }

    const code = await this.createUniqueMerchantCode();
    user.merchantCode = code;
    const saved = await this.userRepository.save(user);

    return ResponseWrapper.success(
      { id: saved.id, username: saved.username, merchantCode: code },
      `商家码已生成：${code}`,
    );
  }

  /**
   * 店主查看本店店员列表（商家端「店员管理」页）。
   *
   * 只返回**员工账号**（`merchantId` = 店主 id），不含店主自己，按加入时间倒序。
   * `permissions` 为 `null` = 还没被分配过（等效全部权限）；`[]` = 店主收回了全部权限。
   *
   * ⚠ 权限在 service 里判（roles.guard 是空实现，`@Roles()` 不生效）：
   *   ① 只有**店主**能调 —— 员工不该看到同事的权限配置；
   *   ② 只能看**自己店**的人 —— `merchantId = 操作者 id` 写死在查询条件里，
   *      这个接口不接任何目标店铺 id，换个人也拿不到别人家的店员。
   */
  async getMyStaff(
    operatorId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const owner = await this.userRepository.findOne({
      where: { id: operatorId },
    });
    if (!owner) {
      throw new NotFoundException('用户不存在');
    }
    if (!isShopOwner(owner)) {
      throw new ForbiddenException('仅店主可以管理店员，员工账号没有店员管理权限');
    }

    const staff = await this.userRepository.find({
      where: { merchantId: owner.id, role: 'merchant' },
      order: { createdAt: 'DESC' },
    });

    // 只回「店员管理」这一页要用到的字段：stripSecret 剔掉凭据类字段后，
    // 再挑一次，避免把 bio / birthday 这类与员工管理无关的资料整块带出去
    const list = staff.map((u) => {
      const row = this.stripSecret(u);
      return {
        id: row.id,
        username: row.username,
        nickname: row.nickname,
        phone: row.phone,
        isActive: row.isActive,
        createdAt: row.createdAt,
        lastLoginAt: row.lastLoginAt,
        permissions: normalizeStaffPermissions(row.permissions),
        // 这一页全是本店店员，身份写死即可（用同一套字段，前端不用为这一页特判）
        role: 'merchant',
        isOwner: false,
      };
    });

    // 店员业务量（只读统计）：上架商品数 / 处理订单数 / 售后处理数。
    // 商品按 createdBy 归属，订单与售后按 processedBy（商家侧处理时记录的登录 id）。
    const staffIds = staff.map((u) => u.id);
    const [productCounts, orderCounts, aftersaleCounts] = await Promise.all([
      this.countGrouped(this.productRepository, 'p', 'createdBy', staffIds),
      this.countGrouped(this.orderRepository, 'o', 'processedBy', staffIds),
      this.countGrouped(this.afterSaleRepository, 'a', 'processedBy', staffIds),
    ]);
    const listWithCounts = list.map((u) => ({
      ...u,
      productCount: productCounts.get(u.id ?? 0) ?? 0,
      orderCount: orderCounts.get(u.id ?? 0) ?? 0,
      aftersaleCount: aftersaleCounts.get(u.id ?? 0) ?? 0,
    }));

    return ResponseWrapper.success({
      list: listWithCounts,
      total: listWithCounts.length,
      // 页面上「还没人加入」的空态要提示店主去发码，顺手把本店码带回去
      merchantCode: owner.merchantCode ?? '',
    }, '获取店员列表成功');
  }

  /**
   * 店员经营明细（店员详情弹窗）：最近上架商品 / 最近处理订单 / 最近处理售后。
   *
   * 归属口径与店员的业务量统计保持一致：商品按 createdBy，订单与售后按 processedBy。
   * 只回最近 6 条用于展示，完整数量放在 counts 里，避免把整表搬到弹窗。
   */
  async getStaffWork(
    operatorId: number,
    staffId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    // 同一条明细既给商家端「店员管理」用，也给管理端商家详情的「员工与权限」用：
    // 管理员可以看任意店员，店主仍只能看本店的人。
    const operatorRole = await this.findUserRole(operatorId);
    let staff: User;
    if (operatorRole === 'admin') {
      const target = await this.userRepository.findOne({
        where: { id: staffId },
      });
      if (!target || target.role !== 'merchant' || !target.merchantId) {
        throw new NotFoundException('店员账号不存在');
      }
      staff = target;
    } else {
      ({ staff } = await this.assertOwnerAndStaff(operatorId, staffId));
    }

    const [products, orders, aftersales, productCount, orderCount, aftersaleCount] =
      await Promise.all([
        this.productRepository.find({
          where: { createdBy: staffId },
          order: { createdAt: 'DESC' },
          take: 6,
        }),
        this.orderRepository.find({
          where: { processedBy: staffId },
          order: { updatedAt: 'DESC' },
          take: 6,
        }),
        this.afterSaleRepository.find({
          where: { processedBy: staffId },
          order: { updatedAt: 'DESC' },
          take: 6,
        }),
        this.productRepository.count({ where: { createdBy: staffId } }),
        this.orderRepository.count({ where: { processedBy: staffId } }),
        this.afterSaleRepository.count({ where: { processedBy: staffId } }),
      ]);

    return ResponseWrapper.success(
      {
        staffId: staff.id,
        counts: { productCount, orderCount, aftersaleCount },
        products: products.map((p) => ({
          id: p.id,
          name: p.name,
          image: p.image,
          price: p.price,
          stock: p.stock,
          status: p.status,
          createdAt: p.createdAt,
        })),
        orders: orders.map((o) => ({
          id: o.id,
          orderNo: o.orderNo,
          productName: o.productName,
          totalAmount: o.totalAmount,
          status: o.status,
          createdAt: o.createdAt,
          updatedAt: o.updatedAt,
        })),
        aftersales: aftersales.map((a) => ({
          id: a.id,
          afterSaleNo: a.afterSaleNo,
          orderNo: a.orderNo,
          productName: a.productName,
          type: a.type,
          status: a.status,
          reason: a.reason,
          reply: a.reply,
          createdAt: a.createdAt,
          processedAt: a.processedAt,
        })),
      },
      '获取店员经营明细成功',
    );
  }

  /**
   * 店主给某个店员分配功能权限。
   *
   * 权限 key 的合法性由 DTO 的 `@IsIn(..., { each: true })` 逐个校验过了，
   * 这里只再收一次重、然后整数组覆盖写回 —— 权限是「店主勾选什么就是什么」，
   * 不做增量合并（合并会出现「取消勾选却留下了」这种对不上的情况）。
   *
   * 传 `[]` 即收回全部权限（该店员登录后只剩工作台）；
   * 传全部 key 与「未分配」等效。
   */
  async updateStaffPermissions(
    operatorId: number,
    staffId: number,
    dto: UpdateStaffPermissionsDto,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const owner = await this.userRepository.findOne({
      where: { id: operatorId },
    });
    if (!owner) {
      throw new NotFoundException('用户不存在');
    }
    if (!isShopOwner(owner)) {
      throw new ForbiddenException('仅店主可以管理店员，员工账号没有店员管理权限');
    }

    const staff = await this.userRepository.findOne({ where: { id: staffId } });
    if (!staff) {
      throw new NotFoundException('店员账号不存在');
    }
    // 只认自己店的人：id 是路径参数，不校验的话店主能改到别人家的员工
    if (staff.merchantId !== owner.id) {
      throw new ForbiddenException('该账号不是本店店员，无法设置权限');
    }

    const permissions = [...new Set(dto.permissions)];
    staff.permissions = permissions;
    await this.userRepository.save(staff);

    const name = staff.nickname || staff.username;
    const count = permissions.length;
    const message =
      count === 0
        ? `已收回「${name}」的全部功能权限，仅保留工作台`
        : count === ALL_STAFF_PERMISSIONS.length
          ? `已为「${name}」开放全部功能`
          : `已保存「${name}」的权限（${count} 项）`;

    return ResponseWrapper.success(
      {
        id: staff.id,
        username: staff.username,
        permissions,
      },
      message,
    );
  }

  /**
   * 校验「店主操作本店店员」的统一前置：店主身份 + 目标是本店店员。
   * 照抄 updateStaffPermissions 的校验口径，返回查到的店主与店员。
   */
  private async assertOwnerAndStaff(
    operatorId: number,
    staffId: number,
  ): Promise<{ owner: User; staff: User }> {
    const owner = await this.userRepository.findOne({
      where: { id: operatorId },
    });
    if (!owner) {
      throw new NotFoundException('用户不存在');
    }
    if (!isShopOwner(owner)) {
      throw new ForbiddenException('仅店主可以管理店员，员工账号没有店员管理权限');
    }
    const staff = await this.userRepository.findOne({ where: { id: staffId } });
    if (!staff) {
      throw new NotFoundException('店员账号不存在');
    }
    if (staff.merchantId !== owner.id) {
      throw new ForbiddenException('该账号不是本店店员，无法操作');
    }
    return { owner, staff };
  }

  /**
   * 店主编辑某店员资料（昵称 / 手机号，可只传要改的项）。
   */
  async updateStaffProfile(
    operatorId: number,
    staffId: number,
    dto: UpdateStaffProfileDto,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const { staff } = await this.assertOwnerAndStaff(operatorId, staffId);
    if (dto.nickname !== undefined) staff.nickname = dto.nickname;
    if (dto.phone !== undefined) staff.phone = dto.phone;
    await this.userRepository.save(staff);
    const name = staff.nickname || staff.username;
    return ResponseWrapper.success(
      {
        id: staff.id,
        username: staff.username,
        nickname: staff.nickname,
        phone: staff.phone,
      },
      `已更新「${name}」的资料`,
    );
  }

  /**
   * 店主停用 / 启用某店员。
   * 停用 = isActive=false：该店员无法登录（auth.service 登录时拦截），
   * 名下商品 / 订单 / 售后等历史数据保留；店主可随时再启用。
   */
  async setStaffActive(
    operatorId: number,
    staffId: number,
    isActive: boolean,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const { staff } = await this.assertOwnerAndStaff(operatorId, staffId);
    staff.isActive = isActive;
    await this.userRepository.save(staff);
    const name = staff.nickname || staff.username;
    return ResponseWrapper.success(
      { id: staff.id, isActive: staff.isActive },
      isActive
        ? `已启用店员「${name}」`
        : `已停用店员「${name}」，其名下商品与历史数据保留`,
    );
  }

  /** 生成一个未被占用的商家码（与 auth.service 的商家自助生成共用同一套字符规则） */
  private async createUniqueMerchantCode(): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = randomMerchantCode();
      const exists = await this.userRepository.findOne({
        where: { merchantCode: code },
        select: ['id'],
      });
      if (!exists) return code;
    }
    throw new InternalServerErrorException('商家码生成失败，请稍后重试');
  }

  /**
   * 商家详情聚合（仅管理员）：给后台「用户管理 → 商家列表 → 详情」弹窗一次性喂齐
   * 商家专属信息 —— 店铺公开资料、商家码、经营数据、员工账号、入驻来源。
   *
   * 为什么不放前端自己拼：这几个数字散在 5 张表里（products / orders /
   * after_sales / users / merchant_applications），前端拼要打 6 个以上分页接口、
   * 还得自己求和（成交额甚至拿不到）；放服务端就是几条 COUNT / SUM，一次请求说清。
   *
   * ⚠ 统计口径 = `user.merchantId ?? user.id`（scopeId）：员工账号看的是**所属店主
   *   那家店**的数据，与商品 / 订单 / 售后各处的口径一致 —— 员工不是另一家店，
   *   只是那家店的另一个操作人。
   * ⚠ 权限在 service 里判：`roles.guard.ts` 是空实现，`@Roles()` 不生效。
   */
  async getMerchantSummary(userId: number, operatorId: number) {
    const operatorRole = await this.findUserRole(operatorId);
    if (operatorRole !== 'admin') {
      throw new ForbiddenException('仅管理员可以查看商家详情');
    }

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    if (user.role !== 'merchant') {
      throw new BadRequestException('只能查看商家账号的商家详情');
    }

    const scopeId = user.merchantId ?? user.id;
    const isStaff = Boolean(user.merchantId);

    // 店铺主体：员工账号取所属店主那条记录，店主就是自己
    const shopUser =
      scopeId === user.id
        ? user
        : await this.userRepository.findOne({ where: { id: scopeId } });

    // 商品：总数 / 在售 / 下架（下架包含商家自己下架的与封禁牵连下架的）
    const [productTotal, productOn] = await Promise.all([
      this.productRepository.count({ where: { merchantId: scopeId } }),
      this.productRepository.count({
        where: { merchantId: scopeId, status: 'on' },
      }),
    ]);

    // 订单：按状态分组一次查完 —— 订单总数、各状态件数、成交额都从这一份数据里出
    const orderRows = await this.orderRepository
      .createQueryBuilder('o')
      .select('o.status', 'status')
      .addSelect('COUNT(*)', 'cnt')
      .addSelect('COALESCE(SUM(o.totalAmount), 0)', 'amount')
      .where('o.merchantId = :scopeId', { scopeId })
      .groupBy('o.status')
      .getRawMany<{ status: string; cnt: string; amount: string }>();

    const orderByStatus: Record<string, number> = {};
    let orderTotal = 0;
    let salesAmount = 0;
    for (const row of orderRows) {
      const cnt = Number(row.cnt) || 0;
      orderByStatus[row.status] = cnt;
      orderTotal += cnt;
      if (PAID_ORDER_STATUSES.includes(row.status)) {
        salesAmount += Number(row.amount) || 0;
      }
    }

    // 售后：总数 / 待处理（pending 是唯一还需要商家动手的状态）
    const [afterSaleTotal, afterSalePending] = await Promise.all([
      this.afterSaleRepository.count({ where: { merchantId: scopeId } }),
      this.afterSaleRepository.count({
        where: { merchantId: scopeId, status: 'pending' },
      }),
    ]);

    // 员工：merchantId 指向本店的那些账号（店主本人不算员工）
    const employeeRows = await this.userRepository.find({
      where: { merchantId: scopeId },
      select: [
        'id',
        'username',
        'nickname',
        'phone',
        'isActive',
        'createdAt',
        'lastLoginAt',
      ],
      order: { createdAt: 'ASC' },
    });

    // 每个员工的业务量：口径与商家端「店员管理」完全一致 —— 商品按 createdBy，
    // 订单与售后按 processedBy。一次分组查完，不给每个员工单独发 SQL。
    const staffIds = employeeRows.map((e) => e.id);
    const [staffProductCounts, staffOrderCounts, staffAftersaleCounts] =
      await Promise.all([
        this.countGrouped(this.productRepository, 'p', 'createdBy', staffIds),
        this.countGrouped(this.orderRepository, 'o', 'processedBy', staffIds),
        this.countGrouped(this.afterSaleRepository, 'a', 'processedBy', staffIds),
      ]);

    // 入驻来源：该店最近的一条入驻申请（门店可能是店主注册前提交申请换来的码）。
    //
    // ⚠ 两个锚点都要查，不能只看 `userId`：申请表上的 userId 是**用户端那个人**，
    //   而店主账号是拿到专属码后在**商家端新注册**的另一个账号 —— 两者 id 不同，
    //   只按 userId 查会把「明明是申请开出来的店」显示成「无入驻申请记录」。
    //   注册成功时申请单会回写 codeUsedByUserId = 新店主账号 id，这才是准的那一个。
    const application = await this.applicationRepository.findOne({
      where: [{ userId: scopeId }, { codeUsedByUserId: scopeId }],
      order: { createdAt: 'DESC' },
    });

    // 主营类目：优先取入驻申请里申报的类目；没有申请（走商家端注册码注册的店）
    // 就从它商品的分类里取出现次数最多的那个 —— 都是「这家店主要卖什么」的近似，
    // categoryFrom 会告诉前端这个值是「申报的」还是「按商品推的」，别混为一谈
    let category = application?.category || '';
    let categoryFrom: 'application' | 'products' | null = category
      ? 'application'
      : null;
    if (!category) {
      const catRow = await this.productRepository
        .createQueryBuilder('p')
        .select('p.category', 'category')
        .addSelect('COUNT(*)', 'cnt')
        .where('p.merchantId = :scopeId', { scopeId })
        .andWhere("p.category IS NOT NULL AND p.category <> ''")
        .groupBy('p.category')
        .orderBy('cnt', 'DESC')
        .limit(1)
        .getRawOne<{ category: string }>();
      if (catRow?.category) {
        category = catRow.category;
        categoryFrom = 'products';
      }
    }

    return ResponseWrapper.success(
      {
        scopeId,
        isStaff,
        // 与 isStaff 互补的一份：true = 店主。前端「角色」那格直接读它，
        // 不必再拿 merchantId 反推一遍
        isOwner: !isStaff,
        // 员工账号要说清「这是哪家店的员工」，否则详情里只有个光秃秃的账号
        owner:
          isStaff && shopUser
            ? {
                id: shopUser.id,
                username: shopUser.username,
                name: shopUser.nickname || shopUser.username,
              }
            : null,
        shop: shopUser
          ? {
              id: shopUser.id,
              username: shopUser.username,
              // 与买家端店铺页同口径：昵称优先、空了回退用户名
              name: shopUser.nickname || shopUser.username,
              avatar: shopUser.avatar || '',
              bio: shopUser.bio || '',
              category,
              categoryFrom,
              /* ===== 证照与经营（商家端「店铺信息」页维护的字段，后台详情核验身份用）===== */
              // ⚠ 营业执照 / 信用代码属敏感证照：只在管理端详情展示，买家端公开接口不带。
              businessLicense: shopUser.businessLicense || '',
              creditCode: shopUser.creditCode || '',
              openTime: shopUser.openTime || '',
              closeTime: shopUser.closeTime || '',
              storeType: shopUser.storeType || '',
              isVerified: !!shopUser.isVerified,
              phone: shopUser.phone || '',
              email: shopUser.email || '',
            }
          : null,
        // 店铺位置：文字地址 + 坐标（都可能为空）。取的是**店铺主体**那条记录，
        // 所以员工账号看到的也是所属店的位置 —— 位置属于「店」不属于账号
        location: shopUser ? buildShopLocation(shopUser) : null,
        // 商家码属于店主：员工账号这里返回的是所属店主的码（前端会标注归属）
        merchantCode: shopUser?.merchantCode || '',
        stats: {
          products: {
            total: productTotal,
            on: productOn,
            off: productTotal - productOn,
          },
          orders: { total: orderTotal, salesAmount, byStatus: orderByStatus },
          afterSales: { total: afterSaleTotal, pending: afterSalePending },
        },
        // 员工行也带上角色字段，跟列表 / 详情同一套口径（全是店员）
        employees: {
          total: employeeRows.length,
          list: employeeRows.map((e) => ({
            ...e,
            role: 'merchant',
            isOwner: false,
            productCount: staffProductCounts.get(e.id) ?? 0,
            orderCount: staffOrderCounts.get(e.id) ?? 0,
            aftersaleCount: staffAftersaleCounts.get(e.id) ?? 0,
          })),
        },
        application: application
          ? {
              id: application.id,
              applicationNo: application.applicationNo,
              shopName: application.shopName,
              category: application.category,
              contactName: application.contactName,
              // 统一社会信用代码：新申请的主体凭证，替代原来的实名
              creditCode: application.creditCode,
              shopAddress: application.shopAddress,
              businessLicense: application.businessLicense,
              idCardImage: application.idCardImage,
              faceImage: application.faceImage,
              phone: application.phone,
              status: application.status,
              grantedCode: application.grantedCode,
              codeUsedAt: application.codeUsedAt,
              reviewedAt: application.reviewedAt,
              reviewRemark: application.reviewRemark,
              createdAt: application.createdAt,
            }
          : null,
      },
      '获取商家详情成功',
    );
  }
}
