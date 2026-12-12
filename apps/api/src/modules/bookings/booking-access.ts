import type { Prisma } from "@prisma/client";
import type { AuthenticatedAccount } from "../auth/auth.types";

type BookingAction = "view" | "driver_update" | "advance" | "message";

export function bookingScope(actor: AuthenticatedAccount, action: BookingAction): Prisma.ConsumerBookingWhereInput {
  if (actor.active) {
    if ((actor.role === "admin" || actor.role === "owner") &&
        ((action === "view" && actor.permissions.includes("admin:read_ops")) ||
         (action === "advance" && actor.permissions.includes("admin:manage_bookings")))) return {};

    if (actor.role === "driver" && action !== "advance") return { driverUserId: actor.id };

    if (actor.role === "provider" && action !== "driver_update") {
      return {
        providerProfile: {
          ownerUserId: actor.id,
          suspended: false,
          onboardingStatus: "approved",
          owner: { active: true, suspendedAt: null, role: "provider" },
        },
      };
    }
  }
  return { id: { in: [] } };
}
