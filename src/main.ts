import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  // ==========================================
  // Application configuration
  // ==========================================

  const port = Number(configService.get<string>('PORT') ?? 3000);
  const isProduction = configService.get<string>('NODE_ENV') === 'production';
  const appEnv = configService.get<string>('APP_ENV') ?? 'development';

  const swaggerEnabled = configService
      .get<string>('SWAGGER_ENABLED', String(!isProduction))
      .toLowerCase() === 'true';

  const swaggerAllowHttp = configService.get<string>('SWAGGER_ALLOW_HTTP', 'false').toLowerCase() === 'true';

  // ==========================================
  // Security headers
  // ==========================================

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...(swaggerEnabled && swaggerAllowHttp
            ? {
              upgradeInsecureRequests: null,
            }
            : {}),
        },
      },
    }),
  );

  // ==========================================
  // Global API prefix
  // ==========================================

  app.setGlobalPrefix('api/v1');

  // ==========================================
  // CORS configuration
  // ==========================================

  const allowedOrigins = (configService.get<string>('CORS_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: false,
  });

  // ==========================================
  // Global request validation
  // ==========================================

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  // ==========================================
  // Swagger API documentation
  // ==========================================

  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('SellersGrid API')
      .setDescription(
        'SellersGrid Multi-Marketplace Seller Management and Analytics API',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);

    SwaggerModule.setup('docs', app, document, {
      useGlobalPrefix: false,
      customSiteTitle: 'SellersGrid API Documentation',

      swaggerOptions: {
        persistAuthorization: false,
        displayRequestDuration: true,
        filter: true,
        docExpansion: 'none',
        tagsSorter: 'alpha',
        operationsSorter: 'alpha',
      },
    });
  }

  // ==========================================
  // Graceful application shutdown
  // ==========================================

  app.enableShutdownHooks();

  // ==========================================
  // Start application
  // ==========================================

  await app.listen(port, '127.0.0.1');

  console.log('==========================================');
  console.log('SellersGrid Backend Application');
  console.log('==========================================');

  console.log(`Environment: ${appEnv}`);

  console.log(
    `Node Environment: ${isProduction ? 'production' : 'development'}`,
  );

  console.log(`SellersGrid API running at http://localhost:${port}/api/v1`);

  if (swaggerEnabled) {
    console.log(`Swagger UI running at http://localhost:${port}/docs`);
    console.log(`Swagger JSON available at http://localhost:${port}/docs-json`);
  } else {
    console.log('Swagger documentation is disabled.');
  }

  console.log('==========================================');
}

void bootstrap();
