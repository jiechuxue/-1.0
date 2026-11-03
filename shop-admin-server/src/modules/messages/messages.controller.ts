import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MessagesService } from './messages.service';
import { CreateMessageDto } from './dto/create-message.dto';
import {
  ConversationKeyDto,
  QueryConversationDto,
} from './dto/conversation-key.dto';
import { BroadcastDto } from './dto/broadcast.dto';
import {
  AdminHistoryQueryDto,
  AdminReadDto,
  AdminReplyDto,
} from './dto/admin-message.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

/** JwtStrategy.validate 的返回结构 */
interface AuthedRequest {
  user: { id: number; username?: string };
}

@ApiTags('Messages')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('messages')
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get('merchants')
  @ApiOperation({
    summary: '商家列表',
    description: '用户端「联系客服」可切换的商家列表',
  })
  merchants() {
    return this.messagesService.merchants();
  }

  @Get('default-merchant')
  @ApiOperation({
    summary: '默认商家',
    description: '取该用户最近一次下单的商家；没有订单时回落到第一个商家',
  })
  defaultMerchant(@Query('userId') userId: string, @Req() req: AuthedRequest) {
    return this.messagesService.defaultMerchant(Number(userId), req.user.id);
  }

  @Get('conversations')
  @ApiOperation({
    summary: '会话列表（商家端）',
    description: '按用户分组，含用户名称、最后一条消息与未读条数，按最近活跃排序',
  })
  conversations(@Query() query: QueryConversationDto, @Req() req: AuthedRequest) {
    return this.messagesService.conversations(
      query.merchantId,
      query.limit,
      req.user.id,
    );
  }

  @Get('my-conversations')
  @ApiOperation({
    summary: '会话列表（用户端）',
    description: '按商家分组，含商家名称、最后一条消息与未读条数，按最近活跃排序',
  })
  myConversations(@Req() req: AuthedRequest) {
    return this.messagesService.myConversations(req.user.id);
  }

  @Get('unread-count')
  @ApiOperation({
    summary: '我的未读消息总数',
    description: '用户端底部 TabBar 聊天红点用：统计商家会话 + 平台通知的未读',
  })
  unreadCount(@Req() req: AuthedRequest) {
    return this.messagesService.unreadCount(req.user.id);
  }

  @Get('ai/status')
  @ApiOperation({
    summary: 'AI 客服状态',
    description: 'model=大模型应答 / kb=知识库兜底；同时返回平台客服账号 id（不含密钥）',
  })
  aiStatus() {
    return this.messagesService.aiStatus();
  }

  @Get('history')
  @ApiOperation({
    summary: '会话消息',
    description: '某个用户与某商家之间的消息，按时间正序返回',
  })
  history(@Query() query: ConversationKeyDto, @Req() req: AuthedRequest) {
    return this.messagesService.history(
      query.merchantId,
      query.userId,
      req.user.id,
    );
  }

  @Post()
  @ApiOperation({
    summary: '发送消息',
    description:
      '发送方与 senderRole 由登录态判定：商家账号发送时从 body 取 userId，其余账号发送时从 body 取 merchantId',
  })
  send(@Body() dto: CreateMessageDto, @Req() req: AuthedRequest) {
    return this.messagesService.send(dto, req.user.id);
  }

  @Patch('read')
  @ApiOperation({
    summary: '标记会话已读',
    description: '把「对方发来的」未读消息标成已读',
  })
  markRead(@Body() body: ConversationKeyDto, @Req() req: AuthedRequest) {
    return this.messagesService.markRead(
      body.merchantId,
      body.userId,
      req.user.id,
    );
  }

  @Get('admin-conversations')
  @ApiOperation({
    summary: '平台客服会话（管理端）',
    description:
      '消息中心 · 客服会话：列出所有给平台客服发过消息的买家会话（含未读），仅 admin 可调',
  })
  adminConversations(@Req() req: AuthedRequest) {
    return this.messagesService.adminConversations(req.user.id);
  }

  @Get('admin-history')
  @ApiOperation({
    summary: '平台客服会话详情（管理端）',
    description:
      '按「转人工」切成两段返回：list = 转人工之后（聊天框只显示这段）、aiList = 转人工之前买家与 AI 的对话，仅 admin 可调',
  })
  adminHistory(@Query() query: AdminHistoryQueryDto, @Req() req: AuthedRequest) {
    return this.messagesService.adminHistory(query.userId, req.user.id);
  }

  @Post('admin-reply')
  @ApiOperation({
    summary: '管理员手动回复平台客服会话',
    description: '以平台客服身份给某位买家回一条真人消息（merchant 侧，isAi=false），仅 admin 可调',
  })
  adminReply(@Body() dto: AdminReplyDto, @Req() req: AuthedRequest) {
    return this.messagesService.adminReply(dto, req.user.id);
  }

  @Post('admin-read')
  @ApiOperation({
    summary: '标记平台客服会话已读',
    description: '管理员打开某买家会话时，把买家发来的未读标成已读，仅 admin 可调',
  })
  adminRead(@Body() dto: AdminReadDto, @Req() req: AuthedRequest) {
    return this.messagesService.adminRead(dto, req.user.id);
  }

  @Post('broadcast')
  @ApiOperation({
    summary: '发送平台通知',
    description: '管理员选择发送对象后向全体目标账号广播一条系统通知',
  })
  broadcast(@Body() dto: BroadcastDto, @Req() req: AuthedRequest) {
    return this.messagesService.broadcast(dto, req.user.id);
  }

  @Get('broadcasts')
  @ApiOperation({
    summary: '平台通知历史',
    description: '管理员查看历史广播记录（含送达数）',
  })
  listBroadcasts(@Req() req: AuthedRequest) {
    return this.messagesService.listBroadcasts(req.user.id);
  }
}
