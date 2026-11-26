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
import { OrganizationType } from '../../../common/enums/roles.enum';
import { UserEntity } from '../../users/entities/user.entity';

@Entity('organizations')
@Index('idx_organizations_owner', ['ownerUserId'])
export class OrganizationEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'name', type: 'varchar', length: 120 })
    name: string;

    @Column({
        name: 'type',
        type: 'enum',
        enum: OrganizationType,
        enumName: 'organization_type_enum',
    })
    type: OrganizationType;

    @Column({ name: 'owner_user_id', type: 'uuid' })
    ownerUserId: string;

    @ManyToOne(() => UserEntity, { nullable: false, onDelete: 'RESTRICT' })
    @JoinColumn({ name: 'owner_user_id' })
    owner: UserEntity;

    @Column({ name: 'is_active', type: 'boolean', default: true })
    isActive: boolean;

    @Column({ name: 'is_verified', type: 'boolean', default: false })
    isVerified: boolean;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
