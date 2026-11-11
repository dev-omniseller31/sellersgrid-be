import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Reflector } from '@nestjs/core';
import { Model, Types } from 'mongoose';
import { Membership, MembershipDocument } from '../schemas/membership.schema';
import { Organization, OrganizationDocument } from '../schemas/organization.schema';
import { MembershipStatus, OrganizationRole } from '../../../common/enums/roles.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { ORGANIZATION_ROLES_KEY } from '../decorators/organization-roles.decorator';

@Injectable()
export class OrganizationRolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectModel(Membership.name) private readonly members: Model<MembershipDocument>,
    @InjectModel(Organization.name) private readonly organizations: Model<OrganizationDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const allowed = this.reflector.getAllAndOverride<OrganizationRole[]>(
      ORGANIZATION_ROLES_KEY, [context.getHandler(), context.getClass()],
    );
    if (!allowed?.length) throw new ForbiddenException('Missing organization access policy');

    const request = context.switchToHttp().getRequest<{
      user: AuthenticatedUser;
      params: { organizationId?: string };
    }>();
    const organizationId = request.params.organizationId;
    if (!organizationId || !Types.ObjectId.isValid(organizationId)) {
      throw new ForbiddenException('Invalid organization');
    }

    const [organization, membership] = await Promise.all([
      this.organizations.findById(organizationId).exec(),
      this.members.findOne({
        organizationId,
        userId: request.user.userId,
        status: MembershipStatus.ACTIVE,
      }).exec(),
    ]);
    if (!organization?.isActive || !membership || !allowed.includes(membership.role)) {
      throw new ForbiddenException('Not authorized for this organization');
    }
    return true;
  }
}
