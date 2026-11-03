# shop-admin-server 接口说明文档

> 本文档依据 `src/` 源码（22 个控制器、156 个路由、73 个 DTO）逐条核对生成，与代码当前状态一致。  
> 生成日期：2026-11-03

## 目录

- [1. 基础信息](#1-基础信息)
- [2. 鉴权与角色模型](#2-鉴权与角色模型)
- [3. 统一响应与业务状态码](#3-统一响应与业务状态码)
- [4. 分页约定](#4-分页约定)
- [5. 接口总览](#5-接口总览)
- [6. 接口详情](#6-接口详情)
  - [6.1 认证 Auth](#61-认证-auth)
  - [6.2 用户 Users](#62-用户-users)
  - [6.3 商品 Products](#63-商品-products)
  - [6.4 购物车 Cart](#64-购物车-cart)
  - [6.5 收藏 Favorites](#65-收藏-favorites)
  - [6.6 收货地址 Addresses](#66-收货地址-addresses)
  - [6.7 订单 Orders](#67-订单-orders)
  - [6.8 售后 AfterSales](#68-售后-aftersales)
  - [6.9 优惠券 Coupons](#69-优惠券-coupons)
  - [6.10 评价 Reviews](#610-评价-reviews)
  - [6.11 店铺关注 ShopFollows](#611-店铺关注-shopfollows)
  - [6.12 消息 Messages](#612-消息-messages)
  - [6.13 首页运营配置 HomeSettings](#613-首页运营配置-homesettings)
  - [6.14 数据看板 Dashboard](#614-数据看板-dashboard)
  - [6.15 意见反馈 Feedbacks](#615-意见反馈-feedbacks)
  - [6.16 商家入驻申请 MerchantApplications](#616-商家入驻申请-merchantapplications)
  - [6.17 实名认证 RealNameVerifications](#617-实名认证-realnameverifications)
  - [6.18 解禁申诉 UnbanApplications](#618-解禁申诉-unbanapplications)
  - [6.19 商品举报 ProductReports](#619-商品举报-productreports)
  - [6.20 文件上传 Upload](#620-文件上传-upload)
  - [6.21 日志说明 LogNotes](#621-日志说明-lognotes)
- [7. 典型业务流程](#7-典型业务流程)
- [8. 附录：枚举与已知问题](#8-附录枚举与已知问题)

---

## 1. 基础信息

| 项目           | 说明                                                                         |
| ------------ | -------------------------------------------------------------------------- |
| 服务框架         | NestJS 11 + TypeORM 0.3 + MySQL 8（`synchronize: true`）                     |
| 默认端口         | `3000`（环境变量 `PORT`）                                                        |
| 全局接口前缀       | `/api`（`app.setGlobalPrefix('api')`）                                       |
| 完整地址示例       | `http://localhost:3000/api/products`                                       |
| 静态资源         | `/uploads/**`（`ServeStaticModule`，指向项目根 `uploads` 目录，缓存 1 天）               |
| Swagger UI   | `http://localhost:3000/docs`                                               |
| OpenAPI JSON | `docs/swagger.json`（非生产环境启动时自动重写）                                          |
| 跨域           | 已开启，来源取 `CORS_ORIGINS`（逗号分隔），未配置时为 `*`，允许携带凭证                              |
| 参数校验         | 全局 `ValidationPipe`：`whitelist: true`（未在 DTO 中声明的字段会被剔除）、`transform: true` |

> 下文所有路径均省略 `/api` 前缀，例如 `POST /auth/login` 实际为 `POST http://localhost:3000/api/auth/login`。

**多端入口说明**：同一套后端服务三类客户端 —— 买家端（uni-app 小程序）、商家端、管理端。接口通过路径前缀与角色校验区分使用方，而非独立部署。

---

## 2. 鉴权与角色模型

### 2.1 Token 传递

登录成功后返回 `accessToken`，后续请求放入请求头：

```
Authorization: Bearer <accessToken>
```

- 载荷：`{ sub: userId, username }`
- 有效期：`7200` 秒（2 小时），过期返回业务码 `1002`
- 守卫实现：`JwtAuthGuard`（必须登录，失败抛 401 → 业务码 1002）、`OptionalJwtAuthGuard`（游客放行，有 token 则识别身份）

### 2.2 三种鉴权级别

| 级别   | 含义                     | 未带 token 的表现                                |
| ---- | ---------------------- | ------------------------------------------- |
| 公开   | 游客可访问                  | 正常返回                                        |
| 可选登录 | 游客可访问，带 token 时按身份裁剪数据 | 按游客处理，不报错                                   |
| 必须登录 | 需要有效 token             | 返回 `{ code: 1002, message: 'Token无效或已过期' }` |

### 2.3 角色

`users.role` 字段取值（默认 `user`）：

| 角色         | 说明                 |
| ---------- | ------------------ |
| `user`     | 普通买家               |
| `merchant` | 商家（店主）             |
| `staff`    | 店员（注册时填了某商家的「商家码」） |
| `admin`    | 平台管理员              |

**商家数据归属口径**：`effectiveMerchantId = user.merchantId ?? user.id`。店主的 `merchantId` 为 `null`（按自身 id 计算），店员的 `merchantId` 指向所属店主 id，因此"看哪家店的数据"统一按此口径收口。

**店员权限**（`/users/staff/:id/permissions` 的合法取值，全后端唯一定义见 `src/common/utils/staff-permissions.util.ts`）：

`products`（商品管理）、`orders`（订单列表）、`aftersales`（售后管理）、`messages`（消息中心）、`reviews`（评价管理）。  
「工作台」不在授权清单内（所有店员都可进）；旧值 `shopCode` 已被剔除，写入会被过滤。

> 注意：`RolesGuard` 目前是空实现（`return true`），`@Roles()` 装饰器不产生任何拦截效果。所有角色/归属校验都在 **Service 层查库判定**，因此"越权"最终由 Service 抛 `ForbiddenException`（业务码 1003）。

---

## 3. 统一响应与业务状态码

### 3.1 成功响应

所有响应经全局拦截器 `TransformInterceptor` 包装为：

```json
{
  "data": {},
  "code": 200,
  "message": "操作成功"
}
```

- 返回对象同时含 `list` 与 `total` 时，`message` 自动变为 `"获取列表成功"`
- Service 已显式返回 `{ code, message, data }` 时不再二次包装

### 3.2 失败响应

由 `HttpExceptionFilter` 统一处理，**业务异常仍返回 HTTP 200**，靠 `code` 区分：

```json
{
  "data": null,
  "code": 1004,
  "message": "商品不存在"
}
```

- 4xx 业务异常 → HTTP 200 + 对应业务码
- 5xx 系统异常 → 保留 HTTP 5xx 状态码
- 参数校验失败（400）→ HTTP 200 + `code: 1001`，`message` 为多条校验信息用 `, ` 拼接

### 3.3 业务状态码表

| code | 含义          | 典型场景              |
| ---- | ----------- | ----------------- |
| 200  | 成功          | —                 |
| 1001 | 参数错误        | DTO 校验失败、状态值不在白名单 |
| 1002 | 未授权         | 未登录、token 过期或非法   |
| 1003 | 禁止访问        | 越权操作（非本店数据、非管理员）  |
| 1004 | 资源不存在       | 查不到记录             |
| 1005 | 服务器内部错误     | 未捕获异常             |
| 2001 | 登录失败        | 账号或密码错误           |
| 2002 | 账号被禁用       | 封禁 / 停用           |
| 2003 | 账号已存在       | 注册重名              |
| 2004 | 账号不存在       | —                 |
| 2005 | Token 无效或过期 | —                 |
| 2006 | 权限不足        | —                 |
| 3001 | 操作失败        | 通用业务失败            |
| 3002 | 数据不存在       | —                 |
| 3003 | 数据已存在       | 重复提交              |
| 3004 | 数据被占用       | 被引用无法删除           |
| 3005 | 重复操作        | 重复领取/收藏           |

---

## 4. 分页约定

**请求参数**（Query，均为可选）：

| 参数         | 类型     | 说明             |
| ---------- | ------ | -------------- |
| `page`     | number | 页码，从 1 开始，默认 1 |
| `pageSize` | number | 每页条数，默认 10     |

**响应 `data`**：

```json
{
  "list": [],
  "total": 128,
  "page": 1,
  "pageSize": 10
}
```

---

## 5. 接口总览

| #  | 模块     | 前缀                         | 接口数     | 鉴权边界              |
| -- | ------ | -------------------------- | ------- | ----------------- |
| 1  | 认证     | `/auth`                    | 13      | 6 个公开 + 7 个需登录    |
| 2  | 用户     | `/users`                   | 15      | 全部需登录（含管理员/店主细分）  |
| 3  | 商品     | `/products`                | 14      | 读公开（可选登录）+ 写需登录   |
| 4  | 购物车    | `/cart`                    | 10      | 全部需登录             |
| 5  | 收藏     | `/favorites`               | 5       | 全部需登录             |
| 6  | 收货地址   | `/addresses`               | 9       | 全部需登录             |
| 7  | 订单     | `/orders`                  | 7       | 全部需登录             |
| 8  | 售后     | `/after-sales`             | 5       | 全部需登录             |
| 9  | 优惠券    | `/coupons`                 | 14      | 1 个可选登录 + 13 个需登录 |
| 10 | 评价     | `/reviews`                 | 6       | 2 个公开 + 4 个需登录    |
| 11 | 店铺关注   | `/shop-follows`            | 4       | 全部需登录             |
| 12 | 消息     | `/messages`                | 15      | 全部需登录             |
| 13 | 首页配置   | `/home-settings`           | 2       | 读公开 + 写需登录        |
| 14 | 数据看板   | `/dashboard`               | 1       | 需登录               |
| 15 | 意见反馈   | `/feedbacks`               | 5       | 全部需登录             |
| 16 | 商家入驻申请 | `/merchant-applications`   | 5       | 全部需登录             |
| 17 | 实名认证   | `/real-name-verifications` | 5       | 全部需登录             |
| 18 | 解禁申诉   | `/unban-applications`      | 6       | 1 个公开 + 5 个需登录    |
| 19 | 商品举报   | `/product-reports`         | 5       | 全部需登录             |
| 20 | 文件上传   | `/upload`                  | 6       | 全部需登录             |
| 21 | 日志说明   | `/log-notes`               | 3       | 全部需登录             |
| —  | 根路径    | `/`                        | 1       | 公开（探活）            |
|    | **合计** |                            | **156** |                   |

---

## 6. 接口详情

### 6.1 认证 Auth

前缀 `/auth`。登录/注册相关接口均为公开，`profile` 系列需登录。

| 方法     | 路径                             | 鉴权  | 说明             |
| ------ | ------------------------------ | --- | -------------- |
| POST   | `/auth/login`                  | 公开  | 账号密码登录         |
| POST   | `/auth/wechat-login`           | 公开  | 小程序微信登录        |
| POST   | `/auth/register`               | 公开  | 注册账号（分端）       |
| POST   | `/auth/reset-password`         | 公开  | 用验证码找回密码       |
| POST   | `/auth/sms-code`               | 公开  | 发送短信验证码        |
| POST   | `/auth/sms-login`              | 公开  | 手机号 + 验证码登录    |
| POST   | `/auth/change-password`        | 需登录 | 登录态修改密码        |
| DELETE | `/auth/account`                | 需登录 | 注销账号（仅买家）      |
| GET    | `/auth/merchant-register-code` | 需登录 | 获取全局商家注册码      |
| GET    | `/auth/my-merchant-code`       | 需登录 | 查看本店商家码        |
| POST   | `/auth/my-merchant-code`       | 需登录 | 生成 / 重新生成本店商家码 |
| GET    | `/auth/profile`                | 需登录 | 获取当前登录用户信息     |
| PATCH  | `/auth/profile`                | 需登录 | 更新当前登录用户信息     |

**POST `/auth/login`**

```json
{ "username": "admin", "password": "123456", "clientType": "admin" }
```

| 字段           | 类型     | 必填 | 说明                                    |
| ------------ | ------ | -- | ------------------------------------- |
| `username`   | string | 是  | 用户名或邮箱                                |
| `password`   | string | 是  | 密码                                    |
| `clientType` | enum   | 否  | `admin` / `user` / `merchant`，用于端隔离校验 |

响应 `data`：

```json
{
  "accessToken": "eyJhbGciOi...",
  "expiresIn": 7200,
  "user": {
    "id": 1,
    "username": "admin",
    "avatar": null,
    "role": "admin",
    "merchantId": null,
    "isOwner": true,
    "permissions": null
  }
}
```

> `permissions` 为 `null` 表示"未分配 = 全部权限"（店主亦然），`[]` 表示权限已被全部收回。

**POST `/auth/register`**

| 字段             | 类型     | 必填 | 说明                                   |
| -------------- | ------ | -- | ------------------------------------ |
| `username`     | string | 是  | 用户名                                  |
| `password`     | string | 是  | 密码                                   |
| `phone`        | string | 是  | 手机号，需匹配 `^1[3-9]\d{9}$`              |
| `email`        | string | 否  | 邮箱                                   |
| `registerCode` | string | 否  | 全局商家注册码（注册商家时必填）                     |
| `merchantCode` | string | 否  | 某店的商家码，填了则成为该店员工账号                   |
| `clientType`   | enum   | 否  | `admin` / `user`；角色由服务端强制设定，两端账号互不相通 |

**POST `/auth/sms-code`**：body `{ phone }`。响应 `{ expiresIn, resendIn, devCode }`，`devCode` 仅在非生产环境返回（未接短信服务商期间用于联调）。

**POST `/auth/sms-login`**：body `{ phone, code }`。手机号未注册时**自动创建**买家账号，因此注册与登录是同一入口。返回结构同 `/auth/login`。

**POST `/auth/reset-password`**（公开）：body `{ account, code, newPassword }`。验证码由管理员通过 `/users/:id/reset-code` 生成并线下告知，一次性使用。

**POST `/auth/change-password`**（需登录）：body `{ oldPassword, newPassword }`。成功后应强制前端重新登录。

**DELETE `/auth/account`**（需登录）：软删除 + 资料匿名化 + 打 `deletedAt` 标记，历史订单/售后仍可追溯；该 token 自下一次请求起失效。

**GET `/auth/profile`** 响应示例：

```json
{ "id": 5, "username": "buyer01", "avatar": "...", "role": "user", "merchantId": null }
```

**PATCH `/auth/profile`** 可更新字段：

| 字段                                           | 类型     | 说明                         |
| -------------------------------------------- | ------ | -------------------------- |
| `nickname`                                   | string | 昵称                         |
| `phone`                                      | string | 手机号（校验格式）                  |
| `email`                                      | string | 邮箱                         |
| `avatar`                                     | string | 头像 URL                     |
| `gender`                                     | string | `男` / `女` / `保密`           |
| `birthday`                                   | string | `YYYY-MM-DD`               |
| `bio`                                        | string | 个人简介                       |
| `country` / `province` / `city` / `district` | string | 地区                         |
| `address`                                    | string | 详细地址                       |
| `storeAddress`                               | string | 门店地址（商家）                   |
| `latitude` / `longitude`                     | number | 门店经纬度（-90~~90 / -180~~180） |

---

### 6.2 用户 Users

前缀 `/users`，**全部需登录**。管理端与商家端共用，具体权限由 Service 判定。

| 方法     | 路径                             | 说明                            | 权限校验                 |
| ------ | ------------------------------ | ----------------------------- | -------------------- |
| POST   | `/users`                       | 后台创建用户账号                      | ⚠ 未做角色硬校验            |
| GET    | `/users/me`                    | 分页查询用户列表（见下方注意）               | ⚠ 未做角色硬校验            |
| GET    | `/users/:id/merchant-summary`  | 商家详情聚合（店铺资料/商家码/经营数据/员工/入驻来源） | Service 校验：仅 `admin` |
| GET    | `/users/staff`                 | 本店店员列表（含各人权限）                 | Service 校验：仅店主       |
| PATCH  | `/users/staff/:id/permissions` | 设置店员功能权限（整数组覆盖）               | Service 校验：仅店主       |
| PATCH  | `/users/staff/:id/active`      | 启用 / 停用店员                     | Service 校验：仅店主       |
| PATCH  | `/users/staff/:id`             | 编辑店员资料（昵称/手机号）                | Service 校验：仅店主       |
| GET    | `/users/:id`                   | 用户详情                          | ⚠ 未做角色硬校验            |
| PATCH  | `/users/:id`                   | 更新用户                          | ⚠ 未做角色硬校验            |
| DELETE | `/users/:id`                   | 删除用户                          | ⚠ 未做角色硬校验            |
| POST   | `/users/:id/reset-code`        | 生成重置密码验证码（仅 target 为 `user`）  | Service 校验：仅 `admin` |
| POST   | `/users/:id/ban`               | 封禁商家（`reason` 必填）             | Service 校验：仅 `admin` |
| POST   | `/users/:id/unban`             | 解除封禁                          | Service 校验：仅 `admin` |
| POST   | `/users/:id/reset-password`    | 直接重置为初始密码（默认 `123456`）        | Service 校验：仅 `admin` |
| POST   | `/users/:id/merchant-code`     | 为商家生成商家码（仅首次，生成后锁定）           | Service 校验：仅 `admin` |

> ⚠ 上表 5 个标注「未做角色硬校验」的接口，Service 内只有登录态要求、没有 `role === 'admin'` 判断。理论上任意登录账号（含买家）都能调用用户列表 / 详情 / 更新 / 删除。详见 [8.3 已知问题](#83-已知问题与建议代码核对发现)。

> ⚠ **`GET /users/me` 名不副实**：该方法实际是分页用户列表（`QueryUserDto`），并**不是**"当前登录用户信息"。查当前用户请用 `GET /auth/profile`。

**GET `/users/me` 查询参数**

| 参数                  | 类型      | 说明            |
| ------------------- | ------- | ------------- |
| `keyword`           | string  | 用户名/昵称/手机号关键词 |
| `role`              | string  | 角色筛选          |
| `status`            | string  | 状态筛选          |
| `merchantId`        | number  | 所属商家 id       |
| `isOwner`           | boolean | 是否只看店主        |
| `page` / `pageSize` | number  | 分页            |

**POST `/users` 请求体（CreateUserDto）**

| 字段                               | 类型      | 必填 | 说明                                      |
| -------------------------------- | ------- | -- | --------------------------------------- |
| `username`                       | string  | 是  | 用户名                                     |
| `password`                       | string  | 是  | 密码                                      |
| `role`                           | string  | 否  | `user` / `merchant` / `staff` / `admin` |
| `email`                          | string  | 否  | 邮箱                                      |
| `phone`                          | string  | 否  | 手机号                                     |
| `nickname`                       | string  | 否  | 昵称                                      |
| `avatar`                         | string  | 否  | 头像（URL 校验）                              |
| `gender`                         | string  | 否  | 性别                                      |
| `birthday`                       | string  | 否  | 生日（ISO 日期）                              |
| `bio`                            | string  | 否  | 简介                                      |
| `province` / `city` / `district` | string  | 否  | 地区，清空请传 `null`                          |
| `isActive`                       | boolean | 否  | 是否启用                                    |
| `points`                         | number  | 否  | 积分                                      |
| `merchantId`                     | number  | 否  | 归属店主 id（店员时指定）                          |


**PATCH `/users/staff/:id/permissions`**：body `{ "permissions": ["products","orders"] }`，合法值见 [2.3 店员权限](#23-角色)。空数组表示收回全部权限。

**PATCH `/users/staff/:id/active`**：body `{ "isActive": false }`。停用后该店员无法登录，名下数据保留。

**POST `/users/:id/ban`**：body `{ "reason": "违规上架违禁商品" }`，`reason` 必填，操作人取自 token。

**POST `/users/:id/merchant-code`**：仅在尚未生成过时放行；已有码再调用返回 `1001`，不提供重新生成（避免作废员工手里的旧码）。

---

### 6.3 商品 Products

前缀 `/products`。**读接口公开、写接口需登录**——刻意不在类上挂守卫，避免游客进首页被强跳登录页。

| 方法     | 路径                            | 鉴权   | 说明                                                          |
| ------ | ----------------------------- | ---- | ----------------------------------------------------------- |
| GET    | `/products`                   | 可选登录 | 商品列表（分页，含 `merchantName`）                                   |
| GET    | `/products/hot`               | 公开   | 热销榜（`?limit=`，默认 3；按订单 `quantity` 之和排序，排除已取消/已退款，仅返回在架有货商品） |
| GET    | `/products/sold-map`          | 公开   | 全站销量映射（商品 id → 销量）                                          |
| GET    | `/products/shop/:id`          | 公开   | 店铺公开资料（店铺页头部用）                                              |
| GET    | `/products/:id`               | 可选登录 | 商品详情                                                        |
| GET    | `/products/mine`              | 需登录  | 商家自有商品列表                                                    |
| POST   | `/products`                   | 需登录  | 创建商品                                                        |
| PATCH  | `/products/:id`               | 需登录  | 更新商品                                                        |
| PATCH  | `/products/:id/status`        | 需登录  | 上架 / 下架                                                     |
| DELETE | `/products/:id`               | 需登录  | 删除商品                                                        |
| POST   | `/products/upload/image`      | 需登录  | 上传单张商品图                                                     |
| POST   | `/products/upload/images`     | 需登录  | 批量上传（最多 5 张）                                                |
| POST   | `/products/:id/upload/image`  | 需登录  | 为指定商品上传主图                                                   |
| POST   | `/products/:id/upload/images` | 需登录  | 为指定商品批量上传多图                                                 |

**毛利率（`margin`）数据收口**：列表与详情中的 `margin`（商家成本口径）**仅对管理员与该商品所属商家返回**，游客与普通买家拿不到该字段。带 token 时按身份判定，不带 token 视为游客，不会 401。

**GET `/products` 查询参数（QueryProductDto）**

| 参数                  | 类型     | 说明                 |
| ------------------- | ------ | ------------------ |
| `keyword`           | string | 商品名 / 编号关键词        |
| `merchantId`        | number | 商家 id              |
| `category`          | string | 商品分类               |
| `condition`         | string | 商品状况（新/旧等）         |
| `status`            | enum   | `on` 在架 / `off` 下架 |
| `page` / `pageSize` | number | 分页                 |

**GET `/products/mine`**：店主看本店全部商品；店员只看自己上架/编辑的商品。参数同上。

**POST `/products` 请求体（CreateProductDto）**

| 字段                  | 类型                | 必填 | 说明                      |
| ------------------- | ----------------- | -- | ----------------------- |
| `name`              | string            | 是  | 商品名称                    |
| `productId`         | string            | 是  | 商品业务编号                  |
| `price`             | number            | 是  | 售价（≥0）                  |
| `margin`            | number            | 否  | 毛利率 %（0~100），仅管理员/店家可见  |
| `merchantId`        | number            | 否  | **由服务端按登录态覆盖**，传了也会被改写  |
| `category`          | string            | 否  | 单分类，等价于 `categories[0]` |
| `categories`        | string[]          | 否  | 多分类                     |
| `color` / `colors`  | string / string[] | 否  | 颜色 / 多颜色                |
| `stock`             | number            | 否  | 库存                      |
| `status`            | enum              | 否  | `on` / `off`            |
| `description`       | string            | 否  | 商品描述                    |
| `condition`         | string            | 否  | 商品状况                    |
| `image`             | string            | 否  | 主图 URL                  |
| `images`            | string[]          | 否  | 商品图列表                   |
| `descriptionImages` | string[]          | 否  | 详情图列表                   |
| `specs`             | object[]          | 否  | 规格（品种/尺寸等）              |
| `bundles`           | object[]          | 否  | 捆绑/组合售卖配置               |

**上传接口约定**：`Content-Type: multipart/form-data`，单图字段名 `file`，多图字段名 `files`（最多 5 个）。响应含可访问的图片 URL。

---

### 6.4 购物车 Cart

前缀 `/cart`，**全部需登录**。

> `userId` 一律取登录态，不接受 body / query / 路径传值（DTO 中的 `userId` 已降级为可选，传了不生效）。这是安全修复后的口径：避免改参数就能读写别人的购物车。

| 方法     | 路径                   | 说明                                      |
| ------ | -------------------- | --------------------------------------- |
| POST   | `/cart`              | 加入购物车                                   |
| GET    | `/cart`              | 购物车列表（可按 `merchantId` / `productId` 过滤） |
| GET    | `/cart/:id`          | 购物车条目详情                                 |
| PATCH  | `/cart/:id`          | 更新购物车条目                                 |
| PATCH  | `/cart/:id/quantity` | 修改数量，body `{ "quantity": 2 }`           |
| PATCH  | `/cart/all/checked`  | 全选 / 取消全选，body `{ "checked": true }`    |
| PATCH  | `/cart/:id/checked`  | 单条勾选，body `{ "checked": true }`         |
| DELETE | `/cart/checked`      | 删除所有已勾选商品                               |
| DELETE | `/cart/clear`        | 清空购物车                                   |
| DELETE | `/cart/:id`          | 删除单条                                    |

**POST `/cart` 请求体（CreateCartDto）**

| 字段            | 类型     | 必填 | 说明      |
| ------------- | ------ | -- | ------- |
| `productId`   | number | 是  | 商品 id   |
| `merchantId`  | number | 是  | 商家 id   |
| `productName` | string | 是  | 商品名称    |
| `productNo`   | string | 是  | 商品编号    |
| `price`       | number | 是  | 单价      |
| `quantity`    | number | 否  | 数量，默认 1 |
| `specName`    | string | 否  | 所选规格名   |
| `image`       | string | 否  | 商品图     |
| `stock`       | number | 否  | 库存快照    |

> 路由顺序注意：`checked` / `clear` 声明在 `:id` 之前，否则会被 `:id` 抢先匹配。

---

### 6.5 收藏 Favorites

前缀 `/favorites`，**全部需登录**。`userId` 同样一律取登录态。

| 方法     | 路径                              | 说明                             |
| ------ | ------------------------------- | ------------------------------ |
| POST   | `/favorites`                    | 收藏 / 取消收藏（同一接口切换）              |
| GET    | `/favorites`                    | 收藏列表（分页）                       |
| GET    | `/favorites/status?productId=1` | 查询某商品是否已收藏                     |
| GET    | `/favorites/count`              | 我的收藏总数                         |
| DELETE | `/favorites`                    | 取消收藏，body `{ "productId": 1 }` |

**POST `/favorites` 请求体**：`productId`、`merchantId`、`productName`、`productNo`、`price` 必填；`specName`、`image` 选填。

---

### 6.6 收货地址 Addresses

前缀 `/addresses`，**全部需登录**。分两组：买家地址簿（根路径）与商家地址簿（`merchant/*`，用于发货/退货地址）。

| 方法     | 路径                         | 说明                             |
| ------ | -------------------------- | ------------------------------ |
| GET    | `/addresses`               | 我的地址列表（分页，支持 `keyword`、`type`） |
| POST   | `/addresses`               | 新增地址                           |
| GET    | `/addresses/:id`           | 地址详情                           |
| PATCH  | `/addresses/:id`           | 更新地址                           |
| DELETE | `/addresses/:id`           | 删除地址                           |
| GET    | `/addresses/merchant/list` | 商家地址列表                         |
| POST   | `/addresses/merchant`      | 新增商家地址                         |
| PATCH  | `/addresses/merchant/:id`  | 更新商家地址                         |
| DELETE | `/addresses/merchant/:id`  | 删除商家地址                         |

**请求体（CreateAddressDto）**

| 字段                       | 类型      | 必填 | 说明                                  |
| ------------------------ | ------- | -- | ----------------------------------- |
| `name`                   | string  | 是  | 收货人姓名                               |
| `phone`                  | string  | 是  | 联系电话                                |
| `province`               | string  | 是  | 省                                   |
| `city`                   | string  | 是  | 市                                   |
| `district`               | string  | 是  | 区/县                                 |
| `detail`                 | string  | 是  | 详细地址                                |
| `isDefault`              | boolean | 否  | 是否默认地址                              |
| `type`                   | enum    | 否  | `shipping` 发货 / `return` 退货（商家地址簿用） |
| `latitude` / `longitude` | number  | 否  | 地图选点经纬度                             |

> 归属 `merchantId` / `userId` 由服务端按登录账号回填，客户端传入会被剥离——否则改一个参数就能改别人的地址簿。

---

### 6.7 订单 Orders

前缀 `/orders`，**全部需登录**。

| 方法     | 路径                       | 说明             |
| ------ | ------------------------ | -------------- |
| POST   | `/orders`                | 创建订单           |
| GET    | `/orders`                | 订单列表（分页 + 多条件） |
| GET    | `/orders/:id`            | 订单详情           |
| PATCH  | `/orders/:id`            | 更新订单（状态等）      |
| PATCH  | `/orders/:id/status`     | 变更订单状态（含流转校验）  |
| DELETE | `/orders/:id`            | 删除订单           |
| POST   | `/orders/:id/after-sale` | 买家发起售后         |

**GET `/orders` 查询参数（QueryOrderDto）**

| 参数                  | 类型     | 说明                      |
| ------------------- | ------ | ----------------------- |
| `orderNo`           | string | 订单号精确匹配                 |
| `userId`            | number | 买家 id                   |
| `merchantId`        | number | 商家 id                   |
| `productId`         | number | 商品 id                   |
| `status`            | enum   | 订单状态（见 [8.1](#81-订单状态)） |
| `page` / `pageSize` | number | 分页                      |

**POST `/orders` 请求体（CreateOrderDto）**

| 字段                                 | 类型             | 必填 | 说明                                                    |
| ---------------------------------- | -------------- | -- | ----------------------------------------------------- |
| `userId`                           | number         | 是  | 买家 id                                                 |
| `merchantId`                       | number         | 是  | 商家 id                                                 |
| `productId`                        | number         | 是  | 商品 id（`products.id` 数字主键）                             |
| `productName`                      | string         | 是  | 商品名称快照                                                |
| `price`                            | number         | 是  | 单价                                                    |
| `quantity`                         | number         | 是  | 数量（≥1）                                                |
| `productNo`                        | string         | 否  | 商品编号快照                                                |
| `specName`                         | string         | 否  | 所选规格名                                                 |
| `paymentMethod`                    | enum           | 否  | 支付方式：`wechat` / `alipay` / `card` / `cash` / `member` |
| `deliveryType`                     | enum           | 否  | 配送方式：`express` 快递 / `pickup` 门店自取                     |
| `addressId`                        | number         | 否  | 收货地址 id                                               |
| `remark`                           | string         | 否  | 订单备注                                                  |
| `couponId`                         | number         | 否  | 使用的优惠券（`user_coupons.id`）                             |
| `items`                            | OrderItemDto[] | 否  | 多商品明细；不传则按顶层单商品字段成单                                   |
| `storeName` / `storeAddress`       | string         | 否  | 自提门店名 / 地址快照                                          |
| `storeLatitude` / `storeLongitude` | number         | 否  | 自提门店经纬度                                               |
| `invoiceType`                      | enum           | 否  | 发票类型：`none` 不开发票 / `personal` 电子普票 / `company` 专票     |
| `invoiceTitle`                     | string         | 否  | 发票抬头                                                  |
| `invoiceTaxNo`                     | string         | 否  | 纳税人识别号（单位抬头时填）                                        |
| `invoiceEmail`                     | string         | 否  | 电子发票接收邮箱                                              |

`items[]` 每项：`productId`（必填）、`price`（必填）、`quantity`（必填）、`productName`、`productNo`、`specName`。

**PATCH `/orders/:id/status` 请求体（UpdateOrderStatusDto）**

| 字段           | 类型     | 必填 | 说明                             |
| ------------ | ------ | -- | ------------------------------ |
| `status`     | enum   | 是  | 目标状态，必须在 `ORDER_STATUSES` 白名单内 |
| `carrier`    | string | 否  | 快递公司（转「待收货」时随发货保存，≤50 字）       |
| `trackingNo` | string | 否  | 运单号                            |

**POST `/orders/:id/after-sale` 请求体（AfterSaleDto）**

| 字段       | 类型       | 必填 | 说明                                           |
| -------- | -------- | -- | -------------------------------------------- |
| `reason` | string   | 是  | 售后原因                                         |
| `type`   | enum     | 否  | `refund` 仅退款 / `return` 退货退款 / `exchange` 换货 |
| `detail` | string   | 否  | 补充说明                                         |
| `images` | string[] | 否  | 凭证图片                                         |

> 该接口把订单信息与售后原因组装成站内消息发给该订单商家。仅「待发货 / 待收货 / 已完成」的订单可用，且只能操作自己的订单（管理员可代发起）。

---

### 6.8 售后 AfterSales

前缀 `/after-sales`，**全部需登录**。

| 方法   | 路径                         | 说明              |
| ---- | -------------------------- | --------------- |
| GET  | `/after-sales/mine`        | 我的售后单列表（买家端）    |
| GET  | `/after-sales/mine/:id`    | 我的售后单详情         |
| GET  | `/after-sales`             | 全部售后单列表（商家/管理端） |
| GET  | `/after-sales/:id`         | 售后单详情           |
| POST | `/after-sales/:id/process` | 处理售后单（商家/管理端）   |

**查询参数（QueryAfterSaleDto）**

| 参数                  | 类型     | 说明                                                             |
| ------------------- | ------ | -------------------------------------------------------------- |
| `keyword`           | string | 售后单号 / 订单号 / 买家名称                                              |
| `type`              | enum   | `refund` / `return` / `exchange`                               |
| `status`            | enum   | `pending` / `processing` / `completed` / `rejected` / `closed` |
| `orderStatus`       | string | 关联订单状态                                                         |
| `merchantId`        | number | 商家 id                                                          |
| `page` / `pageSize` | number | 分页                                                             |

**POST `/after-sales/:id/process`**：body `{ "action": "approve", "reply": "已同意退款" }`。

| action    | 允许的前置状态      | 结果状态                                                           | 说明                    |
| --------- | ------------ | -------------------------------------------------------------- | --------------------- |
| `approve` | `pending`    | `refund` 类型 → `completed`；`return` / `exchange` → `processing` | 同意售后                  |
| `reject`  | `pending`    | `rejected`                                                     | 打回，**必须**填 `reply` 理由 |
| `finish`  | `processing` | `completed`                                                    | 确认完成（收到退货/换货完成）       |
| `close`   | 任意非终态        | `closed`                                                       | 关闭售后单                 |

> 终态（`completed` / `rejected` / `closed`）不可再处理，否则返回 `1001`。

---

### 6.9 优惠券 Coupons

前缀 `/coupons`。三套作用域共用同一组服务：买家领券、商家自助发券（`merchant/*`）、平台商城券（`admin/*`）。

| 方法     | 路径                             | 鉴权   | 说明                                           |
| ------ | ------------------------------ | ---- | -------------------------------------------- |
| GET    | `/coupons`                     | 可选登录 | 可领取的券列表（登录后过滤掉已领满的）                          |
| GET    | `/coupons/mine`                | 需登录  | 我的券包（`status`：`usable` / `used` / `expired`） |
| POST   | `/coupons/redeem`              | 需登录  | 兑换码兑换，body `{ "code": "ABC123" }`            |
| POST   | `/coupons/:id/claim`           | 需登录  | 领取优惠券，body `{ "quantity": 1 }`               |
| GET    | `/coupons/merchant/mine`       | 需登录  | 本店发出的券列表                                     |
| POST   | `/coupons/merchant`            | 需登录  | 本店发券                                         |
| PATCH  | `/coupons/merchant/:id/status` | 需登录  | 本店券上/下架，body `{ "status": "on" }`            |
| PATCH  | `/coupons/merchant/:id`        | 需登录  | 更新本店券                                        |
| DELETE | `/coupons/merchant/:id`        | 需登录  | 删除本店券                                        |
| GET    | `/coupons/admin/list`          | 需登录  | 平台券列表（`origin` 区分来源）                         |
| POST   | `/coupons/admin`               | 需登录  | 发布平台商城券                                      |
| PATCH  | `/coupons/admin/:id/status`    | 需登录  | 平台券上/下架                                      |
| PATCH  | `/coupons/admin/:id`           | 需登录  | 更新平台券                                        |
| DELETE | `/coupons/admin/:id`           | 需登录  | 删除平台券（已领取的需先下架）                              |

> 买家侧三个接口（`mine` / `redeem` / `:id/claim`）的 `userId` 一律取登录态，DTO 中降级为可选。

**发券请求体（CreateCouponDto，商家端与平台端共用）**

| 字段                  | 类型      | 必填 | 说明                         |
| ------------------- | ------- | -- | -------------------------- |
| `title`             | string  | 是  | 券名                         |
| `type`              | enum    | 是  | `fixed` 满减 / `percent` 折扣  |
| `value`             | number  | 是  | 面值：满减存金额，折扣存几折             |
| `minAmount`         | number  | 是  | 使用门槛金额                     |
| `scope`             | enum    | 是  | `all` 全场 / `category` 指定类目 |
| `category`          | string  | 否  | `scope=category` 时的类目      |
| `totalCount`        | number  | 否  | 发放总量，0 表示不限量               |
| `perUserLimit`      | number  | 否  | 每人限领张数                     |
| `code`              | string  | 否  | 兑换码（有值即可凭码兑换）              |
| `startAt` / `endAt` | string  | 否  | 生效 / 失效时间（ISO），不传长期有效      |
| `remark`            | string  | 否  | 备注                         |
| `autoGrant`         | boolean | 否  | 是否自动发放                     |


> 更新时 `startAt` / `endAt` 传 `null` 或空串表示清空该时间。

---

### 6.10 评价 Reviews

前缀 `/reviews`。读接口公开，写接口需登录。

| 方法    | 路径                            | 鉴权  | 说明                    |
| ----- | ----------------------------- | --- | --------------------- |
| GET   | `/reviews/product/:productId` | 公开  | 按商品查评价（含平均分、总条数、各档条数） |
| GET   | `/reviews/rating-map`         | 公开  | 批量好评率映射（商品 id → 好评率）  |
| POST  | `/reviews`                    | 需登录 | 发布评价                  |
| GET   | `/reviews/merchant/mine`      | 需登录 | 本店商品收到的全部评价           |
| GET   | `/reviews/admin/list`         | 需登录 | 管理端评价列表               |
| PATCH | `/reviews/admin/:id/handle`   | 需登录 | 管理端处置评价               |

**POST `/reviews` 请求体（CreateReviewDto）**

| 字段           | 类型       | 必填 | 说明                   |
| ------------ | -------- | -- | -------------------- |
| `productId`  | number   | 是  | 商品 id（`products.id`） |
| `rating`     | number   | 是  | 评分 1~5               |
| `orderId`    | number   | 否  | 关联订单 id              |
| `merchantId` | number   | 否  | 商家用户 id              |
| `content`    | string   | 否  | 评价内容                 |
| `images`     | string[] | 否  | 评价图片 URL 列表          |

**GET `/reviews/merchant/mine`**：`tier` 取 `good` / `mid` / `bad` / `all`，`keyword` 按商品名模糊匹配，支持分页。

**PATCH `/reviews/admin/:id/handle`**：body `{ "action": "hide", "remark": "含违规内容" }`。`action` 取 `hide`（隐藏评价）/ `restore`（恢复展示），非 `restore` 一律按 `hide` 处理；`remark` 会展示给商家。

---

### 6.11 店铺关注 ShopFollows

前缀 `/shop-follows`，**全部需登录**。关注关系固定挂在当前登录账号上。

| 方法     | 路径                          | 说明            |
| ------ | --------------------------- | ------------- |
| GET    | `/shop-follows`             | 我关注的店铺列表      |
| GET    | `/shop-follows/:merchantId` | 查询是否已关注某店铺    |
| POST   | `/shop-follows/:merchantId` | 关注店铺          |
| DELETE | `/shop-follows/:merchantId` | 取消关注（未关注也不报错） |

---

### 6.12 消息 Messages

前缀 `/messages`，**全部需登录**。覆盖三块：买家 ↔ 商家会话、平台客服（AI + 人工）、平台通知广播。

| 方法    | 路径                                   | 说明                                            |
| ----- | ------------------------------------ | --------------------------------------------- |
| GET   | `/messages/merchants`                | 商家列表（用户端「联系客服」可切换的商家）                         |
| GET   | `/messages/default-merchant?userId=` | 默认商家：该用户最近下单的商家，无订单回落第一个商家                    |
| GET   | `/messages/conversations`            | 会话列表（商家端）：按用户分组，含最后一条消息与未读数                   |
| GET   | `/messages/my-conversations`         | 会话列表（用户端）：按商家分组                               |
| GET   | `/messages/unread-count`             | 我的未读总数（底部 TabBar 红点）                          |
| GET   | `/messages/ai/status`                | AI 客服状态：`model` 大模型应答 / `kb` 知识库兜底            |
| GET   | `/messages/history`                  | 某用户与某商家的消息，按时间正序                              |
| POST  | `/messages`                          | 发送消息                                          |
| PATCH | `/messages/read`                     | 标记会话已读（把对方发来的标为已读）                            |
| GET   | `/messages/admin-conversations`      | 平台客服会话列表（仅 admin）                             |
| GET   | `/messages/admin-history?userId=`    | 平台客服会话详情：`list` 转人工后 + `aiList` 转人工前（仅 admin） |
| POST  | `/messages/admin-reply`              | 管理员以平台客服身份回复（仅 admin）                         |
| POST  | `/messages/admin-read`               | 管理员标记平台客服会话已读（仅 admin）                        |
| POST  | `/messages/broadcast`                | 发送平台通知（仅 admin）                               |
| GET   | `/messages/broadcasts`               | 平台通知历史（含送达数，仅 admin）                          |

**会话定位参数（ConversationKeyDto）**：`merchantId`（number）、`userId`（number），用于 `history` / `read`。

**POST `/messages`（CreateMessageDto）**

| 字段           | 类型     | 必填  | 说明             |
| ------------ | ------ | --- | -------------- |
| `content`    | string | 是   | 消息内容           |
| `merchantId` | number | 视角色 | 商家 id（买家发送时必填） |
| `userId`     | number | 视角色 | 买家 id（商家回复时必填） |
| `title`      | string | 否   | 标题             |

> 发送方与 `senderRole` 由登录态判定，不信任入参。

**POST `/messages/broadcast`（BroadcastDto）**

| 字段        | 类型     | 必填 | 说明                                                     |
| --------- | ------ | -- | ------------------------------------------------------ |
| `content` | string | 是  | 通知内容（≤1000 字）                                          |
| `target`  | enum   | 是  | 发送对象：`buyers` 普通用户 / `merchants` 商家店员 / `all` 全部非管理员账号 |
| `title`   | string | 否  | 通知标题（≤100 字）                                           |

**GET `/messages/conversations`**：`merchantId` 必填，`limit` 可选（最多返回条数）。

---

### 6.13 首页运营配置 HomeSettings

前缀 `/home-settings`。

| 方法    | 路径               | 鉴权  | 说明                       |
| ----- | ---------------- | --- | ------------------------ |
| GET   | `/home-settings` | 公开  | 获取买家端首页运营配置（轮播、热销、新品、闪购） |
| PATCH | `/home-settings` | 需登录 | 更新首页运营配置（管理员）            |

**PATCH 请求体（HomeSettingsDto）**

| 字段         | 类型       | 必填 | 说明                                                               |
| ---------- | -------- | -- | ---------------------------------------------------------------- |
| `hot`      | object   | 是  | 热销区块 `{ enabled, productIds[] }`                                 |
| `new`      | object   | 是  | 新品区块 `{ enabled, days, productIds[] }`                           |
| `sale`     | object   | 否  | 闪购区块 `{ enabled, sessions[], startTime, endTime, productIds[] }` |
| `carousel` | object[] | 否  | 轮播项 `{ image, link, alt, sort, enabled }`                        |

`sessions[]` 每项：`{ startTime: "HH:mm", endTime: "HH:mm", productIds: number[] }`。

---

### 6.14 数据看板 Dashboard

| 方法  | 路径                        | 鉴权  | 说明                     |
| --- | ------------------------- | --- | ---------------------- |
| GET | `/dashboard/sales?days=7` | 需登录 | 近 N 天逐日销售额与订单数（缺失天补 0） |

`days` 范围 1~365，默认 7，含今天。

**统计口径**：

- 管理员：全站，仅统计「待发货 / 待收货 / 已完成」（买家已付款且未退款）
- 商家（店主/店员）：仅本店，排除「已取消 / 已退款」（含待付款）

---

### 6.15 意见反馈 Feedbacks

前缀 `/feedbacks`，**全部需登录**。

| 方法   | 路径                     | 说明               |
| ---- | ---------------------- | ---------------- |
| POST | `/feedbacks`           | 提交反馈             |
| GET  | `/feedbacks/mine`      | 我的反馈列表（分页）       |
| GET  | `/feedbacks`           | 管理端反馈列表（分页 + 筛选） |
| GET  | `/feedbacks/:id`       | 反馈详情             |
| POST | `/feedbacks/:id/reply` | 回复并变更状态          |

**POST `/feedbacks`**：`content` 必填；`type` 选填（`bug` / `suggest` / `purchase` / `other`）；`images` 选填（string[]）；`contact` 选填。

**GET `/feedbacks`**：`keyword`（内容/联系方式/提交人）、`status`（`pending` / `processing` / `done`）、`type`、`page`、`pageSize`。

**POST `/feedbacks/:id/reply`**：body `{ "status": "done", "reply": "已修复，感谢反馈" }`。

---

### 6.16 商家入驻申请 MerchantApplications

前缀 `/merchant-applications`，**全部需登录**。

| 方法   | 路径                                  | 说明                                 |
| ---- | ----------------------------------- | ---------------------------------- |
| POST | `/merchant-applications`            | 提交入驻申请                             |
| GET  | `/merchant-applications/mine`       | 我的申请记录                             |
| GET  | `/merchant-applications`            | 管理端申请列表（`keyword` / `status` / 分页） |
| GET  | `/merchant-applications/:id`        | 申请详情                               |
| POST | `/merchant-applications/:id/review` | 审核申请                               |

**POST 请求体（CreateMerchantApplicationDto）**

| 字段            | 类型     | 必填 | 说明           |
| ------------- | ------ | -- | ------------ |
| `shopName`    | string | 是  | 店铺名称（≤50 字）  |
| `phone`       | string | 是  | 联系电话，11 位手机号 |
| `category`    | string | 是  | 主营类目         |
| `realName`    | string | 否  | 实名           |
| `contactName` | string | 否  | 联系人          |
| `intro`       | string | 否  | 店铺简介 / 经营说明  |

**POST `/merchant-applications/:id/review`**：body `{ "action": "approve", "remark": "资料齐全" }`，`action` 取 `approve` / `reject`。状态取值 `pending` / `approved` / `rejected`。

---

### 6.17 实名认证 RealNameVerifications

前缀 `/real-name-verifications`，**全部需登录**。买家与商家共用一张表。

| 方法   | 路径                                    | 说明                               |
| ---- | ------------------------------------- | -------------------------------- |
| GET  | `/real-name-verifications/mine`       | 我的实名认证状态                         |
| POST | `/real-name-verifications`            | 提交 / 重新提交认证                      |
| GET  | `/real-name-verifications`            | 管理端列表（`status` / `keyword` / 分页） |
| GET  | `/real-name-verifications/:id`        | 认证详情                             |
| POST | `/real-name-verifications/:id/review` | 审核认证                             |

**POST 请求体（CreateRealNameVerificationDto）**

| 字段             | 类型      | 必填 | 说明         |
| -------------- | ------- | -- | ---------- |
| `realName`     | string  | 是  | 真实姓名       |
| `idCardNo`     | string  | 是  | 身份证号       |
| `idCardFront`  | string  | 是  | 身份证正面图 URL |
| `idCardBack`   | string  | 是  | 身份证反面图 URL |
| `faceVerified` | boolean | 否  | 是否已过人脸核验   |

**POST `/:id/review`**：body `{ "action": "approve", "remark": "" }`，`action` 取 `approve` / `reject`。状态 `pending` / `approved` / `rejected`。

---

### 6.18 解禁申诉 UnbanApplications

前缀 `/unban-applications`。**`POST /apply` 刻意公开**——账号被封禁的人登不进来，要求先登录才能申诉等于把路堵死。

| 方法   | 路径                               | 鉴权  | 说明                               |
| ---- | -------------------------------- | --- | -------------------------------- |
| POST | `/unban-applications/apply`      | 公开  | 未登录提交申诉（带账号密码核验身份）               |
| POST | `/unban-applications`            | 需登录 | 在线商家被封禁后就近提交                     |
| GET  | `/unban-applications/mine`       | 需登录 | 我的申诉记录                           |
| GET  | `/unban-applications`            | 需登录 | 管理端列表（`keyword` / `status` / 分页） |
| GET  | `/unban-applications/:id`        | 需登录 | 申诉详情（管理端）                        |
| POST | `/unban-applications/:id/review` | 需登录 | 审核申诉                             |

**POST `/apply`**：body `{ "username": "shop01", "password": "******", "reason": "误封说明" }`（`phone` 选填）。

**POST `/unban-applications`**：走 token，无需密码，body `{ "reason": "...", "phone": "..." }`。

**POST `/:id/review`**：body `{ "action": "approve", "remark": "情况属实" }`。

---

### 6.19 商品举报 ProductReports

前缀 `/product-reports`，**全部需登录**。

| 方法   | 路径                            | 说明                               |
| ---- | ----------------------------- | -------------------------------- |
| POST | `/product-reports`            | 举报商品                             |
| GET  | `/product-reports/mine`       | 我的举报记录                           |
| GET  | `/product-reports`            | 管理端列表（`keyword` / `status` / 分页） |
| GET  | `/product-reports/:id`        | 举报详情                             |
| POST | `/product-reports/:id/review` | 审核举报                             |

**POST 请求体（CreateProductReportDto）**

| 字段          | 类型     | 必填 | 说明                                 |
| ----------- | ------ | -- | ---------------------------------- |
| `productId` | number | 是  | 被举报商品 id                           |
| `reason`    | string | 是  | 举报类型（`虚假宣传/与描述不符`、`假冒/侵权`、`违禁品` 等） |
| `detail`    | string | 否  | 补充说明（≤500 字）                       |

**POST `/:id/review`**：body `{ "action": "approve", "remark": "已下架处理" }`。状态 `pending` / `approved` / `rejected`。

---

### 6.20 文件上传 Upload

前缀 `/upload`，**全部需登录**。

| 方法     | 路径             | 说明                           |
| ------ | -------------- | ---------------------------- |
| POST   | `/upload/file` | 通用文件上传（multipart，字段名 `file`） |
| POST   | `/upload`      | 创建上传记录（JSON）                 |
| GET    | `/upload`      | 上传记录列表                       |
| GET    | `/upload/:id`  | 上传记录详情                       |
| PATCH  | `/upload/:id`  | 更新上传记录                       |
| DELETE | `/upload/:id`  | 删除上传记录                       |

**上传限制**（`POST /upload/file`）：

- 大小上限 **10MB**
- 允许的 MIME：`image/jpeg`、`image/png`、`image/gif`、`image/webp`、`image/svg+xml`、`video/mp4`、`video/webm`、`audio/mpeg`、`audio/wav`、`application/pdf`、`application/msword`、`application/vnd.openxmlformats-officedocument.wordprocessingml.document`、`application/vnd.ms-excel`、`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
- 返回值含可访问 URL，形如 `/uploads/<uuid>.<ext>`，拼接服务地址即可访问

---

### 6.21 日志说明 LogNotes

前缀 `/log-notes`，**全部需登录**（内容只服务后台说明页，不对游客开放）。

| 方法     | 路径                     | 说明         |
| ------ | ---------------------- | ---------- |
| GET    | `/log-notes?groupKey=` | 按分组查日志说明条目 |
| POST   | `/log-notes`           | 新增一条日志说明   |
| DELETE | `/log-notes/:id`       | 删除一条日志说明   |

**POST 请求体**：`name`（标题，必填）、`desc`（说明内容，必填）、`groupKey`（分组键，选填）。

---

## 7. 典型业务流程

### 7.1 登录 → 拿身份 → 请求业务接口

```
POST /api/auth/login          → accessToken + user{role, merchantId, isOwner, permissions}
GET  /api/auth/profile        → 校验 token 是否有效
GET  /api/products?page=1     → 带 Authorization 请求；margin 按身份裁剪
```

### 7.2 商家入驻

```
1. POST /api/auth/register           body: { username, password, phone, registerCode }
2. POST /api/merchant-applications   body: { shopName, phone, category, realName, intro }
3. 管理员：GET /api/merchant-applications?status=pending
4. 管理员：POST /api/merchant-applications/:id/review   body: { action: "approve" }
5. 商家：POST /api/products          创建商品（merchantId 由服务端绑定）
```

### 7.3 买家下单

```
1. POST /api/cart                          加入购物车
2. PATCH /api/cart/all/checked             body: { checked: true }
3. GET  /api/addresses                     选收货地址
4. GET  /api/coupons/mine?status=usable    选券
5. POST /api/orders                        下单，带 addressId / couponId / items
6. 商家：PATCH /api/orders/:id/status      body: { status: "待收货", carrier, trackingNo }
7. 买家：POST /api/orders/:id/after-sale   需要时发起售后
```

### 7.4 店员账号

```
1. 店主：GET  /api/auth/my-merchant-code          取本店商家码
2. 员工：POST /api/auth/register                  body: { ..., merchantCode: "<本店商家码>" }
3. 店主：GET  /api/users/staff                    查看员工
4. 店主：PATCH /api/users/staff/:id/permissions   body: { permissions: ["products","orders"] }
5. 店主：PATCH /api/users/staff/:id/active        body: { isActive: false } 停用
```


### 7.5 封禁与申诉

```
1. 管理员：POST /api/users/:id/ban                  body: { reason }
2. 商家登录被拦（code 2002，message + data 带封禁理由）
3. 商家未登录：POST /api/unban-applications/apply   body: { username, password, reason }
   或已登录：  POST /api/unban-applications          body: { reason }
4. 管理员：POST /api/unban-applications/:id/review  body: { action: "approve" }
5. 管理员：POST /api/users/:id/unban
```

---

## 8. 附录：枚举与已知问题

### 8.1 订单状态

| <u>值</u>     | <u>含义</u>          |
| ------------ | ------------------ |
| <u>`待付款`</u> | <u>已创建未支付</u>      |
| <u>`待发货`</u> | <u>买家已付款，等商家发货</u> |
| <u>`待收货`</u> | <u>商家已发货，运输中</u>   |
| <u>`已完成`</u> | <u>交易完成</u>        |
| <u>`已取消`</u> | <u>订单取消</u>        |
| <u>`已退款`</u> | <u>已退款</u>         |
| <u>`待售后`</u> | <u>进入售后流程</u>      |

> 状态为**中文字符串**而非英文枚举，与数据库字段、前端文案保持一致，改动需三端同步。

### 8.2 其他状态/类型枚举

| 枚举         | 取值                                                             |
| ---------- | -------------------------------------------------------------- |
| 售后类型       | `refund` / `return` / `exchange`                               |
| 售后状态       | `pending` / `processing` / `completed` / `rejected` / `closed` |
| 优惠券类型      | `fixed`（满减）/ `percent`（折扣）                                     |
| 优惠券范围      | `all` / `category`                                             |
| 用户券状态      | `usable` / `used` / `expired`                                  |
| 券上下架       | `on` / `off`                                                   |
| 商品状态       | `on` / `off`                                                   |
| 反馈类型       | `bug` / `suggest` / `purchase` / `other`                       |
| 反馈状态       | `pending` / `processing` / `done`                              |
| 入驻/举报/申诉状态 | `pending` / `approved` / `rejected`                            |
| 实名认证状态     | `pending` / `approved` / `rejected`                            |
| 审核动作       | `approve` / `reject`                                           |
| 售后处理动作     | `approve` / `reject` / `finish` / `close`                      |
| 评价处置动作     | `hide` / `restore`                                             |
| 地址用途       | `shipping` / `return`                                          |
| 支付方式       | `wechat` / `alipay` / `card` / `cash` / `member`               |
| 配送方式       | `express` 快递 / `pickup` 自提                                     |
| 发票类型       | `none` / `personal` / `company`                                |
| 通知对象       | `buyers` / `merchants` / `all`                                 |
| 性别         | `男` / `女` / `保密`                                               |

### 8.3 已知问题与建议（代码核对发现）

| # | 位置                               | 问题                                                                                                          | 建议                                                            |
| - | -------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 1 | `src/swagger.ts`                 | 文档标题、描述、`customSiteTitle` 仍是模板残留的「校园新闻资讯 API」，与电商项目不符                                                       | 改为「优品商城 API」                                                  |
| 2 | `src/swagger.ts`                 | 只注册了 7 个 tag（Auth/Users/Upload/地址/Products/Orders/Cart），其余 15 个模块无 tag 描述                                   | 补齐 `.addTag(...)` 或删除该配置交由 `@ApiTags` 自动收集                    |
| 3 | `docs/swagger.json`              | 停留在仅 7 个模块、123 条路径的旧版本（156 条实际接口），与实际代码不一致                                                                  | 重新启动服务重新生成，或改为 CI 流程产出                                        |
| 4 | `GET /users/me`                  | 路径语义是"当前用户"，实际实现是分页用户列表                                                                                     | 改名 `GET /users`，或把当前用户逻辑迁回此路径                                 |
| 5 | `RolesGuard`                     | `canActivate` 直接 `return true`，`@Roles()` 完全不生效                                                             | 删除该 guard 避免误用，或在 Service 层统一角色校验并加注释说明                       |
| 6 | `users.controller` 部分 swagger 描述 | 店员权限描述仍写 `shopCode`（代码中已移出授权清单）                                                                             | 同步描述为 `products/orders/aftersales/messages/reviews`           |
| 7 | `app.module.ts`                  | `synchronize: true` 在生产环境会按实体自动改表，有丢数据风险                                                                    | 生产改为 `false` + migration                                      |
| 8 | 全部接口                             | 无统一限流、无 `X-Request-Id` 返回                                                                                   | 建议加 `@nestjs/throttler` 与请求 ID 便于排查                           |
| 9 | `users.service.ts`               | `POST /users`、`GET /users/me`、`GET/PATCH/DELETE /users/:id` 只校验登录态，**未校验 `role === 'admin'`**，任意登录账号可读写任意用户 | 在 Service 入口统一加 `assertAdmin(operatorId)`（可复用 `findUserRole`） |

---

**文档维护**：新增/修改接口时，请同步更新本文档对应章节与第 5 节的数量统计；`Swagger UI` 与本文档互为印证，二者不一致时以源码为准。
