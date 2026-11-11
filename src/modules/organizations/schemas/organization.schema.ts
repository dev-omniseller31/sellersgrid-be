
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { OrganizationType } from '../../../common/enums/roles.enum';

export type OrganizationDocument = HydratedDocument<Organization>;

@Schema({
    collection: 'organizations',
    timestamps: true,
})
export class Organization {
    @Prop({ required: true, trim: true })
    name: string;

    @Prop({
        type: String,
        enum: Object.values(OrganizationType),
        required: true,
    })
    type: OrganizationType;

    @Prop({
        type: MongooseSchema.Types.ObjectId,
        ref: 'User',
        required: true,
    })
    ownerUserId: Types.ObjectId;

    @Prop({ default: true })
    isActive: boolean;

    @Prop({ default: false })
    isVerified: boolean;
}

export const OrganizationSchema =
    SchemaFactory.createForClass(Organization);
