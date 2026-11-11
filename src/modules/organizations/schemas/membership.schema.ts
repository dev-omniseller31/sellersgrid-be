
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

import {
    OrganizationRole,
    MembershipStatus,
} from '../../../common/enums/roles.enum';

export type MembershipDocument = HydratedDocument<Membership>;

@Schema({
    collection: 'memberships',
    timestamps: true,
})
export class Membership {
    @Prop({
        type: MongooseSchema.Types.ObjectId,
        ref: 'Organization',
        required: true,
    })
    organizationId: Types.ObjectId;

    @Prop({
        type: MongooseSchema.Types.ObjectId,
        ref: 'User',
        required: true,
    })
    userId: Types.ObjectId;

    @Prop({
        type: String,
        enum: Object.values(OrganizationRole),
        required: true,
    })
    role: OrganizationRole;

    @Prop({
        type: String,
        enum: Object.values(MembershipStatus),
        default: MembershipStatus.INVITED,
    })
    status: MembershipStatus;

    @Prop({
        type: MongooseSchema.Types.ObjectId,
        ref: 'Membership',
        default: null,
    })
    reportsToMembershipId?: Types.ObjectId | null;
}

export const MembershipSchema =
    SchemaFactory.createForClass(Membership);

MembershipSchema.index(
    { organizationId: 1, userId: 1 },
    { unique: true },
);
