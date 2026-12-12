import { ForbiddenException } from "@nestjs/common";
import { OnboardingStatus, UserRole } from "@prisma/client";
import type { Request } from "express";

export const ACCESS_COOKIE_NAME = "veyro_access_token";
export const REFRESH_COOKIE_NAME = "veyro_refresh_token";

export type Permission =
  | "driver:read_own"
  | "driver:write_own"
  | "provider:read_own"
  | "provider:write_own"
  | "admin:read_ops"
  | "admin:moderate_applications"
  | "admin:manage_categories"
  | "admin:view_audit"
  | "admin:manage_users"
  | "admin:manage_operations"
  | "admin:manage_knowledge"
  | "admin:manage_bookings"
  | "admin:manage_support"
  | "owner:manage_roles"
  | "owner:manage_settings";

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  driver: ["driver:read_own", "driver:write_own"],
  provider: ["provider:read_own", "provider:write_own"],
  admin: [
    "admin:read_ops",
    "admin:moderate_applications",
    "admin:manage_categories",
    "admin:view_audit",
    "admin:manage_users",
    "admin:manage_operations",
    "admin:manage_knowledge",
    "admin:manage_bookings",
    "admin:manage_support",
  ],
  owner: [
    "admin:read_ops",
    "admin:moderate_applications",
    "admin:manage_categories",
    "admin:view_audit",
    "admin:manage_users",
    "admin:manage_operations",
    "admin:manage_knowledge",
    "admin:manage_bookings",
    "admin:manage_support",
    "owner:manage_roles",
    "owner:manage_settings",
  ],
};

export interface JwtAccessPayload {
  sub: string;
  sid: string;
  role: UserRole;
  typ: "access";
  iat?: number;
  exp?: number;
}

export interface AuthenticatedAccount {
  id: string;
  role: UserRole;
  handle: string;
  email: string | null;
  phone: string | null;
  displayName: { en: string; ar: string };
  avatarInitials: string;
  governorate: { en: string; ar: string };
  summaryHint: { en: string; ar: string };
  providerProfileId?: string;
  onboardingStatus?: OnboardingStatus;
  active: boolean;
  sessionId: string;
  sessionExpiresAt: string;
  permissions: readonly Permission[];
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedAccount;
  cookies: Record<string, string | undefined>;
}

/**
 * Shared Stage 3+ ownership guard helper for resource-scoped queries/mutations.
 * Rejects access whenever a non-admin caller targets another account's entity.
 */
export function assertResourceOwnership(
  actor: AuthenticatedAccount,
  resourceOwnerUserId: string,
  options?: { allowAdminOverride?: boolean },
): void {
  if (actor.id === resourceOwnerUserId) {
    return;
  }
  if (
    options?.allowAdminOverride &&
    (actor.role === UserRole.admin || actor.role === UserRole.owner)
  ) {
    return;
  }
  throw new ForbiddenException({
    error: "RESOURCE_OWNERSHIP_FORBIDDEN",
    message: "You do not have permission to access another user's resource.",
  });
}
