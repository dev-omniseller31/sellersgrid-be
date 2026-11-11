import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @ApiProperty({ example: 'TestUser' })
  firstName: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @ApiProperty({ example: 'TestUser' })
  lastName: string;

  @IsEmail()
  @MaxLength(254)
  @ApiProperty({ example: 'testuser@example.com' })
  email: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  @ApiProperty({ example: 'ExampleLongPassword!42', minLength: 12 })
  password: string;
}
