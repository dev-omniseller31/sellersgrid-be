import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Matches } from 'class-validator';
export class VerifyEmailDto {
  @ApiProperty({description:'Opaque ticket returned from /auth/register'})
  @IsString() @Matches(/^[a-f0-9]{64}$/)
  verificationTicket!: string;

  @ApiProperty({example:'482013'})
  @IsString() @Matches(/^\d{6}$/, {message:'OTP must contain exactly six digits'})
  otp!: string;

  @ApiPropertyOptional({default:false})
  @IsOptional() @IsBoolean()
  rememberMe?: boolean;
}
