import { BadRequestException, ConflictException, Injectable, Logger, UnauthorizedException, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import * as argon2 from 'argon2';
import { DataSource, IsNull, Repository } from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity';
import { MailService } from '../../mail/mail.service';
import { EmailVerificationEntity } from '../entities/email-verification.entity';
import { VerifyEmailDto } from '../dto/verify-email.dto';
import { ResendEmailOtpDto } from '../dto/resend-email-otp.dto';
import { ChangeVerificationEmailDto } from '../dto/change-verification-email.dto';

const OTP_LIFETIME_MS = 10 * 60_000;
const RESEND_INTERVAL_MS = 60_000;
const MAX_ATTEMPTS = 5;

@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);
  constructor(
    @InjectRepository(EmailVerificationEntity)
    private readonly challenges: Repository<EmailVerificationEntity>,
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly mail: MailService,
  ) {}

  private hashTicket(ticket: string): string {
    return createHash('sha256').update(ticket).digest('hex');
  }

  private hashOtp(userId: string, otp: string): string {
    return createHmac('sha256', this.config.getOrThrow<string>('EMAIL_OTP_PEPPER'))
      .update(`${userId}:${otp}`).digest('hex');
  }

  private newCode(): string {
    return randomInt(0, 1_000_000).toString().padStart(6, '0');
  }

  /** Call after a new user is committed. Returns a ticket, NEVER the OTP. */
  async issueForUser(user: UserEntity): Promise<{
    verificationTicket: string;
    expiresInSeconds: number;
    resendAfterSeconds: number;
  }> {
    const existing = await this.challenges.findOne({where:{userId:user.id}});
    if (existing && existing.consumedAt === null &&
        existing.resendAvailableAt.getTime() > Date.now()) {
      throw new HttpException('Please wait before requesting another verification email', HttpStatus.TOO_MANY_REQUESTS);
    }

    const ticket = randomBytes(32).toString('hex');
    const code = this.newCode();
    const now = Date.now();
    const challenge = this.challenges.create({
      id: existing?.id ?? randomUUID(),
      userId: user.id,
      ticketHash: this.hashTicket(ticket),
      otpHash: this.hashOtp(user.id, code),
      expiresAt: new Date(now + OTP_LIFETIME_MS),
      resendAvailableAt: new Date(now + RESEND_INTERVAL_MS),
      attemptCount: 0,
      consumedAt: null,
    });

    // For production, persist an outbox event in the same DB transaction.
    await this.challenges.save(challenge);
    await this.mail.sendEmailVerificationOtp(user.email, code);
    return {verificationTicket: ticket, expiresInSeconds:600, resendAfterSeconds:60};
  }

  /** Atomic single-use verification and attempt tracking under a row lock. */
  async verify(dto: VerifyEmailDto): Promise<string> {
    const ticketHash = this.hashTicket(dto.verificationTicket);
    // Return failure outcomes instead of throwing after an attempt increment:
    // throwing inside the transaction would roll back the counter update.
    const outcome = await this.dataSource.transaction(async manager => {
      const repo = manager.getRepository(EmailVerificationEntity);
      const challenge = await repo.findOne({
        where: {ticketHash, consumedAt:IsNull()},
        lock: {mode:'pessimistic_write'},
      });
      if (!challenge || challenge.expiresAt.getTime() <= Date.now() ||
          challenge.createdAt.getTime() + 60 * 60_000 <= Date.now()) {
        return {kind:'invalid'} as const;
      }
      if (challenge.attemptCount >= MAX_ATTEMPTS) {
        return {kind:'locked'} as const;
      }
      const expected = Buffer.from(challenge.otpHash, 'hex');
      const submitted = Buffer.from(this.hashOtp(challenge.userId, dto.otp), 'hex');
      if (!timingSafeEqual(expected, submitted)) {
        challenge.attemptCount += 1;
        await repo.save(challenge);
        return {kind:challenge.attemptCount >= MAX_ATTEMPTS ? 'locked' : 'wrong'} as const;
      }
      const updated = await manager.update(UserEntity, {
        id:challenge.userId, emailVerified:false, emailVerificationRequired:true,
      }, {emailVerified:true, emailVerifiedAt:new Date()});
      if (updated.affected !== 1) {
        return {kind:'invalid'} as const;
      }
      challenge.consumedAt = new Date();
      await repo.save(challenge);
      return {kind:'success',userId:challenge.userId} as const;
    });
    if (outcome.kind === 'success') return outcome.userId;
    if (outcome.kind === 'locked') {
      throw new HttpException('Too many OTP attempts. Request a new code.', HttpStatus.TOO_MANY_REQUESTS);
    }
    throw new BadRequestException(outcome.kind === 'wrong'
      ? 'Invalid verification code' : 'Invalid or expired verification code');
  }

  async resend(dto: ResendEmailOtpDto) {
    const ticketHash = this.hashTicket(dto.verificationTicket);
    const pending = await this.dataSource.transaction(async manager => {
      const repo = manager.getRepository(EmailVerificationEntity);
      const challenge = await repo.findOne({
        where:{ticketHash, consumedAt:IsNull()},
        lock:{mode:'pessimistic_write'},
      });
      if (!challenge || challenge.createdAt.getTime() + 60 * 60_000 <= Date.now()) throw new BadRequestException('Invalid or expired verification session');
      if (challenge.resendAvailableAt.getTime() > Date.now()) {
        throw new HttpException('Please wait before resending the code', HttpStatus.TOO_MANY_REQUESTS);
      }
      const user = await manager.getRepository(UserEntity).findOne({
        where:{id:challenge.userId, isActive:true, emailVerified:false},
      });
      if (!user) throw new BadRequestException('Verification session is no longer valid');
      const code = this.newCode();
      const now = Date.now();
      challenge.otpHash = this.hashOtp(user.id,code);
      challenge.expiresAt = new Date(now + OTP_LIFETIME_MS);
      challenge.resendAvailableAt = new Date(now + RESEND_INTERVAL_MS);
      challenge.attemptCount = 0;
      await repo.save(challenge);
      return {email:user.email,code};
    });
    await this.mail.sendEmailVerificationOtp(pending.email,pending.code);
    return {message:'A new verification code has been sent',expiresInSeconds:600,resendAfterSeconds:60};
  }

  async changeEmail(dto:ChangeVerificationEmailDto) {
    const normalized = dto.newEmail.trim().toLowerCase();
    const ticketHash = this.hashTicket(dto.verificationTicket);
    const pending = await this.dataSource.transaction(async manager => {
      const repo = manager.getRepository(EmailVerificationEntity);
      const challenge = await repo.findOne({
        where:{ticketHash,consumedAt:IsNull()},lock:{mode:'pessimistic_write'},
      });
      if (!challenge || challenge.createdAt.getTime() + 60 * 60_000 <= Date.now()) throw new BadRequestException('Invalid or expired verification session');
      const users = manager.getRepository(UserEntity);
      const user = await users.createQueryBuilder('user')
        .addSelect('user.passwordHash')
        .where('user.id = :id',{id:challenge.userId}).getOne();
      if (!user || user.emailVerified || !user.passwordHash ||
          !(await argon2.verify(user.passwordHash,dto.password))) {
        throw new UnauthorizedException('Invalid account credentials');
      }
      if (await users.findOne({where:{email:normalized}})) {
        throw new ConflictException('Email address is already registered');
      }
      await users.update({id:user.id},{email:normalized});
      const code = this.newCode();
      const now = Date.now();
      challenge.otpHash = this.hashOtp(user.id,code);
      challenge.expiresAt = new Date(now+OTP_LIFETIME_MS);
      challenge.resendAvailableAt = new Date(now+RESEND_INTERVAL_MS);
      challenge.attemptCount = 0;
      await repo.save(challenge);
      return {email:normalized,code};
    });
    await this.mail.sendEmailVerificationOtp(pending.email,pending.code);
    return {message:'Verification code sent to your new email',expiresInSeconds:600};
  }
}
