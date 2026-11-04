import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { Menu } from './entities/menu.entity';
import { User } from '../users/entities/user.entity';

interface MenuSeedNode {
  label: string;
  path?: string;
  icon?: string;
  children?: MenuSeedNode[];
}

/**
 * 松散的展开项类型（buildTree 返回值）
 */
export interface MenuTreeNode {
  id: number;
  label: string;
  path: string | null;
  icon: string | null;
  sort: number;
  visible: boolean;
  children: MenuTreeNode[];
}

@Injectable()
export class MenusService implements OnModuleInit {
  constructor(
    @InjectRepository(Menu)
    private readonly menuRepository: Repository<Menu>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /** 建表后若菜单表为空则播种默认值（幂等，只播一次；对齐原本写死的菜单结构），再补建商城客服账号 */
  async onModuleInit() {
    const count = await this.menuRepository.count();
    if (count === 0) {
      await this.seed(this.DEFAULT_MENUS);
    }
    await this.seedCustomerServiceAccount();
  }

  /**
   * 侧边栏可见树。
   * 普通管理员（menusVisibleIds=null）看全量；配了可见菜单集合的账号（如客服）只看那几项。
   */
  async treeForSidebar(currentUserId: number) {
    const user = await this.userRepository.findOne({
      where: { id: currentUserId },
      select: ['id', 'menusVisibleIds'],
    });
    const allowed = user?.menusVisibleIds ?? null;
    return this.getTree(true, allowed);
  }

  /** 管理端「菜单管理」页：全量树（含隐藏项，供配置） */
  async treeForAdmin(currentUserId: number) {
    await this.assertAdmin(currentUserId);
    return this.getTree(false);
  }

  /**
   * 商城客服账号。可见菜单通过 MENU_VISIBLE_SELECTORS 描述（见下），
   * 命中集合的节点连同整棵子树一并显示；创建 / 已存在两种情况都统一写入该集合。
   *
   * 选择器按「分组用 label、叶子用 path」查找菜单表里的 id：
   * 授了分组 → 整组子树带出；授了叶子 → 只挂出该叶子（其上级分组因「含可见子项」被保留）。
   */
  private MENU_VISIBLE_SELECTORS: { label?: string; path?: string }[] = [
    { path: '/admin/dashboard' }, // 仪表盘
    { label: '消息中心' },
    { label: '售后管理' },
    // 商品管理分组按「子项逐个授」而非整组：只授 4 个子项，商品列表自然被剔除。
    { path: '/admin/home-settings' }, // 首页运营
    { path: '/admin/flash-sale' }, // 限时秒杀
    { path: '/admin/reviews' }, // 评价管理
    { path: '/admin/brands' }, // 品牌管理
    // 用户管理同理：只授这 3 个叶子，普通用户/商家/店员管理/管理员不在集合里、不会带出。
    { path: '/admin/merchant-applications' }, // 商家申请
    { path: '/admin/unban-applications' }, // 解禁申请
    { path: '/admin/real-name-verifications' }, // 实名认证
  ];

  private CUSTOMER_SERVICE = {
    username: 'kefu',
    password: 'kefu123456',
    nickname: '商城客服',
    realName: '商城客服',
    phone: '13800000000',
    email: 'kefu@youpin.dev',
    bio: '商城官方客服，负责处理订单售后与平台消息反馈。',
  };

  /** 把可见菜单选择器解析成菜单表里的实际 id 集合（找不到的跳过） */
  private async resolveCustomerVisibleMenuIds(): Promise<number[]> {
    const ids: number[] = [];
    for (const sel of this.MENU_VISIBLE_SELECTORS) {
      const row = await this.menuRepository.findOne({
        where: sel.label ? { label: sel.label } : { path: sel.path },
        select: ['id'],
      });
      if (row) ids.push(row.id);
    }
    return ids;
  }

  private async seedCustomerServiceAccount() {
    const cs = this.CUSTOMER_SERVICE;
    const { username } = cs;
    const menusVisibleIds = await this.resolveCustomerVisibleMenuIds();

    const existing = await this.userRepository.findOne({
      where: { username },
      select: ['id'],
    });
    if (existing) {
      // 号已存在（此前已建过）：刷新资料字段 + 可见菜单集合，让菜单配置的改动对老号也生效。
      await this.userRepository.update(
        existing.id,
        {
          nickname: cs.nickname,
          realName: cs.realName,
          phone: cs.phone,
          email: cs.email,
          bio: cs.bio,
          isSubscribed: true,
          menusVisibleIds,
        } as any, // 不动用户名/密码/角色
      );
      console.log(
        `[Menus] 已刷新商城客服账号 ${username}（侧边栏显示 ${menusVisibleIds.length} 个菜单块）`,
      );
      return;
    }

    try {
      const password = await bcrypt.hash(cs.password, 10);
      const user = this.userRepository.create({
        username,
        password,
        nickname: cs.nickname,
        realName: cs.realName,
        phone: cs.phone,
        email: cs.email,
        bio: cs.bio,
        isSubscribed: true,
        role: 'admin',
        isActive: true,
        registerMethod: 'admin_create',
        menusVisibleIds,
      });
      await this.userRepository.save(user);
      console.log(
        `[Menus] 已创建商城客服账号 ${username}（侧边栏仅显示 ${menusVisibleIds.length} 个菜单块）`,
      );
    } catch (e) {
      // 建号失败不能影响启动：菜单/账号又不是启动的硬前提
      console.error('[Menus] 商城客服账号创建失败（不影响启动）:', e);
    }
  }

  /** 编辑菜单属性；隐藏时把该菜单的整棵子树一起隐藏 */
  async update(id: number, dto: Partial<Menu>, currentUserId: number) {
    await this.assertAdmin(currentUserId);
    const menu = await this.menuRepository.findOne({ where: { id } });
    if (!menu) throw new NotFoundException('菜单不存在');

    const patch: Partial<Menu> = {};
    if (dto.label !== undefined) patch.label = dto.label;
    if (dto.icon !== undefined) patch.icon = dto.icon;
    if (dto.parentId !== undefined) patch.parentId = dto.parentId;
    if (dto.sort !== undefined) patch.sort = dto.sort;
    if (dto.visible !== undefined) patch.visible = dto.visible;
    Object.assign(menu, patch);
    await this.menuRepository.save(menu);

    // 隐藏要连坐子项：否则父级藏了、子项还在配置列表里显得很怪
    if (dto.visible === false) {
      const descendantIds = await this.collectDescendantIds(id);
      if (descendantIds.length) {
        await this.menuRepository.update(descendantIds, { visible: false });
      }
    }
    return menu;
  }

  /** 删除菜单：连同整棵子树一起删除（管理菜单，删了就永久没了） */
  async delete(id: number, currentUserId: number) {
    await this.assertAdmin(currentUserId);
    const menu = await this.menuRepository.findOne({ where: { id } });
    if (!menu) throw new NotFoundException('菜单不存在');
    const idsToDelete = [...(await this.collectDescendantIds(id)), id];
    await this.menuRepository.delete(idsToDelete);
    return { deleted: idsToDelete.length };
  }

  /** 批量重排：按数组顺序把 sort 依次赋 0..n-1 */
  async reorder(ids: number[], currentUserId: number) {
    await this.assertAdmin(currentUserId);
    await this.menuRepository.manager.transaction(async (em) => {
      for (let i = 0; i < ids.length; i++) {
        await em.update(Menu, ids[i], { sort: i });
      }
    });
    return { updated: ids.length };
  }

  // ---------------- 内部 ---------------

  /** 全部行按 sort 取回，内存构树；onlyVisible=true 时递归剔除隐藏节点 */
  private async getTree(
    onlyVisible: boolean,
    allowedIds: number[] | null = null,
  ): Promise<MenuTreeNode[]> {
    const rows = await this.menuRepository.find({ order: { sort: 'ASC' } });
    return this.buildTree(rows, null, onlyVisible, allowedIds);
  }

  private buildTree(
    rows: Menu[],
    parentId: number | null,
    onlyVisible: boolean,
    allowedIds: number[] | null,
    inheritAllowed: boolean = false,
  ): MenuTreeNode[] {
    const allowed = allowedIds ? new Set(allowedIds) : null;
    return rows
      .filter((r) => (r.parentId ?? null) === parentId)
      .filter((r) => !onlyVisible || r.visible)
      .map((r) => {
        // 命中白名单、或已随上级进入集合（inheritAllowed）的节点，整棵子树全保留；
        // 这也是「授了分组 → 分组下的子项一并可见」的关键：主车账号 menVisibleIds 里存的是
        // 分组 id（消息中心 / 售后管理），子项 id 并不在集合里，若继续用集合收敛，子项会被
        // 逐个删掉、整组只剩空壳（点了没反应 / 内容不全）。
        const subtreeOpen = allowed ? allowed.has(r.id) || inheritAllowed : true;
        return {
          id: r.id,
          label: r.label,
          path: r.path,
          icon: r.icon,
          sort: r.sort,
          visible: r.visible,
          children: this.buildTree(rows, r.id, onlyVisible, allowedIds, subtreeOpen),
        };
      })
      // 账号限定可见菜单时：保留「在集合里的」与其「含可见子项的上级分组」，
      // 让限定账号看到的分组树结构仍是完整的（如「售后管理」整组带出三个子项）。
      // 上级分组自己不在集合里、且子树里也没有任何被授权节点时才被裁掉。
      .filter(
        (node) =>
          !allowed ||
          allowed.has(node.id) ||
          inheritAllowed ||
          node.children.length > 0,
      );
  }

  /** BFS 收集某菜单的全部后裔 id（不含自身） */
  private async collectDescendantIds(id: number): Promise<number[]> {
    const all = await this.menuRepository.find({ select: ['id', 'parentId'] });
    const result: number[] = [];
    const queue: number[] = [id];
    while (queue.length) {
      const pid = queue.shift()!;
      for (const row of all) {
        if ((row.parentId ?? null) === pid) {
          result.push(row.id);
          queue.push(row.id);
        }
      }
    }
    return result;
  }

  private async seed(nodes: MenuSeedNode[], parentId: number | null = null) {
    let sort = 0;
    for (const node of nodes) {
      const isGroup = !!node.children && node.children.length > 0;
      const menu = await this.menuRepository.save(
        this.menuRepository.create({
          label: node.label,
          path: isGroup ? null : node.path ?? null,
          icon: node.icon ?? null,
          parentId,
          sort: sort++,
          visible: true,
        }),
      );
      if (isGroup) {
        await this.seed(node.children!, menu.id);
      }
    }
  }

  private async assertAdmin(currentUserId: number): Promise<User> {
    const actor = await this.userRepository.findOne({
      where: { id: currentUserId },
    });
    if (!actor) throw new NotFoundException('用户不存在');
    if (actor.role !== 'admin') throw new BadRequestException('仅管理员可操作');
    return actor;
  }

  /**
   * 默认菜单：对齐原 AdminLayout 写死的结构，外加「系统管理 → 菜单管理」入口。
   * 系统文档只收敛到 2 级叶子（字段说明/系统日志），3 级配置小方块不落库。
   */
  private readonly DEFAULT_MENUS: MenuSeedNode[] = [
    { label: '仪表盘', path: '/admin/dashboard', icon: 'odometer' },
    {
      label: '用户管理',
      icon: 'user',
      children: [
        { label: '普通用户', path: '/admin/users?role=user' },
        { label: '商家', path: '/admin/users?role=merchant&isOwner=true' },
        { label: '店员管理', path: '/admin/users?role=merchant&isOwner=false' },
        { label: '管理员', path: '/admin/users?role=admin' },
        { label: '商家申请', path: '/admin/merchant-applications' },
        { label: '解禁申请', path: '/admin/unban-applications' },
        { label: '实名认证', path: '/admin/real-name-verifications' },
      ],
    },
    {
      label: '商品管理',
      icon: 'goods',
      children: [
        { label: '首页运营', path: '/admin/home-settings' },
        { label: '限时秒杀', path: '/admin/flash-sale' },
        { label: '商品列表', path: '/admin/products' },
        { label: '评价管理', path: '/admin/reviews' },
        { label: '品牌管理', path: '/admin/brands' },
      ],
    },
    {
      label: '消息中心',
      icon: 'chat',
      children: [
        { label: '聊天消息', path: '/admin/messages?tab=chat' },
        { label: '公告中心', path: '/admin/messages?tab=notice' },
      ],
    },
    { label: '优惠券', path: '/admin/coupons', icon: 'ticket' },
    { label: '订单管理', path: '/admin/orders', icon: 'list' },
    {
      label: '售后管理',
      icon: 'service',
      children: [
        { label: '订单售后', path: '/admin/aftersales' },
        { label: '举报管理', path: '/admin/product-reports' },
        { label: '意见反馈', path: '/admin/feedbacks' },
      ],
    },
    {
      label: '系统文档',
      icon: 'notebook',
      children: [
        { label: '字段说明', path: '/admin/docs' },
        { label: '系统日志', path: '/admin/logs' },
      ],
    },
    {
      label: '系统管理',
      icon: 'setting',
      children: [{ label: '菜单管理', path: '/admin/menus' }],
    },
  ];
}