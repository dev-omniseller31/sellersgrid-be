import {
    ConflictException,
    Injectable,
    UnauthorizedException,
    BadRequestException,
    Logger,
    ForbiddenException,
    HttpException,
    HttpStatus,
    ServiceUnavailableException,
} from '@nestjs/common';

import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import { createHash, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, MoreThan } from 'typeorm';
import { isUUID } from 'class-validator';
import { UsersService } from '../users/users.service';

import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';

import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';

import { UserEntity } from '../users/entities/user.entity';
import { MailService } from '../mail/mail.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { RefreshSessionEntity } from './entities/refresh-session.entity';
import { EmailVerificationService } from './services/email-verification.service';
import { VerifyEmailDto } from './dto/verify-email.dto';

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
        private readonly emailVerificationService: EmailVerificationService,

        // Refresh Session PostgreSQL Entity
        @InjectRepository(UserEntity)
        private readonly userRepository: Repository<UserEntity>,

        @InjectRepository(RefreshSessionEntity)
        private readonly sessionRepository: Repository<RefreshSessionEntity>,
    ) { }

    private resolveRegistrationName(fullName: string | undefined): {
        firstName: string;
        lastName: string;
    } {
        const normalizedName = fullName?.trim() ?? '';

        const nameParts = normalizedName.split(/\s+/);

        if (nameParts.length < 2 || !nameParts[0]) {
            throw new BadRequestException('Please enter your first and last name');
        }

        const firstName = nameParts[0];
        const lastName = nameParts.slice(1).join(' ');

        if (firstName.length > 80 || lastName.length > 80) {
            throw new BadRequestException(
                'First name or last name exceeds 80 characters',
            );
        }

        return { firstName, lastName };
    }

    // ================================================
    // 1. REGISTER
    // ================================================

    async register(dto: RegisterDto) {
        // ============================================
        // 1. Normalize registration inputs
        // ============================================

        const email = dto.email.trim().toLowerCase();

        const { firstName, lastName } = this.resolveRegistrationName(dto.fullName);

        // ============================================
        // 2. Check duplicate email
        // ============================================

        const existingUser = await this.usersService.findByEmail(email);

        if (existingUser) {
            throw new ConflictException('Email address is already registered');
        }

        // ============================================
        // 3. Hash password
        // ============================================

        const passwordHash = await argon2.hash(dto.password, {
            type: argon2.argon2id,
        });

        // ============================================
        // 4. Create PostgreSQL user
        // ============================================

        let user: UserEntity;

        try {
            user = await this.usersService.create({
                firstName,
                lastName,
                email,
                passwordHash,
                businessName: dto.businessName ?? '',
                mobileE164: dto.mobileE164 ?? '',
                termsAcceptedAt: new Date(),
                termsVersion: this.configService.getOrThrow<string>('TERMS_VERSION'),
            });
        } catch (error) {
            const databaseError = error as {
                code?: string;
                driverError?: {
                    code?: string;
                };
            };

            const errorCode = databaseError.driverError?.code ?? databaseError.code;

            if (errorCode === '23505') {
                throw new ConflictException('Email address is already registered');
            }

            this.logger.error(
                'SellersGrid registration database operation failed',
                error instanceof Error ? error.stack : undefined,
            );

            throw error;
        }

        // ============================================
        // 5. Generate and send email OTP
        // ============================================

        let verification: {
            verificationTicket: string;
            expiresInSeconds: number;
            resendAfterSeconds: number;
        };

        try {
            verification = await this.emailVerificationService.issueForUser(user);
        } catch (error) {
            this.logger.error(
                `Email verification setup failed for user ${user.id}`,
                error instanceof Error ? error.stack : undefined,
            );

            // Keep intentional HTTP errors intact.
            if (error instanceof HttpException) {
                throw error;
            }

            throw new ServiceUnavailableException({
                message: 'Account created, but the verification email could not be completed.',
                code: 'EMAIL_VERIFICATION_UNAVAILABLE',
            });
        }

        // ============================================
        // 6. Return registration response
        // ============================================

        return {
            message: 'Account created. Verify your email to continue.',
            requiresEmailVerification: true,

            user: {
                id: user.id,
                fullName: `${user.firstName} ${user.lastName}`,
                businessName: user.registrationBusinessName,
                email: user.email,
                mobileE164: user.phoneE164,
                platformRole: user.platformRole,
                emailVerified: user.emailVerified,
            },

            verificationTicket: verification.verificationTicket,
            expiresInSeconds: verification.expiresInSeconds,
            resendAfterSeconds: verification.resendAfterSeconds,
        };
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

        if (user.emailVerificationRequired && !user.emailVerified) {
            throw new ForbiddenException({
                message: 'Please verify your email address before signing in',
                code: 'EMAIL_VERIFICATION_REQUIRED',
            });
        }

        const userId = user.id;

        // Pre-generate a MongoDB session ID.
        const sessionId = randomUUID();

        // Generate access and refresh tokens.
        const tokens = await this.generateTokens(
            userId,
            sessionId,
            user.tokenVersion,
        );

        // Persist the session before returning tokens.
        await this.sessionRepository.insert({
            id: sessionId,
            userId: user.id,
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
            !isUUID(payload.sub) ||
            !isUUID(payload.sid)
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
        const result = await this.sessionRepository.update(
            {
                id: payload.sid,
                userId: payload.sub,
                refreshTokenHash: hashRefreshToken(dto.refreshToken),
                revokedAt: IsNull(),
                expiresAt: MoreThan(new Date()),
            },
            {
                refreshTokenHash: hashRefreshToken(newTokens.refreshToken),
                expiresAt: new Date(Date.now() + REFRESH_TOKEN_MS),
            },
        );

        if (result.affected !== 1) {
            await this.sessionRepository.update(
                {
                    id: payload.sid,
                    userId: payload.sub,
                    revokedAt: IsNull(),
                },
                {
                    revokedAt: new Date(),
                },
            );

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
        await this.sessionRepository.update(
            {
                id: user.sessionId,
                userId: user.userId,
                revokedAt: IsNull(),
            },
            {
                revokedAt: new Date(),
            },
        );

        return { message: 'Logged out successfully' };
    }

    // ================================================
    // FORGOT PASSWORD
    // ================================================

    async forgotPassword(dto: ForgotPasswordDto) {
        // Always return a generic response. This helps prevent account enumeration.
        const response = {
            message:
                'If an account exists with this email, a password reset link will be sent.',
        };

        const email = dto.email.trim().toLowerCase();

        // ========================================
        // 1. Find registered user
        // ========================================

        const user = await this.usersService.findByEmail(email);

        if (!user || !user.isActive) {
            return response;
        }

        // ========================================
        // 2. Generate secure reset token
        // ========================================

        const resetToken = randomBytes(32).toString('hex');
        const resetTokenHash = createHash('sha256')
            .update(resetToken)
            .digest('hex');

        const now = new Date();

        // Reset token expires after 15 minutes.
        const expiryDate = new Date(now.getTime() + 15 * 60 * 1000);

        // Allow one reset email per 60 seconds.
        const cooldownDate = new Date(now.getTime() - 60 * 1000);

        // ========================================
        // 3. Atomically update PostgreSQL
        // ========================================

        const result = await this.userRepository
            .createQueryBuilder()
            .update(UserEntity)
            .set({
                passwordResetTokenHash: resetTokenHash,
                passwordResetExpiresAt: expiryDate,
                passwordResetLastSentAt: now,
            })
            .where('id = :userId', {
                userId: user.id,
            })
            .andWhere('is_active = TRUE')
            .andWhere(
                `(
                password_reset_last_sent_at IS NULL
                OR password_reset_last_sent_at <= :cooldownDate
            )`,
                {
                    cooldownDate,
                },
            )
            .returning(['id'])
            .execute();

        // If no row was updated, the user may be
        // inside the password-reset cooldown.
        if (result.affected !== 1) {
            return response;
        }

        // ========================================
        // 4. Send password-reset email
        // ========================================

        try {
            await this.mailService.sendPasswordResetEmail(email, resetToken);
        } catch (error) {
            this.logger.error(
                'Password reset email delivery failed',
                error instanceof Error ? error.stack : undefined,
            );

            // ====================================
            // 5. Clear failed token conditionally
            // ====================================

            try {
                await this.userRepository
                    .createQueryBuilder()
                    .update(UserEntity)
                    .set({
                        passwordResetTokenHash: null,
                        passwordResetExpiresAt: null,
                        passwordResetLastSentAt: null,
                    })
                    .where('id = :userId', {
                        userId: user.id,
                    })
                    .andWhere('password_reset_token_hash = :hash', {
                        hash: resetTokenHash,
                    })
                    .execute();
            } catch (cleanupError) {
                this.logger.error(
                    'Failed to clear password-reset token',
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

        // Atomically verify the reset token and update the password, preventing token reuse.
        const result = await this.userRepository
            .createQueryBuilder()
            .update(UserEntity)
            .set({
                passwordHash,
                passwordResetTokenHash: null,
                passwordResetExpiresAt: null,
                passwordResetLastSentAt: null,

                tokenVersion: () => '"token_version" + 1',
            })
            .where('password_reset_token_hash = :hash', {
                hash: resetTokenHash,
            })
            .andWhere('password_reset_expires_at > NOW()')
            .andWhere('is_active = TRUE')
            .returning(['id', 'email'])
            .execute();

        if (result.affected !== 1) {
            throw new BadRequestException('Invalid or expired password reset token');
        }

        const updatedUser = result.raw[0] as {
            id: string;
            email: string;
        };

        // Revoke existing refresh sessions.
        try {
            await this.sessionRepository.update(
                { userId: updatedUser.id, revokedAt: IsNull() },
                { revokedAt: new Date() },
            );
        } catch (error) {
            this.logger.error(
                'Password changed, but session revocation update failed',
                error instanceof Error ? error.stack : undefined,
            );
        }

        // Notify the user that their password changed.
        try {
            await this.mailService.sendPasswordChangedEmail(updatedUser.email);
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

    // ================================================
    // VERIFY EMAIL OTP
    // ================================================

    async verifyEmail(dto: VerifyEmailDto) {
        // 1. Validate and consume the OTP.
        // The service updates emailVerified in PostgreSQL.
        const userId = await this.emailVerificationService.verify(dto);

        // 2. Fetch the verified user.
        const user = await this.usersService.findById(userId);

        if (!user || !user.isActive || !user.emailVerified) {
            throw new UnauthorizedException('Account verification failed');
        }

        // 3. Generate a new login session ID.
        const sessionId = randomUUID();

        // 4. Generate signed JWTs using the existing
        // AuthService token generation method.
        const tokens = await this.generateTokens(
            user.id,
            sessionId,
            user.tokenVersion,
        );

        // 5. Save refresh session in PostgreSQL.
        await this.sessionRepository.insert({
            id: sessionId,
            userId: user.id,
            refreshTokenHash: hashRefreshToken(tokens.refreshToken),
            expiresAt: new Date(Date.now() + REFRESH_TOKEN_MS),
            revokedAt: null,
        });

        // 6. Return authenticated session information.
        return {
            message: 'Email verified successfully',
            emailVerified: true,
            nextStep: 'ONBOARDING',
            ...tokens,

            user: {
                id: user.id,
                firstName: user.firstName,
                lastName: user.lastName,
                email: user.email,
                platformRole: user.platformRole,
                emailVerified: user.emailVerified,
            },
        };
    }
}
