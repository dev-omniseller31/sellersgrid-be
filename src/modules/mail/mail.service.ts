import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
    private readonly transporter: nodemailer.Transporter;

    constructor(private readonly configService: ConfigService) {
        const port = Number(this.configService.getOrThrow<string>('SMTP_PORT'));

        this.transporter = nodemailer.createTransport({
            host: this.configService.getOrThrow<string>('SMTP_HOST'),
            port,
            secure: this.configService.get<string>('SMTP_SECURE') === 'true',

            // Require TLS in production when using STARTTLS.
            requireTLS: this.configService.get<string>('NODE_ENV') === 'production' && port !== 465,

            auth: {
                user: this.configService.getOrThrow<string>('SMTP_USER'),
                pass: this.configService.getOrThrow<string>('SMTP_PASS'),
            },
        });
    }

    // Send the password-reset link.
    async sendPasswordResetEmail(email: string, resetToken: string): Promise<void> {
        const frontendUrl = this.configService.getOrThrow<string>('FRONTEND_URL');
        const resetUrl = new URL('/reset-password', frontendUrl);

        resetUrl.searchParams.set('token', resetToken);

        await this.transporter.sendMail({
            from: this.configService.getOrThrow<string>('SMTP_FROM'),
            to: email,
            subject: 'Reset your SellersGrid password',
            text: [
                'Hello,',
                '',
                'We received a request to reset your SellersGrid password.',
                '',
                'Open the link below to set a new password:',
                resetUrl.toString(),
                '',
                'This link expires in 15 minutes and can only be used once.',
                '',
                'If you did not request this change, you can ignore this email.',
                '',
                'SellersGrid Team',
            ].join('\n'),
        });
    }

    // Notify the user after their password is changed.
    async sendPasswordChangedEmail(email: string): Promise<void> {
        await this.transporter.sendMail({
            from: this.configService.getOrThrow<string>('SMTP_FROM'),
            to: email,
            subject: 'Your SellersGrid password was changed',
            text: [
                'Hello,',
                '',
                'Your SellersGrid account password has been changed.',
                '',
                'All existing login sessions have been invalidated.',
                '',
                'If you did not make this change, contact SellersGrid support immediately.',
                '',
                'SellersGrid Team',
            ].join('\n'),
        });
    }


    /**
     * Send SellersGrid email verification OTP.
     *
     * OTP validity: 10 minutes.
     * The OTP must never be returned through the API.
     */
    async sendEmailVerificationOtp(email: string, otp: string): Promise<void> {
        const senderEmail = this.configService.getOrThrow<string>('SMTP_FROM');

        const subject = 'Verify your SellersGrid email address';

        const emailText = [
            'Hello,',
            '',
            'Welcome to SellersGrid!',
            '',
            'Use the following verification code to confirm your email address:',
            '',
            otp,
            '',
            'This code expires in 10 minutes.',
            '',
            'Do not share this code with anyone.',
            '',
            'If you did not create a SellersGrid account,',
            'you can safely ignore this email.',
            '',
            'Regards,',
            'SellersGrid Team',
        ].join('\n');

        await this.transporter.sendMail({
            from: senderEmail,
            to: email,
            subject,
            text: emailText,
        });
    }

}
