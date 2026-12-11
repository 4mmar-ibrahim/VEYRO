import { applyDecorators, UseGuards } from "@nestjs/common";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import type { AuthenticatedRequest } from "../auth.types";

export function LimitAccountWrites(limit: number) {
  return applyDecorators(
    UseGuards(ThrottlerGuard),
    Throttle({
      auth: {
        limit,
        ttl: 60_000,
        getTracker: (_request, context) => {
          const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
          return request.user?.id ?? request.ip ?? "anonymous";
        },
      },
    }),
  );
}
