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

        await this.transporter.sendMail({from: senderEmail, to: email, subject, text: emailText});
    }

    // 

    /**
     * 4. ORGANIZATION MEMBER INVITATION EMAIL
     * Send an invitation to join a SellersGrid organization.
     * Used by OrganizationsService when an OWNER invites a MANAGER, ASSOCIATE, or EXECUTIVE.
     * The invitation token is included in the URL fragment so it is not transmitted in the initial HTTP request.
     */
    async sendOrganizationInvitationEmail(email: string, organizationName: string, role: string, token: string, expiresAt: Date): Promise<void> {
        const frontendUrl = this.configService.getOrThrow<string>('FRONTEND_URL');
        const senderEmail = this.configService.getOrThrow<string>('SMTP_FROM');

        // Build the frontend invitation URL.
        const invitationUrl = new URL('/invitations/accept', frontendUrl);

        // Keep the invitation token in the URL fragment rather than the query string.
        invitationUrl.hash = new URLSearchParams({ token }).toString();

        // Email subject
        const safeOrganizationName = organizationName.replace(/[\r\n]+/g, ' ').trim();
        const subject = `Invitation to join ${safeOrganizationName} on SellersGrid`;

        // Email body
        const emailText = [
            'Hello,',
            '',
            `You have been invited to join ${safeOrganizationName} as ${role} on SellersGrid.`,
            '',
            'To accept this invitation, open the link below:',
            '',
            invitationUrl.toString(),
            '',
            `This invitation expires at ${expiresAt.toISOString()}.`,
            '',
            'If you already have a SellersGrid account:',
            '1. Open the invitation link.',
            '2. Sign in using this email address.',
            '3. Accept the organization invitation.',
            '',
            'If you are new to SellersGrid:',
            '1. Open the invitation link.',
            '2. Create an account using this email address.',
            '3. Complete email OTP verification.',
            '4. Accept the organization invitation.',
            '',
            'If you were not expecting this invitation,',
            'you can safely ignore this email.',
            '',
            'Regards,',
            'SellersGrid Team',
        ].join('\n');

        // Send email using existing SMTP transport.
        await this.transporter.sendMail({from: senderEmail, to: email, subject, text: emailText});
    }
}