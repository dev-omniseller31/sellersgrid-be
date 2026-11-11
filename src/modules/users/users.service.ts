import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import { User, UserDocument } from './schemas/user.schema';
import { PlatformRole } from '../../common/enums/roles.enum';

@Injectable()
export class UsersService {
    constructor(
        @InjectModel(User.name)
        private readonly userModel: Model<UserDocument>,
    ) { }

    // Find user by email without returning the password hash.
    async findByEmail(email: string): Promise<UserDocument | null> {
        return this.userModel
            .findOne({
                email: email.trim().toLowerCase(),
            })
            .exec();
    }

    // Find user with password hash for login verification.
    async findWithPassword(email: string): Promise<UserDocument | null> {
        return this.userModel
            .findOne({
                email: email.trim().toLowerCase(),
            })
            .select('+passwordHash')
            .exec();
    }

    // Find user by MongoDB ID.
    async findById(id: string): Promise<UserDocument | null> {
        return this.userModel.findById(id).exec();
    }

    // Create an ordinary platform user.
    async create(input: {
        firstName: string;
        lastName: string;
        email: string;
        passwordHash: string;
    }): Promise<UserDocument> {
        return this.userModel.create({
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            email: input.email.trim().toLowerCase(),
            passwordHash: input.passwordHash,
            platformRole: PlatformRole.USER,
            isActive: true,
            emailVerified: false,
            tokenVersion: 0,
        });
    }
}
