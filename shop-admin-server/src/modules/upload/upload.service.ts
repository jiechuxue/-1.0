import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Upload } from './entities/upload.entity';
import { CreateUploadDto } from './dto/create-upload.dto';
import { UpdateUploadDto } from './dto/update-upload.dto';
import { ResponseWrapper } from '../../common/responses';
import { IResponse } from '../../common/responses/response.interface';

/**
 * 根据 mimetype 推断文件类型
 */
function inferFileType(mimetype: string): string {
  if (mimetype.startsWith('image/')) return 'image';
  if (mimetype.startsWith('video/')) return 'video';
  if (mimetype.startsWith('audio/')) return 'audio';
  if (
    mimetype.includes('pdf') ||
    mimetype.includes('word') ||
    mimetype.includes('excel') ||
    mimetype.includes('document') ||
    mimetype.includes('spreadsheet')
  )
    return 'document';
  return 'other';
}

@Injectable()
export class UploadService {
  constructor(
    @InjectRepository(Upload)
    private readonly uploadRepository: Repository<Upload>,
  ) {}

  /**
   * 保存上传的文件到磁盘并写入数据库
   */
  async saveFile(
    file: Express.Multer.File,
    userId: number | null,
    host: string,
    protocol: string,
  ): Promise<IResponse<Upload>> {
    const relativePath = `/uploads/${file.filename}`;
    const url = `${protocol}://${host}${relativePath}`;

    const upload = this.uploadRepository.create({
      filename: file.filename,
      originalName: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      url,
      path: file.path,
      type: inferFileType(file.mimetype),
      userId: userId ?? undefined,
    });

    const saved = await this.uploadRepository.save(upload);
    return ResponseWrapper.success(saved, '文件上传成功');
  }

  async create(
    createUploadDto: CreateUploadDto,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const upload = this.uploadRepository.create(createUploadDto);
    const saved = await this.uploadRepository.save(upload);
    return ResponseWrapper.success(saved, '文件上传成功');
  }

  async findAll(): Promise<typeof ResponseWrapper.success.arguments> {
    const uploads = await this.uploadRepository.find({
      order: { createdAt: 'DESC' },
    });
    return ResponseWrapper.success(uploads, '获取文件列表成功');
  }

  async findOne(id: number): Promise<typeof ResponseWrapper.success.arguments> {
    const upload = await this.uploadRepository.findOne({ where: { id } });
    if (!upload) {
      throw new NotFoundException('文件不存在');
    }
    return ResponseWrapper.success(upload, '获取文件详情成功');
  }

  async update(
    id: number,
    updateUploadDto: UpdateUploadDto,
  ): Promise<typeof ResponseWrapper.success.arguments> {
    const upload = await this.uploadRepository.findOne({ where: { id } });
    if (!upload) {
      throw new NotFoundException('文件不存在');
    }
    Object.assign(upload, updateUploadDto);
    const updated = await this.uploadRepository.save(upload);
    return ResponseWrapper.success(updated, '文件更新成功');
  }

  async remove(id: number): Promise<typeof ResponseWrapper.success.arguments> {
    const upload = await this.uploadRepository.findOne({ where: { id } });
    if (!upload) {
      throw new NotFoundException('文件不存在');
    }
    await this.uploadRepository.remove(upload);
    return ResponseWrapper.success({ id }, '文件删除成功');
  }
}
