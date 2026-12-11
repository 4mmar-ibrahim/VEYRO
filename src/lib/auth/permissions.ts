import type { Locale, Permission, RouteFamily, VeyroRole } from "@/types/veyro";

export const ROLE_PERMISSIONS: Record<VeyroRole, readonly Permission[]> = {
  driver: ["driver:read_own", "driver:write_own"],
  provider: ["provider:read_own", "provider:write_own"],
  admin: [
    "admin:read_ops",
    "admin:moderate_applications",
    "admin:manage_categories",
    "admin:view_audit",
  ],
  owner: [
    "admin:read_ops",
    "admin:moderate_applications",
    "admin:manage_categories",
    "admin:view_audit",
    "owner:manage_roles",
    "owner:manage_settings",
  ],
} as const;

export function hasPermission(role: VeyroRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function canAccessRouteFamily(
  role: VeyroRole,
  family: RouteFamily,
): boolean {
  switch (family) {
    case "driver":
      return role === "driver";
    case "provider":
      return role === "provider";
    case "admin":
      return role === "admin" || role === "owner";
    case "owner_governance":
      return role === "owner";
  }
}

export function getDefaultRouteForRole(locale: Locale, role: VeyroRole): string {
  switch (role) {
    case "driver":
      return `/${locale}/driver`;
    case "provider":
      return `/${locale}/provider`;
    case "admin":
    case "owner":
      return `/${locale}/admin`;
  }
}

export function getRequiredRolesForFamily(family: RouteFamily): VeyroRole[] {
  switch (family) {
    case "driver":
      return ["driver"];
    case "provider":
      return ["provider"];
    case "admin":
      return ["admin", "owner"];
    case "owner_governance":
      return ["owner"];
  }
}
