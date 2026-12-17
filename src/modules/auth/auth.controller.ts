import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags, ApiOkResponse, ApiBadRequestResponse, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ResendEmailOtpDto } from './dto/resend-email-otp.dto';
import { ChangeVerificationEmailDto } from './dto/change-verification-email.dto';
import { EmailVerificationService } from './services/email-verification.service';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
    constructor(
        private readonly authService: AuthService,
        private readonly emailVerificationService: EmailVerificationService,
    ) { }

    // ================================================
    // POST /api/v1/auth/register
    // ================================================

    @Public()
    @Post('register')
    @Throttle({
        default: {
            ttl: 60_000,
            limit: 5,
        },
    })
    @ApiOperation({
        summary: 'Register a new user',
    })
    async register(@Body() dto: RegisterDto) {
        return this.authService.register(dto);
    }

    // ================================================
    // POST /api/v1/auth/login
    // ================================================

    @Public()
    @Post('login')
    @HttpCode(HttpStatus.OK)
    @Throttle({
        default: {
            ttl: 60_000,
            limit: 5,
        },
    })
    @ApiOperation({
        summary: 'Login using email and password',
    })
    async login(@Body() dto: LoginDto) {
        return this.authService.login(dto);
    }

    // ================================================
    // POST /api/v1/auth/refresh
    // ================================================

    @Public()
    @Post('refresh')
    @HttpCode(HttpStatus.OK)
    @Throttle({
        default: {
            ttl: 60_000,
            limit: 30,
        },
    })
    @ApiOperation({
        summary: 'Refresh JWT access and refresh tokens',
    })
    async refresh(@Body() dto: RefreshDto) {
        return this.authService.refresh(dto);
    }

    // ================================================
    // POST /api/v1/auth/logout
    // ================================================

    @Post('logout')
    @HttpCode(HttpStatus.OK)
    @ApiBearerAuth()
    @ApiOperation({
        summary: 'Logout and revoke current session',
    })
    async logout(@CurrentUser() user: AuthenticatedUser) {
        return this.authService.logout(user);
    }

    // ================================================
    // POST /api/v1/auth/forgot-password
    // ================================================

    @Public()
    @Post('forgot-password')
    @HttpCode(HttpStatus.OK)
    @Throttle({
        default: {
            ttl: 60_000,
            limit: 3,
        },
    })
    @ApiOperation({
        summary: 'Request a password-reset email',
        description: 'Sends a one-time password-reset link if the account exists.',
    })
    async forgotPassword(@Body() dto: ForgotPasswordDto) {
        return this.authService.forgotPassword(dto);
    }

    // ================================================
    // POST /api/v1/auth/reset-password
    // ================================================

    @Public()
    @Post('reset-password')
    @HttpCode(HttpStatus.OK)
    @Throttle({
        default: {
            ttl: 60_000,
            limit: 5,
        },
    })
    @ApiOperation({
        summary: 'Reset password using a valid token',
        description:
            'Updates the password and invalidates all previous login sessions.',
    })
    async resetPassword(@Body() dto: ResetPasswordDto) {
        return this.authService.resetPassword(dto);
    }


    // ==================================================
    // POST /api/v1/auth/verify-email
    // ==================================================

    @Public()
    @Post('verify-email')
    @HttpCode(HttpStatus.OK)
    @Throttle({
        default: {
            ttl: 60_000,
            limit: 10,
        },
    })
    @ApiOperation({
        summary: 'Verify email using six-digit OTP',
        description: 'Verifies the registration OTP and creates an authenticated JWT session.',
    })
    @ApiOkResponse({description: 'Email verified and JWT session created'})
    @ApiBadRequestResponse({description: 'Invalid or expired verification code'})
    @ApiTooManyRequestsResponse({description: 'Too many verification attempts'})
    async verifyEmail(@Body() dto: VerifyEmailDto) {
        return this.authService.verifyEmail(dto);
    }

    // ==================================================
    // POST /api/v1/auth/resend-email-otp
    // ==================================================

    @Public()
    @Post('resend-email-otp')
    @HttpCode(HttpStatus.OK)
    @Throttle({
        default: {
            ttl: 60_000,
            limit: 3,
        },
    })
    @ApiOperation({
        summary: 'Resend registration email OTP',
        description: 'Generates a new six-digit code, invalidates the previous code, and enforces a resend cooldown.',
    })
    @ApiOkResponse({description: 'New verification code sent'})
    @ApiBadRequestResponse({description: 'Invalid verification session'})
    @ApiTooManyRequestsResponse({description: 'Resend cooldown is still active'})
    async resendEmailOtp(@Body() dto: ResendEmailOtpDto) {
        return this.emailVerificationService.resend(dto);
    }

    // ==================================================
    // POST /api/v1/auth/change-verification-email
    // ==================================================

    @Public()
    @Post('change-verification-email')
    @HttpCode(HttpStatus.OK)
    @Throttle({
        default: {
            ttl: 60_000,
            limit: 3,
        },
    })
    @ApiOperation({
        summary: 'Change unverified account email',
        description: 'Validates the account password, updates the unverified email, and sends a new verification code.',
    })
    @ApiOkResponse({description: 'Verification code sent to the new email'})
    @ApiBadRequestResponse({description: 'Invalid verification request'})
    @ApiTooManyRequestsResponse({description: 'Request rate limit exceeded'})
    async changeVerificationEmail(@Body() dto: ChangeVerificationEmailDto) {
        return this.emailVerificationService.changeEmail(dto);
    }

}
