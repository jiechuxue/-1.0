import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category } from './entities/category.entity';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

/** 分类树节点：一级分类带 children；productCount 是该分类下商品件数 */
export interface CategoryNode {
  id: number;
  name: string;
  parentId: number | null;
  icon: string | null;
  sort: number;
  enabled: boolean;
  description: string | null;
  productCount: number;
  children?: CategoryNode[];
}

/** 种子：与前端 config/categories.js 的 PRODUCT_CATEGORIES + SUBCATEGORIES 对齐 */
type SeedGroup = { name: string; icon?: string; children: string[] };

const DEFAULT_CATEGORY_TREE: SeedGroup[] = [
  {
    name: '电脑办公',
    icon: 'Monitor',
    children: ['电脑整机', '笔记本', '平板', '显示器', '外设', '办公耗材'],
  },
  {
    name: '家居家具',
    icon: 'HomeFilled',
    children: ['客厅', '卧室', '餐厅', '书桌书柜', '灯具家纺'],
  },
  {
    name: '手机数码',
    icon: 'Iphone',
    children: ['手机', '平板', '穿戴', '影音', '相机', '配件'],
  },
  {
    name: '食品酒水',
    icon: 'Food',
    children: ['生鲜果蔬', '零食', '饮料', '酒水茶咖'],
  },
  {
    name: '服饰配饰',
    icon: 'Handbag',
    children: ['女装', '男装', '裤装', '外套', '毛衣', '配饰'],
  },
  {
    name: '母婴玩具',
    icon: 'Sugar',
    children: ['奶粉辅食', '纸尿裤', '童装', '玩具', '出行用品'],
  },
  {
    name: '美妆个护',
    icon: 'MagicStick',
    children: ['护肤', '彩妆', '个护清洁', '香水'],
  },
  {
    name: '图书运动',
    icon: 'Reading',
    children: ['图书', '文具', '运动健身'],
  },
  {
    name: '宠物户外',
    icon: 'Guide',
    children: ['宠物食品', '宠物用品', '户外装备'],
  },
  {
    name: '家用电器',
    icon: 'Refrigerator',
    children: ['冰箱', '洗衣机', '空调', '电视', '厨房电器', '生活电器'],
  },
  {
    name: '鞋靴',
    icon: 'ShoppingBag',
    children: ['运动鞋', '皮鞋', '休闲鞋', '凉拖', '女鞋'],
  },
  {
    name: '箱包皮具',
    icon: 'Suitcase',
    children: ['旅行箱', '双肩包', '单肩包', '钱包', '公文包'],
  },
  {
    name: '日用百货',
    icon: 'Goods',
    children: ['清洁用品', '纸品', '收纳', '家清工具', '洗护日用'],
  },
];

@Injectable()
export class CategoriesService implements OnModuleInit {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /**
   * 首次建表后播种默认分类（幂等）。
   *
   * 顺序很重要：先按内置常量铺 13 个大分类 + 子分类，再把「商品里已经存在、
   * 但字典里没有」的名字补录成一级分类 —— 否则后台一打开就看不到那些野分类，
   * 而商品明明挂在上面（本项目实测就有子分类名被误存成一级的情况）。
   */
  async onModuleInit() {
    try {
      const count = await this.categoryRepository.count();
      if (count === 0) {
        await this.seedDefaults();
        this.logger.log('分类字典表为空，已按内置默认分类播种');
      }
      await this.backfillFromProducts();
    } catch (e) {
      // 建表/播种失败不该拖垮整个服务启动（synchronize 还没跑完时就会这样）
      this.logger.warn(`分类字典初始化失败：${(e as Error).message}`);
    }
  }

  // ===== 查询 =====

