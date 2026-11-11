import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PlatformRole } from '../../../common/enums/roles.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { PLATFORM_ROLES_KEY } from '../decorators/platform-roles.decorator';

@Injectable()
export class PlatformRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const allowed = this.reflector.getAllAndOverride<PlatformRole[]>(PLATFORM_ROLES_KEY, [
      context.getHandler(), context.getClass(),
    ]);
    if (!allowed) return true;

    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    if (!user || (
      user.platformRole !== PlatformRole.SUPERADMIN &&
      !allowed.includes(user.platformRole)
    )) throw new ForbiddenException('Insufficient platform permissions');
    return true;
  }
}
