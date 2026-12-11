import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from "@nestjs/common";
import type {
  AuthenticatedAccount,
  AuthenticatedRequest,
} from "../auth.types";

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedAccount => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      throw new UnauthorizedException({
        error: "UNAUTHORIZED",
        message: "Authenticated account context is missing.",
      });
    }
    return request.user;
  },
);
