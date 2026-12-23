import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Equals, IsDefined, IsEmail, IsNotEmpty, IsString,
  Matches, MaxLength, MinLength,
} from 'class-validator';

/** Invite-only path: teammate does NOT have to enter a business name. */
export class RegisterInvitedDto {
  @ApiProperty({ example: 'Priya Gupta' })
  @Transform(({value}) => typeof value === 'string' ? value.trim() : value)
  @IsString() @IsNotEmpty() @MinLength(3) @MaxLength(160)
  fullName!: string;

  @ApiProperty({ example: 'priya@example.com' })
  @Transform(({value}) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail() @MaxLength(254)
  email!: string;

  @ApiProperty({ example: '+919876543210' })
  @IsString() @Matches(/^\+[1-9]\d{7,14}$/)
  mobileE164!: string;

  @ApiProperty({ example: 'ExampleLongPassword!42' })
  @IsString()
  @MinLength(12) @MaxLength(128)
  @Matches(/\p{L}/u, { message: 'Password must contain a letter' })
  @Matches(/\p{N}/u, { message: 'Password must contain a number' })
  @Matches(/[^\p{L}\p{N}\s]/u, { message: 'Password must contain a special character' })
  @Matches(/^\S+$/u, { message: 'Password must not contain whitespace' })
  password!: string;

  @ApiProperty({ example: true })
  @IsDefined() @Equals(true)
  termsAccepted!: boolean;

  @ApiProperty({ description: 'The email-invitation token received in the invitation link' })
  @IsString() @Matches(/^[a-f0-9]{64}$/i)
  invitationToken!: string;
}
