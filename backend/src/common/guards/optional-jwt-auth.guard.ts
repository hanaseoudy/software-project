import { ExecutionContext, Injectable } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';
import type { AuthenticatedRequest } from './jwt-auth.guard';

// BE-6: optional login for a public route. Runs exactly the same checks as JwtAuthGuard (cookie, token,
// session, account status) and sets req.user only when they all pass. A missing, malformed, expired or
// invalid cookie never fails the request: it simply continues as a guest.
@Injectable()
export class OptionalJwtAuthGuard extends JwtAuthGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    try {
      await super.canActivate(context);
    } catch {
      request.user = undefined;
    }
    return true;
  }
}
