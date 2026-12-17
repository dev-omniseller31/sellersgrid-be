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
    }): Promise<UserEntity> {
        const user = this.userRepository.create({
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            email: input.email.trim().toLowerCase(),
            passwordHash: input.passwordHash,
            platformRole: PlatformRole.USER,
            isActive: true,

            // New accounts must complete OTP verification.
            emailVerified: false,
            emailVerificationRequired: true,
            emailVerifiedAt: null,
            tokenVersion: 0,
        });

        return this.userRepository.save(user);
    }
}