  /**
   * 公开分类树（商品下拉 / 三端取分类用）：只返回启用的，默认不带商品数。
   * @param withCount 是否统计商品件数（管理端要，前台不需要）
   */
  async tree(options: { withCount?: boolean; includeDisabled?: boolean } = {}) {
    const { withCount = false, includeDisabled = false } = options;
    const rows = await this.categoryRepository.find({
      order: { sort: 'ASC', id: 'ASC' },
    });
    const visible = includeDisabled ? rows : rows.filter((r) => r.enabled);

    const usage = withCount ? await this.productUsage() : null;
    const nodes: CategoryNode[] = visible
      .filter((r) => r.parentId == null)
      .map((r) => this.toNode(r, 0));

    const childrenByParent = new Map<number, Category[]>();
    for (const r of visible) {
      if (r.parentId != null) {
        const list = childrenByParent.get(r.parentId) || [];
        list.push(r);
        childrenByParent.set(r.parentId, list);
      }
    }

    for (const node of nodes) {
      const kids = childrenByParent.get(node.id) || [];
      node.children = kids.map((k) => this.toNode(k, 0));
      if (!usage) continue;

      // 一级分类的件数要「含子分类」且去重：一件商品常同时挂着
      // ['手机数码','手机']（一级 + 二级），直接相加会把它算两遍
      const names = new Set<string>([node.name]);
      for (const k of kids) names.add(k.name);
      node.productCount = usage.countByNames(names);
      for (const child of node.children) {
        child.productCount = usage.countByName(child.name);
      }
    }
    return nodes;
  }

  /** 管理端统计口径：某分类（含子级）真实挂了多少件商品 */
  async usageOf(id: number) {
    const node = await this.findOne(id);
    const kids = await this.categoryRepository.find({ where: { parentId: id } });
    const names = new Set<string>([node.name, ...kids.map((k) => k.name)]);
    const usage = await this.productUsage();
    return { total: usage.countByNames(names) };
  }

  // ===== 写入 =====

  async create(dto: CreateCategoryDto, currentUserId: number) {
    await this.assertAdmin(currentUserId);
    const name = (dto.name || '').trim();
    if (!name) throw new BadRequestException('分类名不能为空');

    const parentId = dto.parentId ?? null;
    if (parentId != null) {
      const parent = await this.findOne(parentId);
      if (parent.parentId != null) {
        throw new BadRequestException('分类只有两级，不能挂在二级分类下面');
      }
    }
    await this.assertNameFree(parentId, name);

    const maxSort = await this.maxSort(parentId);
    const row = this.categoryRepository.create({
      name,
      parentId,
      icon: parentId == null ? dto.icon?.trim() || null : null,
      // 不传排序就排到兄弟节点最后，避免全挤在 0 上、顺序随机
      sort: dto.sort ?? maxSort + 10,
      enabled: true,
      description: dto.description?.trim() || null,
    });
    const saved = await this.categoryRepository.save(row);
    return this.toNode(saved, 0);
  }

  async update(id: number, dto: UpdateCategoryDto, currentUserId: number) {
    await this.assertAdmin(currentUserId);
    const row = await this.findOne(id);
    const oldName = row.name;
    const oldParentId = row.parentId;

    // ---- 父级变更（一级 ↔ 二级）----
    let nextParentId = oldParentId;
    if (dto.parentId !== undefined) {
      nextParentId = dto.parentId ?? null;
      if (nextParentId != null) {
        if (nextParentId === id) throw new BadRequestException('不能把自己挂到自己下面');
        const parent = await this.findOne(nextParentId);
        if (parent.parentId != null) {
          throw new BadRequestException('分类只有两级，不能挂在二级分类下面');
        }
        const kids = await this.categoryRepository.count({ where: { parentId: id } });
        if (kids > 0) {
          throw new BadRequestException(
            '该分类下还有子分类，不能改成二级分类；请先把子分类移走或删除',
          );
        }
      }
    }

    // ---- 名称变更 ----
    let nextName = oldName;
    if (dto.name !== undefined) {
      nextName = dto.name.trim();
      if (!nextName) throw new BadRequestException('分类名不能为空');
      if (nextName !== oldName) {
        await this.assertNameFree(nextParentId, nextName, id);
      }
    }

    if (dto.icon !== undefined) {
      row.icon = nextParentId == null ? dto.icon?.trim() || null : null;
    }
    if (dto.sort !== undefined) row.sort = dto.sort;
    if (dto.enabled !== undefined) row.enabled = dto.enabled;
    if (dto.description !== undefined) row.description = dto.description?.trim() || null;
    row.name = nextName;
    row.parentId = nextParentId;

    const saved = await this.categoryRepository.save(row);

    // ---- 改名后同步商品 ----
    // 商品上存的是名字，不同步的话「分类改了名、商品还挂着旧名」，
    // 前台筛选里这个分类会直接空掉，看起来像商品丢了。
    let syncedProducts = 0;
    if (nextName !== oldName && dto.syncProducts !== false) {
      syncedProducts = await this.renameInProducts(oldName, nextName);
    }

    return { ...this.toNode(saved, 0), renamedProducts: syncedProducts };
  }

