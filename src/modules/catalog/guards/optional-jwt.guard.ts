import { type ExecutionContext, Injectable } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";

/**
 * Module-local optional JWT guard for public catalog routes.
 * Populates request.user when a valid Bearer token is provided; leaves it null otherwise.
 */
@Injectable()
export class OptionalJwtGuard extends AuthGuard("jwt") {
  override canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{ headers?: { authorization?: string } }>();
    if (!request.headers?.authorization) {
      return true;
    }
    return super.canActivate(context);
  }

  override handleRequest<TUser>(error: unknown, user: TUser | false): TUser | null {
    if (error || !user) {
      return null;
    }
    return user;
  }
}
