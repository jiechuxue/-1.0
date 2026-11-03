/**
 * Swagger 文档独立生成脚本
 *
 * 用法：
 *   pnpm run swagger:gen
 *
 * 不会启动 HTTP 服务器，仅创建 Nest 应用上下文以收集路由元数据，
 * 然后将 OpenAPI 文档输出到 docs/swagger.json。
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { createOpenApiDocument, writeSwaggerJson } from './swagger';

async function generate() {
  // 使用 createApplicationContext 而不是 create，避免初始化 HTTP 适配层
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn'],
  });
  await app.init();

  const document = createOpenApiDocument(app);
  const outFile = writeSwaggerJson(document, 'docs/swagger.json');

  // eslint-disable-next-line no-console
  console.log(`✅ Swagger 文档已生成: ${outFile}`);

  await app.close();
  process.exit(0);
}

generate().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('❌ Swagger 生成失败:', err);
  process.exit(1);
});
