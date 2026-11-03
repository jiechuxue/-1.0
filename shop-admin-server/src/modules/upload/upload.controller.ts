import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { dirname, extname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { Request } from 'express';
import { ApiTags, ApiOperation, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { UploadService } from './upload.service';
import { CreateUploadDto } from './dto/create-upload.dto';
import { UpdateUploadDto } from './dto/update-upload.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { IResponse } from '../../common/responses/response.interface';

/** JWT 认证后挂载到 req.user 的用户信息 */
interface AuthenticatedRequest extends Request {
  user: {
    id: number;
    username: string;
  };
}

// 允许上传的文件类型
const ALLOWED_MIMETYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/wav',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

// 文件大小限制：10MB
const MAX_FILE_SIZE = 10 * 1024 * 1024;

// 确保上传目录存在（锚定 dist/main.js 上一级的项目根，与静态服务目录一致）
const UPLOAD_DIR = join(dirname(process.argv[1] || process.cwd()), '..', 'uploads');
if (!existsSync(UPLOAD_DIR)) {
  mkdirSync(UPLOAD_DIR, { recursive: true });
}

export const multerOptions = {
  storage: diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, UPLOAD_DIR);
    },
    filename: (_req, file, cb) => {
      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `${uniqueSuffix}${extname(file.originalname)}`);
    },
  }),
  fileFilter: (
    _req: Request,
    file: Express.Multer.File,
    cb: (error: Error | null, acceptFile: boolean) => void,
  ) => {
    if (ALLOWED_MIMETYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new BadRequestException(`不支持的文件类型: ${file.mimetype}`), false);
    }
  },
  limits: {
    fileSize: MAX_FILE_SIZE,
  },
};

@ApiTags('Upload')
@UseGuards(JwtAuthGuard)
@Controller('upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  /**
   * 文件上传接口 - 接收 multipart/form-data 中的文件
   */
  @Post('file')
  @UseInterceptors(FileInterceptor('file', multerOptions))
  @ApiOperation({
    summary: '上传文件（multipart/form-data）',
    description: '通过表单上传文件到服务器，支持图片/视频/音频/文档',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: '要上传的文件',
        },
      },
      required: ['file'],
    },
  })
  async uploadFile(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ): Promise<IResponse<unknown>> {
    if (!file) {
      throw new BadRequestException('请选择要上传的文件');
    }
    const userId = req.user?.id ?? null;
    const host = req.get('host')!;
    const protocol = req.protocol;

    const result = await this.uploadService.saveFile(
      file,
      userId,
      host,
      protocol,
    );
    return result;
  }

  @Post()
  @ApiOperation({
    summary: '创建上传记录',
    description: '手动创建一条上传文件记录（不包含实际文件）',
  })
  create(@Body() createUploadDto: CreateUploadDto) {
    return this.uploadService.create(createUploadDto);
  }

  @Get()
  @ApiOperation({
    summary: '获取上传记录',
    description: '分页获取文件上传记录列表',
  })
  findAll() {
    return this.uploadService.findAll();
  }

  @Get(':id')
  @ApiOperation({
    summary: '获取上传详情',
    description: '根据 ID 获取上传文件详情',
  })
  findOne(@Param('id') id: string) {
    return this.uploadService.findOne(+id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: '更新上传记录',
    description: '根据 ID 更新上传文件信息',
  })
  update(@Param('id') id: string, @Body() updateUploadDto: UpdateUploadDto) {
    return this.uploadService.update(+id, updateUploadDto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: '删除上传记录',
    description: '根据 ID 删除上传文件记录',
  })
  remove(@Param('id') id: string) {
    return this.uploadService.remove(+id);
  }
}
