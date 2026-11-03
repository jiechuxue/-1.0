# 统一响应格式

## 响应格式

所有接口返回统一格式：

```json
{
  "data": { ... },
  "code": 200,
  "message": "操作成功"
}
```

### 字段说明

- `data`: 业务数据，可以是任意类型
- `code`: 业务状态码，用于区分成功/失败
- `message`: 提示信息

## 业务码定义

参考 `business-code.enum.ts`:

| 业务码 | 说明 |
|--------|------|
| 200 | 成功 |
| 1001 | 参数错误 |
| 1002 | 未授权 |
| 1003 | 禁止访问 |
| 1004 | 资源不存在 |
| 1005 | 服务器内部错误 |
| 2001 | 登录失败 |
| 2002 | 账号被禁用 |
| 2003 | 账号已存在 |
| 2004 | 账号不存在 |
| 2005 | Token 无效或过期 |
| 2006 | 权限不足 |
| 3001 | 操作失败 |
| 3002 | 数据不存在 |
| 3003 | 数据已存在 |
| 3004 | 数据被占用 |
| 3005 | 重复操作 |

## 使用示例

### Controller 返回

```typescript
import { ResponseWrapper } from '../common/responses';

@Controller('users')
export class UsersController {
  @Get()
  findAll() {
    const users = [{ id: 1, name: '张三' }];
    // 方式1: 直接返回，会被拦截器自动包装
    return users;

    // 方式2: 手动包装
    return ResponseWrapper.success(users, '获取用户列表成功');
  }

  @Get('paged')
  findPaged() {
    return ResponseWrapper.paginated(
      [{ id: 1, name: '张三' }],
      100,
      1,
      10,
      '获取分页数据成功'
    );
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return ResponseWrapper.success({ id, name: '张三' }, '获取用户详情成功');
  }
}
```

### 抛出业务异常

```typescript
import { BadRequestException, NotFoundException } from '@nestjs/common';

// 方式1: 使用 NestJS 内置异常（会被转换为业务码）
throw new NotFoundException('用户不存在');

// 方式2: 自定义业务异常
// 推荐在需要的地方抛出业务码
throw new HttpException(
  { statusCode: HttpStatus.NOT_FOUND, message: '用户不存在' },
  HttpStatus.NOT_FOUND  // 注意：这里传入的 status 会被转换为对应的业务码
);
```

## 错误响应

### 业务错误（HTTP 200）

```json
{
  "data": null,
  "code": 1004,
  "message": "资源不存在"
}
```

### 系统错误（HTTP 非 200）

```json
{
  "data": null,
  "code": 1005,
  "message": "服务器内部错误"
}
```

## 分页数据

分页接口返回格式：

```json
{
  "data": {
    "list": [...],
    "total": 100,
    "page": 1,
    "pageSize": 10
  },
  "code": 200,
  "message": "获取列表成功"
}
```
