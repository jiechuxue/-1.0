import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';

/** 认证状态白名单：controller / service / 前端共用同一份口径 */
export const REAL_NAME_STATUSES = ['pending', 'approved', 'rejected'] as const;

/** 审核动作白名单 */
export const REAL_NAME_ACTIONS = ['approve', 'reject'] as const;

/**
 * 身份证号格式校验（18 位）。
 *
 * 只做**格式**校验（17 位数字 + 末位数字或 X），不在这里算校验位 ——
 * 逐位加权算法放在 service 里（validateIdCard），因为错误提示要区分
 * 「位数不对」和「校验位不对」，DTO 的 Matches 给不出这种区分度。
 */
export const ID_CARD_PATTERN = /^\d{17}[\dXx]$/;

/** 提交实名认证 */
export class CreateRealNameVerificationDto {
  @ApiProperty({
    description: '真实姓名（必须与身份证一致）',
    example: '张三',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: '请输入真实姓名' })
  @MaxLength(20, { message: '姓名最多 20 个字' })
  @Matches(/^[\u4e00-\u9fa5·]{2,20}$/, {
    message: '请输入 2-20 位中文姓名（少数民族姓名可含 · ）',
  })
  realName: string;

  @ApiProperty({
    description: '18 位身份证号',
    example: '110101199003071234',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: '请输入身份证号码' })
  @Matches(ID_CARD_PATTERN, { message: '请输入 18 位有效的身份证号码' })
  idCardNo: string;

  @ApiProperty({
    description: '证件照·人像面地址（先传 POST /upload/file，再把这个 url 带过来）',
    example: '/uploads/2026/10/16/front.jpg',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: '请上传身份证人像面照片' })
  @MaxLength(500)
  idCardFront: string;

  @ApiProperty({
    description: '证件照·国徽面地址',
    example: '/uploads/2026/10/16/back.jpg',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: '请上传身份证国徽面照片' })
  @MaxLength(500)
  idCardBack: string;

  @ApiPropertyOptional({
    description: '人脸核验是否已完成（前端完成活体流程后传 true）',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  faceVerified?: boolean;
}

/**
 * 驳回后重新提交：与首次提交字段一致（整单覆盖），
 * 单独起一个类只为让 Swagger 上的意图更清楚（可省略，但调用方更易理解）。
 */
export class ResubmitRealNameVerificationDto extends CreateRealNameVerificationDto {}

/** 审核（仅管理员） */
export class ReviewRealNameVerificationDto {
  @ApiProperty({
    description: '审核动作：approve 通过 / reject 驳回',
    enum: REAL_NAME_ACTIONS,
    example: 'approve',
  })
  @IsString()
  @Matches(/^(approve|reject)$/, { message: 'action 只能是 approve 或 reject' })
  action: 'approve' | 'reject';

  @ApiPropertyOptional({
    description: '审核备注 / 驳回理由（驳回时必填，通过时选填）',
    example: '证件照模糊，请重新上传',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: '备注最多 500 个字' })
  remark?: string;
}

/**
 * 查询实名认证列表（管理端）。
 *
 * status 用 @IsIn + @Transform 的组合（与 unban-applications 的查询 DTO 同一套）：
 * @IsOptional() 并不放过空串，而前端清空筛选后发过来的是 ''，
 * 所以先用 @Transform 把空串转成 undefined，再由 @IsIn 卡白名单。
 */
export class QueryRealNameVerificationDto {
  @ApiPropertyOptional({ description: '按状态筛选：pending / approved / rejected' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @IsIn(REAL_NAME_STATUSES as unknown as string[])
  status?: string;

  @ApiPropertyOptional({ description: '关键词：真实姓名 / 账号名' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(50)
  keyword?: string;

  @ApiPropertyOptional({ description: '当前页码', example: 1, default: 1 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value as string) || 1)
  @IsNumber()
  @IsPositive()
  page?: number;

  @ApiPropertyOptional({ description: '每页数量', example: 10, default: 10 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value as string) || 10)
  @IsNumber()
  @IsPositive()
  pageSize?: number;
}
