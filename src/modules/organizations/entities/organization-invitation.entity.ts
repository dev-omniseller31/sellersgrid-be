import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { OrganizationRole } from '../../../common/enums/roles.enum';
import { UserEntity } from '../../users/entities/user.entity';
import { MembershipEntity } from './membership.entity';
import { OrganizationEntity } from './organization.entity';
import { OrganizationInvitationStatus } from '../enums/organization-invitation-status.enum';

@Entity('organization_invitations')
@Index('idx_org_invitations_org_status', ['organizationId', 'status'])
@Index('uq_org_invitations_token_hash', ['tokenHash'], { unique: true })
export class OrganizationInvitationEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => OrganizationEntity, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization!: OrganizationEntity;

  // Stored lower-case; only a verified user with exactly this email may accept.
  @Column({ name: 'email', type: 'varchar', length: 254 })
  email!: string;

  @Column({ name: 'role', type: 'enum', enum: OrganizationRole, enumName: 'organization_role_enum' })
  role!: OrganizationRole;

  @Column({ name: 'status', type: 'enum', enum: OrganizationInvitationStatus,
    enumName: 'organization_invitation_status_enum',
    default: OrganizationInvitationStatus.PENDING })
  status!: OrganizationInvitationStatus;

  @Column({ name: 'token_hash', type: 'varchar', length: 64 })
  tokenHash!: string;

  @Column({ name: 'invited_by_user_id', type: 'uuid' })
  invitedByUserId!: string;

  @ManyToOne(() => UserEntity, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'invited_by_user_id' })
  invitedBy!: UserEntity;

  @Column({ name: 'reports_to_membership_id', type: 'uuid', nullable: true })
  reportsToMembershipId!: string | null;

  @ManyToOne(() => MembershipEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reports_to_membership_id' })
  reportsToMembership!: MembershipEntity | null;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ name: 'last_sent_at', type: 'timestamptz', nullable: true })
  lastSentAt!: Date | null;

  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  acceptedAt!: Date | null;

  @Column({ name: 'accepted_by_user_id', type: 'uuid', nullable: true })
  acceptedByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
