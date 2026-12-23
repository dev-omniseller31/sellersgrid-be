import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  HttpException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'node:crypto';
import { isUUID } from 'class-validator';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  MembershipStatus,
  OrganizationRole,
  OrganizationType,
  PlatformRole,
} from '../../common/enums/roles.enum';
import { UserEntity } from '../users/entities/user.entity';
import { MailService } from '../mail/mail.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { InviteMemberDto } from './dto/invite-member.dto';
import { MembersQueryDto } from './dto/members-query.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { MembershipEntity } from './entities/membership.entity';
import { OrganizationEntity } from './entities/organization.entity';
import { OrganizationInvitationEntity } from './entities/organization-invitation.entity';
import { OrganizationInvitationStatus as InvitationStatus } from './enums/organization-invitation-status.enum';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

export interface RegistrationAccountInput {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  mobileE164: string;
  termsAcceptedAt: Date;
  termsVersion: string;
}

export interface RegisterOwnerInput extends RegistrationAccountInput {
  businessName: string;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function newToken(): string {
  return randomBytes(32).toString('hex');
}

function requireUuid(value: string, field: string): void {
  if (!isUUID(value)) throw new BadRequestException(`Invalid ${field}`);
}

function asPgCode(error: unknown): string | undefined {
  const typed = error as { code?: string; driverError?: { code?: string } };
  return typed.driverError?.code ?? typed.code;
}

@Injectable()
export class OrganizationsService {
  constructor(
    @InjectRepository(OrganizationEntity)
    private readonly organizations: Repository<OrganizationEntity>,
    @InjectRepository(MembershipEntity)
    private readonly memberships: Repository<MembershipEntity>,
    @InjectRepository(OrganizationInvitationEntity)
    private readonly invitations: Repository<OrganizationInvitationEntity>,
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
  ) {}

