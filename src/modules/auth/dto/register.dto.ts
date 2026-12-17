import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Equals, IsDefined, IsEmail, IsOptional, IsString, Matches, MaxLength,
  MinLength,
} from 'class-validator';

/** Supports the legacy firstName/lastName contract and the new fullName UI. */
export class RegisterDto {
  @ApiPropertyOptional({ example: 'Abhay Sharma' })
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160)
  fullName?: string;

  // @ApiPropertyOptional({ example: 'Abhay' })
  // @ValidateIf(o => !o.fullName)
  // @IsString() @MinLength(2) @MaxLength(80)
  // firstName?: string;

  // @ApiPropertyOptional({ example: 'Sharma' })
  // @ValidateIf(o => !o.fullName)
  // @IsString() @MinLength(2) @MaxLength(80)
  // lastName?: string;

  @ApiPropertyOptional({ example: 'ABC Retail Pvt Ltd' })
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120)
  businessName?: string;

  @ApiProperty({ example: 'dmsaketk@gmail.com' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail() 
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: '+919876543210', description: 'E.164 format' })
  // @IsOptional() 
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/, {message: 'Mobile number must be in E.164 format, e.g. +919876543210'})
  mobileE164?: string;

  @ApiProperty({ example: 'ExampleLongPassword!42' })
  @IsString({message: 'Password must be text'})
  @MinLength(12, {message: 'Password must contain at least 12 characters'})
  @MaxLength(128, {message: 'Password must not exceed 128 characters'})
  @Matches(/\p{L}/u, {message: 'Password must contain at least one letter'})
  @Matches(/\p{N}/u, {message: 'Password must contain at least one number'})
  @Matches(/[^\p{L}\p{N}\s]/u, {message: 'Password must contain at least one special character'})
  @Matches(/^\S+$/u, {message: 'Password must not contain whitespace'})
  password!: string;

  /** Transitional compatibility: require consent for the redesigned signup payload. */
  @ApiProperty({ example: true, description: 'Must accept the Terms of Service and Privacy Policy' })
  @IsDefined()
  @Equals(true, {message: 'You must accept the Terms of Service and Privacy Policy'})
  termsAccepted?: boolean;
}
