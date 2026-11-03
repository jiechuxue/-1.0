import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, MaxLength } from 'class-validator';

/**
 * 封禁商家入参。
 *
 * 只有 `reason` 一个字段，且**必填** —— 「封禁需要理由」是这个功能的硬约束，
 * 不是可选备注：
 *  - 对商家公平：被停用的账号得知道为什么，否则只能来问客服；
 *  - 对管理员留痕：以后翻到某个被封的店，能看出是违规还是误操作。
 *
 * ⚠ 理由长度上限 200（实体列 varchar(255) 留了余量）。上限太松会出现
 *   「一条理由把列表塞满」的情况，太长也不适合放在详情页的一格描述里。
 */
export class BanUserDto {
  @ApiProperty({
    description: '封禁理由',
    example: '多次出售与描述不符的商品，且未按期处理买家投诉',
    maxLength: 200,
  })
  @IsString({ message: '封禁理由格式不正确' })
  @IsNotEmpty({ message: '请填写封禁理由' })
  @MaxLength(200, { message: '封禁理由最多 200 个字符' })
  reason: string;
}
