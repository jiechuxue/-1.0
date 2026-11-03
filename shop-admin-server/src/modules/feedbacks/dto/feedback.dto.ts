import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';
import { FEEDBACK_TYPES, FEEDBACK_STATUS } from '../entities/feedback.entity';

/**
 * 提交反馈。
 *
 * ⚠ 这里**不要**再收 userId：归属由登录态（JWT）决定。原先由请求体传 userId，
 * 随便填个数字就能冒名提交（会出现在别人的「我的反馈」里），
 * 与 mine / 详情的「归属只看 JWT」保持一致后一并去掉。
 */
export class CreateFeedbackDto {
  @ApiProperty({
    description: '反馈类型：bug 功能异常 / suggest 产品建议 / purchase 购买问题 / other 其他',
    enum: FEEDBACK_TYPES,
    default: 'other',
  })
  @IsOptional()
  @IsString()
  @IsIn(FEEDBACK_TYPES as unknown as string[], { message: '反馈类型不支持' })
  type?: string;

  @ApiProperty({
    description: '问题描述',
    example: '希望商城能加一个「长辈模式」，字体再大一点。',
    maxLength: 500,
  })
  @IsString()
  @IsNotEmpty({ message: '请填写问题描述' })
  @MaxLength(500, { message: '问题描述最多 500 字' })
  content: string;

  @ApiPropertyOptional({
    description: '截图 URL 列表（先调 /upload/file 上传拿到 url）',
    type: [String],
    maxItems: 4,
  })
  @IsOptional()
  @IsArray({ message: '截图格式不正确' })
  @ArrayMaxSize(4, { message: '最多上传 4 张截图' })
  @IsString({ each: true, message: '截图格式不正确' })
  @MaxLength(300, { each: true, message: '截图地址过长' })
  images?: string[];

  @ApiPropertyOptional({ description: '联系方式（选填）', example: '138****6688' })
  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '联系方式最多 50 个字符' })
  contact?: string;
}

/**
 * 我的反馈列表。
 *
 * ⚠ 这里**不再**接收 userId：归属由登录态（JWT 里的 id）决定。
 * 原先靠 `?userId=` 传参比对，任何人换个数字就能读到别人的反馈，
 * 所以这个参数已经删掉（多余参数会被 whitelist 丢掉，旧客户端不会被 400）。
 */
export class QueryFeedbackDto {
  @ApiPropertyOptional({ description: '页码', example: 1, default: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsInt()
  @IsPositive()
  page?: number;

  @ApiPropertyOptional({ description: '每页数量', example: 20, default: 20 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsInt()
  @IsPositive()
  pageSize?: number;
}

/**
 * 管理端反馈列表。
 * 关键词同时匹配 反馈内容 / 联系方式 / 提交人账号名与昵称。
 */
export class QueryAdminFeedbackDto {
  @ApiPropertyOptional({ description: '关键词（内容 / 联系方式 / 提交人）' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  keyword?: string;

  /** 空串一律当「不筛」，避免前端把 '' 直接发上来被判非法值 */
  @ApiPropertyOptional({
    description: '处理状态：pending 待处理 / processing 处理中 / done 已处理',
    enum: FEEDBACK_STATUS,
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @IsIn(FEEDBACK_STATUS as unknown as string[], { message: '处理状态不支持' })
  status?: string;

  @ApiPropertyOptional({
    description: '反馈类型：bug / suggest / purchase / other',
    enum: FEEDBACK_TYPES,
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @IsIn(FEEDBACK_TYPES as unknown as string[], { message: '反馈类型不支持' })
  type?: string;

  @ApiPropertyOptional({ description: '页码', example: 1, default: 1 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsInt()
  @IsPositive()
  page?: number;

  @ApiPropertyOptional({ description: '每页数量', example: 10, default: 10 })
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value as string) : undefined))
  @IsInt()
  @IsPositive()
  pageSize?: number;
}

/**
 * 管理端处置反馈。
 *
 * - status='processing'：标记「处理中」，reply 选填（可留内部备注，不对外展示也没关系）
 * - status='done'：回复并结案，**reply 必填**（这条内容会展示在买家端的「客服回复」卡片里）
 */
export class ReplyFeedbackDto {
  @ApiProperty({
    description: '处置结果：processing 处理中 / done 已处理（回复并结案）',
    enum: ['processing', 'done'],
    example: 'done',
  })
  @IsString()
  @IsIn(['processing', 'done'], { message: '处置结果仅支持 processing / done' })
  status: string;

  @ApiPropertyOptional({
    description: '回复内容（status=done 时必填，会展示给买家）',
    example: '已收到你的建议，长辈模式已排入下个版本。',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: '回复内容最多 500 字' })
  reply?: string;
}
