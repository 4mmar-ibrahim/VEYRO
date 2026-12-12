import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ExecutionContext, ForbiddenException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { validAddressList, validHours } from "../src/config/admin-access";
import type { AppEnv } from "../src/config/env";
import { ROLE_PERMISSIONS } from "../src/modules/auth/auth.types";
import { AdminAccess, AdminAccessBoundary, AdminAccessGuard, withinAdminWindow } from "../src/modules/auth/guards/admin-access.guard";

@AdminAccessBoundary()
class ExampleController {
  @AdminAccess("owner:manage_settings")
  update() {}

  other() {}
}

function context(role: "admin" | "owner", ip?: string) {
  return {
    getHandler: () => ExampleController.prototype.update,
    getClass: () => ExampleController,
    switchToHttp: () => ({
      getRequest: () => ({ ip, headers: {}, user: { role, permissions: ROLE_PERMISSIONS[role] } }),
    }),
  } as unknown as ExecutionContext;
}

test("enforces office network and permission together, including for owners", () => {
  const config = new ConfigService<AppEnv, true>({ ADMIN_ACCESS_NETWORKS: "192.0.2.0/24" });
  const guard = new AdminAccessGuard(new Reflector(), config);
  assert.equal(guard.canActivate(context("owner", "192.0.2.10")), true);
  assert.throws(() => guard.canActivate(context("admin", "192.0.2.10")), ForbiddenException);
  assert.throws(() => guard.canActivate(context("owner", "198.51.100.10")), ForbiddenException);
  assert.throws(() => guard.canActivate(context("owner")), ForbiddenException);
});

test("uses Cairo work days and a half-open local time window", () => {
  assert.equal(withinAdminWindow(new Date("2026-12-13T07:00:00Z"), "09:00-17:00", "7"), true);
  assert.equal(withinAdminWindow(new Date("2026-12-13T15:00:00Z"), "09:00-17:00", "7"), false);
  assert.equal(withinAdminWindow(new Date("2026-12-13T07:00:00Z"), "09:00-17:00", "1,2,3,4,5"), false);
  assert.equal(validAddressList("192.0.2.0/33"), false);
  assert.equal(validAddressList("192.0.2.0/24,2001:db8::/48"), true);
  assert.equal(validHours("17:00-09:00"), false);
});

test("rejects new administrative write handlers without an explicit permission", () => {
  const guard = new AdminAccessGuard(new Reflector(), new ConfigService<AppEnv, true>({}));
  const request = { method: "PATCH" };
  const ctx = {
    getHandler: () => ExampleController.prototype.other,
    getClass: () => ExampleController,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  assert.throws(() => guard.canActivate(ctx), ForbiddenException);
  request.method = "GET";
  assert.equal(guard.canActivate(ctx), true);
});
