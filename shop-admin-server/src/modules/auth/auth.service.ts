import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryDeepPartialEntity, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { randomMerchantCode } from '../../common/utils/merchant-code.util';
import {
  isShopOwner,
  normalizeStaffPermissions,
} from '../../common/utils/staff-permissions.util';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ClientType } from './dto/client-type.enum';
import { AuthUserVo, LoginResponseVo } from './vo/auth.vo';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { SmsLoginDto } from './dto/sms-login.dto';
import {
  smsCodeStore,
  randomSmsCode,
  SMS_CODE_TTL_MS,
  SMS_RESEND_GAP_MS,
  SMS_MAX_TRIES,
} from './sms-code.store';
import { User } from '../users/entities/user.entity';
import { MerchantApplication } from '../merchant-applications/entities/merchant-application.entity';
import { MerchantApplicationsService } from '../merchant-applications/merchant-applications.service';
import { MessagesService } from '../messages/messages.service';
import { CouponsService } from '../coupons/coupons.service';
import { BusinessCode, ResponseWrapper } from '../../common/responses';
import { BusinessException } from '../../common/exceptions';

/**
 * 门店坐标归一：能转成有限数字才留下，否则按「没定位」处理（存 null）。
 * 不做 0 / 0 的特判 —— (0,0) 是外海上的一点，`buildShopLocation` 那边已经会
 * 把它判成未定位，这里再挡一道只是把边界藏起来。
 */
