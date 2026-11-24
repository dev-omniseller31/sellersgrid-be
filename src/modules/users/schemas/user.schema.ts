import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { PlatformRole } from '../../../common/enums/roles.enum';

export type UserDocument = HydratedDocument<User>;

@Schema({
    collection: 'users',
    timestamps: true,
})
export class User {
    @Prop({
        required: true,
        trim: true,
    })
    firstName: string;

    @Prop({
        required: true,
        trim: true,
    })
    lastName: string;

    @Prop({
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
    })
    email: string;

    @Prop({
        required: true,
        select: false,
    })
    passwordHash: string;

    @Prop({
        type: String,
        enum: Object.values(PlatformRole),
        default: PlatformRole.USER,
    })
    platformRole: PlatformRole;

    @Prop({ default: true })
    isActive: boolean;

    @Prop({ default: false })
    emailVerified: boolean;

    @Prop({ default: 0 })
    tokenVersion: number;


  // Password reset token (SHA-256 hash only)
  @Prop({
    type: String,
    select: false,
    index: true,
    default: null,
  })
  passwordResetTokenHash?: string | null;

  // Expiration time for the current reset token
  @Prop({
    type: Date,
    select: false,
    default: null,
  })
  passwordResetExpiresAt?: Date | null;

  // Rate-limit repeated requests for this account
  @Prop({
    type: Date,
    select: false,
    default: null,
  })
  passwordResetLastSentAt?: Date | null;

}

export const UserSchema = SchemaFactory.createForClass(User);
