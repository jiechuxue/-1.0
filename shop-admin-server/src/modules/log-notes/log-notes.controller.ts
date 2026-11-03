import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';
import { CreateLogNoteDto } from './dto/create-log-note.dto';
import { LogNotesService } from './log-notes.service';

/**
 * 「日志说明」新增条目的增删查。
 *
 * 读接口也挂了守卫：这些内容只服务后台说明页，不是给游客看的，
 * 跟 products 那种「列表公开、写操作要登录」的边界不同。
 */
@ApiTags('Log Notes')
@UseGuards(JwtAuthGuard)
@Controller('log-notes')
export class LogNotesController {
  constructor(private readonly logNotesService: LogNotesService) {}

  @Get()
  @ApiOperation({
    summary: '获取「日志说明」新增条目',
    description: '可按 groupKey 过滤；不传则返回全部。前端把它与 config 里的预置内容合并展示。',
  })
  findAll(@Query('groupKey') groupKey?: string) {
    return this.logNotesService.findAll(groupKey);
  }

  @Post()
  @ApiOperation({ summary: '新增一条日志说明' })
  create(@Body() dto: CreateLogNoteDto, @CurrentUser('id') userId: number) {
    return this.logNotesService.create(dto, userId);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除一条日志说明' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.logNotesService.remove(id);
  }
}
