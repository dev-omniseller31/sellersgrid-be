import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { MarketplacesModule } from './modules/marketplaces/marketplaces.module';
import { ProductsModule } from './modules/products/products.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { OrdersModule } from './modules/orders/orders.module';
import { ReportsModule } from './modules/reports/reports.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { SyncJobsModule } from './modules/sync-jobs/sync-jobs.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { MailModule } from './modules/mail/mail.module';


type RdsSslOptions = {
  ca: string;
  rejectUnauthorized: boolean;
  servername: string;
};

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,

      envFilePath: ['.env.local', '.env'],

      validationSchema: z.object({
        NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
        PORT: z.coerce.number().int().min(1).max(65535).default(3000),
        DB_HOST: z.string().min(1),
        DB_PORT: z.coerce.number().int().min(1).max(65535),
        DB_USERNAME: z.string().min(1),
        DB_PASSWORD: z.string().min(1),
        DB_NAME: z.string().min(1),
        DB_SSL: z.enum(['true', 'false']),
        DB_SSL_CA_PATH: z.string().min(1),
        DB_TLS_SERVER_NAME: z.string().min(1),
        CORS_ORIGINS: z.string().default('http://localhost:5173'),
        JWT_ACCESS_SECRET: z.string().min(32),
        JWT_REFRESH_SECRET: z.string().min(32),
        TERMS_VERSION: z.string().min(1),
      }),
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],

      useFactory: (configService: ConfigService): TypeOrmModuleOptions => {
        const useSSL = configService.get<string>('DB_SSL') === 'true';
        const rdsServerName = configService.getOrThrow<string>('DB_TLS_SERVER_NAME');

        // ============================================
        // PostgreSQL SSL Configuration
        // ============================================

        let sslOptions: RdsSslOptions | false = false;

        if (useSSL) {
          const certificatePath = resolve(configService.getOrThrow<string>('DB_SSL_CA_PATH'));

          sslOptions = {
            ca: readFileSync(certificatePath, 'utf8'),
            rejectUnauthorized: true,
            servername: rdsServerName, // AWS RDS endpoint for certificate verification.
          };
        }

        // ============================================
        // PostgreSQL Connection Configuration
        // ============================================

        return {
          type: 'postgres',
          host: configService.getOrThrow<string>('DB_HOST'),
          port: configService.getOrThrow<number>('DB_PORT'),
          username: configService.getOrThrow<string>('DB_USERNAME'),
          password: configService.getOrThrow<string>('DB_PASSWORD'),
          database: configService.getOrThrow<string>('DB_NAME'),
          autoLoadEntities: true,
          synchronize: false,
          migrationsRun: false,
          ssl: sslOptions,

          extra: {
            max: 5,
            connectionTimeoutMillis: 10000,
            idleTimeoutMillis: 30000,
          },

          retryAttempts: 3,
          retryDelay: 3000,
          logging: ['error', 'warn'],
        };
      },
    }),

    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 100,
      },
    ]),

    AuthModule,
    UsersModule,
    OrganizationsModule,
    MarketplacesModule,
    ProductsModule,
    InventoryModule,
    OrdersModule,
    ReportsModule,
    AnalyticsModule,
    SyncJobsModule,
    MailModule,
  ],

  controllers: [AppController],

  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule { }
