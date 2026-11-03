import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { ShopFollowsService } from './shop-follows.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

/** JwtStrategy.validate 的返回结构 */
interface AuthedRequest {
  user: { id: number; username?: string };
}

@ApiTags('ShopFollows')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('shop-follows')
export class ShopFollowsController {
  constructor(private readonly followsService: ShopFollowsService) {}

  @Get(':merchantId')
  @ApiOperation({
    summary: '我有没有关注这家店 + 这家店的总关注数',
    description: '店铺详情页头部用；未登录会 401，前端应先判断登录态',
  })
  @ApiParam({ name: 'merchantId', example: 32 })
  status(
    @Req() req: AuthedRequest,
    @Param('merchantId') merchantId: string,
  ) {
    return this.followsService.status(req.user.id, Number(merchantId));
  }

  @Post(':merchantId')
  @ApiOperation({
    summary: '关注店铺（重复关注不会报错，直接返回已关注）',
  })
  follow(@Req() req: AuthedRequest, @Param('merchantId') merchantId: string) {
    return this.followsService.follow(req.user.id, Number(merchantId));
  }

  @Delete(':merchantId')
  @ApiOperation({ summary: '取消关注（没关注过也不报错）' })
  unfollow(@Req() req: AuthedRequest, @Param('merchantId') merchantId: string) {
    return this.followsService.unfollow(req.user.id, Number(merchantId));
  }

  @Get()
  @ApiOperation({
    summary: '我关注的店铺列表',
    description: '「我的 → 关注的店铺」用；带店名/头像，可直接跳店铺页',
  })
  mine(@Req() req: AuthedRequest) {
    return this.followsService.mine(req.user.id);
  }
}