import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsUUID, MaxLength } from 'class-validator';
import { OrganizationRole } from '../../../common/enums/roles.enum';

export class InviteMemberDto {
  @ApiProperty({ example: 'associate@example.com' })
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ enum: OrganizationRole, example: OrganizationRole.ASSOCIATE })
  @IsEnum(OrganizationRole)
  role: OrganizationRole;

  @ApiPropertyOptional({
    description: 'Required for COMPANY executives: UUID of an active manager membership in this company',
    example: 'ad36f6e9-0123-4380-9041-b54c92bd48a0',
  })
  @IsOptional()
  @IsUUID()
  reportsToMembershipId?: string;
}
