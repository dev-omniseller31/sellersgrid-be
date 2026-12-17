import {
    Entity,
    Column,
    PrimaryGeneratedColumn,
    CreateDateColumn,
    UpdateDateColumn,
    Index,
} from 'typeorm';

import { PlatformRole } from '../../../common/enums/roles.enum';

@Entity('users')
@Index('uq_users_email', ['email'], { unique: true })
export class UserEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({
        name: 'first_name',
        type: 'varchar',
        length: 80,
    })
    firstName: string;

    @Column({
        name: 'last_name',
        type: 'varchar',
        length: 80,
    })
    lastName: string;

    @Column({
        type: 'varchar',
        length: 254,
    })
    email: string;

    @Column({
        name: 'phone_e164',
        type: 'varchar',
        length: 16,
        nullable: true,
    })
    phoneE164: string | null;

    @Column({
        name: 'registration_business_name',
        type: 'varchar',
        length: 120,
        nullable: true,
    })
    registrationBusinessName: string | null;

    @Column({
        name: 'password_hash',
        type: 'text',
        select: false,
    })
    passwordHash: string;

    @Column({
        name: 'platform_role',
        type: 'enum',
        enum: PlatformRole,
        enumName: 'platform_role_enum',
        default: PlatformRole.USER,
    })
    platformRole: PlatformRole;

    @Column({
        name: 'is_active',
        type: 'boolean',
        default: true,
    })
    isActive: boolean;

    @Column({
        name: 'email_verified',
        type: 'boolean',
        default: false,
    })
    emailVerified: boolean;

    // --------------------------------------------
    // Email Verification
    // --------------------------------------------

    @Column({
        name: 'email_verification_required',
        type: 'boolean',
        default: false,
    })
    emailVerificationRequired: boolean;

    @Column({
        name: 'email_verified_at',
        type: 'timestamptz',
        nullable: true,
    })
    emailVerifiedAt: Date | null;

    // ==========================================
    // Terms and Privacy Consent
    // ==========================================

    @Column({
        name: 'terms_accepted_at',
        type: 'timestamptz',
        nullable: true,
    })
    termsAcceptedAt: Date | null;

    @Column({
        name: 'terms_version',
        type: 'varchar',
        length: 32,
        nullable: true,
    })
    termsVersion: string | null;


    @Column({
        name: 'token_version',
        type: 'integer',
        default: 0,
    })
    tokenVersion: number;

    @Index('idx_users_reset_token_hash')
    @Column({
        name: 'password_reset_token_hash',
        type: 'varchar',
        length: 64,
        nullable: true,
        select: false,
    })
    passwordResetTokenHash: string | null;

    @Column({
        name: 'password_reset_expires_at',
        type: 'timestamptz',
        nullable: true,
    })
    passwordResetExpiresAt: Date | null;

    @Column({
        name: 'password_reset_last_sent_at',
        type: 'timestamptz',
        nullable: true,
    })
    passwordResetLastSentAt: Date | null;

    @CreateDateColumn({
        name: 'created_at',
        type: 'timestamptz',
    })
    createdAt: Date;

    @UpdateDateColumn({
        name: 'updated_at',
        type: 'timestamptz',
    })
    updatedAt: Date;
}
