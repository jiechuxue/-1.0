# 优品商城前端

这是一个基于 Vue 3、Vite、Pinia 和 Element Plus 的商城前端，包含商品浏览、搜索、详情、注册登录、购物车、订单和个人设置。

## 本地运行

```bash
npm install
npm run dev
```

开发服务器默认把 `/api` 和 `/uploads` 转发到 `http://127.0.0.1:3000`。如后端地址不同，复制 `.env.example` 为 `.env.local` 后修改：

```env
VITE_API_BASE_URL=/api
VITE_API_PROXY_TARGET=http://127.0.0.1:3000
```

## 构建

```bash
npm run build
npm run preview
```

登录接口需要返回 `accessToken` 和用户 `id`。前端会在请求中自动携带 Bearer Token；当接口返回 401 或登录过期错误时，会清理本地登录态并回到登录页。
