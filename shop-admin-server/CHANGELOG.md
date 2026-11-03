# 更新日志

## 2026-05-12 - 实现真实数据库操作

### 主要更改

#### 1. 实现统一的响应格式系统
- **新增文件**：`src/common/responses/` 目录
  - `response.interface.ts` - 定义统一响应接口
  - `business-code.enum.ts` - 业务状态码枚举
  - `response-wrapper.ts` - 响应包装工具类
  - `index.ts` - 导出模块
  - `README.md` - 使用文档

- **修改文件**：
  - `src/common/interceptors/transform.interceptor.ts` - 自动包装响应
  - `src/common/filters/http-exception.filter.ts` - 统一错误处理
  - `src/main.ts` - 注册全局拦截器和过滤器

#### 2. 实现数据库操作（11个模块）

所有模块从返回硬编码字符串改为真实数据库操作：

##### Dashboard 模块
- `dashboard.service.ts` - 实现完整的 CRUD 操作
- 所有方法返回真实数据库记录

##### Stats 模块
- `stats.service.ts` - 实现完整的 CRUD 操作
- 按日期排序统计数据

##### News 模块
- `news.service.ts` - 实现完整的 CRUD 操作
- 支持关联查询（author, category）

##### Category 模块
- `category.service.ts` - 实现完整的 CRUD 操作
- 按 sort 字段排序

##### Comment 模块
- `comment.service.ts` - 实现完整的 CRUD 操作
- 支持关联查询（user, news）

##### Like 模块
- `like.service.ts` - 实现完整的 CRUD 操作
- 添加重复点赞检查
- 返回真实的点赞记录

##### Notification 模块
- `notification.service.ts` - 实现完整的 CRUD 操作
- 未读通知优先显示

##### Role 模块
- `role.service.ts` - 实现完整的 CRUD 操作
- 添加角色名唯一性检查

##### Upload 模块
- `upload.service.ts` - 实现完整的 CRUD 操作
- 返回真实的上传记录

##### Wechat 模块
- `wechat.service.ts` - 实现完整的 CRUD 操作
- 返回真实的微信用户记录

##### Users 模块
- `users.service.ts` - 实现完整的 CRUD 操作
- 添加用户名/邮箱唯一性检查

#### 3. 修复 Auth 模块的模拟数据

- **User 实体更新**：
  - 添加 `role` 字段（默认为 'user'）

- **Auth Service 更新**：
  - `login()` - 从用户数据获取真实的 role
  - `register()` - 保存用户真实的 role
  - `wechatLogin()` - 实现真实的微信 API 调用
    - 调用 `https://api.weixin.qq.com/sns/jscode2session` 获取 openid
    - 使用真实 openid 作为用户标识
    - 移除模拟的 openid 和默认头像
  - `profile()` - 从用户数据获取真实的 role

- **Auth Module 更新**：
  - 导入 `ConfigModule` 以使用微信配置

### 技术细节

#### 响应格式
所有接口现在返回统一格式：
```json
{
  "data": { ... },
  "code": 200,
  "message": "操作成功"
}
```

#### 错误处理
- 业务错误（未找到、资源冲突等）返回 HTTP 200，业务码非 200
- 系统错误返回对应的 HTTP 状态码

#### 微信登录流程
1. 前端调用 `wx.login()` 获取 code
2. 后端使用 code 调用微信 API 获取 openid
3. 使用 openid 查找或创建用户
4. 返回 JWT token

### 文件变更统计

| 模块 | 新增文件 | 修改文件 | 删除文件 |
|------|---------|---------|---------|
| common | 5 | 3 | 0 |
| auth | 0 | 3 | 0 |
| users | 0 | 1 | 0 |
| dashboard | 0 | 1 | 0 |
| stats | 0 | 1 | 0 |
| news | 0 | 1 | 0 |
| category | 0 | 1 | 0 |
| comment | 0 | 1 | 0 |
| like | 0 | 1 | 0 |
| notification | 0 | 1 | 0 |
| role | 0 | 1 | 0 |
| upload | 0 | 1 | 0 |
| wechat | 0 | 1 | 0 |
| users | 0 | 1 | 0 |

### 数据库迁移

由于 User 实体添加了 `role` 字段，如果使用 TypeORM 的 `synchronize: true`，会自动创建该字段。

如果需要手动迁移，可以执行以下 SQL：
```sql
ALTER TABLE users ADD COLUMN role VARCHAR(20) DEFAULT 'user';
```

### 依赖更新

新增依赖：
- axios（已存在于 package.json）

### 注意事项

1. 微信登录需要配置正确的 `WX_APPID` 和 `WX_SECRET`
2. 确保数据库已创建相应的表
3. 所有模块现在都使用 Repository 进行数据库操作
