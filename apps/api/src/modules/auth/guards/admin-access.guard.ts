import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger, SetMetadata } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { BlockList, isIP } from "node:net";
import type { AppEnv } from "../../../config/env";
import type { AuthenticatedRequest, Permission } from "../auth.types";

const ACCESS_PERMISSION_KEY = "admin-access-permission";
const ACCESS_BOUNDARY_KEY = "admin-access-boundary";
const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
export const AdminAccess = (permission: Permission) => SetMetadata(ACCESS_PERMISSION_KEY, permission);
export const AdminAccessBoundary = () => SetMetadata(ACCESS_BOUNDARY_KEY, true);

const cairoClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function withinAdminWindow(now: Date, hours?: string, days?: string) {
  const parts = Object.fromEntries(cairoClock.formatToParts(now).map(({ type, value }) => [type, value]));
  const day = String(weekdays.indexOf(parts.weekday!) + 1);
  const time = `${parts.hour}:${parts.minute}`;
  const [start, end] = hours?.split("-") ?? [];
  return (!days || days.split(",").includes(day)) && (!start || (time >= start && time < end!));
}

@Injectable()
export class AdminAccessGuard implements CanActivate {
  private readonly logger = new Logger(AdminAccessGuard.name);
  private readonly office = new BlockList();
  private readonly networks: string | undefined;
  private readonly countries: string | undefined;
  private readonly hours: string | undefined;
  private readonly days: string | undefined;

  constructor(private readonly reflector: Reflector, config: ConfigService<AppEnv, true>) {
    this.networks = config.get("ADMIN_ACCESS_NETWORKS", { infer: true });
    this.countries = config.get("ADMIN_ACCESS_COUNTRIES", { infer: true });
    this.hours = config.get("ADMIN_ACCESS_HOURS", { infer: true });
    this.days = config.get("ADMIN_ACCESS_WEEKDAYS", { infer: true });
    for (const value of this.networks?.split(",") ?? []) {
      const [address, prefix] = value.trim().split("/");
      const family = isIP(address!) === 4 ? "ipv4" : "ipv6";
      if (prefix === undefined) this.office.addAddress(address!, family);
      else this.office.addSubnet(address!, Number(prefix), family);
    }
  }

  canActivate(context: ExecutionContext) {
    const permission = this.reflector.get<Permission>(ACCESS_PERMISSION_KEY, context.getHandler());
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!permission) {
      const adminBoundary = this.reflector.get<boolean>(ACCESS_BOUNDARY_KEY, context.getClass());
      if (adminBoundary && WRITE_METHODS.has(request.method)) return this.deny(context, "permission");
      return true;
    }
    const actor = request.user;

    // This operation is also available to assigned providers under the booking policy.
    if (permission === "admin:manage_bookings" && actor?.role === "provider") return true;
    if (!actor?.permissions.includes(permission)) return this.deny(context, "permission");
    if (!withinAdminWindow(new Date(), this.hours, this.days)) return this.deny(context, "time");

    const vercel = process.env.VERCEL === "1";
    if (this.networks) {
      // On Vercel use the platform's protected client IP. Else use Express's configured proxy boundary.
      const address = vercel ? request.headers["x-vercel-forwarded-for"] : request.ip;
      const version = typeof address === "string" ? isIP(address) : 0;
      if (!version || !this.office.check(address as string, version === 4 ? "ipv4" : "ipv6")) {
        return this.deny(context, "network");
      }
    }
    if (this.countries) {
      const country = vercel ? request.headers["x-vercel-ip-country"] : undefined;
      if (typeof country !== "string" || !this.countries.split(",").includes(country)) {
        return this.deny(context, "country");
      }
    }
    return true;
  }

  private deny(context: ExecutionContext, criterion: "permission" | "time" | "network" | "country"): never {
    this.logger.warn(`Administrative access denied: ${context.getClass().name}.${context.getHandler().name} (${criterion})`);
    throw new ForbiddenException({
      error: "ADMIN_ACCESS_POLICY_DENIED",
      localizedMessage: {
        en: "This administrative action is unavailable from your current session or location.",
        ar: "الإجراء الإداري ده غير متاح من الجلسة أو الموقع الحالي.",
      },
    });
  }
}
