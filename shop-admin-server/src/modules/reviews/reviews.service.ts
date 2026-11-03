import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Review } from './entities/review.entity';
import { User } from '../users/entities/user.entity';
import { Product } from '../products/entities/product.entity';
import { CreateReviewDto } from './dto/create-review.dto';
import {
  QueryAdminReviewDto,
  HandleReviewDto,
} from './dto/admin-review.dto';
import {
  normalizeReviewTier,
  REVIEW_TIER_WHERE,
  ReviewTier,
} from './review-tiers';
import { ResponseWrapper } from '../../common/responses';

/** 正常展示的状态值（hidden 的评价对买家端 / 商家端一律不可见） */
const VISIBLE = 'visible';
const HIDDEN = 'hidden';

@Injectable()
export class ReviewsService {
  constructor(
    @InjectRepository(Review)
    private readonly reviewRepository: Repository<Review>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
  ) {}

  /**
   * 发布评价
   * 商家隔离：userId 由服务端强制设为当前登录用户，忽略客户端传入
   */
  async create(
    createReviewDto: CreateReviewDto,
    currentUserId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const product = await this.productRepository.findOne({
      where: { id: createReviewDto.productId },
    });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }
    const review = this.reviewRepository.create({
      ...createReviewDto,
      userId: currentUserId,
    });
    const saved = await this.reviewRepository.save(review);
    return ResponseWrapper.success(saved, '评价发布成功');
  }

  /**
   * 按商品查评价列表（公开接口：游客也能看）。
   * 评价关联了用户，批量取出用户信息拼上（昵称优先，退到用户名；头像可空）。
   *
   * ⚠ 返回里有两套口径，别混：
   *   totalCount / avgRating / tiers —— **全量口径**，不随 tier 与分页缩水。
   *     详情页头部的「均分 + 共 N 条」和 tab 上的各档条数都用它，切档位时这几个数字不该跟着跳。
   *   total —— **当前档位命中的条数**，供「查看全部 N 条评价」按钮与空态判断。
   */
  async findByProduct(
    productId: number,
    page = 1,
    pageSize = 10,
    tier?: string,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const activeTier: ReviewTier = normalizeReviewTier(tier);

    const qb = this.reviewRepository
      .createQueryBuilder('review')
      .where('review.productId = :productId', { productId })
      // ⚠ 被管理员隐藏的评价对买家端不可见（管理端自己另有接口能看全量）
      .andWhere('review.status = :visible', { visible: VISIBLE })
      .orderBy('review.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);
    if (activeTier !== 'all') {
      qb.andWhere(REVIEW_TIER_WHERE[activeTier]);
    }
    const [list, total] = await qb.getManyAndCount();

    const userIds = [...new Set(list.map((r) => r.userId).filter(Boolean))];
    const users = userIds.length
      ? await this.userRepository.find({
          where: { id: In(userIds) },
          select: ['id', 'username', 'nickname', 'avatar'],
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const listWithUser = list.map((r) => {
      const u = userMap.get(r.userId);
      return {
        ...r,
        rating: Number(r.rating),
        user: u
          ? {
              nickname: u.nickname || u.username,
              username: u.username,
              avatar: u.avatar || '',
            }
          : null,
      };
    });

    // 全量聚合：一次查询同时拿到总数、均分与各档条数（各档之和恒等于总数）
    const agg = await this.reviewRepository
      .createQueryBuilder('review')
      .select('COUNT(*)', 'count')
      .addSelect('COALESCE(AVG(review.rating), 0)', 'avg')
      .addSelect('SUM(CASE WHEN review.rating >= 4 THEN 1 ELSE 0 END)', 'good')
      .addSelect('SUM(CASE WHEN review.rating = 3 THEN 1 ELSE 0 END)', 'mid')
      .addSelect('SUM(CASE WHEN review.rating <= 2 THEN 1 ELSE 0 END)', 'bad')
      .where('review.productId = :productId', { productId })
      // 聚合口径与列表口径必须一致：隐藏的评价不能还留在均分/档位条数里，
      // 否则会出现「tab 上写着 12 条、点进去只有 10 条」
      .andWhere('review.status = :visible', { visible: VISIBLE })
      .getRawOne<{
        count: string;
        avg: string;
        good: string;
        mid: string;
        bad: string;
      }>();
    const totalCount = Number(agg?.count) || 0;
    const avgRating = Number(agg?.avg) || 0;
    // 没有匹配行时 SUM 返回 NULL，Number(null) 即 0，正好当「0 条」用
    const good = Number(agg?.good) || 0;
    const mid = Number(agg?.mid) || 0;
    const bad = Number(agg?.bad) || 0;

    return ResponseWrapper.success(
      {
        list: listWithUser,
        total,
        totalCount,
        avgRating,
        /** 归一化后的档位，前端用它回显当前选中的 tab */
        tier: activeTier,
        tiers: { all: totalCount, good, mid, bad },
        page: Number(page),
        pageSize: Number(pageSize),
      },
      '获取商品评价成功',
    );
  }

  /**
   * 商家端：本店商品收到的全部评价（登录态，店员有商品权限也可看）。
   *
   * 归属判定走 **product.merchantId** 而不是 review.merchantId ——
   * 评价表的 merchantId 是客户端发布时可选传的快照，老数据可能为空，
   * 而商品与商家是强绑定的，join 商品表过滤不会漏。
   *
   * 返回口径与 findByProduct 对齐：total=当前筛选命中数，summary=本店全量聚合，
   * 档位切换不影响 summary。
   */
  async merchantMine(
    currentUserId: number,
    page = 1,
    pageSize = 10,
    tier?: string,
    keyword?: string,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    // 商家/店员账号都解析到「店铺 id」：店主 merchantId 为空时退回自己 id
    const user = await this.userRepository.findOne({
      where: { id: currentUserId },
      select: ['id', 'role', 'merchantId'],
    });
    if (!user) throw new NotFoundException('账号不存在');
    const shopId = Number(user.merchantId ?? user.id);

    const activeTier: ReviewTier = normalizeReviewTier(tier);

    const qb = this.reviewRepository
      .createQueryBuilder('review')
      .innerJoin(Product, 'product', 'product.id = review.productId')
      .addSelect('product.name', 'productName')
      .addSelect('product.id', 'productId')
      .where('product.merchantId = :shopId', { shopId })
      // 与公开接口同口径：被平台隐藏的违规评价，商家端也看不到
      .andWhere('review.status = :visible', { visible: VISIBLE })
      .orderBy('review.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);
    if (activeTier !== 'all') {
      qb.andWhere(REVIEW_TIER_WHERE[activeTier]);
    }
    if (keyword && keyword.trim()) {
      qb.andWhere('product.name LIKE :kw', { kw: `%${keyword.trim()}%` });
    }
    const { entities: list, raw } = await qb.getRawAndEntities<{
      productName: string;
      productId: number;
    }>();

    // 命中总数：单独起 count 查询（不带 skip/take），条件与上面列表严格一致
    const countQb = this.reviewRepository
      .createQueryBuilder('review')
      .innerJoin(Product, 'product', 'product.id = review.productId')
      .where('product.merchantId = :shopId', { shopId });
    countQb.andWhere('review.status = :visible', { visible: VISIBLE });
    if (activeTier !== 'all') {
      countQb.andWhere(REVIEW_TIER_WHERE[activeTier]);
    }
    if (keyword && keyword.trim()) {
      countQb.andWhere('product.name LIKE :kw', { kw: `%${keyword.trim()}%` });
    }
    const total = await countQb.getCount();

    // 评价者信息批量拼装（昵称优先，与 findByProduct 同口径）
    const userIds = [...new Set(list.map((r) => r.userId).filter(Boolean))];
    const users = userIds.length
      ? await this.userRepository.find({
          where: { id: In(userIds) },
          select: ['id', 'username', 'nickname', 'avatar'],
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const listWithMeta = list.map((r, i) => {
      const u = userMap.get(r.userId);
      return {
        ...r,
        rating: Number(r.rating),
        productName: raw[i]?.productName ?? '',
        user: u
          ? { nickname: u.nickname || u.username, username: u.username, avatar: u.avatar || '' }
          : null,
      };
    });

    // 本店全量聚合（不随档位/关键词缩水，供页头汇总卡）
    const agg = await this.reviewRepository
      .createQueryBuilder('review')
      .innerJoin(Product, 'product', 'product.id = review.productId')
      .select('COUNT(*)', 'count')
      .addSelect('COALESCE(AVG(review.rating), 0)', 'avg')
      .addSelect('SUM(CASE WHEN review.rating >= 4 THEN 1 ELSE 0 END)', 'good')
      .addSelect('SUM(CASE WHEN review.rating = 3 THEN 1 ELSE 0 END)', 'mid')
      .addSelect('SUM(CASE WHEN review.rating <= 2 THEN 1 ELSE 0 END)', 'bad')
      .where('product.merchantId = :shopId', { shopId })
      .andWhere('review.status = :visible', { visible: VISIBLE })
      .getRawOne<{
        count: string;
        avg: string;
        good: string;
        mid: string;
        bad: string;
      }>();

    return ResponseWrapper.success(
      {
        list: listWithMeta,
        total,
        summary: {
          totalCount: Number(agg?.count) || 0,
          avgRating: Number(agg?.avg) || 0,
          good: Number(agg?.good) || 0,
          mid: Number(agg?.mid) || 0,
          bad: Number(agg?.bad) || 0,
        },
        tier: activeTier,
        page: Number(page),
        pageSize: Number(pageSize),
      },
      '获取本店评价成功',
    );
  }

  /**
   * 批量好评率映射（公开）：一次查询返回「每个商品的评价总数 / 好评数 / 平均分」。
   *
   * 为什么要有这个：搜索结果页要按好评率排序、或在卡片上显示好评率，
   * 而逐个调 `product/:productId` 会打出 N 次请求（几十个商品就是几十次）。
   * 这里一次 group by 就够，数据量与评价表同阶，代价很小。
   *
   * 返回形态刻意做成 `{ [productId]: { total, good, avg } }` 的字典 ——
   * 前端按 id 直接查表，不用再遍历数组找对应项。
   */
  async ratingMap() {
    const rows = await this.reviewRepository
      .createQueryBuilder('review')
      .select('review.productId', 'productId')
      .addSelect('COUNT(*)', 'total')
      .addSelect('SUM(CASE WHEN review.rating >= 4 THEN 1 ELSE 0 END)', 'good')
      .addSelect('COALESCE(AVG(review.rating), 0)', 'avg')
      .groupBy('review.productId')
      .andWhere('review.status = :visible', { visible: VISIBLE })
      .getRawMany<{ productId: number; total: string; good: string; avg: string }>();

    const map: Record<string, { total: number; good: number; avg: number }> = {};
    for (const row of rows) {
      map[String(Number(row.productId))] = {
        total: Number(row.total) || 0,
        good: Number(row.good) || 0,
        avg: Number(row.avg) || 0,
      };
    }
    return ResponseWrapper.success(map, '获取好评率映射成功');
  }

  /* ================= 管理端 ================= */

  /**
   * 管理端评价列表：全站评价（可见 + 已隐藏），支持关键词 / 档位 / 状态筛选。
   *
   * 与商家端接口的差别：
   *   · 归属不按商家过滤 —— 管理端看的是全站
   *   · 默认不过滤 status —— 管理端必须能看到已隐藏的，否则无法恢复
   *
   * 关键词要同时匹配「商品名 / 评价内容 / 评价者昵称」，所以必须 join 商品表与用户表；
   * 用户昵称在 users 表里，用 leftJoin + 别名条件实现。
   */
  async adminList(
    query: QueryAdminReviewDto,
    currentUserId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    await this.assertAdmin(currentUserId);

    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 10));
    const activeTier = normalizeReviewTier(query.tier);

    const qb = this.reviewRepository
      .createQueryBuilder('review')
      .leftJoin(Product, 'product', 'product.id = review.productId')
      .leftJoin(User, 'author', 'author.id = review.userId')
      .addSelect('product.name', 'productName')
      .addSelect('product.image', 'productImage')
      .addSelect('product.merchantId', 'merchantId')
      .addSelect('author.nickname', 'authorNickname')
      .addSelect('author.username', 'authorUsername');

    if (query.keyword) {
      const kw = `%${query.keyword}%`;
      qb.andWhere(
        '(product.name LIKE :kw OR review.content LIKE :kw OR author.nickname LIKE :kw OR author.username LIKE :kw)',
        { kw },
      );
    }
    if (activeTier !== 'all') {
      qb.andWhere(REVIEW_TIER_WHERE[activeTier]);
    }
    if (query.status) {
      qb.andWhere('review.status = :status', { status: query.status });
    }

    const { entities: list, raw } = await qb
      .orderBy('review.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getRawAndEntities<{
        productName: string;
        productImage: string | null;
        merchantId: number | null;
        authorNickname: string | null;
        authorUsername: string | null;
      }>();

    // 命中总数：单独 count，条件与列表严格一致（不 join 用户表，避免计数重复）
    const countQb = this.reviewRepository
      .createQueryBuilder('review')
      .leftJoin(Product, 'product', 'product.id = review.productId')
      .leftJoin(User, 'author', 'author.id = review.userId');
    if (query.keyword) {
      const kw = `%${query.keyword}%`;
      countQb.andWhere(
        '(product.name LIKE :kw OR review.content LIKE :kw OR author.nickname LIKE :kw OR author.username LIKE :kw)',
        { kw },
      );
    }
    if (activeTier !== 'all') {
      countQb.andWhere(REVIEW_TIER_WHERE[activeTier]);
    }
    if (query.status) {
      countQb.andWhere('review.status = :status', { status: query.status });
    }
    const total = await countQb.getCount();

    // 店铺名批量解析（merchantId 可能为 null —— 商品被删时）
    const merchantIds = [
      ...new Set(raw.map((r) => r.merchantId).filter((v): v is number => !!v)),
    ];
    const merchants = merchantIds.length
      ? await this.userRepository.find({
          where: { id: In(merchantIds) },
          select: ['id', 'username', 'nickname'],
        })
      : [];
    const merchantMap = new Map(merchants.map((m) => [m.id, m]));

    // 处置人姓名（管理员）批量解析
    const handlerIds = [
      ...new Set(list.map((r) => r.handledBy).filter((v): v is number => !!v)),
    ];
    const handlers = handlerIds.length
      ? await this.userRepository.find({
          where: { id: In(handlerIds) },
          select: ['id', 'username', 'nickname'],
        })
      : [];
    const handlerMap = new Map(handlers.map((h) => [h.id, h]));

    const listWithMeta = list.map((r, i) => {
      const row = raw[i];
      const merchant = row?.merchantId ? merchantMap.get(row.merchantId) : null;
      const handler = r.handledBy ? handlerMap.get(r.handledBy) : null;
      const authorName = row?.authorNickname?.trim() || row?.authorUsername || '';
      return {
        ...r,
        rating: Number(r.rating),
        productName: row?.productName ?? '',
        productImage: row?.productImage ?? null,
        merchantId: row?.merchantId ?? null,
        merchantName: merchant ? merchant.nickname || merchant.username : '',
        authorName,
        handlerName: handler ? handler.nickname || handler.username : '',
      };
    });

    return ResponseWrapper.success(
      {
        list: listWithMeta,
        total,
        tier: activeTier,
        page,
        pageSize,
      },
      '获取评价列表成功',
    );
  }

  /**
   * 管理端处置：隐藏违规评价 / 恢复展示。
   *
   * 隐藏不删行 —— 保留处置痕迹（谁、何时、为什么），也让恢复成为可能。
   * 隐藏后该评价立刻从买家端与商家端消失（两个接口都过滤了 status）。
   */
  async adminHandle(
    id: number,
    dto: HandleReviewDto,
    currentUserId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const admin = await this.assertAdmin(currentUserId);
    const review = await this.reviewRepository.findOne({ where: { id } });
    if (!review) throw new NotFoundException('评价不存在');

    const action = dto.action === 'restore' ? 'restore' : 'hide';
    review.status = action === 'hide' ? HIDDEN : VISIBLE;
    review.handledBy = admin.id;
    review.handledAt = new Date();
    review.handleRemark = dto.remark?.trim() || null;

    const saved = await this.reviewRepository.save(review);
    return ResponseWrapper.success(
      saved,
      action === 'hide' ? '已隐藏该评价' : '已恢复该评价的展示',
    );
  }

  /* ================= 内部工具 ================= */

  /** 管理端接口只属于后台，非管理员一律 1003 */
  private async assertAdmin(currentUserId: number): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { id: currentUserId },
      select: ['id', 'role'],
    });
    if (!user) throw new BadRequestException('当前登录账号不存在');
    if (user.role !== 'admin') {
      throw new ForbiddenException('仅管理员可以查看 / 处置商品评价');
    }
    return user;
  }
}