  /**
   * 删除分类。
   * - 有子分类 → 拒绝（先处理子级）
   * - 有商品在用 → 默认拒绝，force=true 时把这些商品上的该分类摘掉
   */
  async remove(id: number, force: boolean, currentUserId: number) {
    await this.assertAdmin(currentUserId);
    const row = await this.findOne(id);

    const kids = await this.categoryRepository.count({ where: { parentId: id } });
    if (kids > 0) {
      throw new BadRequestException(
        `该分类下还有 ${kids} 个子分类，请先删除或移走子分类`,
      );
    }

    const usage = await this.productUsage();
    const used = usage.countByName(row.name);
    if (used > 0 && !force) {
      throw new BadRequestException(
        `还有 ${used} 件商品挂在这个分类上。可先改名迁移，或确认强制删除（商品会变成「无分类」）`,
      );
    }

    let clearedProducts = 0;
    if (used > 0) clearedProducts = await this.removeNameFromProducts(row.name);

    await this.categoryRepository.delete(id);
    return { deleted: true, clearedProducts };
  }

  // ===== 内部：商品同步 =====

  /**
   * 商品按分类名索引（每件商品算一个名字集合）。
   * 只为统计和改名用，所以只取三列；商品标题/价格等一律不碰。
   */
  private async productUsage() {
    const rows = await this.productRepository.find({
      select: ['id', 'category', 'categories'],
    });
    const namesOf = new Map<number, Set<string>>();
    for (const p of rows) {
      const bag = new Set<string>();
      if (p.category) bag.add(String(p.category).trim());
      if (Array.isArray(p.categories)) {
        for (const c of p.categories) {
          const name = String(c ?? '').trim();
          if (name) bag.add(name);
        }
      }
      bag.delete('');
      namesOf.set(p.id, bag);
    }
    return {
      /** 有多少件商品挂着这个名字 */
      countByName: (name: string) => {
        let n = 0;
        for (const bag of namesOf.values()) if (bag.has(name)) n += 1;
        return n;
      },
      /** 有多少件商品挂着这组名字里的任意一个（同一件只算一次） */
      countByNames: (names: Set<string>) => {
        let n = 0;
        for (const bag of namesOf.values()) {
          for (const name of names) {
            if (bag.has(name)) {
              n += 1;
              break;
            }
          }
        }
        return n;
      },
    };
  }

  /** 把所有商品上的 oldName 换成 newName；返回受影响件数 */
  private async renameInProducts(oldName: string, newName: string) {
    const rows = await this.productRepository.find({
      select: ['id', 'category', 'categories'],
    });
    let affected = 0;
    for (const p of rows) {
      const cats = Array.isArray(p.categories) ? p.categories.map((c) => String(c ?? '').trim()) : [];
      const hitCategory = p.category === oldName;
      const hitList = cats.includes(oldName);
      if (!hitCategory && !hitList) continue;

      const next = cats.map((c) => (c === oldName ? newName : c));
      await this.writeProductCategories(p.id, next);
      affected += 1;
    }
    return affected;
  }

  /** 从所有商品上摘掉某个分类名；返回受影响件数 */
  private async removeNameFromProducts(name: string) {
    const rows = await this.productRepository.find({
      select: ['id', 'category', 'categories'],
    });
    let affected = 0;
    for (const p of rows) {
      const cats = Array.isArray(p.categories) ? p.categories.map((c) => String(c ?? '').trim()) : [];
      const hitCategory = p.category === name;
      const hitList = cats.includes(name);
      if (!hitCategory && !hitList) continue;

      await this.writeProductCategories(p.id, cats.filter((c) => c !== name));
      affected += 1;
    }
    return affected;
  }

