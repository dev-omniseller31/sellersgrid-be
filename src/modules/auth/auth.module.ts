
import { APP_GUARD } from "@nestjs/core";
import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { JwtStrategy } from "./jwt.strategy";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { PlatformRolesGuard } from "./guards/platform-roles.guard";
import { UsersModule } from "../users/users.module";
import { UserEntity } from '../users/entities/user.entity';
import { RefreshSessionEntity } from "./entities/refresh-session.entity";
import { MailModule } from "../mail/mail.module";

@Module({
    imports: [
        UsersModule,
        MailModule,
        PassportModule,
        JwtModule.register({}),
        TypeOrmModule.forFeature([
            UserEntity,
            RefreshSessionEntity,
        ]),
    ],
    controllers: [AuthController],
    providers: [
        AuthService,
        JwtStrategy,
        {
            provide: APP_GUARD,
            useClass: JwtAuthGuard,
        },
        {
            provide: APP_GUARD,
            useClass: PlatformRolesGuard,
        },
    ],
    exports: [AuthService],
})
export class AuthModule { }