const toStoreCoord = (v: number | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    // 入驻申请审核通过后生成的专属注册码：解析 + 注册成功后核销
    private readonly merchantApplicationsService: MerchantApplicationsService,
    // 新用户注册成功后写「欢迎平台通知」用
    private readonly messagesService: MessagesService,
    // 新用户注册成功后自动派发「新客专享券」进他的券包用
    private readonly couponsService: CouponsService,
    // 注销账号时要在同一个事务里清掉购物车 / 收藏 / 地址等个人数据
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Account and password login
   *
   * 账号端隔离：根据 clientType 校验账号角色，三端账号互不相通
   *  - clientType='admin'    ：仅 role='admin'    的后台管理员账号可登录管理后台
   *  - clientType='merchant' ：仅 role='merchant' 的商家账号可登录商家端
   *  - clientType='user'     ：仅 role='user'     的普通用户账号可登录用户端
   */
  async login(dto: LoginDto): Promise<LoginResponseVo> {
    const clientType = dto.clientType ?? ClientType.USER;

    // Find user by username or email
    const user = await this.userRepository.findOne({
      where: [{ username: dto.username }, { email: dto.username }],
    });
    if (!user) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(dto.password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    // 已注销：账号被匿名化后用户名也变了，这里仍显式拦一道，提示才是人话
    if (user.deletedAt) {
      throw new UnauthorizedException('该账号已注销，无法登录');
    }

    // Check if user is active
    if (!user.isActive) {
      // 被封禁的商家：回一个**独立业务码 2002**，并把封禁理由一起带上。
      //
      // 为什么不沿用下面的通用 401：401 会被映射成 1002，而两个前端都把 1002
      // 当成「登录态失效」——商家端 request.js 会直接清 token 并跳登录页，
      // 于是「账号被封禁」的提示刚弹出就被整页刷新冲掉，更别说让商家填解禁申请了。
      // 2002 不触发登出，商家端据此在登录页弹出「提交解禁申请」对话框。
      //
      // 只在「商家端登录 + 商家账号」时这么回；管理员/普通用户账号的停用
      // 仍旧走通用文案，不暴露多余信息。
      if (
        user.role === 'merchant' &&
        clientType === ClientType.MERCHANT
      ) {
        throw new BusinessException(
          BusinessCode.ACCOUNT_DISABLED,
          '账号已被封禁，请提交解禁申请',
          {
            banned: true,
            userId: user.id,
            banReason: user.banReason,
            bannedAt: user.bannedAt,
          },
        );
      }
      throw new UnauthorizedException('账号已被禁用');
    }

    // 端隔离校验：三端账号互不相通
    if (clientType === ClientType.ADMIN && user.role !== 'admin') {
      throw new UnauthorizedException('该账号无权访问后台，请使用后台管理员账号登录');
    }
    if (clientType === ClientType.MERCHANT && user.role !== 'merchant') {
      throw new UnauthorizedException('该账号无权访问商家端，请使用商家账号登录');
    }
    if (clientType === ClientType.USER && user.role !== 'user') {
      if (user.role === 'admin') {
        throw new UnauthorizedException('该账号为后台管理员账号，请到管理后台端登录');
      }
      throw new UnauthorizedException('该账号为商家账号，请到商家端登录');
    }

    // Update last login time
    await this.userRepository.update(user.id, { lastLoginAt: new Date() });

    // Generate JWT token
    const payload = { sub: user.id, username: user.username };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      expiresIn: 7200,
      user: {
        id: user.id,
        username: user.username,
        avatar: user.avatar,
        role: user.role,
        merchantId: this.scopeMerchantId(user),
        // 商家端据此渲染「店员管理」入口、并按权限过滤侧边菜单（详见 staffScope）
        ...this.staffScope(user),
      },
    };
  }

  /**
   * 发送短信验证码（手机号登录 / 注册共用）。
   *
   * 现在没接短信服务商：非生产环境把验证码放在响应里（`devCode`）回给前端，
   * 登录页直接 toast 出来，省得开发时去翻服务器日志。
   * 接上真短信后把 `console.log` 那段换成 SDK 调用、并让 `devCode` 恒为
   * undefined 即可 —— 存储与校验逻辑都不用动。
   */
  async sendSmsCode(
    phone: string,
  ): Promise<{ expiresIn: number; resendIn: number; devCode?: string }> {
    smsCodeStore.sweep();

    // 60 秒重发间隔：算的是「距离上次发送」，与验证码记录分开存，
    // 否则登录成功删掉验证码后限流就失效了
    const waited = smsCodeStore.msSinceLastSent(phone);
    if (waited < SMS_RESEND_GAP_MS) {
      const left = Math.ceil((SMS_RESEND_GAP_MS - waited) / 1000);
      throw new BadRequestException(`请 ${left} 秒后再获取验证码`);
    }

    const code = randomSmsCode();
    smsCodeStore.set(phone, code);

    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    if (isProd) {
      // TODO: 接入短信服务商后在这里真正下发；当前生产环境未接，仅记日志
      console.warn(`[SMS] 生产环境未接入短信服务商，${phone} 的验证码未下发`);
    } else {
      console.log(`[SMS] ${phone} -> ${code}`);
    }

    return {
      expiresIn: SMS_CODE_TTL_MS / 1000,
      resendIn: SMS_RESEND_GAP_MS / 1000,
      devCode: isProd ? undefined : code,
    };
  }

  /**
   * 手机号 + 短信验证码登录。
   *
   * 手机号没注册过就**自动建号**（与《用户协议》「未注册手机号验证后自动创建账号」一致）。
   * 建出来的账号只有手机号，密码是随机串（用户不知道，也就无法走密码登录），
   * 后续可以在「设置」里补密码。
   */
  async smsLogin(dto: SmsLoginDto): Promise<LoginResponseVo> {
    const phone = String(dto.phone || '').trim();
    const input = String(dto.code || '').trim();

    const rec = smsCodeStore.get(phone);
    if (!rec) {
      throw new BadRequestException('验证码已失效，请重新获取');
    }
    if (rec.expiresAt <= Date.now()) {
      smsCodeStore.remove(phone);
      throw new BadRequestException('验证码已过期，请重新获取');
    }
    if (rec.tries >= SMS_MAX_TRIES) {
      smsCodeStore.remove(phone);
      throw new BadRequestException('验证码错误次数过多，请重新获取');
    }
    if (rec.code !== input) {
      // 计数放在抛错之前：否则用户无限次试，6 位数字是能被穷举的
      rec.tries += 1;
      const left = SMS_MAX_TRIES - rec.tries;
      throw new BadRequestException(
        left > 0 ? `验证码不正确，还可尝试 ${left} 次` : '验证码错误次数过多，请重新获取',
      );
    }
    // 一次性：校验通过立刻作废，同一个码不能登录两次
    smsCodeStore.remove(phone);

    // 先按手机号找，再按用户名找 —— 老账号注册时可能把手机号当用户名填过
    let user = await this.userRepository.findOne({
      where: [{ phone }, { username: phone }],
    });
    if (!user) {
      user = await this.createUserByPhone(phone);
    }

    // 以下判定与 login() 保持同一套口径与文案
    if (user.deletedAt) {
      throw new UnauthorizedException('该账号已注销，无法登录');
    }
    if (!user.isActive) {
      throw new UnauthorizedException('账号已被禁用');
    }
    if (user.role !== 'user') {
      if (user.role === 'admin') {
        throw new UnauthorizedException('该账号为后台管理员账号，请到管理后台端登录');
      }
      throw new UnauthorizedException('该账号为商家账号，请到商家端登录');
    }

    await this.userRepository.update(user.id, { lastLoginAt: new Date() });
    const accessToken = this.jwtService.sign({
      sub: user.id,
      username: user.username,
    });

    return {
      accessToken,
      expiresIn: 7200,
      user: {
        id: user.id,
        username: user.username,
        avatar: user.avatar,
        role: user.role,
        merchantId: this.scopeMerchantId(user),
        ...this.staffScope(user),
      },
    };
  }

  /**
   * 手机号首次登录时建号。
   *
   * 用户名直接取手机号：能走到这里说明前面按 `username = phone` 没查到，
   * 这个用户名是空的。并发下仍可能撞唯一索引，那就再查一次、复用对方刚建好的账号。
   */
  private async createUserByPhone(phone: string): Promise<User> {
    const password = await bcrypt.hash(randomBytes(16).toString('hex'), 10);
    const user = this.userRepository.create({
      username: phone,
      password,
      phone,
      isActive: true,
      role: 'user',
      registerMethod: 'phone',
    });

    try {
      await this.userRepository.save(user);
    } catch (e) {
      const again = await this.userRepository.findOne({
        where: [{ phone }, { username: phone }],
      });
      if (again) return again;
      throw e;
    }

    // 与 register() 对齐：新用户补欢迎通知 + 新客券。
    // 两者都**不能**让登录失败 —— 账号已经落库了。
    try {
      await this.messagesService.sendWelcomeNotification(user.id);
    } catch (e) {
      console.error('[Auth] 手机号自动注册：欢迎通知发送失败（不影响登录）:', e);
    }
    try {
      const granted = await this.couponsService.grantToNewUser(user.id);
      if (granted > 0) {
        console.log(`[Auth] 手机号自动注册用户 ${user.id} 发放新客券 ${granted} 张`);
      }
    } catch (e) {
      console.error('[Auth] 手机号自动注册：新客券发放失败（不影响登录）:', e);
    }

    return user;
  }

  /**
   * 登录 / profile 都要带上的「店员身份」两件套。
   *
   * - `isOwner`：是否店主。员工账号 false —— 「店员管理」这类入口只给店主。
   * - `permissions`：员工的功能权限（null = 未分配 = 全部）。店主恒 null，
   *   因为店主天然拥有全部权限、也不该被自己的权限数组限制。
   *
   * 为什么不在前端自己推：判定「是否店主」要拿 `merchantId` 跟自己的 id 比，
   * 而前端登录时存进 localStorage 的 `merchantId` 是**作用域 id**（店主与员工
   * 存的都是店主 id），比不出来 —— 必须由服务端给一个明确答案。
   */
  private staffScope(user: User): {
    isOwner: boolean;
    permissions: string[] | null;
  } {
    const owner = isShopOwner(user);
    return {
      isOwner: owner,
      permissions: owner ? null : normalizeStaffPermissions(user.permissions),
    };
  }

  /**
   * 找回密码：用「管理员发放的验证码」把密码换成新的。
   *
   * 账号识别与端隔离都跟登录保持同一套（用户名或邮箱 + role 判定），
   * 否则会出现「登录时说这账号不属于用户端、找回却能把它的密码改掉」这种矛盾。
   *
   * ⚠ 验证码一次性：改成功立刻连同过期时间一起清空。
   * ⚠ 校验顺序是「账号 → 启用状态 → 角色 → 有无码/是否过期 → 码是否正确」，
   *   报错逐级具体，用户能自己判断下一步该找谁，而不是一律「失败」。
   */
  async resetPassword(
    dto: ResetPasswordDto,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const account = dto.account.trim();

    const user = await this.userRepository.findOne({
      where: [{ username: account }, { email: account }],
    });
    if (!user) {
      throw new BadRequestException('账号不存在，请检查用户名或邮箱');
    }
    if (!user.isActive) {
      throw new BadRequestException('账号已被禁用，请联系管理员');
    }
    if (user.role !== 'user') {
      throw new BadRequestException(
        user.role === 'admin'
          ? '该账号为后台管理员账号，请到管理后台找回'
          : '该账号为商家账号，请到商家端找回',
      );
    }
    if (!user.resetCode || !user.resetCodeExpiresAt) {
      throw new BadRequestException('该账号还没有重置验证码，请联系管理员获取');
    }
    if (new Date(user.resetCodeExpiresAt).getTime() < Date.now()) {
      throw new BadRequestException('验证码已过期，请重新向管理员索取');
    }
    if (user.resetCode !== dto.code.trim()) {
      throw new BadRequestException('验证码不正确，请核对后重试');
    }

    user.password = await bcrypt.hash(dto.newPassword, 10);
    // 一次性：用过即作废
    user.resetCode = null;
    user.resetCodeExpiresAt = null;
    await this.userRepository.save(user);

    return ResponseWrapper.success(
      { id: user.id, username: user.username },
      '密码已重置，请用新密码登录',
    );
  }

  /**
   * 登录态修改密码：验证原密码 → 写入新密码哈希。
   * 全角色可用（商家/店员/普通用户），管理员账号也走这里。
   * 成功后前端应清掉登录态强制重新登录（旧 Token 不吊销，主动退出更稳）。
   */
  async changePassword(currentUserId: number, dto: ChangePasswordDto) {
    const user = await this.userRepository.findOne({ where: { id: currentUserId } });
    if (!user) {
      throw new UnauthorizedException('登录态已失效，请重新登录');
    }
    const oldOk = await bcrypt.compare(dto.oldPassword, user.password);
    if (!oldOk) {
      throw new BadRequestException('原密码不正确，请核对后重试');
    }
    if (dto.oldPassword === dto.newPassword) {
      throw new BadRequestException('新密码不能与原密码相同');
    }
    user.password = await bcrypt.hash(dto.newPassword, 10);
    await this.userRepository.save(user);
    return ResponseWrapper.success(
      { id: user.id, username: user.username },
      '密码已修改，请重新登录',
    );
  }

  /**
   * 小程序微信登录
   * 简化实现：使用 code 作为用户标识
   * 实际生产环境应调用微信 API 获取 openid
   */
  async wechatLogin(
    code: string,
    nickname?: string,
    avatar?: string,
  ): Promise<LoginResponseVo> {
    // 使用 code 的 hash 作为唯一标识（简化实现）
    const openid = `wx_${Buffer.from(code).toString('base64').substring(0, 20)}`;

    // 查找是否已存在该微信用户
    let user = await this.userRepository.findOne({
      where: { openid },
    });

    if (!user) {
      // 创建新用户
      user = this.userRepository.create({
        username: `user_${openid.substring(0, 10)}_${Date.now()}`,
        password: '', // 微信用户不需要密码
        openid,
        nickname: nickname || '微信用户',
        avatar: avatar || undefined,
        role: 'user',
        isActive: true,
        isSubscribed: true,
        subscribeAt: new Date(),
        registerMethod: 'wechat',
      });
      await this.userRepository.save(user);
      // 新微信用户 = 注册，同样补一条欢迎平台通知，聊天框默认可见
      await this.messagesService.sendWelcomeNotification(user.id);
    } else {
      // 更新用户信息
      if (nickname || avatar) {
        await this.userRepository.update(user.id, {
          nickname: nickname || user.nickname,
          avatar: avatar || user.avatar,
          lastLoginAt: new Date(),
        });
      }
    }

    // Generate JWT token
    const payload = { sub: user.id, username: user.username };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      expiresIn: 7200,
      user: {
        id: user.id,
        username: user.nickname || user.username,
        avatar: user.avatar,
        role: user.role,
      },
    };
  }

  /**
   * Account registration
   *
   * 角色由服务端根据 clientType 强制设定，忽略客户端传入的 role：
   *  - clientType='admin'    → 注册为后台管理员账号（role='admin'），仅管理后台端调用
   *  - clientType='merchant' → 注册为商家账号（role='merchant'），仅商家端调用
   *  - clientType='user'     → 注册为普通用户账号（role='user'），仅用户端调用
   * 三端账号互不相通。
   */
  async register(dto: RegisterDto): Promise<AuthUserVo> {
    const clientType = dto.clientType ?? ClientType.USER;
    let role: 'admin' | 'merchant' | 'user' = 'user';
    if (clientType === ClientType.ADMIN) {
      role = 'admin';
    } else if (clientType === ClientType.MERCHANT) {
      role = 'merchant';
    } else {
      role = 'user';
    }

    // 商家端注册必须提供正确的注册码（admin / user 端不受影响）。
    // 返回值非空表示用的是「入驻申请通过后生成的专属码」，注册成功后要把它核销掉
    let grantedApplication: MerchantApplication | null = null;
    if (clientType === ClientType.MERCHANT) {
      grantedApplication = await this.assertMerchantRegisterCode(dto.registerCode);
    }

    // 用「入驻申请专属码」注册 = 开自己的店，注册出来的必须是**店主账号**：
    //   ① 手机号必须与申请时填的那个一致 —— 申请是在用户端某个账号下提交的，
    //      而这里要新建的是商家端账号，用户名/邮箱都对不上，手机号是唯一能把
    //      「申请人」认成「新店主」的锚点。不校验的话码一旦外传，谁捡到都能顶替开店。
    //   ② 不能再填商家码 —— 店主不该挂靠在别人的店下面当员工。
    if (grantedApplication) {
      this.assertApplicantPhone(grantedApplication, dto.phone);
      if (dto.merchantCode?.trim()) {
        throw new BadRequestException(
          '使用入驻专属注册码开店时无需填写商家码，请清空「商家码」一栏后重试',
        );
      }
    }

    // 商家码（选填）：填了就归属该商家，注册出的账号是「员工账号」，
    // merchantId 指向所属店主；不填则为独立商家（merchantId 保持 null）。
    const ownerId =
      clientType === ClientType.MERCHANT && dto.merchantCode?.trim()
        ? await this.resolveMerchantCodeOwner(dto.merchantCode)
        : null;

    // Check if username already exists
    const existingUser = await this.userRepository.findOne({
      where: { username: dto.username },
    });

    if (existingUser) {
      throw new ConflictException('用户名已存在');
    }

    // Check if email already exists
    if (dto.email) {
      const existingEmail = await this.userRepository.findOne({
        where: { email: dto.email },
      });
      if (existingEmail) {
        throw new ConflictException('邮箱已被使用');
      }
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(dto.password, 10);

    // 注册方式：先在本地定好再落库，避免 create() 里堆一串三元。
    // 商家分三种 -> 入驻申请专属码开店 / 商家码成为员工 / 独立商家注册码开店。
    let registerMethod: string;
    if (role === 'admin') {
      registerMethod = 'admin_create';
    } else if (role === 'merchant') {
      if (grantedApplication) registerMethod = 'merchant_apply';
      else if (ownerId) registerMethod = 'merchant_staff';
      else registerMethod = 'merchant_code';
    } else {
      registerMethod = 'password';
    }

    // Create new user（角色由 clientType 决定，不接受客户端直接指定）
    const user = this.userRepository.create({
      username: dto.username,
      password: hashedPassword,
      email: dto.email,
      phone: dto.phone,
      isActive: true,
      role,
      registerMethod,
      // 店主账号继承申请时填的「店铺名称」当店名（本项目约定：商家昵称 = 店铺名），
      // 这样用户端店铺页 / 管理端商家详情一上来就显示申请时那个名字，不必商家再手改。
      // 员工账号与全局码注册的独立商家没有申请单，保持为空。
      nickname: grantedApplication?.shopName?.trim() || undefined,
      // 实名：申请时填的那个真实姓名，开店后落到店主账号上（管理端核对身份用）。
      // 与上面的 nickname（店铺名）分开存 —— 实名不该覆盖店铺对外的展示名。
      // 老申请单（该字段上线前提交的）没有实名，保持 null。
      realName: grantedApplication?.realName?.trim() || undefined,
      // 员工账号：归属到「商家码」对应的店主；独立商家 / 申请通过的店主保持 null
      merchantId: ownerId ?? undefined,
    });

    await this.userRepository.save(user);

    // 专属注册码是一次性的：**用户真正落库之后**才核销。
    // 放在保存之前的话，注册因用户名重复等原因失败时码会被白白消耗掉。
    if (grantedApplication) {
      await this.merchantApplicationsService.markCodeUsed(
        grantedApplication,
        user.id,
      );
    }

    // 新用户(=user 角色)注册成功，补一条欢迎平台通知：
    // 让「平台通知」会话在聊天框默认可见、点开有内容。商家/管理员账号不需要。
    if (role === 'user') {
      await this.messagesService.sendWelcomeNotification(user.id);

      // 新客专享券自动到账：平台标了「自动发放」的券直接进他的券包，
      // 不用他自己在领券中心点一下（新客还不知道有券这事）。
      // ⚠ 发券失败**不能**让注册失败 —— 账号已经落库了，
      //   「注册成功但没券」比「注册失败」对用户友好，所以这里吞掉异常只记日志。
      try {
        const granted = await this.couponsService.grantToNewUser(user.id);
        if (granted > 0) {
          console.log(
            `[Auth] 新用户 ${user.id} 自动发放新客券 ${granted} 张`,
          );
        }
      } catch (e) {
        console.error('[Auth] 新客券自动发放失败（不影响注册）:', e);
      }
    }

    return {
      id: user.id,
      username: user.username,
      avatar: user.avatar,
      role: user.role,
      merchantId: this.scopeMerchantId(user),
    };
  }

  /**
   * 有效商家作用域：店主 = 自己的 id，员工账号 = 所属店主 id。
   * 非商家账号返回 null（前端据此判断「当前账号是否在管店」）。
   */
  private scopeMerchantId(user: User): number | null {
    if (user.role !== 'merchant') return null;
    return user.merchantId ?? user.id;
  }

  /**
   * 专属注册码 ↔ 申请人手机号 的绑定校验。
   *
   * 报错里给**脱敏**后的申请手机号（138****0000）：申请人自己一看就明白该填哪个号，
   * 而码万一外传，捡到的人也拿不到完整号码。
   */
  private assertApplicantPhone(
    application: MerchantApplication,
    phone: string,
  ): void {
    const expected = application.phone?.trim();
    // 历史数据（本字段上线前的老单子）没留手机号时不堵死，放行注册
    if (!expected) return;
    if (phone?.trim() === expected) return;
    throw new BadRequestException(
      `手机号与入驻申请时填写的不一致。该注册码绑定的申请手机号为 ${this.maskPhone(expected)}，请填写一致的手机号`,
    );
  }

  /** 手机号脱敏：保留前 3 位与后 4 位，中间打码 */
  private maskPhone(phone: string): string {
    const value = phone.trim();
    if (value.length < 7) return value;
    return `${value.slice(0, 3)}****${value.slice(-4)}`;
  }

  /**
   * 把「商家码」解析成所属店主 id。
   *
   * 解析出来的是**根店主**：万一挂靠对象本身也是员工账号（merchantId 非空），
   * 取它的 merchantId，不会出现「员工的员工」这种二级嵌套。
   */
  private async resolveMerchantCodeOwner(rawCode: string): Promise<number> {
    const owner = await this.userRepository.findOne({
      where: { merchantCode: rawCode.trim() },
    });
    if (!owner || owner.role !== 'merchant') {
      throw new BadRequestException('商家码无效，请与商家核对后重试');
    }
    if (!owner.isActive) {
      throw new BadRequestException('该商家已被禁用，暂时无法加入');
    }
    return owner.merchantId ?? owner.id;
  }

  /**
   * 生成一个未被占用的商家码。
   *
   * 8 位、大写字母 + 数字，剔除 0/O/1/I/L 这些手抄、口头传达时容易认错的字符；
   * 循环重试兜住极小概率的碰撞（列上还有 unique 兜底）。
   */
  private async createUniqueMerchantCode(): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = randomMerchantCode();
      const exists = await this.userRepository.findOne({
        where: { merchantCode: code },
        select: ['id'],
      });
      if (!exists) return code;
    }
    throw new ServiceUnavailableException('商家码生成失败，请稍后重试');
  }

  /**
   * 取「有效商家」那条用户记录：店主就是自己，员工账号则是所属店主。
   *
   * 商家码属于**店**而不是**账号** —— 员工调这两个接口时也落到同一家店上，
   * 看到 / 生成的是同一个码，不会一间店冒出好几个码。
   */
  private async loadScopeMerchant(user: User): Promise<User> {
    const scopeId = this.scopeMerchantId(user);
    if (!scopeId) {
      throw new BadRequestException('只有商家账号才有商家码');
    }
    if (scopeId === user.id) return user;
    const owner = await this.userRepository.findOne({ where: { id: scopeId } });
    if (!owner) {
      throw new BadRequestException('所属商家不存在');
    }
    return owner;
  }

  /**
   * 读取本店的商家码（商家端「商家码」页用）。
   * 还没生成过时返回空串，前端据此展示「生成」按钮。
   */
  async getMyMerchantCode(
    currentUserId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const user = await this.userRepository.findOne({
      where: { id: currentUserId },
    });
    if (!user) {
      throw new UnauthorizedException('用户不存在');
    }
    const merchant = await this.loadScopeMerchant(user);
    return ResponseWrapper.success(
      {
        merchantCode: merchant.merchantCode ?? '',
        generated: Boolean(merchant.merchantCode),
        merchantName: merchant.nickname || merchant.username,
      },
      merchant.merchantCode ? '获取商家码成功' : '尚未生成商家码',
    );
  }

  /**
   * 生成本店的商家码（商家自助，与管理员那接口写的是同一个字段）。
   *
   * **只在还没生成过时允许**：商家码是这家店的固定标识，生成后不可更改 ——
   * 换一次码，所有还没注册的员工手上的旧码就全废了，所以不提供「重新生成」。
   * 已有码时直接拒绝（前端也不会再渲染生成按钮）。
   */
  async generateMyMerchantCode(
    currentUserId: number,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const user = await this.userRepository.findOne({
      where: { id: currentUserId },
    });
    if (!user) {
      throw new UnauthorizedException('用户不存在');
    }
    const merchant = await this.loadScopeMerchant(user);
    if (merchant.merchantCode) {
      throw new BadRequestException('本店已有商家码，生成后不可更改');
    }
    const code = await this.createUniqueMerchantCode();
    merchant.merchantCode = code;
    await this.userRepository.save(merchant);
    return ResponseWrapper.success({ merchantCode: code }, '商家码已生成');
  }

  /**
   * 校验商家注册码
   *
   * 两种来源，任一命中即可：
   *   ① 全局注册码（环境变量 MERCHANT_REGISTER_CODE）—— 所有商家共用，保持原样
   *   ② 「入驻申请通过」时生成的专属注册码 —— 一次性，用过即废（见 merchant-applications）
   *
   * 环境变量仍是**总开关**：没配置就视为「商家注册未开放」，连专属码也不放行，
   * 避免出现「配置缺失 = 无码也能注册」的漏洞。
   *
   * 返回值：用专属码时返回对应申请记录（供注册成功后核销），用全局码返回 null。
   */
  private async assertMerchantRegisterCode(
    code?: string,
  ): Promise<MerchantApplication | null> {
    const expected = this.configService.get<string>('MERCHANT_REGISTER_CODE');
    if (!expected) {
      throw new ServiceUnavailableException(
        '商家注册暂未开放：服务端未配置注册码',
      );
    }

    const input = code?.trim();
    if (input && input === expected.trim()) {
      return null;
    }

    if (input) {
      const application =
        await this.merchantApplicationsService.findUsableByCode(input);
      if (application) return application;
    }

    throw new BadRequestException('注册码不正确');
  }

  /**
   * 读取商家注册码（供管理后台展示、分发给商家）
   *
   * 同样来自环境变量 MERCHANT_REGISTER_CODE。
   * 未配置时 enabled=false，前端据此提示「商家注册未开放」。
   */
  getMerchantRegisterCode(): { registerCode: string; enabled: boolean } {
    const code = this.configService.get<string>('MERCHANT_REGISTER_CODE');
    return {
      registerCode: code || '',
      enabled: Boolean(code && code.trim()),
    };
  }

