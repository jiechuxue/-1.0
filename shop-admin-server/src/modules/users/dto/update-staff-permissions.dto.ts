import { ApiProperty } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsIn } from 'class-validator';
import { STAFF_PERMISSION_KEYS } from '../../../common/utils/staff-permissions.util';

/**
 * 店主给店员分配权限的入参。
 *
 * `permissions` 是**允许访问的模块 key 数组**，语义：
 *  - 传 `[]`  → 收回全部权限（店员只剩工作台）；
 *  - 传全部 key → 与「未设置」等效。
 *
 * 每个 key 都必须落在 `STAFF_PERMISSION_KEYS` 里（`@IsIn` 逐个校验），
 * 免得前端拼错一个 key 就静默少给一项权限 —— 那种「配了却没生效」最难查。
 * ArrayUnique 顺手挡掉重复项，写库值保持干净。
 */
export class UpdateStaffPermissionsDto {
  @ApiProperty({
    description: '允许该店员访问的模块 key 列表（空数组 = 收回全部权限）',
    example: ['products', 'orders'],
    enum: STAFF_PERMISSION_KEYS,
    isArray: true,
  })
  @IsArray({ message: '权限必须是数组' })
  @ArrayUnique({ message: '权限项不能重复' })
  @IsIn(STAFF_PERMISSION_KEYS as unknown as string[], {
    each: true,
    message: '存在无效的权限项',
  })
  permissions: string[];
}
