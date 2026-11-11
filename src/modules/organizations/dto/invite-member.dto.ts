import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsMongoId, IsOptional } from 'class-validator';
import { OrganizationRole } from '../../../common/enums/roles.enum';

export class InviteMemberDto {
  @IsEmail()
  @ApiProperty({ example: 'associate@example.com' })
  email: string;

  @IsEnum(OrganizationRole)
  @ApiProperty({ enum: OrganizationRole, example: OrganizationRole.ASSOCIATE })
  role: OrganizationRole;

  @IsOptional()
  @IsMongoId()
  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439011' })
  reportsToMembershipId?: string;
}
