import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { setupSwagger, writeSwaggerJson } from './swagger';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');

  // 启用 CORS，支持跨域访问
  app.enableCors({
    origin: process.env.CORS_ORIGINS?.split(',') || '*',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  });

  // 全局参数校验
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  // 全局请求日志拦截器 - 输出请求 URL、请求时间和响应时间
  app.useGlobalInterceptors(new LoggingInterceptor());

  // 全局响应拦截器 - 统一包装响应格式
  app.useGlobalInterceptors(new TransformInterceptor());

  // 全局异常过滤器 - 统一错误响应格式
  app.useGlobalFilters(new HttpExceptionFilter());

  // 全局接口前缀（可选，按需开启）
  // app.setGlobalPrefix('api');

  // ===== Swagger 接入 =====
  const document = setupSwagger(app, 'docs');

  // 启动时把 OpenAPI 文档写入 docs/swagger.json，
  // 仅在开发环境或显式开启时生成，避免污染生产产物
  if (
    process.env.NODE_ENV !== 'production' ||
    process.env.SWAGGER_EMIT === '1'
  ) {
    const outFile = writeSwaggerJson(document, 'docs/swagger.json');
    // eslint-disable-next-line no-console
    console.log(`📝 Swagger JSON 已生成: ${outFile}`);
  }

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  // eslint-disable-next-line no-console
  console.log(`🚀 服务已启动: http://localhost:${port}`);
  // eslint-disable-next-line no-console
  console.log(`📖 Swagger 文档: http://localhost:${port}/docs`);
}
bootstrap();
