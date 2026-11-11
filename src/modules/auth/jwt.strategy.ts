
import { Injectable, UnauthorizedException, } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { PassportStrategy } from '@nestjs/passport';

import { Model, Types } from 'mongoose';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { UsersService } from '../users/users.service';
import { RefreshSession, RefreshSessionDocument, } from './schemas/refresh-session.schema';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';

interface AccessTokenPayload {
    sub: string;
    sid: string;
    tv: number;
    typ: 'access';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt',) {
    constructor(
        private readonly usersService: UsersService,

        @InjectModel(RefreshSession.name)
        private readonly sessionModel: Model<RefreshSessionDocument>,

        configService: ConfigService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: configService.getOrThrow<string>('JWT_ACCESS_SECRET',),
            issuer: 'ecom-seller-api',
            audience: 'ecom-seller-web',
            algorithms: ['HS256'],
        });
    }

    async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
        if (
            payload.typ !== 'access' ||
            !Number.isInteger(payload.tv) ||
            !Types.ObjectId.isValid(payload.sub) ||
            !Types.ObjectId.isValid(payload.sid)
        ) {
            throw new UnauthorizedException(
                'Invalid access token',
            );
        }

        // Check that the user exists and the login session
        // is still valid.
        const [user, session] = await Promise.all([
            this.usersService.findById(payload.sub),

            this.sessionModel.exists({
                _id: payload.sid,
                userId: payload.sub,
                revokedAt: null,
                expiresAt: {
                    $gt: new Date(),
                },
            }),
        ]);

        if (
            !user ||
            !user.isActive ||
            user.tokenVersion !== payload.tv ||
            !session
        ) {
            throw new UnauthorizedException(
                'Session expired or revoked',
            );
        }

        // Attached to request.user by Passport.
        return {
            userId: user._id.toString(),
            email: user.email,
            platformRole: user.platformRole,
            sessionId: payload.sid,
        };
    }
}
