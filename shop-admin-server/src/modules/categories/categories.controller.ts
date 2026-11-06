import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  /**
   * 分类树（公开）：三端商品下拉 / 筛选都用这一个口子，只返回启用的分类。
   * `withCount=1` 时额外带商品件数（管理端用）。
   */
  @Get()
  @ApiOperation({
    summary: '分类树（公开）',
    description: '只返回启用的分类；withCount=1 时附带每个分类下的商品件数',
  })
  @ApiQuery({ name: 'withCount', required: false, description: '是否统计商品件数' })
  tree(@Query('withCount') withCount?: string) {
    return this.categoriesService.tree({ withCount: withCount === '1' || withCount === 'true' });
  }

  /** 管理端分类管理列表：含停用分类 + 商品件数 */
  @Get('admin/tree')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '管理端分类树（含停用项与商品件数）' })
  adminTree() {
    return this.categoriesService.tree({ withCount: true, includeDisabled: true });
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '新增分类（一级，或挂在某个一级下做二级）' })
  create(@Body() dto: CreateCategoryDto, @CurrentUser('id') userId: number) {
    return this.categoriesService.create(dto, userId);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '修改分类',
    description: '改名时默认同步更新商品上的分类名（syncProducts=false 可关闭）',
  })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.categoriesService.update(+id, dto, userId);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: '删除分类',
    description: '有子分类时拒绝；有商品占用时需 force=1（商品会被摘掉该分类）',
  })
  @ApiQuery({ name: 'force', required: false, description: '有商品占用时强制删除' })
  remove(
    @Param('id') id: string,
    @Query('force') force: string | undefined,
    @CurrentUser('id') userId: number,
  ) {
    const forced = force === '1' || force === 'true';
    return this.categoriesService.remove(+id, forced, userId);
  }
}
