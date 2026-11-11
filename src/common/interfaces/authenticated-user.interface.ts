import { PlatformRole } from '../enums/roles.enum';

export interface AuthenticatedUser {
    userId: string;
    email: string;
    platformRole: PlatformRole;
    sessionId: string;
}
