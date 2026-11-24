import {
    ConflictException,
    Injectable,
    UnauthorizedException,
    BadRequestException,
    Logger,
} from '@nestjs/common';

import { randomBytes } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';

import { createHash, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { Model, Types } from 'mongoose';

import { UsersService } from '../users/users.service';

import {
    RefreshSession,
    RefreshSessionDocument,
} from './schemas/refresh-session.schema';

import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';

import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';

import { User, UserDocument } from '../users/schemas/user.schema';

import { MailService } from '../mail/mail.service';

import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

// --------------------------------------------------
// JWT Configuration
// --------------------------------------------------

const ACCESS_TOKEN_TTL = '15m' as const;
const REFRESH_TOKEN_TTL = '7d' as const;

const ACCESS_TOKEN_SECONDS = 15 * 60;

const REFRESH_TOKEN_MS = 7 * 24 * 60 * 60 * 1000;

const JWT_ISSUER = 'ecom-seller-api';
const JWT_AUDIENCE = 'ecom-seller-web';

// --------------------------------------------------
// JWT Payload Types
// --------------------------------------------------

interface RefreshTokenPayload {
    sub: string;
    sid: string;
    jti: string;
    tv: number;
    typ: 'refresh';
}

// --------------------------------------------------
// Helpers
// --------------------------------------------------

function hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
    private readonly logger = new Logger(AuthService.name);
    
    constructor(
        private readonly usersService: UsersService,
        private readonly jwtService: JwtService,
        private readonly configService: ConfigService,
        private readonly mailService: MailService,

        // Refresh Session MongoDB Model
        @InjectModel(RefreshSession.name)
        private readonly sessionModel: Model<RefreshSessionDocument>,

        // User MongoDB Model
        @InjectModel(User.name)
        private readonly userModel: Model<UserDocument>,
    ) {}


    // ================================================
    // 1. REGISTER
    // ================================================

    async register(dto: RegisterDto) {
        const email = dto.email.trim().toLowerCase();

        // Check for duplicate user.
        const existingUser = await this.usersService.findByEmail(email);

        if (existingUser) {
            throw new ConflictException('Email address is already registered');
        }

        // Hash the plain-text password.
        const passwordHash = await argon2.hash(dto.password, {
            type: argon2.argon2id,
        });

        try {
            const user = await this.usersService.create({
                firstName: dto.firstName,
                lastName: dto.lastName,
                email,
                passwordHash,
            });

            // Never return passwordHash.
            return {
                message: 'User registered successfully',
                user: {
                    id: user._id.toString(),
                    firstName: user.firstName,
                    lastName: user.lastName,
                    email: user.email,
                    platformRole: user.platformRole,
                    emailVerified: user.emailVerified,
                },
            };
        } catch (error) {
            // Handle concurrent duplicate registration attempts.
            if ((error as { code?: number }).code === 11000) {
                throw new ConflictException('Email address is already registered');
            }

            throw error;
        }
    }

    // ================================================
    // 2. LOGIN
    // ================================================

    async login(dto: LoginDto) {
        const email = dto.email.trim().toLowerCase();

        // Explicitly include the stored password hash.
        const user = await this.usersService.findWithPassword(email);

        if (!user || !user.isActive || !user.passwordHash) {
            throw new UnauthorizedException('Invalid email or password');
        }

        const isPasswordValid = await argon2.verify(
            user.passwordHash,
            dto.password,
        );

        if (!isPasswordValid) {
            throw new UnauthorizedException('Invalid email or password');
        }

        const userId = user._id.toString();

        // Pre-generate a MongoDB session ID.
        const sessionId = new Types.ObjectId();

        // Generate access and refresh tokens.
        const tokens = await this.generateTokens(
            userId,
            sessionId.toString(),
            user.tokenVersion,
        );

        // Persist the session before returning tokens.
        await this.sessionModel.create({
            _id: sessionId,
            userId: user._id,
            refreshTokenHash: hashRefreshToken(tokens.refreshToken),
            expiresAt: new Date(Date.now() + REFRESH_TOKEN_MS),
            revokedAt: null,
        });

        return {
            message: 'Login successful',
            ...tokens,
            user: {
                id: userId,
                firstName: user.firstName,
                lastName: user.lastName,
                email: user.email,
                platformRole: user.platformRole,
            },
        };
    }

    // ================================================
    // 3. GENERATE JWT TOKENS
    // ================================================

    private async generateTokens(
        userId: string,
        sessionId: string,
        tokenVersion: number,
    ) {
        const accessSecret =
            this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');

        const refreshSecret =
            this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');

        const commonClaims = {
            sub: userId,
            sid: sessionId,
            tv: tokenVersion,
        };

        const [accessToken, refreshToken] = await Promise.all([
            this.jwtService.signAsync(
                {
                    ...commonClaims,
                    typ: 'access',
                },
                {
                    secret: accessSecret,
                    expiresIn: ACCESS_TOKEN_TTL,
                    issuer: JWT_ISSUER,
                    audience: JWT_AUDIENCE,
                    algorithm: 'HS256',
                },
            ),

            this.jwtService.signAsync(
                {
                    ...commonClaims,
                    jti: randomUUID(),
                    typ: 'refresh',
                },
                {
                    secret: refreshSecret,
                    expiresIn: REFRESH_TOKEN_TTL,
                    issuer: JWT_ISSUER,
                    audience: JWT_AUDIENCE,
                    algorithm: 'HS256',
                },
            ),
        ]);

        return {
            accessToken,
            refreshToken,
            tokenType: 'Bearer',
            expiresIn: ACCESS_TOKEN_SECONDS,
        };
    }

    // ================================================
    // 4. REFRESH TOKEN
    // ================================================

    async refresh(dto: RefreshDto) {
        let payload: RefreshTokenPayload;

        // Verify refresh JWT signature and expiration.
        try {
            payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
                dto.refreshToken,
                {
                    secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
                    issuer: JWT_ISSUER,
                    audience: JWT_AUDIENCE,
                    algorithms: ['HS256'],
                },
            );
        } catch {
            throw new UnauthorizedException('Invalid or expired refresh token');
        }

        // Validate claims.
        if (
            payload.typ !== 'refresh' ||
            !payload.jti ||
            !Number.isInteger(payload.tv) ||
            !Types.ObjectId.isValid(payload.sub) ||
            !Types.ObjectId.isValid(payload.sid)
        ) {
            throw new UnauthorizedException('Invalid refresh token');
        }

        // Fetch the current user.
        const user = await this.usersService.findById(payload.sub);

        if (!user || !user.isActive || user.tokenVersion !== payload.tv) {
            throw new UnauthorizedException('User account or session is invalid');
        }

        // Generate replacement tokens.
        const newTokens = await this.generateTokens(
            payload.sub,
            payload.sid,
            user.tokenVersion,
        );

        // Atomically replace the stored refresh token hash.
        const updatedSession = await this.sessionModel
            .findOneAndUpdate(
                {
                    _id: payload.sid,
                    userId: payload.sub,
                    refreshTokenHash: hashRefreshToken(dto.refreshToken),
                    revokedAt: null,
                    expiresAt: {
                        $gt: new Date(),
                    },
                },
                {
                    $set: {
                        refreshTokenHash: hashRefreshToken(newTokens.refreshToken),
                        expiresAt: new Date(Date.now() + REFRESH_TOKEN_MS),
                    },
                },
                {
                    new: true,
                },
            )
            .exec();

        if (!updatedSession) {
            // A signed but stale token may have been reused.
            // Revoke the session as a defensive measure.
            await this.sessionModel
                .updateOne(
                    {
                        _id: payload.sid,
                        userId: payload.sub,
                        revokedAt: null,
                    },
                    {
                        $set: {
                            revokedAt: new Date(),
                        },
                    },
                )
                .exec();

            throw new UnauthorizedException(
                'Refresh token reused or session expired',
            );
        }

        return {
            message: 'Token refreshed successfully',
            ...newTokens,
        };
    }

    // ================================================
    // 5. LOGOUT
    // ================================================

    async logout(user: AuthenticatedUser) {
        await this.sessionModel
            .updateOne(
                {
                    _id: user.sessionId,
                    userId: user.userId,
                    revokedAt: null,
                },
                {
                    $set: {
                        revokedAt: new Date(),
                    },
                },
            )
            .exec();

        return {
            message: 'Logged out successfully',
        };
    }

    // ================================================
    // FORGOT PASSWORD
    // ================================================

    async forgotPassword(dto: ForgotPasswordDto) {
        // Never reveal whether an email is registered.
        const response = {
            message:
                'If an account exists with this email, a password reset link will be sent.',
        };

        const email = dto.email.trim().toLowerCase();

        const user = await this.usersService.findByEmail(email);

        if (!user || !user.isActive) {
            return response;
        }

        // Generate a cryptographically secure token.
        const resetToken = randomBytes(32).toString('hex');

        // Store only its SHA-256 hash.
        const resetTokenHash = createHash('sha256')
            .update(resetToken)
            .digest('hex');

        const now = new Date();

        const expiryDate = new Date(now.getTime() + 15 * 60 * 1000);

        // Prevent repeated requests for the same account
        // within 60 seconds.
        const cooldownDate = new Date(now.getTime() - 60 * 1000);

        // Atomically issue or replace the reset token.
        const updatedUser = await this.userModel
            .findOneAndUpdate(
                {
                    _id: user._id,
                    isActive: true,

                    $or: [
                        { passwordResetLastSentAt: null },
                        {
                            passwordResetLastSentAt: {
                                $lte: cooldownDate,
                            },
                        },
                    ],
                },
                {
                    $set: {
                        passwordResetTokenHash: resetTokenHash,
                        passwordResetExpiresAt: expiryDate,
                        passwordResetLastSentAt: now,
                    },
                },
                {
                    returnDocument: 'after',
                    projection: { _id: 1 },
                },
            )
            .exec();

        if (!updatedUser) {
            // A recent reset request may already exist.
            return response;
        }

        try {
            await this.mailService.sendPasswordResetEmail(email, resetToken);
        } catch (error) {
            this.logger.error(
                'Password reset email delivery failed',
                error instanceof Error ? error.stack : undefined,
            );

            // Clear this token if the SMTP operation fails.
            // Match the hash to avoid clearing a newer token.
            try {
                await this.userModel
                    .updateOne(
                        {
                            _id: user._id,
                            passwordResetTokenHash: resetTokenHash,
                        },
                        {
                            $unset: {
                                passwordResetTokenHash: '',
                                passwordResetExpiresAt: '',
                                passwordResetLastSentAt: '',
                            },
                        },
                    )
                    .exec();
            } catch (cleanupError) {
                this.logger.error(
                    'Could not clear failed password reset request',
                    cleanupError instanceof Error ? cleanupError.stack : undefined,
                );
            }
        }

        return response;
    }

    // ================================================
    // RESET PASSWORD
    // ================================================

    async resetPassword(dto: ResetPasswordDto) {
        if (dto.newPassword !== dto.confirmPassword) {
            throw new BadRequestException(
                'New password and confirmation do not match',
            );
        }

        // Convert the received token to its stored hash.
        const resetTokenHash = createHash('sha256')
            .update(dto.token.toLowerCase())
            .digest('hex');

        // Hash the new password before touching the user.
        const passwordHash = await argon2.hash(dto.newPassword, {
            type: argon2.argon2id,
        });

        // Atomically verify the reset token and update
        // the password, preventing token reuse.
        const user = await this.userModel
            .findOneAndUpdate(
                {
                    passwordResetTokenHash: resetTokenHash,

                    passwordResetExpiresAt: {
                        $gt: new Date(),
                    },

                    isActive: true,
                },
                {
                    $set: {
                        passwordHash,
                    },

                    $unset: {
                        passwordResetTokenHash: '',
                        passwordResetExpiresAt: '',
                        passwordResetLastSentAt: '',
                    },

                    // Invalidate previously issued JWTs.
                    $inc: {
                        tokenVersion: 1,
                    },
                },
                {
                    returnDocument: 'after',
                    projection: {
                        _id: 1,
                        email: 1,
                    },
                },
            )
            .exec();

        if (!user) {
            throw new BadRequestException('Invalid or expired password reset token');
        }

        // Revoke every existing refresh session.
        try {
            await this.sessionModel
                .updateMany(
                    {
                        userId: user._id,
                        revokedAt: null,
                    },
                    {
                        $set: {
                            revokedAt: new Date(),
                        },
                    },
                )
                .exec();
        } catch (error) {
            // JWTs are already invalidated by tokenVersion.
            this.logger.error(
                'Failed to mark old sessions as revoked',
                error instanceof Error ? error.stack : undefined,
            );
        }

        // Notify the user that their password changed.
        try {
            await this.mailService.sendPasswordChangedEmail(user.email);
        } catch (error) {
            this.logger.error(
                'Password change notification could not be sent',
                error instanceof Error ? error.stack : undefined,
            );
        }

        return {
            message: 'Password reset successfully. Please log in again.',
        };
    }
}
