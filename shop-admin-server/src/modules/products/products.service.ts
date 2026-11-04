import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, SelectQueryBuilder } from 'typeorm';
import { join, relative } from 'path';
import { Product } from './entities/product.entity';
import { Brand } from './entities/brand.entity';
import { User } from '../users/entities/user.entity';
import { Order } from '../orders/entities/order.entity';
import {
  CreateProductDto,
  MAX_PRODUCT_CATEGORIES,
  MAX_DESCRIPTION_IMAGES,
  MAX_PRODUCT_COLORS,
} from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { ResponseWrapper } from '../../common/responses';

// 使用 process.cwd() 确保统一指向项目根的 uploads 目录
const uploadDir = join(process.cwd(), 'uploads');

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(Brand)
    private readonly brandRepository: Repository<Brand>,
  ) {}

  /**
   * 收敛 category（单值列）与 categories（多值列）。
   *
   * 库里这两列历史上各写各的，已经出现过自相矛盾的行
   * （category=家居 而 categories=['宠物户外'] —— 前台 matchCategory 两列都参与匹配，
   * 这种商品会同时出现在两个分类页，等于数据里自带一个说不清的错误）。
   * 这里定一条规则：**categories 是唯一事实来源，category 恒等于它的第一项**；
   * 只传其中一个也能对齐；两个都不传（例如只想改价格这种局部更新）则原样保留。
   */
  private normalizeCategoryFields(
    target: { category?: string | null; categories?: string[] | null },
    source: { category?: unknown; categories?: unknown },
  ): void {
    const hasList = Array.isArray(source.categories);
    const hasSingle =
      typeof source.category === 'string' && source.category.trim() !== '';
    if (!hasList && !hasSingle) return;

    const raw = hasList ? (source.categories as unknown[]) : [source.category];
    const list = [
      ...new Set(
        raw
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    ].slice(0, MAX_PRODUCT_CATEGORIES);

    // 去重后可能一个不剩（例如传了全空白的元素）：两列一起置空，
    // 不留 category='' 这种「空但不是 NULL」的半空值
    target.categories = list.length ? list : null;
    target.category = list[0] ?? null;
  }

  /**
   * 收敛 color（单值列）与 colors（多值 JSON 列）。
   *
   * 与 normalizeCategoryFields 同款规则：**colors 是唯一事实来源，
   * color 恒等于它的第一项**。只传其中一个也能对齐：
   *  · 只传 colors → color 收敛为它的第一项
   *  · 只传 color → 退化为单色数组（兼容老调用）
   *  · 两个都不传（例如只想改价格这种局部更新）→ 原样保留
   */
  private normalizeColorsFields(
    target: { color?: string | null; colors?: string[] | null },
    source: { color?: unknown; colors?: unknown },
  ): void {
    const hasList = Array.isArray(source.colors);
    const hasSingle =
      typeof source.color === 'string' && source.color.trim() !== '';
    if (!hasList && !hasSingle) return;

    const raw = hasList ? (source.colors as unknown[]) : [source.color];
    const list = [
      ...new Set(
        raw
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    ].slice(0, MAX_PRODUCT_COLORS);

    target.colors = list.length ? list : null;
    target.color = list[0] ?? null;
  }

  /**
   * 清洗并规范化商品品种：
   * 丢弃没有有效 name 的条目，price / stock 缺省退 0；
   * 品种可带多张图 images（数组），旧的单张 image 也保留以兼容已存数据。
   * 清洗后为空数组则归 null（与「无品种商品」一致）。
   */
  private normalizeSpecs(
    specs: unknown,
  ): Array<{
    name: string;
    price: number;
    originalPrice?: number;
    stock: number;
    image?: string;
    images?: string[];
  }> | null {
    if (!Array.isArray(specs)) return null;
    const list = specs
      .filter((item): item is Record<string, any> => !!item && typeof item === 'object')
      .map((item) => {
        const images = Array.isArray(item.images)
          ? item.images
              .filter((u: unknown) => typeof u === 'string' && u.trim())
              .map((u: string) => u.trim())
          : [];
        const price = Number.isFinite(Number(item.price)) ? Number(item.price) : 0;
        const originalPrice = Number.isFinite(Number(item.originalPrice))
          ? Number(item.originalPrice)
          : 0;
        return {
          name:
            typeof item.name === 'string' ? item.name.trim() : '',
          price,
          // 规格级划线价：>0 才带，否则去掉（买家端删线只在 originalPrice > price 时画）
          ...(originalPrice > 0 ? { originalPrice } : {}),
          stock: Number.isFinite(Number(item.stock)) ? Number(item.stock) : 0,
          ...(typeof item.image === 'string' && item.image.trim()
            ? { image: item.image.trim() }
            : {}),
          ...(images.length ? { images } : {}),
        };
      })
      .filter((item) => item.name !== '');
    return list.length ? list : null;
  }

  /**
   * 划线价平台规则：原价 ≥ 售价才有意义（否则是虚假促销）。
   * originalPrice <= 0（空 / 0 / 未设）跳过不拦；公用的 `who` 让报错精确到商品还是某个品种。
   */
  private assertStrikethrough(
    originalPrice: number | undefined | null,
    price: number,
    who: string,
  ): void {
    if (
      typeof originalPrice === 'number' &&
      originalPrice > 0 &&
      price > 0 &&
      originalPrice < price
    ) {
      throw new BadRequestException(`${who}的划线价不能低于售价`);
    }
  }

  /** 逐品种校验划线价 ≥ 其售价（normalizeSpecs 已把 originalPrice<=0 的条目去掉，这里只拦真实的违规） */
  private validateSpecsStrikethrough(
    specs: Array<{ name: string; price: number; originalPrice?: number }> | null,
  ): void {
    if (!Array.isArray(specs)) return;
    for (const s of specs) {
      this.assertStrikethrough(s.originalPrice, s.price, `品种「${s.name}」`);
    }
  }

  /** 按 brandId 反查品牌名做快照；品牌不存在（如被停用）则回落 null */
  private async resolveBrandName(
    brandId: number | null | undefined,
  ): Promise<string | null> {
    if (!brandId) return null;
    const brand = await this.brandRepository.findOne({ where: { id: brandId } });
    return brand ? brand.name : null;
  }

  /**
   * 清洗并规范化商品组合套装（套餐）：
   * 丢弃没有有效 name 或 items 的套餐；items 保留「有真实商品 id」或「有名字」的项
   * （套餐里可能混有本体商品 / 真实关联商品，也可能有商家手工添加的可编辑内容项，
   *  手工项没有 productId，不能因为缺 id 就被整条丢掉）；
   * price / stock / quantity 用 Number() 兜底（与 normalizeSpecs 同套思路）。
   * 清洗后为空则归 null（与「无套餐商品」一致）。
   */
  private normalizeBundles(
    bundles: unknown,
  ): Array<{
    name: string;
    price?: number;
    items: Array<{
      productId: number | null;
      productNo: string;
      productName: string;
      merchantId: number;
      price: number;
      stock: number;
      image?: string;
      quantity?: number;
    }>;
  }> | null {
    if (!Array.isArray(bundles)) return null;
    const list = bundles
      .filter((item): item is Record<string, any> => !!item && typeof item === 'object')
      .map((item) => {
        const items = Array.isArray(item.items)
          ? item.items
              .filter((it: unknown): it is Record<string, any> => {
                if (!it || typeof it !== 'object' || Array.isArray(it)) return false;
                const rec = it as Record<string, unknown>;
                const name =
                  typeof rec.productName === 'string' ? rec.productName.trim() : '';
                return Number(rec.productId) > 0 || name !== '';
              })
              .map((it) => {
                const rec = it as Record<string, unknown>;
                const pid = Number(rec.productId);
                return {
                  // 手填内容行没有真实商品：productId 归 null，前台「加购」时按真实 id 过滤
                  productId: Number.isFinite(pid) && pid > 0 ? pid : null,
                productNo:
                  typeof it.productNo === 'string' ? it.productNo.trim() : '',
                productName:
                  typeof it.productName === 'string' ? it.productName.trim() : '',
                merchantId: Number.isFinite(Number(it.merchantId))
                  ? Number(it.merchantId)
                  : 0,
                price: Number.isFinite(Number(it.price)) ? Number(it.price) : 0,
                stock: Number.isFinite(Number(it.stock)) ? Number(it.stock) : 0,
                ...(typeof it.image === 'string' && it.image.trim()
                  ? { image: it.image.trim() }
                  : {}),
                ...(Number.isFinite(Number(it.quantity))
                  ? { quantity: Math.max(1, Number(it.quantity)) }
                  : {}),
                };
              })
          : [];
        return {
          name: typeof item.name === 'string' ? item.name.trim() : '',
          ...(Number.isFinite(Number(item.price))
            ? { price: Number(item.price) }
            : {}),
          items,
        };
      })
      .filter((item) => item.name !== '' && item.items.length > 0);
    return list.length ? list : null;
  }

  /**
   * 清洗并规范化「商品介绍图」数组：
   * 只保留非空字符串、去重、按上限截断；清洗后为空则归 null（与「没配介绍图」一致）。
   *
   * 口径与 normalizeSpecs 里处理品种图一致 —— **不信任客户端传来的数组内容**：
   * 上传中途取消、重复点上传都会留下空串或重复项，存进 JSON 列后
   * 详情页会渲染出一个高度为 0 的破图（浏览器「找不到图片」图标），
   * 而商家在表单里看不出哪一张是坏的。在入口收敛掉最省事。
   */
  private normalizeDescriptionImages(value: unknown): string[] | null {
    if (!Array.isArray(value)) return null;
    const list = [
      ...new Set(
        value
          .filter((url): url is string => typeof url === 'string')
          .map((url) => url.trim())
          .filter(Boolean),
      ),
    ].slice(0, MAX_DESCRIPTION_IMAGES);
    return list.length ? list : null;
  }

  /**
   * 创建商品
   * 商家隔离：merchantId 由服务端强制设为调用者的「有效商家」
   * （店主 = 自己，员工账号 = 所属店主），忽略客户端传入
   */
  async create(
    createProductDto: CreateProductDto,
    currentUserId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const existing = await this.productRepository.findOne({
      where: { productId: createProductDto.productId },
    });
    if (existing) {
      throw new BadRequestException('商品ID已存在');
    }
    // 被封禁的商家不许再新建商品（与 update / changeStatus 同一道校验，
    // 见 assertWritableActor：旧 token 未过期时仍能调到这里）
    // scopeId = 有效商家：员工账号建的商品归到其所属店主名下，而不是自己
    const { scopeId } = await this.assertWritableActor(currentUserId);
    // 库存为 0 的商品不允许一上来就是「上架」（没货可卖，上架了也买不了），
    // 保存时降级为下架
    const requestedStatus = createProductDto.status ?? 'on';
    const soldOut = Number(createProductDto.stock ?? 0) <= 0;
    const status = soldOut ? 'off' : requestedStatus;

    // 强制绑定「有效商家」为商品归属
    const product = this.productRepository.create({
      ...createProductDto,
      status,
      merchantId: scopeId,
      // 记录创建人（店主本人或店员）：店主列表据此展示「上架店员」
      createdBy: currentUserId,
      // 新建的商品与封禁无关，标记强制归零（防止客户端塞字段）
      delistedByBan: false,
      // 创建时即为「上架」状态才记录上架时间；
      // 下架创建不写该字段（列为 nullable，落库为 NULL），故整个键都省略
      ...(status === 'on' ? { shelfAt: new Date() } : {}),
    });
    // 多值列是唯一事实来源，单值列跟随它（详见 normalizeCategoryFields）
    this.normalizeCategoryFields(product, createProductDto);
    // 颜色同样收敛：colors 为事实来源，color 跟随其第一项（详见 normalizeColorsFields）
    this.normalizeColorsFields(product, createProductDto);
    // 品种列表也统一清洗（丢弃空名、补默认价格/库存）
    product.specs = this.normalizeSpecs(product.specs);
    // 组合套装同样统一清洗（丢弃无 name / 空 items 的套餐）
    product.bundles = this.normalizeBundles(product.bundles);
    // 介绍图清洗（丢弃空串 / 去重 / 截断到上限）
    product.descriptionImages = this.normalizeDescriptionImages(
      product.descriptionImages,
    );
    // 划线价平台规则 + 品牌快照
    this.assertStrikethrough(product.originalPrice, product.price, '商品');
    this.validateSpecsStrikethrough(product.specs);
    product.brandName = await this.resolveBrandName(product.brandId);
    const saved = await this.productRepository.save(product);
    const merchant = await this.findMerchantName(saved.merchantId);
    return ResponseWrapper.success(
      { ...saved, merchantName: merchant },
      soldOut && requestedStatus === 'on'
        ? '商品创建成功（库存为 0，已自动下架）'
        : '商品创建成功',
    );
  }

  /**
   * 价格敏感字段的可见范围。
   *
   * margin 是**毛利率**（商家的成本口径），一旦跟着公开接口下发，等于把商家的
   * 进货价暴露给了任何人 —— 这是本项目里唯一一处「游客接口会带出商家内部数据」。
   * 手机端（C 端）任何页面都没用过 margin，所以对游客 / 普通用户一律剥掉；
   * 商家只看得到**自己店里**的商品毛利率（跨店看别人的成本同样不合理）；
   * 管理员全看。
   *
   * 返回 { all: true } 表示全放行，否则 shopId 非空表示只放行该店自己的商品。
   */
  private async resolveMarginScope(
    viewerId?: number | null,
  ): Promise<{ all: boolean; shopId: number | null }> {
    if (!viewerId) return { all: false, shopId: null };
    const viewer = await this.userRepository.findOne({
      where: { id: viewerId },
      select: ['id', 'role', 'merchantId'],
    });
    if (!viewer) return { all: false, shopId: null };
    if (viewer.role === 'admin') return { all: true, shopId: null };
    if (viewer.role === 'merchant') {
      // 店主 = 自己，店员 = 所属店主（与 findMy 的口径一致）
      return { all: false, shopId: viewer.merchantId ?? viewer.id };
    }
    return { all: false, shopId: null };
  }

  /**
   * 剥掉不该给当前访问者看的字段（目前只有 margin）。
   * 用 delete 而不是置 null —— 置 null 前端还会当成「有这个字段、值为空」。
   */
  private stripPrivate(
    product: Product,
    scope: { all: boolean; shopId: number | null },
  ): Product {
    if (scope.all) return product;
    if (scope.shopId != null && Number(product.merchantId) === Number(scope.shopId)) {
      return product;
    }
    const rest = { ...product } as Omit<Product, 'margin'> & {
      margin?: number;
    };
    delete rest.margin;
    return rest as Product;
  }

  /**
   * 获取商品列表
   * 返回全部商品（可按 merchantId 筛选特定商家）。
   * 这是**公开接口**，游客未登录也要能逛；带 token 时按身份决定毛利率可见范围。
   */
  async findAll(
    query: QueryProductDto,
    viewerId?: number | null,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    // 公开接口：游客浏览全量商品，可按 merchantId 筛选特定商家
    const { merchantId } = query;
    const marginScope = await this.resolveMarginScope(viewerId);
    return this.queryProductPage(
      query,
      (qb) => {
        if (merchantId) {
          qb.andWhere('product.merchantId = :merchantId', { merchantId });
        }
      },
      '获取商品列表成功',
      marginScope,
    );
  }

  /**
   * 商家端（店主/店员）自有商品列表。
   * @param currentUserId 当前登录用户 id（作用域由服务端强制收口，不接受客户端指定）
   * 店主：看本店全部商品；店员：只看自己上架/编辑的商品。
   */
  async findMy(
    query: QueryProductDto,
    currentUserId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const user = await this.userRepository.findOne({
      where: { id: currentUserId },
      select: ['id', 'role', 'merchantId'],
    });
    const role = user?.role ?? 'user';
    const isClerk = role === 'merchant' && !!user?.merchantId;
    // 有效商家：店主 = 自己，店员 = 所属店主
    const shopId = user?.merchantId ?? user?.id ?? currentUserId;
    return this.queryProductPage(
      query,
      (qb) => {
        qb.andWhere('product.merchantId = :merchantId', { merchantId: shopId });
        // 店员只能看到自己上架/编辑的商品
        if (isClerk) {
          qb.andWhere('product.createdBy = :createdBy', {
            createdBy: currentUserId,
          });
        }
      },
      '获取商品列表成功',
      // 自己的商品：毛利率照常返回（商家端工作台 / 订单利润都要用）
      { all: false, shopId },
    );
  }

  /**
   * 商品分页查询的公共实现：条件筛选 + 分页 + 商家名/上架店员名注入。
   * applyScope 由调用方决定按什么范围收口（merchantId / 店主 / 店员）。
   * marginScope 决定这一批结果里哪些商品的毛利率要剥掉。
   */
  private async queryProductPage(
    query: QueryProductDto,
    applyScope: (qb: SelectQueryBuilder<Product>) => void,
    message = '获取商品列表成功',
    marginScope: { all: boolean; shopId: number | null } = {
      all: false,
      shopId: null,
    },
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const {
      page = 1,
      pageSize = 10,
      condition,
      category,
      keyword,
      status,
    } = query;

    const qb = this.productRepository.createQueryBuilder('product');
    applyScope(qb);

    if (condition) {
      qb.andWhere('product.condition = :condition', { condition });
    }

    if (category) {
      // 一个商品可以挂多个种类（categories 是 JSON 列），只比单值列会漏掉
      // 「主种类不是它、但 categories 里挂着它」的商品 —— 前台已经按多值展示，
      // 后台却只看单列的话，会出现「列表里明明有那个种类标签、却筛不出来」。
      qb.andWhere(
        '(product.category = :category OR JSON_CONTAINS(product.categories, :categoryJson))',
        { category, categoryJson: JSON.stringify(category) },
      );
    }

    if (keyword) {
      qb.andWhere('product.name LIKE :kw', {
        kw: `%${keyword}%`,
      });
    }

    if (status) {
      qb.andWhere('product.status = :status', { status });
    }

    qb.orderBy('product.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [list, total] = await qb.getManyAndCount();

    // 注入商家用户名
    const merchantIds = [
      ...new Set(list.map((p) => p.merchantId).filter(Boolean)),
    ];
    const merchantMap = await this.findMerchantNames(merchantIds);
    // 注入「上架店员」名：createdBy = 创建该商品的店主/店员 id，
    // 历史商品没有该字段（null），列表对应显示占位符
    const creatorIds = [
      ...new Set(
        list
          .map((p) => p.createdBy)
          .filter((id): id is number => id != null),
      ),
    ];
    const creatorMap = await this.findCreatorNames(creatorIds);
    const listWithMerchant = list.map((p) => ({
      ...this.stripPrivate(p, marginScope),
      // 老数据（新增 shelfAt 字段之前创建的商品）没有上架时间，回落为创建时间；
      // 但「从没上架过」的商品（下架创建，或库存为 0 创建时被自动下架）不能被
      // 创建时间冒充成上架时间 —— 只有当前在架的商品才做这个回落
      shelfAt: p.shelfAt ?? (p.status === 'on' ? p.createdAt : null),
      merchantName: merchantMap.get(p.merchantId) ?? null,
      createdByName:
        p.createdBy != null ? creatorMap.get(p.createdBy) ?? null : null,
    }));

    return ResponseWrapper.success(
      {
        list: listWithMerchant,
        total,
        page: Number(page),
        pageSize: Number(pageSize),
      },
      message,
    );
  }

  /**
   * 热销榜（首页右侧入口用）
   * -------------------------------------------------------------------------
   * 商品表**没有销量字段**，所以榜单只能从订单现算：把 `orders.quantity`
   * 按商品汇总。三条口径上的取舍：
   *
   * 1. **排除「已取消」和「已退款」**：取消意味着这笔交易没发生，钱退回去了
   *    也等于交易被撤销，算进销量都是假数据。
   *    其余状态（待付款 / 待发货 / 待收货 / 已完成）都算，因为商品确实被买走了。
   * 2. **只回在架且有货的商品**：否则会给出一个点进去买不到的榜单。
   *    因为要剔掉一部分，所以先按 size 的多倍取候选再筛。
   * 3. `orders.productId` 存的是 products.id（数字），不是商品编号，可直接关联。
   *
   * 这里是全站口径（首页展示所有商家的商品），不按 merchantId 收口。
   */
  async hot(limit = 3): Promise<typeof ResponseWrapper.success.arguments> {
    const size = Math.min(Math.max(Number(limit) || 3, 1), 10);

    const rows = await this.orderRepository
      .createQueryBuilder('o')
      .select('o.productId', 'productId')
      .addSelect('SUM(o.quantity)', 'sold')
      .where('o.status NOT IN (:...excluded)', {
        excluded: ['已取消', '已退款'],
      })
      .groupBy('o.productId')
      .orderBy('sold', 'DESC')
      .limit(size * 4)
      .getRawMany<{ productId: number; sold: string }>();

    if (!rows.length) return ResponseWrapper.success([], '获取热销榜成功');

    const soldMap = new Map(
      rows.map((row) => [Number(row.productId), Number(row.sold) || 0]),
    );

    const products = await this.productRepository.find({
      where: { id: In([...soldMap.keys()]), status: 'on' },
    });

    const list = products
      .filter((product) => Number(product.stock) > 0)
      .map((product) => ({
        id: product.id,
        name: product.name,
        image: product.image ?? null,
        price: product.price,
        // 划线价（原价）：卡片据此在售价旁画删除线；无则 null，买家端判断 `originalPrice > price` 再画
        originalPrice: product.originalPrice,
        category: product.category ?? null,
        sold: soldMap.get(product.id) ?? 0,
      }))
      .sort((a, b) => b.sold - a.sold)
      .slice(0, size);

    return ResponseWrapper.success(list, '获取热销榜成功');
  }

  /**
   * 全站销量映射（公开）：一次查询返回「每个商品累计成交件数」。
   *
   * 为什么要有这个：`hot` 的 limit 上限是 10，只覆盖热销前 10 件，
   * 而搜索结果页要显示「已售 N」并支持按销量排序 —— 靠 hot 拿不到全量。
   * 这里把 orders 按 productId 聚合一次（排除已取消/已退款），返回 id → 件数 的字典。
   */
  async soldMap() {
    const rows = await this.orderRepository
      .createQueryBuilder('o')
      .select('o.productId', 'productId')
      .addSelect('SUM(o.quantity)', 'sold')
      .where('o.status NOT IN (:...excluded)', {
        excluded: ['已取消', '已退款'],
      })
      .groupBy('o.productId')
      .getRawMany<{ productId: number; sold: string }>();

    const map: Record<string, number> = {};
    for (const row of rows) {
      map[String(Number(row.productId))] = Number(row.sold) || 0;
    }
    return ResponseWrapper.success(map, '获取销量映射成功');
  }

  /**
   * 获取商品详情
   * 公开接口：游客也能查看任意商品详情。
   * 带 token 时按身份决定要不要返回毛利率（游客 / 普通用户不返回）。
   */
  async findOne(
    id: number,
    viewerId?: number | null,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }
    // 商家名(用户名) + 店铺展示名(昵称优先) + 头像：详情页左侧展示店铺入口
    const merchant = product.merchantId
      ? await this.userRepository.findOne({
          where: { id: product.merchantId },
          select: ['id', 'username', 'nickname', 'avatar'],
        })
      : null;
    const merchantName = merchant?.username ?? null;
    const shopName = merchant && (merchant.nickname || merchant.username) ? merchant.nickname || merchant.username : null;
    const merchantAvatar = merchant?.avatar ?? null;
    const marginScope = await this.resolveMarginScope(viewerId);
    return ResponseWrapper.success(
      {
        ...this.stripPrivate(product, marginScope),
        shelfAt:
          product.shelfAt ?? (product.status === 'on' ? product.createdAt : null),
        merchantName,
        shopName,
        merchantAvatar,
      },
      '获取商品详情成功',
    );
  }

  /**
   * 更新商品
   * 商家隔离：校验归属，且不允许修改 merchantId
   */
  async update(
    id: number,
    updateProductDto: UpdateProductDto,
    currentUserId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }
    await this.assertCanWriteProduct(product, currentUserId);
    if (
      updateProductDto.productId &&
      updateProductDto.productId !== product.productId
    ) {
      const existing = await this.productRepository.findOne({
        where: { productId: updateProductDto.productId },
      });
      if (existing) {
        throw new BadRequestException('商品ID已存在');
      }
    }
    // 移除 merchantId，防止越权转移商品归属；
    // shelfAt/createdAt 属于服务端维护字段，一并剔除以免被客户端伪造
    const { merchantId, ...rest } = updateProductDto as UpdateProductDto & {
      shelfAt?: Date;
      createdAt?: Date;
    };
    delete rest.shelfAt;
    delete rest.createdAt;
    // 「因封禁下架」是服务端维护的标记，不允许客户端伪造或清除
    delete (rest as { delistedByBan?: boolean }).delistedByBan;
    const wasOnShelf = product.status === 'on';
    Object.assign(product, rest);
    // 多值列是唯一事实来源，单值列跟随它（详见 normalizeCategoryFields）
    this.normalizeCategoryFields(product, rest);
    // 颜色同样收敛：colors 为事实来源，color 跟随其第一项（详见 normalizeColorsFields）
    this.normalizeColorsFields(product, rest);
    // 商家/管理员动手编辑过这件商品 → 「因封禁而下架」的标记就此作废：
    // 标记留着的话，日后解封会自动把它翻上来，而人家可能正想让它停着
    product.delistedByBan = false;
    // 品种列表同样统一清洗（幂等：rest 未带 specs 时对既有值重清洗也无副作用）
    product.specs = this.normalizeSpecs(product.specs);
    // 介绍图同样清洗（幂等：rest 未带 descriptionImages 时对既有值重清洗也无副作用）
    product.descriptionImages = this.normalizeDescriptionImages(
      product.descriptionImages,
    );
    // 划线价平台规则 + 品牌快照（幂等：rest 未带对应字段时对既有值重校验/重解析也无副作用）
    this.assertStrikethrough(product.originalPrice, product.price, '商品');
    this.validateSpecsStrikethrough(product.specs);
    product.brandName = await this.resolveBrandName(product.brandId);

    // 库存为 0 的商品不允许处于上架状态，分两种情形处理：
    //  · 原本在架、这次把库存改成 0 → 自动下架（上架时间按既有规则保留，不刷新）
    //  · 原本下架、这次明确要上架 → 拒绝并说明原因，静默改回会让人以为按钮坏了
    let autoDelisted = false;
    if (product.status === 'on' && this.isSoldOut(product)) {
      if (!wasOnShelf) {
        throw new BadRequestException('该商品库存为 0，无法上架，请先补充库存');
      }
      product.status = 'off';
      autoDelisted = true;
    }

    // 仅当「由下架变为上架」才刷新上架时间；单纯编辑名称/价格等不刷新
    if (product.status === 'on' && !wasOnShelf) {
      product.shelfAt = new Date();
    }
    const updated = await this.productRepository.save(product);
    const merchantName = await this.findMerchantName(updated.merchantId);
    return ResponseWrapper.success(
      { ...updated, merchantName },
      autoDelisted ? '商品更新成功（库存为 0，已自动下架）' : '商品更新成功',
    );
  }

  /**
   * 删除商品
   * 管理员可删除任意商家商品；普通商家仅能删除自家商品
   */
  async remove(
    id: number,
    currentUserId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }
    await this.assertCanWriteProduct(product, currentUserId);
    await this.productRepository.remove(product);
    return ResponseWrapper.success({ id }, '商品删除成功');
  }

  uploadImage(file: Express.Multer.File) {
    const filePath = relative(uploadDir, file.path);
    const url = `/uploads/${filePath.replace(/\\/g, '/')}`;

    return ResponseWrapper.success(
      {
        url,
        filename: file.filename,
        originalName: file.originalname,
        size: file.size,
        mimetype: file.mimetype,
      },
      '图片上传成功',
    );
  }

  uploadImages(files: Express.Multer.File[]) {
    const results = files.map((file) => {
      const filePath = relative(uploadDir, file.path);
      const url = `/uploads/${filePath.replace(/\\/g, '/')}`;
      return {
        url,
        filename: file.filename,
        originalName: file.originalname,
        size: file.size,
        mimetype: file.mimetype,
      };
    });

    return ResponseWrapper.success(results, '图片上传成功');
  }

  /**
   * 上传商品主图
   * 商家隔离：校验归属
   */
  async uploadProductImage(
    id: number,
    file: Express.Multer.File,
    currentUserId: number,
  ) {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }
    await this.assertCanWriteProduct(product, currentUserId);

    const filePath = relative(uploadDir, file.path);
    const url = `/uploads/${filePath.replace(/\\/g, '/')}`;

    product.image = url;
    const updated = await this.productRepository.save(product);

    return ResponseWrapper.success(
      {
        ...updated,
        uploadedImage: {
          url,
          filename: file.filename,
          originalName: file.originalname,
        },
      },
      '商品主图上传成功',
    );
  }

  /**
   * 上传商品多图
   * 商家隔离：校验归属
   */
  async uploadProductImages(
    id: number,
    files: Express.Multer.File[],
    currentUserId: number,
  ) {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }
    await this.assertCanWriteProduct(product, currentUserId);

    const urls = files.map((file) => {
      const filePath = relative(uploadDir, file.path);
      return `/uploads/${filePath.replace(/\\/g, '/')}`;
    });

    if (!product.images) {
      product.images = [];
    }
    product.images = [...product.images, ...urls];
    const updated = await this.productRepository.save(product);

    const uploadedImages = files.map((file, index) => ({
      url: urls[index],
      filename: file.filename,
      originalName: file.originalname,
    }));

    return ResponseWrapper.success(
      {
        ...updated,
        uploadedImages,
      },
      '商品图片上传成功',
    );
  }

  /**
   * 上架/下架商品
   * 商家隔离：校验归属
   */
  async changeStatus(
    id: number,
    status: string,
    currentUserId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    if (status !== 'on' && status !== 'off') {
      throw new BadRequestException('商品状态只能为 on(上架) 或 off(下架)');
    }
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }
    await this.assertCanWriteProduct(product, currentUserId);
    // 库存为 0 的商品无法上架：与其上架后立刻被自动下架，不如直接告诉商家原因
    if (status === 'on' && this.isSoldOut(product)) {
      throw new BadRequestException('该商品库存为 0，无法上架，请先补充库存');
    }
    // 由下架变为上架才刷新上架时间；重复点「上架」不改变首次上架时间
    if (status === 'on' && product.status !== 'on') {
      product.shelfAt = new Date();
    }
    product.status = status;
    // 显式上下架 = 商家的自主决定，清掉「因封禁下架」标记（同上）
    product.delistedByBan = false;
    const updated = await this.productRepository.save(product);
    const merchantName = await this.findMerchantName(updated.merchantId);
    return ResponseWrapper.success(
      { ...updated, merchantName },
      status === 'on' ? '商品上架成功' : '商品下架成功',
    );
  }

  /**
   * 是否已售罄（库存 <= 0）
   *
   * 统一用 Number() 兜底：库存经由 decimal/字符串形态传回来时，
   * 直接比较 `stock <= 0` 会因为类型不同得出错误结果
   */
  private isSoldOut(product: Pick<Product, 'stock'>): boolean {
    return Number(product.stock ?? 0) <= 0;
  }

  /**
   * 校验该商品是否属于调用者的「有效商家作用域」。
   * scopeId 来自 assertWritableActor（店主 = 自己，员工账号 = 所属店主）。
   */
  private assertOwnership(product: Product, scopeId: number): void {
    if (product.merchantId !== scopeId) {
      throw new ForbiddenException('无权操作他人商品');
    }
  }

  /**
   * 商品写操作（编辑 / 上下架 / 删除 / 加图）的权限校验：
   *   - 管理员：可操作任意商品
   *   - 店主：可操作本店所有商品（归属校验即可）
   *   - 店员：只能操作**自己上架/创建**的商品（归属 + createdBy 双重校验）
   */
  private async assertCanWriteProduct(
    product: Product,
    currentUserId: number,
  ): Promise<void> {
    const { role, scopeId, isClerk } = await this.assertWritableActor(
      currentUserId,
    );
    if (role === 'admin') return;
    this.assertOwnership(product, scopeId);
    // 店员只能动自己创建的商品；createdBy 为空（历史数据）也一样视为非本人
    if (isClerk && product.createdBy !== currentUserId) {
      throw new ForbiddenException('只能操作自己上架的商品');
    }
  }

  /**
   * 查询商家用户名（用于列表/详情显示"所属商家"）
   */
  private async findMerchantName(merchantId: number): Promise<string | null> {
    if (!merchantId) return null;
    const merchant = await this.userRepository.findOne({
      where: { id: merchantId },
      select: ['id', 'username'],
    });
    return merchant ? merchant.username : null;
  }

  /**
   * 商家店铺公开资料（前台「店铺页」头部用）。
   * 只回公开字段，绝不带 password 等敏感信息。
   *
   * 必须校验 role=merchant：以前只按 id 查 users，随便传个买家 id（如 1）也会被当成
   * 「店铺」返回，前端就把买家昵称当店名渲染了。商家账号被删 / 传错 id 统一 404。
   */
  async getShopInfo(merchantId: number) {
    const merchant = await this.userRepository.findOne({
      where: { id: merchantId },
      // ⚠ select 里没列的字段取出来是 undefined —— 新加的店铺字段必须一起列进来
      select: [
        'id',
        'username',
        'nickname',
        'role',
        'avatar',
        'bio',
        'address',
        'storeAddress',
        'openTime',
        'closeTime',
        'isVerified',
        'storeType',
        'latitude',
        'longitude',
        'province',
        'city',
      ],
    });
    if (!merchant || merchant.role !== 'merchant') {
      throw new NotFoundException('店铺不存在');
    }
    return ResponseWrapper.success(
      {
        id: merchant.id,
        name: merchant.nickname || merchant.username,
        username: merchant.username,
        avatar: merchant.avatar || '',
        bio: merchant.bio || '',
        // 完整地址 = 省 + 市 + 详细。老店铺只填过 address，这里回退兼容，别让存量店铺地址变空
        address: [
          merchant.province,
          merchant.city,
          merchant.storeAddress || merchant.address,
        ]
          .filter(Boolean)
          .join(''),
        storeAddress: merchant.storeAddress || merchant.address || '',
        /** 营业时间：两个 HH:mm，前端拼「营业中 · 09:00-22:00」 */
        openTime: merchant.openTime || '',
        closeTime: merchant.closeTime || '',
        /** 平台官方认证角标 */
        isVerified: !!merchant.isVerified,
        /** 门店类型，如「线下体验店」 */
        storeType: merchant.storeType || '',
        /**
         * 门店经纬度。可空是正常的：老店铺没填 → 前端只显示文字地址、
         * 不做假定位、不显示距离。
         */
        latitude:
          typeof merchant.latitude === 'number' ? merchant.latitude : null,
        longitude:
          typeof merchant.longitude === 'number' ? merchant.longitude : null,
      },
      '获取店铺信息成功',
    );
  }

  /**
   * 批量查询商家用户名（列表性能优化）
   */
  private async findMerchantNames(
    merchantIds: number[],
  ): Promise<Map<number, string>> {
    const map = new Map<number, string>();
    if (!merchantIds.length) return map;
    const merchants = await this.userRepository.find({
      where: { id: In(merchantIds) },
      select: ['id', 'username'],
    });
    merchants.forEach((m) => map.set(m.id, m.username));
    return map;
  }

  /**
   * 把「创建商品的用户 id」批量解析成可展示的名字（昵称优先，回落用户名）。
   * 用于店主商品列表的「上架店员」列；找不到（历史数据）则为 null，前端显示占位符。
   */
  private async findCreatorNames(
    userIds: number[],
  ): Promise<Map<number, string>> {
    const map = new Map<number, string>();
    if (!userIds.length) return map;
    const users = await this.userRepository.find({
      where: { id: In(userIds) },
      select: ['id', 'nickname', 'username'],
    });
    users.forEach((u) =>
      map.set(u.id, u.nickname || u.username || ''),
    );
    return map;
  }

  /**
   * 读取操作人角色，并顺带校验「账号是否可用」（所有商品写操作的前置检查）。
   *
   * 为什么要在这里拦被封禁的商家：JWT 有效期 2 小时（auth.service 里 `expiresIn: 7200`），
   * 而 `JwtAuthGuard` 只验签名、不查库 —— 商家被管理员封禁后，手上那个还没过期的 token
   * 依然能通过鉴权。管理员刚「封禁 + 自动下架」，商家反手就能把自己商品重新上架，
   * 封禁就等于只封了个登录按钮。商品写操作统一再过一道 `isActive`，把这条时间窗堵掉。
   *
   * 查不到用户时不拦：归属校验（assertOwnership）会先把它挡掉，
   * 这里只负责「账号存在但已被停用」这一种情况。
   */
  private async assertWritableActor(
    userId: number,
  ): Promise<{ role: string; scopeId: number; isClerk: boolean }> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'role', 'isActive', 'merchantId'],
    });
    if (user && user.isActive === false) {
      throw new ForbiddenException('账号已被封禁，无法操作商品');
    }
    return {
      role: user?.role ?? 'user',
      // 员工账号按所属店主收口；查不到用户时回落到自身 id，
      // 随后的归属校验会把它挡掉
      scopeId: user?.merchantId ?? user?.id ?? userId,
      // 是否为店员：商家角色且挂靠在别人的店下（merchantId 有值），
      // 用于「店员只能操作自己上架的商品」
      isClerk: user?.role === 'merchant' && !!user?.merchantId,
    };
  }
}
