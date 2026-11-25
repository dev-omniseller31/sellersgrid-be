import 'reflect-metadata';

import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkServerIdentity } from 'node:tls';

import { UserEntity } from '../modules/users/entities/user.entity';
import { RefreshSessionEntity } from '../modules/auth/entities/refresh-session.entity';

// Load local overrides first.
config({ path: '.env.local' });
config({ path: '.env' });

const useSSL = process.env.DB_SSL === 'true';

export default new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 15432),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,

    entities: [
        UserEntity,
        RefreshSessionEntity,
        // Add OrganizationEntity and MembershipEntity after creating those PostgreSQL entity classes.
    ],

    migrations: [__dirname + '/migrations/*{.ts,.js}'],
    migrationsTableName: 'schema_migrations',
    synchronize: false,
    migrationsRun: false,

    ssl: useSSL
        ? {
            ca: readFileSync(
                resolve(process.env.DB_SSL_CA_PATH || 'certs/ap-south-1-bundle.pem'),
                'utf8',
            ),

            rejectUnauthorized: true,
            checkServerIdentity: (_host: string, cert: Parameters<typeof checkServerIdentity>[1]) => checkServerIdentity(process.env.DB_TLS_SERVER_NAME!, cert),
        } as any
        : false,
});
