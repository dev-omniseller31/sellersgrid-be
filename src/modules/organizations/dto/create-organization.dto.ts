import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { OrganizationType } from '../../../common/enums/roles.enum';

export class CreateOrganizationDto {
  @ApiProperty({ example: 'Demo Seller Shop' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiProperty({ enum: OrganizationType, example: OrganizationType.SELLER })
  @IsEnum(OrganizationType)
  type: OrganizationType;
}
