import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
export class ResendEmailOtpDto {
  @ApiProperty()
  @IsString() @Matches(/^[a-f0-9]{64}$/)
  verificationTicket!: string;
}
