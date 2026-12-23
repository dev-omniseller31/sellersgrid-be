import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module';
import { MailModule } from '../mail/mail.module';
import { MembershipEntity } from './entities/membership.entity';
import { OrganizationEntity } from './entities/organization.entity';
import { OrganizationInvitationEntity } from './entities/organization-invitation.entity';
import { OrganizationRolesGuard } from './guards/organization-roles.guard';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';

@Module({
  imports: [
    UsersModule,
    MailModule,
    TypeOrmModule.forFeature([
      OrganizationEntity,
      MembershipEntity,
      OrganizationInvitationEntity,
    ]),
  ],
  controllers: [OrganizationsController],
  providers: [OrganizationsService, OrganizationRolesGuard],
  exports: [OrganizationsService],
})
export class OrganizationsModule {}
