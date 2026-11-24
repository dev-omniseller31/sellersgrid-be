
import { ApiProperty } from '@nestjs/swagger';

import {
    IsString,
    Matches,
    MaxLength,
    MinLength,
} from 'class-validator';

export class ResetPasswordDto {
    @ApiProperty({
        description: 'Token received through the reset email',
    })
    @IsString()
    @Matches(/^[a-f0-9]{64}$/i, {
        message: 'Invalid reset token format',
    })
    token: string;

    @ApiProperty({
        example: 'NewExamplePassword!42',
        minLength: 12,
    })
    @IsString()
    @MinLength(12)
    @MaxLength(128)
    newPassword: string;

    @ApiProperty({
        example: 'NewExamplePassword!42',
    })
    @IsString()
    @MinLength(12)
    @MaxLength(128)
    confirmPassword: string;
}
