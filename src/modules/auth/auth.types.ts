import type { UserRole } from "../users/enums/user-role.enum";

export interface JwtPayload {
  sub: string;
  role: UserRole;
  sid?: string;
}

/** Client info stored with a refresh token so users can later see and revoke their sessions. */
export interface SessionContext {
  userAgent?: string;
  ipAddress?: string;
}
