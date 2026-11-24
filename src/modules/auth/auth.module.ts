import { Module } from "@nestjs/common";
import { RefreshSession, RefreshSessionSchema } from "./schemas/refresh-session.schema";
import { MongooseModule } from "@nestjs/mongoose";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { JwtStrategy } from "./jwt.strategy";
import { APP_GUARD } from "@nestjs/core";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { PlatformRolesGuard } from "./guards/platform-roles.guard";
import { UsersModule } from "../users/users.module";
import { MailService } from '../mail/mail.service';

import {
    User,
    UserSchema,
} from '../users/schemas/user.schema';


@Module({
    imports: [
        UsersModule,
        PassportModule,
        JwtModule.register({}),
        MongooseModule.forFeature([
            {
                name: RefreshSession.name,
                schema: RefreshSessionSchema,
            },
            {
                name: User.name,
                schema: UserSchema,
            },
        ]),
    ],
    controllers: [AuthController],
    providers: [
        AuthService,
        JwtStrategy,
        MailService,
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