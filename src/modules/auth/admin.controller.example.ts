import { Controller, Get } from '@nestjs/common';
import { PlatformRole } from '../../common/enums/roles.enum';
import { PlatformRoles } from './decorators/platform-roles.decorator';

// Optional illustration. Add this to an AdminModule controller, not to an uncontrolled public route.
@Controller('admin')
export class AdminController {
  @Get('overview')
  @PlatformRoles(PlatformRole.ADMIN, PlatformRole.SUPERADMIN)
  overview() {
    return { message: 'Admin-only endpoint' };
  }

  @Get('superadmin')
  @PlatformRoles(PlatformRole.SUPERADMIN)
  superadminOnly() {
    return { message: 'Superadmin-only endpoint' };
  }
}