  /**
   * 写回商品分类两列（category 是派生列，恒等于 categories 的第一项）。
   *
   * 空数组要写成 NULL 而不是 []：实体类型上这两列没标 `| null`，`update()` 传 null 过不了类型检查，
   * 所以置空这一路单独走原生 set 表达式（纯字面量 NULL，不带参数，无注入面）。
   */
  private async writeProductCategories(id: number, names: string[]) {
    const clean = [...new Set(names.map((n) => String(n ?? '').trim()).filter(Boolean))];
    if (clean.length) {
      await this.productRepository.update(id, {
        categories: clean,
        category: clean[0],
      });
      return;
    }
    await this.productRepository
      .createQueryBuilder()
      .update(Product)
      .set({ categories: () => 'NULL', category: () => 'NULL' })
      .where('id = :id', { id })
      .execute();
  }

  // ===== 内部：播种 / 校验 =====

  private async seedDefaults() {
    let sort = 0;
    for (const group of DEFAULT_CATEGORY_TREE) {
      const parent = await this.categoryRepository.save(
        this.categoryRepository.create({
          name: group.name,
          parentId: null,
          icon: group.icon ?? null,
          sort: (sort += 10),
          enabled: true,
          description: null,
        }),
      );
      let childSort = 0;
      for (const child of group.children) {
        // 「平板」在「电脑办公」和「手机数码」下都有，靠 (parentId, name) 区分
        await this.categoryRepository.save(
          this.categoryRepository.create({
            name: child,
            parentId: parent.id,
            icon: null,
            sort: (childSort += 10),
            enabled: true,
            description: null,
          }),
        );
      }
    }
  }

  /** 商品里出现、但字典里没有的分类名 → 补录成一级分类（标记来源，便于人工核对） */
  private async backfillFromProducts() {
    const rows = await this.categoryRepository.find();
    const known = new Set(rows.map((r) => r.name));
    const products = await this.productRepository.find({
      select: ['id', 'category', 'categories'],
    });
    const missing = new Set<string>();
    for (const p of products) {
      if (p.category) missing.add(String(p.category).trim());
      if (Array.isArray(p.categories)) {
        for (const c of p.categories) missing.add(String(c ?? '').trim());
      }
    }
    missing.delete('');
    const todo = [...missing].filter((n) => !known.has(n));
    if (!todo.length) return;

    let sort = await this.maxSort(null);
    for (const name of todo) {
      await this.categoryRepository.save(
        this.categoryRepository.create({
          name,
          parentId: null,
          icon: null,
          sort: (sort += 10),
          enabled: true,
          description: '从商品数据自动补录（原本只存在于商品上的分类名）',
        }),
      );
    }
    this.logger.log(`已从商品数据补录 ${todo.length} 个分类：${todo.join('、')}`);
  }

  private async maxSort(parentId: number | null) {
    const qb = this.categoryRepository.createQueryBuilder('c').select('MAX(c.sort)', 'max');
    if (parentId == null) qb.where('c.parentId IS NULL');
    else qb.where('c.parentId = :parentId', { parentId });
    const row = await qb.getRawOne<{ max: number | null }>();
    return Number(row?.max ?? 0) || 0;
  }

  private async assertNameFree(parentId: number | null, name: string, excludeId?: number) {
    const qb = this.categoryRepository.createQueryBuilder('c').where('c.name = :name', { name });
    if (parentId == null) qb.andWhere('c.parentId IS NULL');
    else qb.andWhere('c.parentId = :parentId', { parentId });
    if (excludeId) qb.andWhere('c.id != :excludeId', { excludeId });
    const dup = await qb.getOne();
    if (dup) {
      throw new ConflictException(
        parentId == null ? `已存在同名一级分类「${name}」` : `该分类下已有「${name}」`,
      );
    }
  }

  private async findOne(id: number) {
    const row = await this.categoryRepository.findOne({ where: { id } });
    if (!row) throw new NotFoundException('分类不存在');
    return row;
  }

  private toNode(row: Category, productCount = 0): CategoryNode {
    return {
      id: row.id,
      name: row.name,
      parentId: row.parentId,
      icon: row.icon,
      sort: row.sort,
      enabled: row.enabled,
      description: row.description,
      productCount,
    };
  }

  private async assertAdmin(currentUserId: number): Promise<User> {
    const actor = await this.userRepository.findOne({ where: { id: currentUserId } });
    if (!actor) throw new NotFoundException('用户不存在');
    if (actor.role !== 'admin') throw new BadRequestException('仅管理员可操作');
    return actor;
  }
}
