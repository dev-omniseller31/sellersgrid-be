import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
    Unique,
    UpdateDateColumn,
} from 'typeorm';
import {
    MembershipStatus,
    OrganizationRole,
} from '../../../common/enums/roles.enum';
import { UserEntity } from '../../users/entities/user.entity';
import { OrganizationEntity } from './organization.entity';

@Entity('memberships')
@Unique('uq_memberships_organization_user', ['organizationId', 'userId'])
@Index('idx_memberships_user_status', ['userId', 'status'])
@Index('idx_memberships_org_status', ['organizationId', 'status'])
export class MembershipEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'organization_id', type: 'uuid' })
    organizationId: string;

    @ManyToOne(() => OrganizationEntity, { nullable: false, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'organization_id' })
    organization: OrganizationEntity;

    @Column({ name: 'user_id', type: 'uuid' })
    userId: string;

    @ManyToOne(() => UserEntity, { nullable: false, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user: UserEntity;

    @Column({
        type: 'enum',
        enum: OrganizationRole,
        enumName: 'organization_role_enum',
    })
    role: OrganizationRole;

    @Column({
        type: 'enum',
        enum: MembershipStatus,
        enumName: 'membership_status_enum',
        default: MembershipStatus.INVITED,
    })
    status: MembershipStatus;

    @Column({ name: 'reports_to_membership_id', type: 'uuid', nullable: true })
    reportsToMembershipId: string | null;

    @ManyToOne(() => MembershipEntity, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'reports_to_membership_id' })
    reportsToMembership: MembershipEntity | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
