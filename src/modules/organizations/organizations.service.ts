import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { DataSource, Repository } from 'typeorm';
import {
  MembershipStatus,
  OrganizationRole,
  OrganizationType,
} from '../../common/enums/roles.enum';
import { UsersService } from '../users/users.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { InviteMemberDto } from './dto/invite-member.dto';
import { MembershipEntity } from './entities/membership.entity';
import { OrganizationEntity } from './entities/organization.entity';

@Injectable()
export class OrganizationsService {
  constructor(
    @InjectRepository(OrganizationEntity)
    private readonly organizations: Repository<OrganizationEntity>,
    @InjectRepository(MembershipEntity)
    private readonly memberships: Repository<MembershipEntity>,
    private readonly users: UsersService,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateOrganizationDto, userId: string) {
    if (!isUUID(userId)) throw new BadRequestException('Invalid user ID');

    // Both the organization and its OWNER membership are committed together.
    return this.dataSource.transaction(async (manager) => {
      const organization = await manager.save(
        OrganizationEntity,
        manager.create(OrganizationEntity, {
          name: dto.name.trim(),
          type: dto.type,
          ownerUserId: userId,
          isActive: true,
          isVerified: false,
        }),
      );

      await manager.insert(MembershipEntity, {
        organizationId: organization.id,
        userId,
        role: OrganizationRole.OWNER,
        status: MembershipStatus.ACTIVE,
        reportsToMembershipId: null,
      });

      return {
        id: organization.id,
        name: organization.name,
        type: organization.type,
        role: OrganizationRole.OWNER,
        isVerified: organization.isVerified,
      };
    });
  }

  async myMemberships(userId: string) {
    if (!isUUID(userId)) throw new BadRequestException('Invalid user ID');

    const memberships = await this.memberships.find({
      where: { userId },
      relations: { organization: true },
      order: { createdAt: 'DESC' },
    });

    return memberships.map((membership) => ({
      id: membership.id,
      organizationId: membership.organizationId,
      role: membership.role,
      status: membership.status,
      reportsToMembershipId: membership.reportsToMembershipId,
      organization: this.organizationSummary(membership.organization),
    }));
  }

  async pendingInvitations(userId: string) {
    if (!isUUID(userId)) throw new BadRequestException('Invalid user ID');

    const invitations = await this.memberships.find({
      where: { userId, status: MembershipStatus.INVITED },
      relations: { organization: true },
      order: { createdAt: 'DESC' },
    });

    return invitations.map((membership) => ({
      id: membership.id,
      organizationId: membership.organizationId,
      role: membership.role,
      status: membership.status,
      reportsToMembershipId: membership.reportsToMembershipId,
      organization: this.organizationSummary(membership.organization),
    }));
  }

  async invite(organizationId: string, dto: InviteMemberDto, actingUserId: string) {
    if (!isUUID(organizationId)) throw new BadRequestException('Invalid organization');
    if (!isUUID(actingUserId)) throw new BadRequestException('Invalid user');

    const organization = await this.organizations.findOne({
      where: { id: organizationId, isActive: true },
    });
    if (!organization) throw new NotFoundException('Organization not found');

    // Defense in depth: enforce OWNER even if this service is reused outside HTTP.
    const actor = await this.memberships.findOne({
      where: {
        organizationId,
        userId: actingUserId,
        role: OrganizationRole.OWNER,
        status: MembershipStatus.ACTIVE,
      },
    });
    if (!actor) throw new ForbiddenException('Only the organization owner may invite members');

    const allowedRoles = organization.type === OrganizationType.SELLER
      ? [OrganizationRole.MANAGER, OrganizationRole.ASSOCIATE]
      : [OrganizationRole.MANAGER, OrganizationRole.EXECUTIVE];
    if (!allowedRoles.includes(dto.role)) {
      throw new BadRequestException('Role not allowed for organization type');
    }

    const invitedUser = await this.users.findByEmail(dto.email);
    if (!invitedUser || !invitedUser.isActive) {
      throw new NotFoundException('The invited user must first register an active account');
    }
    if (invitedUser.id === actingUserId) {
      throw new BadRequestException('Cannot invite your own account');
    }

    let managerId: string | null = null;
    if (dto.role === OrganizationRole.EXECUTIVE) {
      if (!dto.reportsToMembershipId || !isUUID(dto.reportsToMembershipId)) {
        throw new BadRequestException('Executive requires reportsToMembershipId');
      }

      const manager = await this.memberships.findOne({
        where: {
          id: dto.reportsToMembershipId,
          organizationId,
          role: OrganizationRole.MANAGER,
          status: MembershipStatus.ACTIVE,
        },
      });
      if (!manager) throw new BadRequestException('Reporting manager not found in organization');
      managerId = manager.id;
    } else if (dto.reportsToMembershipId) {
      throw new BadRequestException('reportsToMembershipId is only for executives');
    }

    try {
      // save() inserts a new membership, protected by DB unique constraint.
      const membership = await this.memberships.save(
        this.memberships.create({
          organizationId,
          userId: invitedUser.id,
          role: dto.role,
          status: MembershipStatus.INVITED,
          reportsToMembershipId: managerId,
        }),
      );

      return {
        id: membership.id,
        organizationId: membership.organizationId,
        userId: membership.userId,
        role: membership.role,
        status: membership.status,
      };
    } catch (error) {
      // PostgreSQL unique_violation; TypeORM usually exposes code under driverError.
      const pgError = error as {
        code?: string;
        driverError?: { code?: string; constraint?: string };
      };
      if ((pgError.driverError?.code ?? pgError.code) === '23505') {
        throw new ConflictException('User already has a membership in this organization');
      }
      throw error;
    }
  }

  async accept(organizationId: string, userId: string) {
    if (!isUUID(organizationId)) throw new BadRequestException('Invalid organization');
    if (!isUUID(userId)) throw new BadRequestException('Invalid user');

    const organization = await this.organizations.findOne({
      where: { id: organizationId, isActive: true },
    });
    if (!organization) throw new NotFoundException('Organization not found');

    // SQL UPDATE ... WHERE status=INVITED ... RETURNING; only the invited
    // authenticated user can transition their own membership, exactly once.
    const result = await this.memberships.createQueryBuilder()
      .update(MembershipEntity)
      .set({ status: MembershipStatus.ACTIVE })
      .where('organization_id = :organizationId', { organizationId })
      .andWhere('user_id = :userId', { userId })
      .andWhere('status = :invited', { invited: MembershipStatus.INVITED })
      .returning(['role', 'status'])
      .execute();

    if (result.affected !== 1) throw new NotFoundException('Pending invitation not found');

    const updated = result.raw[0] as { role: OrganizationRole; status: MembershipStatus };
    return { organizationId, role: updated.role, status: updated.status };
  }

  async dashboard(organizationId: string) {
    if (!isUUID(organizationId)) throw new BadRequestException('Invalid organization');
    const organization = await this.organizations.findOne({
      where: { id: organizationId, isActive: true },
    });
    if (!organization) throw new NotFoundException('Organization not found');
    return {
      id: organization.id,
      name: organization.name,
      type: organization.type,
    };
  }

  private organizationSummary(organization: OrganizationEntity) {
    return {
      id: organization.id,
      name: organization.name,
      type: organization.type,
      isActive: organization.isActive,
      isVerified: organization.isVerified,
    };
  }
}
