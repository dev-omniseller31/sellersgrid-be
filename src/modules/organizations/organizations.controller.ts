import { ApiBearerAuth } from '@nestjs/swagger';
import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { OrganizationsService } from './organizations.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { InviteMemberDto } from './dto/invite-member.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { OrganizationRoles } from './decorators/organization-roles.decorator';
import { OrganizationRolesGuard } from './guards/organization-roles.guard';
import { OrganizationRole } from '../../common/enums/roles.enum';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';

@ApiBearerAuth()
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Post()
  create(@Body() dto: CreateOrganizationDto, @CurrentUser() user: AuthenticatedUser) {
    return this.organizations.create(dto, user.userId);
  }

  @Get('mine')
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.organizations.myMemberships(user.userId);
  }

  @Get('invitations')
  invitations(@CurrentUser() user: AuthenticatedUser) {
    return this.organizations.pendingInvitations(user.userId);
  }

  @Post(':organizationId/members/invite')
  @UseGuards(OrganizationRolesGuard)
  @OrganizationRoles(OrganizationRole.OWNER)
  invite(
    @Param('organizationId') organizationId: string,
    @Body() dto: InviteMemberDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.organizations.invite(organizationId, dto, user.userId);
  }

  // Acceptance is tied to the authenticated user's own pending membership.
  @Post(':organizationId/members/accept')
  accept(
    @Param('organizationId') organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.organizations.accept(organizationId, user.userId);
  }

  @Get(':organizationId/dashboard')
  @UseGuards(OrganizationRolesGuard)
  @OrganizationRoles(
    OrganizationRole.OWNER,
    OrganizationRole.MANAGER,
    OrganizationRole.ASSOCIATE,
    OrganizationRole.EXECUTIVE,
  )
  dashboard(@Param('organizationId') organizationId: string) {
    return this.organizations.dashboard(organizationId);
  }
}
