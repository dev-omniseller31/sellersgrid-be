
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { z } from 'zod';

import {
  ThrottlerGuard,
  ThrottlerModule,
} from '@nestjs/throttler';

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

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,

      envFilePath: ['.env.local', '.env'],

      validationSchema: z.object({
        NODE_ENV: z
          .enum(['development', 'test', 'production'])
          .default('development'),

        PORT: z.coerce
          .number()
          .int()
          .min(1)
          .max(65535)
          .default(3000),

        MONGODB_URI: z.string().min(1),
        CORS_ORIGINS: z.string().default('http://localhost:5173',),
        JWT_ACCESS_SECRET: z.string().min(32),
        JWT_REFRESH_SECRET: z.string().min(32),
      }),
    }),

    MongooseModule.forRootAsync({
      inject: [ConfigService],

      useFactory: (configService: ConfigService) => ({
        uri: configService.getOrThrow<string>(
          'MONGODB_URI',
        ),
      }),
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

  providers: [AppService,
    {
    provide: APP_GUARD,
    useClass: ThrottlerGuard,
  },
  ],
})
export class AppModule { }
