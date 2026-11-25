import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import { UsersService } from '../users/users.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { InviteMemberDto } from './dto/invite-member.dto';
import { Organization, OrganizationDocument } from './schemas/organization.schema';
import { Membership, MembershipDocument } from './schemas/membership.schema';
import { OrganizationType, OrganizationRole, MembershipStatus } from '../../common/enums/roles.enum';

@Injectable()
export class OrganizationsService {
  constructor(
    @InjectModel(Organization.name) private readonly organizations: Model<OrganizationDocument>,
    @InjectModel(Membership.name) private readonly members: Model<MembershipDocument>,
    private readonly users: UsersService,
  ) {}

  async create(dto: CreateOrganizationDto, userId: string) {
    const ownerUserId = new Types.ObjectId(userId);
    const organization = await this.organizations.create({
      name: dto.name.trim(), type: dto.type, ownerUserId, isVerified: false,
    });
    try {
      await this.members.create({
        organizationId: organization.id,
        userId: ownerUserId,
        role: OrganizationRole.OWNER,
        status: MembershipStatus.ACTIVE,
      });
    } catch (error) {
      // Compensating delete for local standalone MongoDB; use a transaction on a replica set.
      await this.organizations.deleteOne({ _id: organization.id });
      throw error;
    }
    return {
      id: organization.id.toString(),
      name: organization.name,
      type: organization.type,
      role: OrganizationRole.OWNER,
      isVerified: organization.isVerified,
    };
  }

  async myMemberships(userId: string) {
    return this.members.find({ userId: new Types.ObjectId(userId) })
      .populate('organizationId', 'name type isActive isVerified')
      .select('organizationId role status reportsToMembershipId')
      .exec();
  }

  async pendingInvitations(userId: string) {
    return this.members.find({
      userId: new Types.ObjectId(userId),
      status: MembershipStatus.INVITED,
    }).populate('organizationId', 'name type').exec();
  }

  async invite(organizationId: string, dto: InviteMemberDto, actingUserId: string) {
    if (!isUUID(organizationId)) throw new BadRequestException('Invalid organization');
    const organization = await this.organizations.findById(organizationId).exec();
    if (!organization?.isActive) throw new NotFoundException('Organization not found');

    const allowedRoles = organization.type === OrganizationType.SELLER
      ? [OrganizationRole.MANAGER, OrganizationRole.ASSOCIATE]
      : [OrganizationRole.MANAGER, OrganizationRole.EXECUTIVE];
    if (!allowedRoles.includes(dto.role)) throw new BadRequestException('Role not allowed for organization type');

    const invitedUser = await this.users.findByEmail(dto.email);
    if (!invitedUser || !invitedUser.isActive) {
      throw new NotFoundException('The invited user must first register an active account');
    }
    if (invitedUser.id.toString() === actingUserId) {
      throw new BadRequestException('Cannot invite your own account');
    }

    let managerId: string = randomUUID();
    if (dto.role === OrganizationRole.EXECUTIVE) {
      if (!dto.reportsToMembershipId || !isUUID(dto.reportsToMembershipId)) {
        throw new BadRequestException('Executive requires reportsToMembershipId');
      }
      const manager = await this.members.findOne({
        _id: dto.reportsToMembershipId,
        organizationId,
        role: OrganizationRole.MANAGER,
        status: MembershipStatus.ACTIVE,
      }).exec();
      if (!manager) throw new BadRequestException('Reporting manager not found in organization');
      managerId = manager.id;
    } else if (dto.reportsToMembershipId) {
      throw new BadRequestException('reportsToMembershipId is only for executives');
    }

    try {
      const membership = await this.members.create({
        organizationId: organization.id,
        userId: invitedUser.id,
        role: dto.role,
        status: MembershipStatus.INVITED,
        reportsToMembershipId: managerId ?? null,
      });
      return {
        id: membership.id.toString(),
        organizationId,
        userId: invitedUser.id.toString(),
        role: membership.role,
        status: membership.status,
      };
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('User already has a membership in this organization');
      }
      throw error;
    }
  }

  async accept(organizationId: string, userId: string) {
    if (!isUUID(organizationId)) throw new BadRequestException('Invalid organization');
    const membership = await this.members.findOneAndUpdate(
      {
        organizationId,
        userId,
        status: MembershipStatus.INVITED,
      },
      { $set: { status: MembershipStatus.ACTIVE } },
      { new: true },
    ).exec();
    if (!membership) throw new NotFoundException('Pending invitation not found');
    return { organizationId, role: membership.role, status: membership.status };
  }

  // Example: real organization-owned resources MUST use this validated organizationId in DB filters.
  async dashboard(organizationId: string) {
    const organization = await this.organizations.findById(organizationId)
      .select('name type isVerified').exec();
    if (!organization) throw new NotFoundException('Organization not found');
    return { id: organization.id.toString(), name: organization.name, type: organization.type };
  }
}
