import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional, IsUUID } from 'class-validator';
import { MembershipStatus, OrganizationRole } from '../../../common/enums/roles.enum';

// OWNERS cannot be assigned here; INVITED belongs to the invitation workflow.
export class UpdateMemberDto {
  @ApiPropertyOptional({ enum: OrganizationRole, description: 'OWNER is not an assignable role' })
  @IsOptional()
  @IsEnum(OrganizationRole)
  role?: OrganizationRole;

  @ApiPropertyOptional({ enum: [MembershipStatus.ACTIVE, MembershipStatus.DISABLED] })
  @IsOptional()
  @IsIn([MembershipStatus.ACTIVE, MembershipStatus.DISABLED])
  status?: MembershipStatus;

  @ApiPropertyOptional({ description: 'Only for COMPANY executives; must be an active MANAGER membership in this organization', nullable: true })
  @IsOptional()
  @IsUUID('4')
  reportsToMembershipId?: string | null;
}
