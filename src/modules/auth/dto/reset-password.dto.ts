import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty() @IsString()
  @Matches(/^[a-f0-9]{64}$/i, {message: 'Invalid reset token format'})
  token!: string;

  @ApiProperty({example:'NewExamplePassword!42'})
  @IsString()
  @MinLength(12, {message: 'Password must contain at least 12 characters'})
  @MaxLength(128, {message: 'Password must not exceed 128 characters'})
  @Matches(/\p{L}/u, {message: 'Password must contain at least one letter'})
  @Matches(/\p{N}/u, {message: 'Password must contain at least one number'})
  @Matches(/[^\p{L}\p{N}\s]/u, {message: 'Password must contain at least one special character'})
  @Matches(/^\S+$/u, {message: 'Password must not contain whitespace'})
  newPassword!: string;

  @ApiProperty({example:'NewExamplePassword!42'})
  @IsString() @MinLength(1)
  confirmPassword!: string;
}
