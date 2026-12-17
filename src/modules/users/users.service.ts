import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UserEntity } from './entities/user.entity';
import { PlatformRole } from '../../common/enums/roles.enum';

@Injectable()
export class UsersService {
    constructor(
        @InjectRepository(UserEntity)
        private readonly userRepository: Repository<UserEntity>,
    ) { }

    async findByEmail(email: string): Promise<UserEntity | null> {
        return this.userRepository.findOne({
            where: {
                email: email.trim().toLowerCase(),
            },
        });
    }

    async findWithPassword(email: string): Promise<UserEntity | null> {
        return this.userRepository
            .createQueryBuilder('user')
            .addSelect('user.passwordHash')
            .where('user.email = :email', {
                email: email.trim().toLowerCase(),
            })
            .getOne();
    }

    async findById(id: string): Promise<UserEntity | null> {
        return this.userRepository.findOne({
            where: { id },
        });
    }

    
    async create(input: {
    firstName: string;
    lastName: string;
    email: string;
    passwordHash: string;
    businessName: string;
    mobileE164: string;
    termsAcceptedAt: Date;
    termsVersion: string;
    }): Promise<UserEntity> {
        const user = this.userRepository.create({
            // Personal information
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            email: input.email.trim().toLowerCase(),

            // Password
            passwordHash: input.passwordHash,

            // Registration information
            phoneE164: input.mobileE164,
            registrationBusinessName:
            input.businessName.trim(),

            // Terms acceptance
            termsAcceptedAt: input.termsAcceptedAt,
            termsVersion: input.termsVersion,

            // Default platform permissions
            platformRole: PlatformRole.USER,

            // Account status
            isActive: true,

            // Email verification
            emailVerified: false,
            emailVerificationRequired: true,
            emailVerifiedAt: null,

            // JWT invalidation version
            tokenVersion: 0,
        });

        return this.userRepository.save(user);
    }

}
