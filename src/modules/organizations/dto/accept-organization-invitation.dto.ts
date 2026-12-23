import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class AcceptOrganizationInvitationDto {
  @ApiProperty({ description: 'Invitation token from the invitation email, not a JWT' })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/i, { message: 'Invalid invitation token format' })
  token!: string;
}
