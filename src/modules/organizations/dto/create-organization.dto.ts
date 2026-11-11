import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { OrganizationType } from '../../../common/enums/roles.enum';

export class CreateOrganizationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @ApiProperty({ example: 'Demo Seller Shop' })
  name: string;

  @IsEnum(OrganizationType)
  @ApiProperty({ enum: OrganizationType, example: OrganizationType.SELLER })
  type: OrganizationType;
}
