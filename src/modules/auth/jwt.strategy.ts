import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { isUUID } from 'class-validator';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, MoreThan } from 'typeorm';

import { UsersService } from '../users/users.service';
import { RefreshSessionEntity } from './entities/refresh-session.entity';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';

interface AccessTokenPayload {
    sub: string;
    sid: string;
    tv: number;
    typ: 'access';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
    constructor(
        private readonly usersService: UsersService,

        @InjectRepository(RefreshSessionEntity)
        private readonly sessionRepository: Repository<RefreshSessionEntity>,

        configService: ConfigService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
            issuer: 'ecom-seller-api',
            audience: 'ecom-seller-web',
            algorithms: ['HS256'],
        });
    }

    async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
        // 1. Validate JWT claims
        if (payload.typ !== 'access' || !Number.isInteger(payload.tv) || !isUUID(payload.sub) || !isUUID(payload.sid)) {
            throw new UnauthorizedException('Invalid access token');
        }

        // 2. Verify user and refresh session in PostgreSQL
        const [user, session] = await Promise.all([
            this.usersService.findById(payload.sub),

            this.sessionRepository.findOne({
                select: { id: true },
                where: {
                    id: payload.sid,
                    userId: payload.sub,
                    revokedAt: IsNull(),
                    expiresAt: MoreThan(new Date()),
                },
            }),
        ]);

        // 3. Validate account and session
        if (!user || !user.isActive || user.tokenVersion !== payload.tv || !session) {
            throw new UnauthorizedException('Session expired or revoked');
        }

        // 4. Attach authenticated user to request.user
        return {
            userId: user.id,
            email: user.email,
            platformRole: user.platformRole,
            sessionId: payload.sid,
        };
    }
}