/**
 * Get current logged-in user info
 */
  async profile(userId: number): Promise<AuthUserVo> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new UnauthorizedException('用户不存在');
    }

    return {
      id: user.id,
      username: user.username,
      nickname: user.nickname,
      // 实名（只有店主有）：入驻申请通过后注册开店时带入，商家端只读展示。
      // 不放进 UpdateProfileDto —— 实名不给自助改，要改只能找管理员
      realName: user.realName,
      avatar: user.avatar,
      role: user.role,
      merchantId: this.scopeMerchantId(user),
      // 联系方式三件套：商家端「设置 → 个人信息」拿它们回填表单
      // （登录响应刻意不带，省得每次登录都多吐一份资料）
      phone: user.phone,
      email: user.email,
      address: user.address,
      /* 店铺资料三件套：商家端「店铺设置」靠它们回填表单（省 / 市 / 详细地址）。
       * 完整地址 = province + city + storeAddress，与 UsersService#buildShopLocation
       * 拼买家端店铺页那一格用的是同一套口径 —— 两边口径必须一致，
       * 否则设置页存的与买家端显示的会对不上。 */
      storeAddress: user.storeAddress ?? null,
      // 门店坐标（地图选点）。原值透出 —— 该由展示侧去纠正 / 判断有没有定位，
      // 这里改数值会让设置页以为自己存的坐标被悄悄动了
      latitude: user.latitude ?? null,
      longitude: user.longitude ?? null,
      /* 店铺证照与经营信息：商家端「店铺信息」页回填表单用。
       * ⚠ 营业执照 / 统一社会信用代码属于敏感证照，**只在这个私有 profile 里返回给本人**，
       * 买家端公开的 /products/shop/:id 接口不带 —— 别以为存了就等于对外展示了。 */
      businessLicense: user.businessLicense ?? null,
      creditCode: user.creditCode ?? null,
      openTime: user.openTime ?? null,
      closeTime: user.closeTime ?? null,
      // 账号是否被封禁（封禁 = isActive:false）。⚠ Token 里不带这个状态、
      // JwtStrategy 也不查库，所以**已登录的商家在账号被封禁后仍能继续用旧 token 访问**；
      // 商家端靠这个字段在首页横幅上提示「账号已被封禁，请提交解禁申请」。
      isActive: user.isActive,
      banReason: user.banReason,
      bannedAt: user.bannedAt,
      /* ===== 个人资料（买家端「我的信息」页）=====
       * birthday 是 date 类型，这里统一转成 YYYY-MM-DD：直接吐 Date 出去，
       * 前端拿到的是 ISO 串带时区，一不小心就少一天。
       */
      gender: user.gender ?? null,
      birthday: user.birthday ? new Date(user.birthday).toISOString().slice(0, 10) : null,
      bio: user.bio ?? null,
      country: user.country ?? null,
      province: user.province ?? null,
      city: user.city ?? null,
      district: user.district ?? null,
      isSubscribed: user.isSubscribed ?? true,
      // 微信绑定状态只透布尔值，openid 本身不外露
      wechatBound: !!user.openid,
      // 商家端每次进页面都要用它刷新菜单与权限（店主改了店员权限后，
      // 店员下一次打开任意页面就会生效，不必重新登录）
      ...this.staffScope(user),
    };
  }

  /**
   * 更新当前登录账号的个人信息（商家端「设置 → 个人信息」）。
   *
   * 只碰「资料」四件套：名称 / 手机号 / 邮箱 / 地址。**刻意不做**的几件事：
   *  - 不改 `role` / `merchantId` / `permissions`：这些是身份与授权，得走管理员
   *    或店主那条线，不能让人自助提权；
   *  - 不改 `isActive`：封禁 / 解封只有管理员能操作（见 UsersService.banMerchant）；
   *  - 不改密码：改密得先验旧密码，是条独立路径 —— 否则「拿到一个有效 token
   *    就能直接换密码」，等于少了一道确认。
   *
   * 字段语义：**不传 = 保持原值，传空串 = 清空**（统一转 null）。
   * `email` 是 unique 列，空串若原样入库，第二个清空邮箱的账号会撞
   * `Duplicate entry ''`。
   */
  async updateProfile(
    userId: number,
    dto: UpdateProfileDto,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('用户不存在');
    }

    // 邮箱预先查重：撞 unique 索引时 TypeORM 抛的是数据库层的 ER_DUP_ENTRY
    // （透出去就是 500），这里换成人话
    let nextEmail: string | null | undefined;
    if (dto.email !== undefined) {
      nextEmail = dto.email.trim() || null;
      if (nextEmail && nextEmail !== user.email) {
        const taken = await this.userRepository.findOne({
          where: { email: nextEmail },
          select: ['id'],
        });
        if (taken && taken.id !== user.id) {
          throw new BadRequestException('该邮箱已被其他账号使用');
        }
      }
    }

    // 实体里这几列都是 `nullable: true`，但类型声明写成了 string（同 email/phone
    // 的历史写法），直接赋 null 过不了 strictNullChecks；用 Object.assign 按列名
    // 覆盖，与 UsersService.update 的做法一致
    const patch: Record<string, string | number | Date | null> = {};
    if (dto.nickname !== undefined) patch.nickname = dto.nickname.trim() || null;
    if (dto.phone !== undefined) patch.phone = dto.phone.trim() || null;
    if (dto.address !== undefined) patch.address = dto.address.trim() || null;
    if (nextEmail !== undefined) patch.email = nextEmail;
    // 店铺地址（买家端店铺页用）。留空 = 清空项，语义与 address 一致：
    // 不传才保持原值，传空串表示这家店不展示地址
    if (dto.storeAddress !== undefined) {
      patch.storeAddress = dto.storeAddress.trim() || null;
    }
    // 门店坐标（地图选点）。传 null = 清除定位；NaN 一律按「没定位」处理，
    // 免得脏坐标落到 double 列里再靠 buildShopLocation 反向纠。
    if (dto.latitude !== undefined) patch.latitude = toStoreCoord(dto.latitude);
    if (dto.longitude !== undefined) patch.longitude = toStoreCoord(dto.longitude);

    // 个人资料（买家端「我的信息」页）
    if (dto.gender !== undefined) patch.gender = dto.gender.trim() || null;
    if (dto.bio !== undefined) patch.bio = dto.bio.trim() || null;
    if (dto.country !== undefined) patch.country = dto.country.trim() || null;
    if (dto.province !== undefined) patch.province = dto.province.trim() || null;
    if (dto.city !== undefined) patch.city = dto.city.trim() || null;
    if (dto.district !== undefined) patch.district = dto.district.trim() || null;
    if (dto.avatar !== undefined) patch.avatar = dto.avatar.trim() || null;
    // birthday 列是 date 类型，得给 Date；空串 = 清空（DTO 已允许空串）
    if (dto.birthday !== undefined) {
      patch.birthday = dto.birthday.trim() ? new Date(dto.birthday) : null;
    }

    // 店铺证照与经营信息（商家端「店铺信息」页）。空串 = 清空，语义与上一致。
    if (dto.businessLicense !== undefined) {
      patch.businessLicense = dto.businessLicense.trim() || null;
    }
    if (dto.creditCode !== undefined) {
      patch.creditCode =
        dto.creditCode.toUpperCase().trim().replace(/\s+/g, '') || null;
    }
    if (dto.openTime !== undefined) patch.openTime = dto.openTime.trim() || null;
    if (dto.closeTime !== undefined) patch.closeTime = dto.closeTime.trim() || null;

    Object.assign(user, patch);
    await this.userRepository.save(user);

    // 回包沿用 profile 的形状：前端保存后要拿它刷新表单和顶栏名称，
    // 免得再多打一次接口、两边结构还对不齐
    return ResponseWrapper.success(await this.profile(userId), '个人信息已更新');
  }

  /**
   * Validate user by ID (for JWT strategy)
   */
  async validateUser(userId: number): Promise<User | null> {
    return this.userRepository.findOne({ where: { id: userId } });
  }

  /**
   * 用户自助注销账号。
   *
   * 为什么是「停用 + 匿名化」而不是 DELETE 掉 users 这一行：
   *   订单、售后单、会话记录都挂着 userId，删行会让商家的历史单据变成查不到买家的孤儿；
   *   而地址簿、购物车这些纯属个人隐私，注销时必须清干净。所以两件事分开做：
   *     · users 行保留（id 不变）→ 历史单据仍然完整，但身份证信息全部抹掉；
   *     · 用户名改成唯一的「已注销_<id>_<时间戳>」→ 原用户名可以被重新注册；
   *     · 密码换成随机串 → 即使有人知道旧密码也登不进来；
   *     · deletedAt 打标 → 登录被拒、已签发的 token 立即失效（见 JwtStrategy.validate）。
   *
   * 只放行普通买家账号：商家 / 管理员注销会牵连店铺数据与结算，必须走人工。
   */
  async deleteAccount(userId: number) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user || user.deletedAt) {
      // 幂等：重复点确认不该报错，直接当已注销
      return ResponseWrapper.success(null, '账号已注销');
    }
    if (user.role !== 'user') {
      throw new BadRequestException('商家/管理员账号不支持自助注销，请联系平台处理');
    }

    const stamp = new Date();
    const scrambled = await bcrypt.hash(randomBytes(16).toString('hex'), 10);

    // 实体里这些字段声明成 string（DB 可空），置 null 需要绕一下类型断言
    const patch = {
      username: `已注销_${user.id}_${stamp.getTime()}`,
      password: scrambled,
      email: null,
      phone: null,
      avatar: null,
      bio: null,
      birthday: null,
      points: 0,
      isActive: false,
      deletedAt: stamp,
    } as unknown as QueryDeepPartialEntity<User>;

    await this.dataSource.transaction(async (m) => {
      await m.update(User, user.id, patch);
      // 个人数据：地址簿含姓名/电话/门牌，是隐私里最硬的一块，必须删
      await m.delete('carts', { userId: user.id });
      await m.delete('favorites', { userId: user.id });
      await m.delete('shop_follows', { userId: user.id });
      await m.delete('user_coupons', { userId: user.id });
      await m.delete('addresses', { userId: user.id });
    });

    return ResponseWrapper.success(null, '账号已注销');
  }
}
