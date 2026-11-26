import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { Repository } from 'typeorm';
import {
  MembershipStatus,
  OrganizationRole,
} from '../../../common/enums/roles.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { ORGANIZATION_ROLES_KEY } from '../decorators/organization-roles.decorator';
import { MembershipEntity } from '../entities/membership.entity';
import { OrganizationEntity } from '../entities/organization.entity';

@Injectable()
export class OrganizationRolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectRepository(MembershipEntity)
    private readonly memberships: Repository<MembershipEntity>,
    @InjectRepository(OrganizationEntity)
    private readonly organizations: Repository<OrganizationEntity>,
  ) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const allowed = this.reflector.getAllAndOverride<OrganizationRole[]>(
      ORGANIZATION_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // Fail closed if mistakenly applied without an @OrganizationRoles policy.
    if (!allowed?.length) {
      throw new ForbiddenException('Missing organization access policy');
    }

    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      params: { organizationId?: string };
    }>();

    const organizationId = request.params?.organizationId;
    const userId = request.user?.userId;

    if (!organizationId || !isUUID(organizationId) || !userId || !isUUID(userId)) {
      throw new ForbiddenException('Invalid organization access');
    }

    const [organization, membership] = await Promise.all([
      this.organizations.findOne({
        where: { id: organizationId, isActive: true },
      }),
      this.memberships.findOne({
        where: {
          organizationId,
          userId,
          status: MembershipStatus.ACTIVE,
        },
      }),
    ]);

    if (!organization || !membership || !allowed.includes(membership.role)) {
      throw new ForbiddenException('Not authorized for this organization');
    }

    return true;
  }
}
