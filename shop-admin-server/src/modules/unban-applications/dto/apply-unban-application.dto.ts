import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { CreateUnbanApplicationDto } from './create-unban-application.dto';

/**
 * 未登录（登录被拦下）时提交解禁申请。
 *
 * 这是本模块唯一的**公开接口**：账号被封禁的人本来就登不进来，
 * 要求先登录再申诉等于把这条路堵死。所以改成用「用户名 + 密码」现场核验身份 ——
 * 能通过密码校验，就证明是账号本人；顺便把「密码错误」挡在门外，
 * 免得有人拿别人的账号名乱提交申请。
 *
 * 其余字段（申请说明、联系电话）与已登录入口完全一致，直接继承。
 */
export class ApplyUnbanApplicationDto extends CreateUnbanApplicationDto {
  @ApiProperty({ description: '登录用户名（或邮箱）', example: 'shopowner' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: '请填写账号' })
  username: string;

  @ApiProperty({ description: '登录密码（用于核验身份）' })
  @IsString()
  @IsNotEmpty({ message: '请填写密码' })
  @MaxLength(64)
  password: string;
}
