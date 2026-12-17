import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Matches } from 'class-validator';
export class ChangeVerificationEmailDto {
  @ApiProperty() @IsString() @Matches(/^[a-f0-9]{64}$/)
  verificationTicket!: string;

  @ApiProperty({example:'newaddress@example.com'}) @IsEmail()
  newEmail!: string;

  @ApiProperty({description:'Current account password required to change the unverified email'})
  @IsString()
  password!: string;
}
