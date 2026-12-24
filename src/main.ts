import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import * as express from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(express.json({ limit: '10mb' }));
  app.getHttpAdapter().getInstance().disable('etag');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );
  app.enableCors({
    origin: [
      'http://localhost:5173',
      'https://api.example.com',
    ],
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  app.setGlobalPrefix('api');

  const config = new DocumentBuilder()
    .setTitle('Acme Paints — Scheme Letter Generation API')
    .setDescription(
      'Centralized platform for creating, editing, and distributing monthly promotional scheme letters across 29+ regions.',
    )
    .setVersion('1.0')
    .addTag('master-schemes', 'Master scheme lifecycle (draft → published)')
    .addTag('regional-schemes', 'Per-region overrides, resolve, and delta')
    .addTag('product-master', 'Product types, categories, and products')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT || 3000);
}
bootstrap();
