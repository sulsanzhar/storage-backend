import type { UserRole } from "../../modules/users/enums/user-role.enum";

/** The authenticated user attached to `request.user` by the JWT strategy. */
export interface AuthUser {
  id: string;
  role: UserRole;
  sessionId?: string;
}
