import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsPositive,
  IsUrl,
  MaxLength,
} from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';

/**
 * 上传文件类型枚举
 */
export enum UploadType {
  IMAGE = 'image',
  VIDEO = 'video',
  AUDIO = 'audio',
  DOCUMENT = 'document',
  OTHER = 'other',
}

/**
 * 文件上传创建入参
 */
export class CreateUploadDto {
  @ApiProperty({ description: '文件名', example: 'avatar-123456.jpg' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  filename: string;

  @ApiProperty({ description: '原始文件名', example: '我的头像.jpg' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  originalName: string;

  @ApiProperty({ description: 'MIME类型', example: 'image/jpeg' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  mimetype: string;

  @ApiProperty({ description: '文件大小(字节)', example: 102400 })
  @IsNumber()
  @IsPositive()
  size: number;

  @ApiPropertyOptional({
    description: '文件访问URL',
    example: 'https://cdn.example.com/uploads/avatar-123456.jpg',
  })
  @IsOptional()
  @IsString()
  @IsUrl()
  @MaxLength(500)
  url?: string;

  @ApiPropertyOptional({
    description: '服务器存储路径',
    example: '/var/www/uploads/2024/01/avatar-123456.jpg',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  path?: string;

  @ApiProperty({
    description: '文件类型',
    enum: UploadType,
    example: UploadType.IMAGE,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  type: string;

  @ApiPropertyOptional({ description: '上传用户ID', example: 1 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  userId?: number;

  @ApiPropertyOptional({ description: '关联实体ID', example: 1 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  relatedId?: number;

  @ApiPropertyOptional({ description: '关联实体类型', example: 'news' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  relatedType?: string;
}

export class UpdateUploadDto extends PartialType(CreateUploadDto) {}
