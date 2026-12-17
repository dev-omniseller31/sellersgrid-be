import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'abhay@abcretail.in' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'ExampleLongPassword!42' })
  @IsString() @IsNotEmpty({message: 'Password is required'})
  password!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional() @IsBoolean()
  rememberMe?: boolean;
}
