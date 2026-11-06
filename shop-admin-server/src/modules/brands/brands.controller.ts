import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { BrandsService } from './brands.service';
import { CreateBrandDto } from './dto/create-brand.dto';
import { UpdateBrandStatusDto } from './dto/update-brand-status.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';

@ApiTags('Brands')
@Controller('brands')
export class BrandsController {
  constructor(private readonly brandsService: BrandsService) {}

  /** 品牌选择列表（公开；带 token 时额外带回自己提交的待审核品牌） */
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: '品牌列表（公开）',
    description:
      '返回已审核通过的品牌字典供商家选择；若带登录态，额外带回该用户自己待审核的品牌',
  })
  list(@CurrentUser('id') userId: number | null) {
    return this.brandsService.list(userId);
  }

  /** 商家提交新品牌（需登录，进入待审核） */
  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '提交新品牌' })
  create(
    @Body() createBrandDto: CreateBrandDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.brandsService.create(createBrandDto, userId);
  }

  /** 管理端审核列表（需管理员） */
  @Get('all')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '管理端品牌审核列表' })
  listAll(
    @Query('status') status?: string,
    @CurrentUser('id') userId?: number,
  ) {
    return this.brandsService.listAll(status, userId);
  }

  /** 管理员审核：通过 / 驳回 */
  @Patch(':id/status')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '审核品牌（通过/驳回）' })
  review(
    @Param('id') id: string,
    @Body() updateBrandStatusDto: UpdateBrandStatusDto,
    @CurrentUser('id') userId: number,
  ) {
    return this.brandsService.review(
      +id,
      updateBrandStatusDto.status,
      userId,
      updateBrandStatusDto.remark,
    );
  }
}