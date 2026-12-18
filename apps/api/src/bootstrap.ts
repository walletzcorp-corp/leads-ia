import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { jwtSecret } from './common/auth';

export function configureApp(app: INestApplication) {
  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: (process.env.WEB_ORIGIN || 'http://localhost:3015').split(','), credentials: true });
  (app.getHttpAdapter().getInstance() as any).set('trust proxy', 1);
  const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Walletz Leads AI API').setVersion('1.0.0').addCookieAuth('wl_session').build());
  SwaggerModule.setup('api/docs', app, doc);
}

export async function createApp(): Promise<INestApplication> {
  jwtSecret(); // falha cedo em produção sem segredo forte
  const app = await NestFactory.create(AppModule, { logger: process.env.NODE_ENV === 'test' ? false : ['error', 'warn'] });
  configureApp(app);
  return app;
}
