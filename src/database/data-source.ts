import 'reflect-metadata';

import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkServerIdentity } from 'node:tls';

import { UserEntity } from '../modules/users/entities/user.entity';
import { RefreshSessionEntity } from '../modules/auth/entities/refresh-session.entity';
import { EmailVerificationEntity } from '../modules/auth/entities/email-verification.entity';

// Load local overrides first.
config({ path: '.env.local' });
config({ path: '.env' });

type RdsSslOptions = {
    ca: string;
    rejectUnauthorized: boolean;
    servername: string;
};

const useSSL = process.env.DB_SSL === 'true';
let sslOptions: RdsSslOptions | false = false;

if (useSSL) {
    const certificatePath = resolve(process.env.DB_SSL_CA_PATH!);

    sslOptions = {
        ca: readFileSync(certificatePath, 'utf8'),
        rejectUnauthorized: true,
        servername: process.env.DB_TLS_SERVER_NAME!,
    };
}

export default new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST,  // || '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,

    entities: [
        UserEntity,
        RefreshSessionEntity,
        EmailVerificationEntity,
        // Add OrganizationEntity and MembershipEntity after creating those PostgreSQL entity classes.
    ],

    migrations: [__dirname + '/migrations/*{.ts,.js}'],
    synchronize: false,
    migrationsRun: false,

    ssl: sslOptions,
    logging: ['error', 'warn'],
});
