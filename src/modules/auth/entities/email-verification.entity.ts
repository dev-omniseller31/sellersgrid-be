import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity';

@Entity('email_verifications')
@Index('uq_email_verifications_user', ['userId'], {unique:true})
@Index('uq_email_verifications_ticket', ['ticketHash'], {unique:true})
export class EmailVerificationEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({name:'user_id',type:'uuid'})
  userId!: string;

  @ManyToOne(()=>UserEntity,{onDelete:'CASCADE'})
  @JoinColumn({name:'user_id'})
  user!: UserEntity;

  @Column({name:'ticket_hash',type:'varchar',length:64})
  ticketHash!: string;

  @Column({name:'otp_hash',type:'varchar',length:64})
  otpHash!: string;

  @Column({name:'expires_at',type:'timestamptz'})
  expiresAt!: Date;

  @Column({name:'resend_available_at',type:'timestamptz'})
  resendAvailableAt!: Date;

  @Column({name:'attempt_count',type:'int',default:0})
  attemptCount!: number;

  @Column({name:'consumed_at',type:'timestamptz',nullable:true})
  consumedAt!: Date|null;

  @CreateDateColumn({name:'created_at',type:'timestamptz'})
  createdAt!: Date;

  @UpdateDateColumn({name:'updated_at',type:'timestamptz'})
  updatedAt!: Date;
}
