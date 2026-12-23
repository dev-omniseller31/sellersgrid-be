import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { MembershipStatus, OrganizationRole } from '../../../common/enums/roles.enum';

export class MembersQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  pageSize: number = 20;

  @ApiPropertyOptional({ description: 'Search member name or email' })
  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: OrganizationRole })
  @IsOptional() @IsEnum(OrganizationRole)
  role?: OrganizationRole;

  @ApiPropertyOptional({ enum: MembershipStatus })
  @IsOptional() @IsEnum(MembershipStatus)
  status?: MembershipStatus;
}
