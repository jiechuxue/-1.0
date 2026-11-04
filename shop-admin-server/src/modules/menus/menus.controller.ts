import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { MenusService } from './menus.service';
import { UpdateMenuDto } from './dto/update-menu.dto';
import { ReorderMenusDto } from './dto/reorder-menus.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('Menus')
@Controller('menus')
export class MenusController {
  constructor(private readonly menusService: MenusService) {}

  /** 侧边栏可见树（登录即可，管理端用）——带每个账号自己的可见子集过滤 */
  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '侧边栏菜单（可见树，按账号过滤）' })
  sidebar(@CurrentUser('id') userId: number) {
    return this.menusService.treeForSidebar(userId);
  }

  /** 菜单管理页全量树（需管理员） */
  @Get('admin')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '菜单管理页全量树（含隐藏，需管理员）' })
  adminTree(@CurrentUser('id') userId: number) {
    return this.menusService.treeForAdmin(userId);
  }

  /** 批量重排（需管理员）——⚠ 必须放在 admin/:id 之前，否则 'reorder' 会被当成 :id */
  @Patch('admin/reorder')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '批量重排菜单顺序' })
  reorder(@Body() dto: ReorderMenusDto, @CurrentUser('id') userId: number) {
    return this.menusService.reorder(dto.ids, userId);
  }

  /** 删除菜单（需管理员）——连子树一起删，须排在 admin/reorder 之后避免冲突 */
  @Delete('admin/:id')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '删除菜单（连子树）' })
  remove(
    @Param('id') id: string,
    @CurrentUser('id') userId: number,
  ) {
    return this.menusService.delete(+id, userId);
  }

  /** 编辑菜单（需管理员）——⚠ 须排在 admin/reorder 之后，避免 'reorder' 被当成 :id */
  @Patch('admin/:id')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '更新菜单（显示/隐藏/改名/图标/排序/分组）' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateMenuDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.menusService.update(+id, dto, userId);
  }
}