  /**
   * Used only by POST /auth/register. All three rows commit or roll back together.
   * The normal email OTP is issued AFTER this transaction commits.
   */
  async registerOwnerAccount(input: RegisterOwnerInput): Promise<{
    user: UserEntity;
    organization: OrganizationEntity;
  }> {
    return this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(UserEntity).save(
        manager.getRepository(UserEntity).create({
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          email: normalizeEmail(input.email),
          passwordHash: input.passwordHash,
          phoneE164: input.mobileE164,
          registrationBusinessName: input.businessName.trim(),
          termsAcceptedAt: input.termsAcceptedAt,
          termsVersion: input.termsVersion,
          platformRole: PlatformRole.USER,
          isActive: true,
          emailVerified: false,
          emailVerificationRequired: true,
          emailVerifiedAt: null,
          tokenVersion: 0,
        }),
      );
      const organization = await manager.getRepository(OrganizationEntity).save(
        manager.getRepository(OrganizationEntity).create({
          name: input.businessName.trim(),
          type: OrganizationType.SELLER,
          ownerUserId: user.id,
          isActive: true,
          isVerified: false,
        }),
      );
      await manager.getRepository(MembershipEntity).insert({
        organizationId: organization.id,
        userId: user.id,
        role: OrganizationRole.OWNER,
        status: MembershipStatus.ACTIVE,
        reportsToMembershipId: null,
      });
      return { user, organization };
    });
  }

  /** Invited teammates register without creating an unrelated SELLER organization. */
  async registerInvitedAccount(input: RegistrationAccountInput & {
    invitationToken: string;
  }): Promise<UserEntity> {
    if (!/^[a-f0-9]{64}$/i.test(input.invitationToken)) {
      throw new BadRequestException('Invalid invitation token');
    }
    return this.dataSource.transaction(async (manager) => {
      const invite = await manager.getRepository(OrganizationInvitationEntity).findOne({
        where: {
          tokenHash: sha256(input.invitationToken.toLowerCase()),
          status: InvitationStatus.PENDING,
        },
        lock: { mode: 'pessimistic_read' },
      });
      if (!invite || invite.email !== normalizeEmail(input.email) ||
          invite.expiresAt.getTime() <= Date.now()) {
        throw new BadRequestException('Invitation is invalid, expired, or for a different email');
      }
      const organization = await manager.getRepository(OrganizationEntity).findOne({
        where: { id: invite.organizationId, isActive: true },
      });
      if (!organization) throw new BadRequestException('Invitation organization is inactive');
      const users = manager.getRepository(UserEntity);
      return users.save(users.create({
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        email: normalizeEmail(input.email),
        passwordHash: input.passwordHash,
        phoneE164: input.mobileE164,
        registrationBusinessName: null,
        termsAcceptedAt: input.termsAcceptedAt,
        termsVersion: input.termsVersion,
        platformRole: PlatformRole.USER,
        isActive: true,
        emailVerified: false,
        emailVerificationRequired: true,
        emailVerifiedAt: null,
        tokenVersion: 0,
      }));
    });
  }

  async validateInvitationTarget(token: string, email: string): Promise<void> {
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      throw new BadRequestException('Invalid invitation token');
    }
    const invite = await this.invitations.findOne({
      where: { tokenHash: sha256(token.toLowerCase()), status: InvitationStatus.PENDING },
      relations: { organization: true },
    });
    if (!invite || invite.expiresAt.getTime() <= Date.now() || !invite.organization.isActive ||
        invite.email !== normalizeEmail(email)) {
      throw new BadRequestException('Invitation is invalid, expired, or for a different email');
    }
  }

  /** Existing endpoint for creating an additional organization after login. */
  async create(dto: CreateOrganizationDto, userId: string) {
    requireUuid(userId, 'user ID');
    return this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(UserEntity).findOne({ where: { id: userId } });
      if (!user || !user.isActive || !user.emailVerified) {
        throw new ForbiddenException('Verify your email before creating an organization');
      }
      const orgRepo = manager.getRepository(OrganizationEntity);
      const organization = await orgRepo.save(orgRepo.create({
        name: dto.name.trim(), type: dto.type, ownerUserId: userId,
        isActive: true, isVerified: false,
      }));
      await manager.getRepository(MembershipEntity).insert({
        organizationId: organization.id, userId, role: OrganizationRole.OWNER,
        status: MembershipStatus.ACTIVE, reportsToMembershipId: null,
      });
      return {
        id: organization.id, name: organization.name, type: organization.type,
        role: OrganizationRole.OWNER, isVerified: organization.isVerified,
      };
    });
  }

  async myMemberships(userId: string) {
    requireUuid(userId, 'user ID');
    const entries = await this.memberships.find({
      where: { userId }, relations: { organization: true },
      order: { createdAt: 'DESC' },
    });
    return entries.map(m => ({
      id: m.id, organizationId: m.organizationId, role: m.role, status: m.status,
      reportsToMembershipId: m.reportsToMembershipId,
      organization: this.organizationSummary(m.organization),
    }));
  }

  // Legacy invited-membership support. New invitations live in organization_invitations.
  async pendingInvitations(userId: string) {
    requireUuid(userId, 'user ID');
    const user = await this.dataSource.getRepository(UserEntity).findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const [legacy, emailInvites] = await Promise.all([
      this.memberships.find({ where: { userId, status: MembershipStatus.INVITED },
        relations: { organization: true }, order: { createdAt: 'DESC' } }),
      this.invitations.find({
        where: { email: normalizeEmail(user.email), status: InvitationStatus.PENDING },
        relations: { organization: true }, order: { createdAt: 'DESC' },
      }),
    ]);
    return {
      legacyMemberships: legacy.map(m => ({
        id: m.id, organizationId: m.organizationId, role: m.role, status: m.status,
        organization: this.organizationSummary(m.organization),
      })),
      emailInvitations: emailInvites.filter(i => i.expiresAt.getTime() > Date.now())
        .map(i => ({ id: i.id, organizationId: i.organizationId, role: i.role,
          expiresAt: i.expiresAt, organization: this.organizationSummary(i.organization),
          action: 'Open invitation link from email to accept',
        })),
    };
  }

  private async assertOwner(manager: EntityManager, organizationId: string, userId: string) {
    requireUuid(organizationId, 'organization ID');
    requireUuid(userId, 'acting user ID');
    const org = await manager.getRepository(OrganizationEntity).findOne({
      where: { id: organizationId, isActive: true },
    });
    if (!org) throw new NotFoundException('Organization not found');
    const owner = await manager.getRepository(MembershipEntity).findOne({
      where: { organizationId, userId, role: OrganizationRole.OWNER,
        status: MembershipStatus.ACTIVE },
    });
    if (!owner) throw new ForbiddenException('Only an active OWNER may manage members');
    return org;
  }

  private validateRole(org: OrganizationEntity, role: OrganizationRole): void {
    const roles = org.type === OrganizationType.SELLER
      ? [OrganizationRole.MANAGER, OrganizationRole.ASSOCIATE]
      : [OrganizationRole.MANAGER, OrganizationRole.EXECUTIVE];
    if (!roles.includes(role)) {
      throw new BadRequestException('Role is not allowed for this organization type');
    }
  }

  private async validateReportsTo(
    manager: EntityManager, org: OrganizationEntity,
    role: OrganizationRole, reportsTo: string | null | undefined,
  ): Promise<string | null> {
    if (role !== OrganizationRole.EXECUTIVE) {
      if (reportsTo != null) {
        throw new BadRequestException('reportsToMembershipId is only valid for EXECUTIVE');
      }
      return null;
    }
    if (org.type !== OrganizationType.COMPANY || !reportsTo || !isUUID(reportsTo)) {
      throw new BadRequestException('COMPANY executives require reportsToMembershipId');
    }
    const reportingManager = await manager.getRepository(MembershipEntity).findOne({
      where: { id: reportsTo, organizationId: org.id,
        role: OrganizationRole.MANAGER, status: MembershipStatus.ACTIVE },
      lock: { mode: 'pessimistic_read' },
    });
    if (!reportingManager) {
      throw new BadRequestException('Reporting manager must be active in this organization');
    }
    return reportingManager.id;
  }

  /** New invitation flow works for existing AND unregistered email addresses. */
  async invite(organizationId: string, dto: InviteMemberDto, actingUserId: string) {
    const email = normalizeEmail(dto.email);
    const token = newToken();
    let issued: { invite: OrganizationInvitationEntity; organizationName: string };
    try {
      issued = await this.dataSource.transaction(async manager => {
        const org = await this.assertOwner(manager, organizationId, actingUserId);
        this.validateRole(org, dto.role);
        const reportsTo = await this.validateReportsTo(manager, org, dto.role, dto.reportsToMembershipId);
        const existingUser = await manager.getRepository(UserEntity).findOne({ where: { email } });
        if (existingUser) {
          if (existingUser.id === actingUserId) {
            throw new BadRequestException('Cannot invite yourself');
          }
          const membership = await manager.getRepository(MembershipEntity).findOne({
            where: { organizationId, userId: existingUser.id },
          });
          if (membership) {
            throw new ConflictException('User already has a membership; manage it from the members list');
          }
        }
        // Expire abandoned invitations so unique pending-email index allows a new invite.
        await manager.getRepository(OrganizationInvitationEntity)
          .createQueryBuilder().update()
          .set({ status: InvitationStatus.EXPIRED })
          .where('organization_id = :organizationId', { organizationId })
          .andWhere('email = :email', { email })
          .andWhere('status = :status', { status: InvitationStatus.PENDING })
          .andWhere('expires_at <= NOW()').execute();
        const inviteRepo = manager.getRepository(OrganizationInvitationEntity);
        const invite = await inviteRepo.save(inviteRepo.create({
          organizationId, email, role: dto.role,
          status: InvitationStatus.PENDING,
          tokenHash: sha256(token), invitedByUserId: actingUserId,
          reportsToMembershipId: reportsTo,
          expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
          lastSentAt: null, acceptedAt: null, acceptedByUserId: null,
        }));
        return { invite, organizationName: org.name };
      });
    } catch (error) {
      if (asPgCode(error) === '23505') {
        throw new ConflictException('An invitation is already pending for this email');
      }
      throw error;
    }
    await this.sendInvitation(issued.invite, issued.organizationName, token);
    return {
      id: issued.invite.id,
      organizationId, email, role: issued.invite.role,
      status: issued.invite.status, expiresAt: issued.invite.expiresAt,
      message: 'Invitation sent',
    };
  }

  private async sendInvitation(invite: OrganizationInvitationEntity, name: string, token: string) {
    try {
      await this.mail.sendOrganizationInvitationEmail(
        invite.email, name, invite.role, token, invite.expiresAt,
      );
      await this.invitations.update({ id: invite.id, tokenHash: sha256(token) }, {
        lastSentAt: new Date(),
      });
    } catch (error) {
      // Invitation record is deliberately retained for an OWNER to resend later.
      // Do not log invitation tokens, SMTP credentials or the full invitation URL.
      throw new ServiceUnavailableException({
        code: 'INVITATION_EMAIL_UNAVAILABLE',
        message: 'Invitation saved, but email delivery failed. Retry from the Invitations panel.',
      });
    }
  }

  async listMembers(organizationId: string, query: MembersQueryDto) {
    requireUuid(organizationId, 'organization ID');
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const qb = this.memberships.createQueryBuilder('m')
      .leftJoinAndSelect('m.user', 'u')
      .where('m.organizationId = :organizationId', { organizationId });
    if (query.role) qb.andWhere('m.role = :role', { role: query.role });
    if (query.status) qb.andWhere('m.status = :status', { status: query.status });
    if (query.search?.trim()) {
      const search = `%${query.search.trim().toLowerCase()}%`;
      qb.andWhere(`(LOWER(u.email) LIKE :search OR LOWER(u.firstName) LIKE :search
        OR LOWER(u.lastName) LIKE :search)`, { search });
    }
    const [entries, total] = await qb.orderBy('m.createdAt', 'ASC')
      .skip((page - 1) * pageSize).take(pageSize).getManyAndCount();
    return {
      items: entries.map(m => ({
        membershipId: m.id,
        userId: m.userId,
        name: [m.user.firstName, m.user.lastName].filter(Boolean).join(' '),
        email: m.user.email,
        emailVerified: m.user.emailVerified,
        role: m.role,
        status: m.status,
        reportsToMembershipId: m.reportsToMembershipId,
        joinedAt: m.createdAt,
      })),
      page, pageSize, total, totalPages: Math.ceil(total / pageSize),
    };
  }

  async listInvitations(organizationId: string) {
    requireUuid(organizationId, 'organization ID');
    const items = await this.invitations.find({
      where: { organizationId }, order: { createdAt: 'DESC' }, take: 100,
    });
    return items.map(i => ({
      id: i.id, email: i.email, role: i.role,
      status: i.status === InvitationStatus.PENDING && i.expiresAt.getTime() <= Date.now()
        ? InvitationStatus.EXPIRED : i.status,
      reportsToMembershipId: i.reportsToMembershipId,
      expiresAt: i.expiresAt, lastSentAt: i.lastSentAt, createdAt: i.createdAt,
    }));
  }

  async acceptInvitation(token: string, userId: string) {
    requireUuid(userId, 'user ID');
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      throw new BadRequestException('Invalid invitation token');
    }
    const result = await this.dataSource.transaction(async manager => {
      const inviteRepo = manager.getRepository(OrganizationInvitationEntity);
      const invitation = await inviteRepo.findOne({
        where: { tokenHash: sha256(token.toLowerCase()) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!invitation || invitation.status !== InvitationStatus.PENDING) {
        return { kind: 'invalid' } as const;
      }
      if (invitation.expiresAt.getTime() <= Date.now()) {
        invitation.status = InvitationStatus.EXPIRED;
        await inviteRepo.save(invitation);
        return { kind: 'expired' } as const;
      }
      const org = await manager.getRepository(OrganizationEntity).findOne({
        where: { id: invitation.organizationId, isActive: true },
      });
      const user = await manager.getRepository(UserEntity).findOne({
        where: { id: userId, isActive: true, emailVerified: true },
      });
      if (!org || !user || normalizeEmail(user.email) !== invitation.email) {
        return { kind: 'wrong-account' } as const;
      }
      const existing = await manager.getRepository(MembershipEntity).findOne({
        where: { organizationId: org.id, userId },
      });
      if (existing) return { kind: 'member-exists' } as const;
      // Revalidate manager and org role in case policies changed since invite.
      this.validateRole(org, invitation.role);
      await this.validateReportsTo(manager, org, invitation.role, invitation.reportsToMembershipId);
      const members = manager.getRepository(MembershipEntity);
      const membership = await members.save(members.create({
        organizationId: org.id, userId, role: invitation.role,
        status: MembershipStatus.ACTIVE,
        reportsToMembershipId: invitation.reportsToMembershipId,
      }));
      invitation.status = InvitationStatus.ACCEPTED;
      invitation.acceptedByUserId = userId;
      invitation.acceptedAt = new Date();
      await inviteRepo.save(invitation);
      return { kind: 'success', membership } as const;
    });
    if (result.kind === 'expired') throw new GoneException('Invitation has expired');
    if (result.kind === 'wrong-account') {
      throw new ForbiddenException('Sign in with the verified email address that received this invitation');
    }
    if (result.kind === 'member-exists') throw new ConflictException('Already a member of this organization');
    if (result.kind !== 'success') throw new BadRequestException('Invalid or previously used invitation');
    return {
      message: 'Invitation accepted',
      membershipId: result.membership.id,
      organizationId: result.membership.organizationId,
      role: result.membership.role,
      status: result.membership.status,
    };
  }

  async resendInvitation(organizationId: string, invitationId: string, actorId: string) {
    requireUuid(invitationId, 'invitation ID');
    const token = newToken();
    const result = await this.dataSource.transaction(async manager => {
      const org = await this.assertOwner(manager, organizationId, actorId);
      const invitations = manager.getRepository(OrganizationInvitationEntity);
      const invitation = await invitations.findOne({
        where: { id: invitationId, organizationId }, lock: { mode: 'pessimistic_write' },
      });
      if (!invitation || invitation.status !== InvitationStatus.PENDING) {
        throw new NotFoundException('Pending invitation not found');
      }
      if (invitation.lastSentAt && Date.now() - invitation.lastSentAt.getTime() < RESEND_COOLDOWN_MS) {
        throw new HttpException('Please wait before resending', 429);
      }
      invitation.tokenHash = sha256(token);
      invitation.expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
      invitation.lastSentAt = new Date(); // Reserve cooldown atomically.
      await invitations.save(invitation);
      return { invitation, organizationName: org.name };
    });
    await this.sendInvitation(result.invitation, result.organizationName, token);
    return { message: 'Invitation email resent', id: invitationId, expiresAt: result.invitation.expiresAt };
  }

  async revokeInvitation(organizationId: string, invitationId: string, actorId: string) {
    requireUuid(invitationId, 'invitation ID');
    return this.dataSource.transaction(async manager => {
      await this.assertOwner(manager, organizationId, actorId);
      const result = await manager.getRepository(OrganizationInvitationEntity).update({
        id: invitationId, organizationId, status: InvitationStatus.PENDING,
      }, { status: InvitationStatus.REVOKED });
      if (result.affected !== 1) throw new NotFoundException('Pending invitation not found');
      return { message: 'Invitation revoked', id: invitationId };
    });
  }

  async updateMember(
    organizationId: string, membershipId: string, dto: UpdateMemberDto, actorId: string,
  ) {
    requireUuid(membershipId, 'membership ID');
    if (dto.role === undefined && dto.status === undefined && dto.reportsToMembershipId === undefined) {
      throw new BadRequestException('At least one change is required');
    }
    return this.dataSource.transaction(async manager => {
      const org = await this.assertOwner(manager, organizationId, actorId);
      const members = manager.getRepository(MembershipEntity);
      const target = await members.findOne({
        where: { id: membershipId, organizationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!target) throw new NotFoundException('Member not found');
      if (target.role === OrganizationRole.OWNER || dto.role === OrganizationRole.OWNER) {
        throw new ForbiddenException('OWNER membership cannot be changed through member management');
      }
      const nextRole = dto.role ?? target.role;
      const nextStatus = dto.status ?? target.status;
      if (nextStatus === MembershipStatus.INVITED) {
        throw new BadRequestException('Use invitations to invite users');
      }
      this.validateRole(org, nextRole);
      if (target.role === OrganizationRole.MANAGER &&
          (nextRole !== OrganizationRole.MANAGER || nextStatus !== MembershipStatus.ACTIVE)) {
        const reportCount = await members.count({
          where: { organizationId, reportsToMembershipId: target.id },
        });
        if (reportCount > 0) {
          throw new ConflictException('Reassign this manager’s executives before changing their role or status');
        }
      }
      const newReportsTo = dto.reportsToMembershipId === undefined
        ? (nextRole === OrganizationRole.EXECUTIVE ? target.reportsToMembershipId : null)
        : dto.reportsToMembershipId;
      const reportsTo = await this.validateReportsTo(manager, org, nextRole, newReportsTo);
      target.role = nextRole;
      target.status = nextStatus;
      target.reportsToMembershipId = reportsTo;
      await members.save(target);
      return {
        membershipId: target.id,
        organizationId, role: target.role, status: target.status,
        reportsToMembershipId: target.reportsToMembershipId,
      };
    });
  }

  async removeMember(organizationId: string, membershipId: string, actorId: string) {
    requireUuid(membershipId, 'membership ID');
    return this.dataSource.transaction(async manager => {
      await this.assertOwner(manager, organizationId, actorId);
      const members = manager.getRepository(MembershipEntity);
      const target = await members.findOne({
        where: { id: membershipId, organizationId }, lock: { mode: 'pessimistic_write' },
      });
      if (!target) throw new NotFoundException('Member not found');
      if (target.role === OrganizationRole.OWNER) {
        throw new ForbiddenException('Owner membership cannot be removed');
      }
      const reports = await members.count({ where: { organizationId, reportsToMembershipId: target.id } });
      if (reports > 0) {
        throw new ConflictException('Reassign this manager’s executives before removal');
      }
      await members.delete({ id: target.id, organizationId });
      return { message: 'Member removed', membershipId };
    });
  }

  /** Keep existing pre-email-link invitations working during rollout. */
  async accept(organizationId: string, userId: string) {
    requireUuid(organizationId, 'organization ID');
    requireUuid(userId, 'user ID');
    const org = await this.organizations.findOne({ where: { id: organizationId, isActive: true } });
    if (!org) throw new NotFoundException('Organization not found');
    const user = await this.dataSource.getRepository(UserEntity).findOne({
      where: { id: userId, isActive: true, emailVerified: true },
    });
    if (!user) throw new ForbiddenException('Verify your email first');
    const updated = await this.memberships.createQueryBuilder()
      .update(MembershipEntity).set({ status: MembershipStatus.ACTIVE })
      .where('organization_id = :organizationId', { organizationId })
      .andWhere('user_id = :userId', { userId })
      .andWhere('status = :status', { status: MembershipStatus.INVITED })
      .returning(['role', 'status']).execute();
    if (updated.affected !== 1) throw new NotFoundException('Pending legacy invitation not found');
    return { organizationId, ...(updated.raw[0] as { role: OrganizationRole; status: MembershipStatus }) };
  }

  async dashboard(organizationId: string) {
    requireUuid(organizationId, 'organization ID');
    const org = await this.organizations.findOne({ where: { id: organizationId, isActive: true } });
    if (!org) throw new NotFoundException('Organization not found');
    return { id: org.id, name: org.name, type: org.type, isVerified: org.isVerified };
  }

  private organizationSummary(org: OrganizationEntity) {
    return {
      id: org.id, name: org.name, type: org.type,
      isActive: org.isActive, isVerified: org.isVerified,
    };
  }
}
