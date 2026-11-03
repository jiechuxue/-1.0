import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { dirname, resolve } from 'path';

/**
 * Swagger 文档基础配置
 */
export function buildSwaggerConfig() {
  return new DocumentBuilder()
    .setTitle('校园新闻资讯 API')
    .setDescription('校园新闻资讯小程序 / 后台管理端 接口文档')
    .setVersion('1.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        in: 'header',
      },
      'access-token',
    )
    .addTag('Auth', '认证相关')
    .addTag('Users', '用户管理')
    .addTag('Upload', '文件上传')
    .addTag('地址管理', '收货地址')
    .addTag('Products', '商品管理')
    .addTag('Orders', '订单管理')
    .addTag('Cart', '购物车')
    .build();
}

/**
 * 创建 OpenAPI 文档对象
 */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  return SwaggerModule.createDocument(app, buildSwaggerConfig());
}

/**
 * 注册 Swagger UI 路由
 *
 * @param app   NestJS 应用实例
 * @param path  Swagger UI 访问路径，默认 `api/docs`
 * @returns     生成的 OpenAPI 文档对象
 */
export function setupSwagger(
  app: INestApplication,
  path = 'api/docs',
): OpenAPIObject {
  const document = createOpenApiDocument(app);
  SwaggerModule.setup(path, app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
    },
    customSiteTitle: '校园新闻资讯 API 文档',
  });
  return document;
}

/**
 * 将 OpenAPI 文档写入 JSON 文件
 *
 * @param document OpenAPI 文档对象
 * @param outFile  输出文件绝对/相对路径，默认 `docs/swagger.json`
 */
export function writeSwaggerJson(
  document: OpenAPIObject,
  outFile = 'docs/swagger.json',
): string {
  const target = resolve(process.cwd(), outFile);
  const dir = dirname(target);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(target, JSON.stringify(document, null, 2), 'utf-8');
  return target;
}
