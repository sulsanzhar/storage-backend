import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import type { UserRole } from "../../modules/users/enums/user-role.enum";
import { ROLES_KEY } from "../decorators/roles.decorator";
import { AppException } from "../errors/app.exception";
import { ErrorCode } from "../errors/error-code";
import type { AuthUser } from "../types/auth-user";

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (!user || !roles.includes(user.role)) {
      throw AppException.forbidden(ErrorCode.FORBIDDEN, "Insufficient permissions");
    }
    return true;
  }
}
