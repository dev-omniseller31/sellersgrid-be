import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param,
  Patch, Post, Query, UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth, ApiOperation, ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { OrganizationRole } from '../../common/enums/roles.enum';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { OrganizationRoles } from './decorators/organization-roles.decorator';
import { AcceptOrganizationInvitationDto } from './dto/accept-organization-invitation.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { InviteMemberDto } from './dto/invite-member.dto';
import { MembersQueryDto } from './dto/members-query.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { OrganizationRolesGuard } from './guards/organization-roles.guard';
import { OrganizationsService } from './organizations.service';

@ApiBearerAuth()
@ApiTags('Organizations & Memberships')
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Post()
  @ApiOperation({ summary: 'Create an additional organization for the signed-in user' })
  create(@Body() dto: CreateOrganizationDto, @CurrentUser() user: AuthenticatedUser) {
    return this.organizations.create(dto, user.userId);
  }

  @Get('mine')
  @ApiOperation({ summary: 'Get organizations associated with the current user' })
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.organizations.myMemberships(user.userId);
  }

  @Get('invitations')
  @ApiOperation({ summary: 'Get my outstanding invitations; requires the email invitation link to accept' })
  invitations(@CurrentUser() user: AuthenticatedUser) {
    return this.organizations.pendingInvitations(user.userId);
  }

  // Important: static path /invitations/accept registered separately from /:organizationId.
  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Accept a single-use invitation with the signed-in, email-verified account' })
  acceptEmailInvitation(
    @Body() dto: AcceptOrganizationInvitationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.organizations.acceptInvitation(dto.token, user.userId);
  }

  @Get(':organizationId/dashboard')
  @UseGuards(OrganizationRolesGuard)
  @OrganizationRoles(OrganizationRole.OWNER, OrganizationRole.MANAGER,
    OrganizationRole.ASSOCIATE, OrganizationRole.EXECUTIVE)
  @ApiOperation({ summary: 'Get organization dashboard' })
  dashboard(@Param('organizationId') organizationId: string) {
    return this.organizations.dashboard(organizationId);
  }

  @Get(':organizationId/members')
  @UseGuards(OrganizationRolesGuard)
  @OrganizationRoles(OrganizationRole.OWNER, OrganizationRole.MANAGER)
  @ApiOperation({ summary: 'List accepted organization members for Members panel' })
  listMembers(
    @Param('organizationId') organizationId: string,
    @Query() query: MembersQueryDto,
  ) {
    return this.organizations.listMembers(organizationId, query);
  }

  @Patch(':organizationId/members/:membershipId')
  @UseGuards(OrganizationRolesGuard)
  @OrganizationRoles(OrganizationRole.OWNER)
  @ApiOperation({ summary: 'Change member role, reporting manager, or ACTIVE/DISABLED status' })
  updateMember(
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
    @Body() dto: UpdateMemberDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.organizations.updateMember(organizationId, membershipId, dto, user.userId);
  }

  @Delete(':organizationId/members/:membershipId')
  @UseGuards(OrganizationRolesGuard)
  @OrganizationRoles(OrganizationRole.OWNER)
  @ApiOperation({ summary: 'Remove a non-OWNER member from the organization' })
  removeMember(
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.organizations.removeMember(organizationId, membershipId, user.userId);
  }

  @Post(':organizationId/members/invite')
  @UseGuards(OrganizationRolesGuard)
  @OrganizationRoles(OrganizationRole.OWNER)
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Invite a member by email, even if not yet registered' })
  invite(
    @Param('organizationId') organizationId: string,
    @Body() dto: InviteMemberDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.organizations.invite(organizationId, dto, user.userId);
  }

  @Get(':organizationId/invitations')
  @UseGuards(OrganizationRolesGuard)
  @OrganizationRoles(OrganizationRole.OWNER)
  @ApiOperation({ summary: 'List organization invitation history and pending invitations' })
  listInvitations(@Param('organizationId') organizationId: string) {
    return this.organizations.listInvitations(organizationId);
  }

  @Post(':organizationId/invitations/:invitationId/resend')
  @HttpCode(HttpStatus.OK)
  @UseGuards(OrganizationRolesGuard)
  @OrganizationRoles(OrganizationRole.OWNER)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Rotate the invitation token and resend the email' })
  resendInvitation(
    @Param('organizationId') organizationId: string,
    @Param('invitationId') invitationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.organizations.resendInvitation(organizationId, invitationId, user.userId);
  }

  @Delete(':organizationId/invitations/:invitationId')
  @UseGuards(OrganizationRolesGuard)
  @OrganizationRoles(OrganizationRole.OWNER)
  @ApiOperation({ summary: 'Revoke a pending invitation' })
  revokeInvitation(
    @Param('organizationId') organizationId: string,
    @Param('invitationId') invitationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.organizations.revokeInvitation(organizationId, invitationId, user.userId);
  }

  // Existing legacy invited-memberships path; keep during migration only.
  @Post(':organizationId/members/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a legacy membership invitation (existing rows only)' })
  acceptLegacy(
    @Param('organizationId') organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.organizations.accept(organizationId, user.userId);
  }
}
