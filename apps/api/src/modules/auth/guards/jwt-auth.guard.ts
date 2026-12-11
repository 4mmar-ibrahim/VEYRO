import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import type { JwtService } from "@nestjs/jwt";
import type { AppEnv } from "../../../config/env";
import { PrismaService } from "../../../prisma/prisma.service";
import {
  ACCESS_COOKIE_NAME,
  type AuthenticatedAccount,
  type AuthenticatedRequest,
  type JwtAccessPayload,
  ROLE_PERMISSIONS,
} from "../auth.types";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { AUTH_JWT_SERVICE } from "../jwt-service.token";

const UNSAFE_HTTP_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTH_JWT_SERVICE) private readonly jwtService: JwtService,
    private readonly configService: ConfigService<AppEnv, true>,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const bearerHeader = request.headers.authorization;
    const bearerToken =
      typeof bearerHeader === "string" && bearerHeader.startsWith("Bearer ")
        ? bearerHeader.slice(7).trim()
        : null;
    const cookieToken = request.cookies?.[ACCESS_COOKIE_NAME]?.trim() || null;

    const usingCookieAuth = !bearerToken && Boolean(cookieToken);
    const token = bearerToken || cookieToken;

    if (!token) {
      throw new UnauthorizedException({
        error: "UNAUTHORIZED",
        message: "Authentication required.",
      });
    }

    if (usingCookieAuth && UNSAFE_HTTP_METHODS.has(request.method.toUpperCase())) {
      this.assertAllowedCookieOrigin(request);
    }

    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: this.configService.get("JWT_SECRET", { infer: true }),
      });
    } catch (err) {
      const errName = err instanceof Error ? err.name : "";
      if (errName === "TokenExpiredError") {
        throw new UnauthorizedException({
          error: "SESSION_EXPIRED",
          message: "Access session expired. Refresh or sign in again.",
        });
      }
      throw new UnauthorizedException({
        error: "UNAUTHORIZED",
        message: "Invalid or malformed access token.",
      });
    }

    if (payload.typ !== "access" || !payload.sub || !payload.sid) {
      throw new UnauthorizedException({
        error: "UNAUTHORIZED",
        message: "Invalid session token claims.",
      });
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          include: {
            providerProfiles: {
              orderBy: { createdAt: "asc" },
              take: 1,
            },
          },
        },
      },
    });

    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date()
    ) {
      throw new UnauthorizedException({
        error: "SESSION_REVOKED",
        message: "Session has expired or been revoked. Please sign in again.",
      });
    }

    if (!session.user.active || session.user.suspendedAt !== null) {
      throw new ForbiddenException({
        error: "ACCOUNT_SUSPENDED",
        message:
          session.user.suspendedReasonEn ||
          "This account is currently suspended.",
      });
    }

    const primaryProfile = session.user.providerProfiles[0];
    const authenticated: AuthenticatedAccount = {
      id: session.user.id,
      role: session.user.role,
      handle: session.user.handle,
      email: session.user.email,
      phone: session.user.phone,
      displayName: {
        en: session.user.displayNameEn,
        ar: session.user.displayNameAr,
      },
      avatarInitials: session.user.avatarInitials,
      governorate: {
        en: session.user.governorateEn,
        ar: session.user.governorateAr,
      },
      summaryHint: {
        en: session.user.summaryHintEn ?? "",
        ar: session.user.summaryHintAr ?? "",
      },
      providerProfileId: primaryProfile?.id,
      onboardingStatus: primaryProfile?.onboardingStatus,
      active: session.user.active,
      sessionId: session.id,
      sessionExpiresAt: session.expiresAt.toISOString(),
      permissions: ROLE_PERMISSIONS[session.user.role],
    };

    request.user = authenticated;
    return true;
  }

  private assertAllowedCookieOrigin(request: AuthenticatedRequest): void {
    const allowedOrigins = this.configService
      .get("CORS_ORIGIN", { infer: true })
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);

    const originHeader = request.headers.origin;
    const refererHeader = request.headers.referer;
    const candidate =
      typeof originHeader === "string" && originHeader
        ? originHeader
        : typeof refererHeader === "string" && refererHeader
          ? this.extractOrigin(refererHeader)
          : null;

    if (candidate && !allowedOrigins.includes(candidate)) {
      throw new ForbiddenException({
        error: "CSRF_ORIGIN_MISMATCH",
        message: "Cross-origin state-changing request rejected.",
      });
    }
  }

  private extractOrigin(urlValue: string): string | null {
    try {
      return new URL(urlValue).origin;
    } catch {
      return null;
    }
  }
}
