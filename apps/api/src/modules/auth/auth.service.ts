import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { JwtService } from "@nestjs/jwt";
import { AUTH_JWT_SERVICE } from "./jwt-service.token";
import {
  OnboardingStatus,
  Prisma,
  UserRole,
  WorkshopMapRegion,
  type User,
} from "@prisma/client";
import type { CookieOptions, Response } from "express";
import type { AppEnv } from "../../config/env";
import { PrismaService } from "../../prisma/prisma.service";
import {
  ACCESS_COOKIE_NAME,
  type AuthenticatedAccount,
  type AuthenticatedRequest,
  type JwtAccessPayload,
  REFRESH_COOKIE_NAME,
  ROLE_PERMISSIONS,
} from "./auth.types";
import type {
  CompletePasswordResetDto,
  ForgotPasswordDto,
  LoginDto,
  ProviderOnboardingRegisterDto,
  RegisterAccountDto,
  UpdateCurrentProfileDto,
} from "./dto/auth.dto";
import {
  extractSessionIdFromRefreshToken,
  generateOpaqueRefreshToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from "./password.util";

export interface AuthCapabilitiesPayload {
  googleAvailable: boolean;
  registrationRoles: ("driver" | "provider")[];
  disallowedRegistrationRoles: ("admin" | "owner")[];
  passwordRecovery: {
    available: boolean;
    channel: "none" | "smtp" | "sms";
    reason: {
      en: string;
      ar: string;
    };
  };
  sessionPolicy: {
    accessTokenTtlSeconds: number;
    refreshSessionTtlDays: number;
    cookieNames: {
      access: string;
      refresh: string;
    };
  };
}

export interface AuthSessionResponse {
  user: AuthenticatedAccount;
  session: {
    id: string;
    expiresAt: string;
  };
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresInSeconds: number;
}

export interface RequestClientMeta {
  userAgent?: string;
  ipAddress?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUTH_JWT_SERVICE) private readonly jwtService: JwtService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  private getRecoveryConfig() {
    const channel = this.configService.get("PASSWORD_RESET_CHANNEL", {
      infer: true,
    });
    const deliveryUrl = this.configService.get("PASSWORD_RESET_DELIVERY_URL", { infer: true });
    const deliveryToken = this.configService.get("PASSWORD_RESET_DELIVERY_TOKEN", { infer: true });
    const webOrigin = this.configService.get("PASSWORD_RESET_WEB_ORIGIN", { infer: true });
    if (channel === "none" || !deliveryUrl || !deliveryToken || !webOrigin) return null;
    const delivery = new URL(deliveryUrl);
    const origin = new URL(webOrigin);
    const isProduction = this.configService.get("NODE_ENV", { infer: true }) === "production";
    const allowed = (url: URL) => url.protocol === "https:" || (
      !isProduction && url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname)
    );
    if (!allowed(delivery) || !allowed(origin)) return null;
    return { channel, deliveryUrl, deliveryToken, webOrigin: origin.origin };
  }

  getCapabilities(): AuthCapabilitiesPayload {
    const recovery = this.getRecoveryConfig();
    const channel = recovery?.channel ?? "none";
    const available = recovery !== null;
    const reason = available
      ? {
          en: `Password recovery is enabled via ${channel.toUpperCase()}.`,
          ar: `استعادة كلمة المرور مفعلة عبر قناة ${channel.toUpperCase()}.`,
        }
      : {
          en: "Password recovery is currently unavailable because no email or SMS delivery provider is configured in this environment.",
          ar: "استعادة كلمة المرور غير متاحة حالياً لعدم تهيئة قناة إرسال بريد أو رسائل في هذه البيئة.",
        };

    return {
      googleAvailable: Boolean(this.googleConfig()),
      registrationRoles: ["driver", "provider"],
      disallowedRegistrationRoles: ["admin", "owner"],
      passwordRecovery: {
        available,
        channel,
        reason,
      },
      sessionPolicy: {
        accessTokenTtlSeconds: this.configService.get("JWT_EXPIRES_IN_SECONDS", {
          infer: true,
        }),
        refreshSessionTtlDays: this.configService.get(
          "REFRESH_SESSION_TTL_DAYS",
          { infer: true },
        ),
        cookieNames: {
          access: ACCESS_COOKIE_NAME,
          refresh: REFRESH_COOKIE_NAME,
        },
      },
    };
  }

  private googleConfig() {
    const clientId = this.configService.get("GOOGLE_OAUTH_CLIENT_ID", { infer: true });
    const clientSecret = this.configService.get("GOOGLE_OAUTH_CLIENT_SECRET", { infer: true });
    const redirectUri = this.configService.get("GOOGLE_OAUTH_REDIRECT_URI", { infer: true });
    if (!clientId || !clientSecret || !redirectUri) return null;
    const url = new URL(redirectUri);
    const origins = this.configService.get("CORS_ORIGIN", { infer: true }).split(",").map((origin) => origin.trim());
    if (!origins.includes(url.origin) || url.username || url.password || url.search || url.hash) return null;
    const production = this.configService.get("NODE_ENV", { infer: true }) === "production";
    if (production && url.protocol !== "https:") return null;
    return { clientId, clientSecret, redirectUri, origin: url.origin };
  }

  startGoogle(locale: string, intent: string, res: Response) {
    const config = this.googleConfig();
    if (!config) throw new NotFoundException("Google authentication is unavailable.");
    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(32).toString("base64url");
    const options = { ...this.buildCookieOptions(), sameSite: "lax" as const };
    res.cookie("veyro_google_state", JSON.stringify({
      state, verifier, locale: locale === "ar" ? "ar" : "en",
      intent: intent === "register" || intent === "link" ? intent : "login",
      expiresAt: Date.now() + 5 * 60_000,
    }), { ...options, maxAge: 5 * 60_000 });
    const remote = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    remote.search = new URLSearchParams({
      client_id: config.clientId, redirect_uri: config.redirectUri,
      response_type: "code", scope: "openid email profile", state,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      prompt: "select_account",
    }).toString();
    return res.redirect(remote.href);
  }

  async finishGoogle(
    state: string, code: string, request: AuthenticatedRequest, clientMeta: RequestClientMeta, res: Response,
  ) {
    const config = this.googleConfig();
    if (!config) throw new NotFoundException("Google authentication is unavailable.");
    const cookie = request.cookies?.veyro_google_state;
    res.clearCookie("veyro_google_state", { ...this.buildCookieOptions(), sameSite: "lax" });
    let flow: { state: string; verifier: string; locale: string; intent: string; expiresAt: number } | undefined;
    try { if (typeof cookie === "string") flow = JSON.parse(cookie); } catch { /* invalid flow */ }
    const locale = flow?.locale === "ar" ? "ar" : "en";
    const redirectError = (reason: string) => res.redirect(`${config.origin}/${locale}/auth?google=${reason}`);
    if (!flow || !Number.isFinite(flow.expiresAt) || flow.expiresAt <= Date.now() ||
        typeof state !== "string" || !state || flow.state !== state || typeof code !== "string" || !code) {
      return redirectError("failed");
    }
    try {
      const token = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(7000),
        body: new URLSearchParams({
          client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri,
          grant_type: "authorization_code", code, code_verifier: flow.verifier,
        }),
      });
      if (!token.ok) return redirectError("failed");
      const { access_token: accessToken } = await token.json();
      if (typeof accessToken !== "string" || !accessToken) return redirectError("failed");
      const identity = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` }, redirect: "error", signal: AbortSignal.timeout(7000),
      });
      if (!identity.ok) return redirectError("failed");
      const profile = await identity.json();
      if (profile.email_verified !== true || typeof profile.sub !== "string" ||
          typeof profile.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email) ||
          profile.email.length > 254 || !profile.sub || profile.sub.length > 255) return redirectError("failed");
      const email = profile.email.trim().toLowerCase();
      let user = await this.prisma.user.findUnique({ where: { googleSubject: profile.sub } });
      if (flow.intent === "link") {
        const cookieToken = request.cookies?.[ACCESS_COOKIE_NAME];
        const payload = typeof cookieToken === "string"
          ? await this.jwtService.verifyAsync<JwtAccessPayload>(cookieToken).catch(() => null)
          : null;
        const session = payload?.typ === "access" && payload.sid && payload.sub ? await this.prisma.userSession.findFirst({
          where: { id: payload.sid, userId: payload.sub, revokedAt: null, expiresAt: { gt: new Date() } },
          include: { user: true },
        }) : null;
        if (!session || session.user.email !== email || !session.user.active || session.user.suspendedAt ||
            !["driver", "provider"].includes(session.user.role) || (user && user.id !== session.userId)) {
          return redirectError("existing");
        }
        const linked = await this.prisma.user.updateMany({
          where: { id: session.userId, role: { in: ["driver", "provider"] }, active: true, suspendedAt: null,
            OR: [{ googleSubject: null }, { googleSubject: profile.sub }] },
          data: { googleSubject: profile.sub },
        });
        if (!linked.count) return redirectError("existing");
        user = session.user;
      }
      if (!user) {
        if (await this.prisma.user.findUnique({ where: { email }, select: { id: true } })) return redirectError("existing");
        if (flow.intent !== "register") return redirectError("register");
        const displayName = (typeof profile.name === "string" ? profile.name.trim().slice(0, 100) : "") || email.split("@")[0]!;
        const handle = await this.buildUniqueHandle(email, UserRole.driver);
        user = await this.prisma.user.create({
          data: {
            email, handle, googleSubject: profile.sub, role: UserRole.driver,
            displayNameEn: displayName, displayNameAr: displayName,
            avatarInitials: this.buildInitials(displayName), governorateEn: "Cairo", governorateAr: "القاهرة",
            summaryHintEn: "Registered VEYRO driver", summaryHintAr: "سائق مسجل في VEYRO",
            driverPreference: { create: { preferredLocale: locale } },
          },
        });
      }
      if (!user.active || user.suspendedAt || !["driver", "provider"].includes(user.role)) return redirectError("failed");
      await this.prisma.user.update({ where: { id: user.id }, data: {
        lastLoginAt: new Date(),
        auditEvents: { create: {
          actorRole: user.role, action: flow.intent === "link" ? "auth.google_link" : "auth.google_login",
          targetType: "user", targetId: user.id,
          summaryEn: "Authenticated with Google", summaryAr: "تمت المصادقة باستخدام Google",
        } },
      } });
      await this.createSessionAndAttachCookies(user, clientMeta, res);
      return res.redirect(`${config.origin}/${locale}/${user.role}`);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return redirectError("existing");
      this.logger.warn("Google authentication failed");
      return redirectError("failed");
    }
  }

  async registerPublicAccount(
    dto: RegisterAccountDto,
    clientMeta: RequestClientMeta,
    res: Response,
  ): Promise<AuthSessionResponse> {
    const requestedRole = dto.role?.trim().toLowerCase() ?? "driver";
    if (requestedRole === "admin" || requestedRole === "owner") {
      throw new ForbiddenException({
        error: "PRIVILEGED_ROLE_FORBIDDEN",
        message:
          "Admin and Owner accounts cannot be created via public registration.",
      });
    }
    if (requestedRole !== "driver" && requestedRole !== "provider") {
      throw new BadRequestException({
        error: "INVALID_ROLE",
        message: "Registration role must be driver or provider.",
      });
    }
    if (dto.acceptedTerms === false) {
      throw new BadRequestException({
        error: "TERMS_REQUIRED",
        message: "Please accept the terms and privacy policy to continue.",
      });
    }

    const assignedRole =
      requestedRole === "provider" ? UserRole.provider : UserRole.driver;
    const normalizedEmail = dto.email.trim().toLowerCase();
    const displayName = dto.fullName.trim();
    const passwordHash = await hashPassword(dto.password);

    const existingEmail = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictException({
        error: "EMAIL_ALREADY_EXISTS",
        message: "An account with this email address already exists.",
      });
    }

    const handle = await this.buildUniqueHandle(normalizedEmail, assignedRole);
    const initials = this.buildInitials(displayName);
    const governorateEn = dto.governorateEn?.trim() || "Cairo";
    const governorateAr = dto.governorateAr?.trim() || "القاهرة";

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          role: assignedRole,
          displayNameEn: displayName,
          displayNameAr: displayName,
          handle,
          email: normalizedEmail,
          phone: dto.phone?.trim() || null,
          passwordHash,
          passwordUpdatedAt: new Date(),
          lastLoginAt: new Date(),
          avatarInitials: initials,
          governorateEn,
          governorateAr,
          summaryHintEn:
            assignedRole === UserRole.provider
              ? "Service center owner (Draft onboarding)"
              : "Registered VEYRO driver",
          summaryHintAr:
            assignedRole === UserRole.provider
              ? "حساب مركز صيانة (مسودة اعتماد)"
              : "سائق مسجل في VEYRO",
          active: true,
        },
      });

      if (assignedRole === UserRole.driver) {
        await tx.driverPreference.create({
          data: {
            userId: user.id,
            preferredLocale: "en",
          },
        });
      }

      await tx.auditEvent.create({
        data: {
          actorUserId: user.id,
          actorRole: assignedRole,
          action: "auth.register",
          targetType: "user",
          targetId: user.id,
          summaryEn: `Registered ${assignedRole} account (${normalizedEmail})`,
          summaryAr: `تم تسجيل حساب ${assignedRole} جديد (${normalizedEmail})`,
        },
      });

      return user;
    });

    return this.createSessionAndAttachCookies(createdUser, clientMeta, res);
  }

  async registerProviderOnboarding(
    dto: ProviderOnboardingRegisterDto,
    clientMeta: RequestClientMeta,
    res: Response,
  ): Promise<AuthSessionResponse> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existingEmail = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictException({
        error: "EMAIL_ALREADY_EXISTS",
        message: "An account with this email address already exists.",
      });
    }

    const commercialRegRef = dto.commercialRegRef.trim().toUpperCase();
    const existingReg = await this.prisma.providerApplication.findUnique({
      where: { commercialRegRef },
      select: { id: true },
    });
    if (existingReg) {
      throw new ConflictException({
        error: "COMMERCIAL_REG_CONFLICT",
        message:
          "A provider application with this commercial registration reference already exists.",
      });
    }

    if (dto.primaryCategoryId) {
      const category = await this.prisma.serviceCategory.findUnique({
        where: { id: dto.primaryCategoryId },
        select: { id: true, active: true },
      });
      if (!category || !category.active) {
        throw new BadRequestException({
          error: "INVALID_CATEGORY",
          message: "Selected primary service category is unavailable.",
        });
      }
    }

    const passwordHash = await hashPassword(dto.password);
    const handle = await this.buildUniqueHandle(
      normalizedEmail,
      UserRole.provider,
    );
    const applicantName = dto.applicantName.trim();
    const initials = this.buildInitials(applicantName);
    const onboardingStatus =
      dto.submitImmediately === false
        ? OnboardingStatus.draft
        : OnboardingStatus.submitted;

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          role: UserRole.provider,
          displayNameEn: applicantName,
          displayNameAr: applicantName,
          handle,
          email: normalizedEmail,
          phone: dto.contactPhone?.trim() || null,
          passwordHash,
          passwordUpdatedAt: new Date(),
          lastLoginAt: new Date(),
          avatarInitials: initials,
          governorateEn: dto.governorateEn.trim(),
          governorateAr: dto.governorateAr.trim(),
          summaryHintEn: `${dto.workshopNameEn.trim()} (${onboardingStatus})`,
          summaryHintAr: `${dto.workshopNameAr.trim()} (${onboardingStatus})`,
          active: true,
        },
      });

      const profile = await tx.providerProfile.create({
        data: {
          ownerUserId: user.id,
          workshopNameEn: dto.workshopNameEn.trim(),
          workshopNameAr: dto.workshopNameAr.trim(),
          governorateEn: dto.governorateEn.trim(),
          governorateAr: dto.governorateAr.trim(),
          addressSummaryEn: dto.addressSummary.trim(),
          addressSummaryAr: (dto.addressSummaryAr ?? dto.addressSummary).trim(),
          baysCount: dto.baysCount,
          contactExt:
            dto.contactExt?.trim() ||
            `EXT-${Math.floor(3000 + Math.random() * 6000)}`,
          contactPhone: dto.contactPhone?.trim() || null,
          whatsappNumber: dto.whatsappNumber?.trim() || null,
          mapRegion: dto.mapRegion ?? WorkshopMapRegion.cairo_east,
          primaryCategoryId: dto.primaryCategoryId?.trim() || null,
          onboardingStatus,
          suspended: false,
        },
      });

      await tx.providerApplication.create({
        data: {
          providerProfileId: profile.id,
          ownerUserId: user.id,
          commercialRegRef,
          diagnosticCapabilitiesEn: dto.diagnosticCapabilities.trim(),
          diagnosticCapabilitiesAr: (
            dto.diagnosticCapabilitiesAr ?? dto.diagnosticCapabilities
          ).trim(),
          primaryCategoryId: dto.primaryCategoryId?.trim() || null,
          applicantName,
          status: onboardingStatus,
          submittedAt:
            onboardingStatus === OnboardingStatus.submitted
              ? new Date()
              : undefined,
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId: user.id,
          actorRole: UserRole.provider,
          action: "auth.provider_onboarding_registered",
          targetType: "provider_application",
          targetId: profile.id,
          summaryEn: `Provider account & workshop onboarding created (${onboardingStatus})`,
          summaryAr: `تم إنشاء حساب مزود خدمة وطلب اعتماد (${onboardingStatus})`,
        },
      });

      return user;
    });

    return this.createSessionAndAttachCookies(createdUser, clientMeta, res);
  }

  async login(
    dto: LoginDto,
    clientMeta: RequestClientMeta,
    res: Response,
  ): Promise<AuthSessionResponse> {
    const rawIdentifier = dto.identifier.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: rawIdentifier }, { handle: rawIdentifier }],
      },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException({
        error: "INVALID_CREDENTIALS",
        message: "Invalid email/handle or password.",
        localizedMessage: {
          en: "Invalid email/handle or password.",
          ar: "بيانات الدخول غير صحيحة. يرجى التحقق من البريد الإلكتروني وكلمة المرور.",
        },
      });
    }

    const passwordValid = await verifyPassword(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException({
        error: "INVALID_CREDENTIALS",
        message: "Invalid email/handle or password.",
        localizedMessage: {
          en: "Invalid email/handle or password.",
          ar: "بيانات الدخول غير صحيحة. يرجى التحقق من البريد الإلكتروني وكلمة المرور.",
        },
      });
    }

    if (!user.active || user.suspendedAt !== null) {
      throw new ForbiddenException({
        error: "ACCOUNT_SUSPENDED",
        message:
          user.suspendedReasonEn || "This account is currently suspended.",
      });
    }

    if (
      dto.portal === "admin" &&
      user.role !== UserRole.admin &&
      user.role !== UserRole.owner
    ) {
      throw new ForbiddenException({
        error: "PORTAL_ACCESS_DENIED",
        message: "Only Admin and Owner accounts can sign into the Admin Portal.",
      });
    }

    if (
      dto.portal === "consumer" &&
      (user.role === UserRole.admin || user.role === UserRole.owner)
    ) {
      throw new ForbiddenException({
        error: "PORTAL_ACCESS_DENIED",
        message:
          "Staff accounts must sign in through the dedicated Admin Portal.",
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await this.prisma.auditEvent.create({
      data: {
        actorUserId: user.id,
        actorRole: user.role,
        action: "auth.login",
        targetType: "user",
        targetId: user.id,
        summaryEn: `Authenticated ${user.role} session started`,
        summaryAr: `بدء جلسة دخول مصادقة لدور ${user.role}`,
      },
    });

    return this.createSessionAndAttachCookies(user, clientMeta, res);
  }

  async refreshSession(
    rawRefreshToken: string | undefined,
    clientMeta: RequestClientMeta,
    res: Response,
  ): Promise<AuthSessionResponse> {
    if (!rawRefreshToken) {
      this.clearAuthCookies(res);
      throw new UnauthorizedException({
        error: "REFRESH_TOKEN_MISSING",
        message: "Refresh session token is missing. Please sign in again.",
      });
    }

    const sessionId = extractSessionIdFromRefreshToken(rawRefreshToken);
    if (!sessionId) {
      this.clearAuthCookies(res);
      throw new UnauthorizedException({
        error: "INVALID_REFRESH_TOKEN",
        message: "Invalid refresh session token.",
      });
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: sessionId },
      include: { user: true },
    });

    if (!session) {
      this.clearAuthCookies(res);
      throw new UnauthorizedException({
        error: "SESSION_REVOKED",
        message: "Session has expired or been revoked. Please sign in again.",
      });
    }

    const presentedHash = hashSessionToken(rawRefreshToken);
    if (session.tokenHash !== presentedHash) {
      if (session.previousTokenHash === presentedHash && session.revokedAt === null) {
        await this.prisma.userSession.updateMany({
          where: {
            id: session.id,
            tokenHash: session.tokenHash,
            previousTokenHash: presentedHash,
            revokedAt: null,
          },
          data: {
            revokedAt: new Date(),
            revokeReason: "refresh_token_mismatch",
          },
        });
      }
      this.clearAuthCookies(res);
      throw new UnauthorizedException({
        error: "SESSION_REVOKED",
        message: "Refresh session is no longer valid. Please sign in again.",
      });
    }

    if (session.revokedAt !== null || session.expiresAt <= new Date()) {
      this.clearAuthCookies(res);
      throw new UnauthorizedException({
        error: "SESSION_EXPIRED",
        message: "Session has expired or been revoked. Please sign in again.",
      });
    }

    if (!session.user.active || session.user.suspendedAt !== null) {
      await this.prisma.userSession.update({
        where: { id: session.id },
        data: {
          revokedAt: new Date(),
          revokeReason: "account_suspended",
        },
      });
      this.clearAuthCookies(res);
      throw new ForbiddenException({
        error: "ACCOUNT_SUSPENDED",
        message:
          session.user.suspendedReasonEn ||
          "This account is currently suspended.",
      });
    }

    const nextRefreshToken = generateOpaqueRefreshToken(session.id);
    const nextExpiresAt = this.computeRefreshExpiryDate();
    const now = new Date();
    const rotation = await this.prisma.userSession.updateMany({
      where: {
        id: session.id,
        tokenHash: presentedHash,
        revokedAt: null,
        expiresAt: { gt: now },
        user: { active: true, suspendedAt: null },
      },
      data: {
        tokenHash: hashSessionToken(nextRefreshToken),
        previousTokenHash: presentedHash,
        expiresAt: nextExpiresAt,
        lastUsedAt: now,
        userAgent: clientMeta.userAgent ?? session.userAgent,
        ipAddress: clientMeta.ipAddress ?? session.ipAddress,
      },
    });
    if (rotation.count !== 1) {
      throw new UnauthorizedException({
        error: "INVALID_REFRESH_TOKEN",
        message: "Refresh session could not be renewed.",
      });
    }

    const accessToken = await this.signAccessToken(
      session.user.id,
      session.id,
      session.user.role,
    );
    const account = await this.buildAuthenticatedAccount(
      session.user,
      session.id,
      nextExpiresAt,
    );

    this.attachAuthCookies(res, accessToken, nextRefreshToken, nextExpiresAt);

    return {
      user: account,
      session: {
        id: session.id,
        expiresAt: nextExpiresAt.toISOString(),
      },
      accessToken,
      refreshToken: nextRefreshToken,
      tokenType: "Bearer",
      expiresInSeconds: this.configService.get("JWT_EXPIRES_IN_SECONDS", {
        infer: true,
      }),
    };
  }

  async logout(request: AuthenticatedRequest, res: Response): Promise<{ ok: true }> {
    const refresh = request.cookies?.[REFRESH_COOKIE_NAME]?.trim();
    const sessionId = refresh ? extractSessionIdFromRefreshToken(refresh) : null;
    const data = { revokedAt: new Date(), revokeReason: "user_logout" };
    if (sessionId && refresh) {
      await this.prisma.userSession.updateMany({
        where: { id: sessionId, tokenHash: hashSessionToken(refresh), revokedAt: null },
        data,
      });
    }

    const bearerHeader = request.headers.authorization;
    const accessToken = typeof bearerHeader === "string" && bearerHeader.startsWith("Bearer ")
      ? bearerHeader.slice(7).trim()
      : request.cookies?.[ACCESS_COOKIE_NAME]?.trim();
    if (accessToken) {
      const payload = await this.jwtService.verifyAsync<JwtAccessPayload>(accessToken, {
        secret: this.configService.get("JWT_SECRET", { infer: true }),
        ignoreExpiration: true,
      }).catch(() => null);
      if (payload?.sid && payload.sub) {
        await this.prisma.userSession.updateMany({
          where: { id: payload.sid, userId: payload.sub, revokedAt: null },
          data,
        });
      }
    }

    this.clearAuthCookies(res);
    return { ok: true };
  }

  async getCurrentAccountPayload(actor: AuthenticatedAccount) {
    const [driverPreference, providerProfile] = await Promise.all([
      this.prisma.driverPreference.findUnique({
        where: { userId: actor.id },
      }),
      this.prisma.providerProfile.findFirst({
        where: { ownerUserId: actor.id },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          workshopNameEn: true,
          workshopNameAr: true,
          onboardingStatus: true,
          suspended: true,
        },
      }),
    ]);

    return {
      user: actor,
      permissions: actor.permissions,
      session: {
        id: actor.sessionId,
        expiresAt: actor.sessionExpiresAt,
      },
      driverPreference,
      providerProfile,
    };
  }

  async updateCurrentProfile(
    actor: AuthenticatedAccount,
    dto: UpdateCurrentProfileDto,
  ) {
    const userUpdates: Prisma.UserUpdateInput = {};
    if (dto.displayNameEn !== undefined) {
      userUpdates.displayNameEn = dto.displayNameEn.trim();
    }
    if (dto.displayNameAr !== undefined) {
      userUpdates.displayNameAr = dto.displayNameAr.trim();
    }
    if (dto.governorateEn !== undefined) {
      userUpdates.governorateEn = dto.governorateEn.trim();
    }
    if (dto.governorateAr !== undefined) {
      userUpdates.governorateAr = dto.governorateAr.trim();
    }
    if (dto.phone !== undefined) {
      userUpdates.phone = dto.phone.trim() || null;
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: actor.id },
      data: userUpdates,
    });

    if (
      dto.preferredLocale !== undefined ||
      dto.distanceUnit !== undefined ||
      dto.preferredObdProtocol !== undefined
    ) {
      await this.prisma.driverPreference.upsert({
        where: { userId: actor.id },
        update: {
          ...(dto.preferredLocale ? { preferredLocale: dto.preferredLocale } : {}),
          ...(dto.distanceUnit ? { distanceUnit: dto.distanceUnit } : {}),
          ...(dto.preferredObdProtocol
            ? { preferredObdProtocol: dto.preferredObdProtocol }
            : {}),
        },
        create: {
          userId: actor.id,
          preferredLocale: dto.preferredLocale ?? "en",
          distanceUnit: dto.distanceUnit ?? "km",
          preferredObdProtocol: dto.preferredObdProtocol ?? "auto_ble",
        },
      });
    }

    const refreshedAccount = await this.buildAuthenticatedAccount(
      updatedUser,
      actor.sessionId,
      new Date(actor.sessionExpiresAt),
    );
    return this.getCurrentAccountPayload(refreshedAccount);
  }

  requestPasswordReset(dto: ForgotPasswordDto) {
    const config = this.getRecoveryConfig();
    if (!config) {
      throw new HttpException({
        error: "PASSWORD_RESET_UNAVAILABLE",
        message: "Password recovery delivery is unavailable.",
      }, HttpStatus.NOT_IMPLEMENTED);
    }

    // Return the same response before looking up the account or contacting the delivery provider.
    void this.deliverPasswordReset(dto, config).catch(() => {
      this.logger.warn("Password recovery delivery failed.");
    });
    return { accepted: true };
  }

  private async deliverPasswordReset(dto: ForgotPasswordDto, config: NonNullable<ReturnType<AuthService["getRecoveryConfig"]>>) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.trim().toLowerCase() } });
    const recipient = config.channel === "sms" ? user?.phone : user?.email;
    if (!user?.active || !recipient) return;

    const token = randomBytes(32).toString("hex");
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 30 * 60_000);
    await this.prisma.passwordReset.upsert({
      where: { userId: user.id },
      update: { tokenHash, expiresAt },
      create: { userId: user.id, tokenHash, expiresAt },
    });
    const locale = dto.locale ?? "en";
    const resetUrl = new URL("/" + locale + "/auth?mode=reset", config.webOrigin);
    resetUrl.hash = token;
    const response = await fetch(config.deliveryUrl, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.deliveryToken },
      body: JSON.stringify({ channel: config.channel, recipient, locale, resetUrl: resetUrl.toString() }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("Password recovery delivery returned an error");
  }

  async completePasswordReset(dto: CompletePasswordResetDto, res: Response) {
    const tokenHash = hashSessionToken(dto.token);
    const invalid = () => new BadRequestException({
      error: "INVALID_PASSWORD_RESET",
      localizedMessage: {
        en: "This reset link has expired or already been used. Request a new link.",
        ar: "انتهت صلاحية رابط التعيين أو سبق استخدامه. اطلب رابطًا جديدًا.",
      },
    });
    const token = await this.prisma.passwordReset.findUnique({ where: { tokenHash } });
    if (!token || token.expiresAt <= new Date()) throw invalid();
    const passwordHash = await hashPassword(dto.password);
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordReset.deleteMany({
        where: { tokenHash, expiresAt: { gt: new Date() } },
      });
      if (!consumed.count) throw invalid();
      const updated = await tx.user.updateMany({
        where: { id: token.userId, active: true },
        data: { passwordHash },
      });
      if (!updated.count) throw invalid();
      await tx.userSession.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: "password_reset" },
      });
    });
    this.clearAuthCookies(res);
    return { ok: true };
  }

  private async createSessionAndAttachCookies(
    user: User,
    clientMeta: RequestClientMeta,
    res: Response,
  ): Promise<AuthSessionResponse> {
    const sessionId = `ses_${randomUUID().replace(/-/g, "")}`;
    const refreshToken = generateOpaqueRefreshToken(sessionId);
    const expiresAt = this.computeRefreshExpiryDate();

    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        tokenHash: hashSessionToken(refreshToken),
        expiresAt,
        lastUsedAt: new Date(),
        userAgent: clientMeta.userAgent ?? null,
        ipAddress: clientMeta.ipAddress ?? null,
      },
    });

    const accessToken = await this.signAccessToken(
      user.id,
      sessionId,
      user.role,
    );
    const account = await this.buildAuthenticatedAccount(
      user,
      sessionId,
      expiresAt,
    );

    this.attachAuthCookies(res, accessToken, refreshToken, expiresAt);

    return {
      user: account,
      session: {
        id: sessionId,
        expiresAt: expiresAt.toISOString(),
      },
      accessToken,
      refreshToken,
      tokenType: "Bearer",
      expiresInSeconds: this.configService.get("JWT_EXPIRES_IN_SECONDS", {
        infer: true,
      }),
    };
  }

  private async signAccessToken(
    userId: string,
    sessionId: string,
    role: UserRole,
  ): Promise<string> {
    const payload: JwtAccessPayload = {
      sub: userId,
      sid: sessionId,
      role,
      typ: "access",
    };
    return this.jwtService.signAsync(payload, {
      secret: this.configService.get("JWT_SECRET", { infer: true }),
      expiresIn: this.configService.get("JWT_EXPIRES_IN_SECONDS", {
        infer: true,
      }),
    });
  }

  private async buildAuthenticatedAccount(
    user: User,
    sessionId: string,
    sessionExpiresAt: Date,
  ): Promise<AuthenticatedAccount> {
    const primaryProfile =
      user.role === UserRole.provider
        ? await this.prisma.providerProfile.findFirst({
            where: { ownerUserId: user.id },
            orderBy: { createdAt: "asc" },
            select: { id: true, onboardingStatus: true },
          })
        : null;

    return {
      id: user.id,
      role: user.role,
      handle: user.handle,
      email: user.email,
      phone: user.phone,
      displayName: {
        en: user.displayNameEn,
        ar: user.displayNameAr,
      },
      avatarInitials: user.avatarInitials,
      governorate: {
        en: user.governorateEn,
        ar: user.governorateAr,
      },
      summaryHint: {
        en: user.summaryHintEn ?? "",
        ar: user.summaryHintAr ?? "",
      },
      providerProfileId: primaryProfile?.id,
      onboardingStatus: primaryProfile?.onboardingStatus,
      active: user.active,
      sessionId,
      sessionExpiresAt: sessionExpiresAt.toISOString(),
      permissions: ROLE_PERMISSIONS[user.role],
    };
  }

  private attachAuthCookies(
    res: Response,
    accessToken: string,
    refreshToken: string,
    refreshExpiresAt: Date,
  ): void {
    const accessTtlMs =
      this.configService.get("JWT_EXPIRES_IN_SECONDS", { infer: true }) * 1000;
    const baseOptions = this.buildCookieOptions();

    res.cookie(ACCESS_COOKIE_NAME, accessToken, {
      ...baseOptions,
      maxAge: accessTtlMs,
    });
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      ...baseOptions,
      expires: refreshExpiresAt,
    });
  }

  private clearAuthCookies(res: Response): void {
    const baseOptions = this.buildCookieOptions();
    res.clearCookie(ACCESS_COOKIE_NAME, baseOptions);
    res.clearCookie(REFRESH_COOKIE_NAME, baseOptions);
  }

  private buildCookieOptions(): CookieOptions {
    const cookieSecureMode = this.configService.get("AUTH_COOKIE_SECURE", {
      infer: true,
    });
    const nodeEnv = this.configService.get("NODE_ENV", { infer: true });
    const secure =
      cookieSecureMode === "true"
        ? true
        : cookieSecureMode === "false"
          ? false
          : nodeEnv === "production";
    const sameSite = this.configService.get("AUTH_COOKIE_SAME_SITE", {
      infer: true,
    });

    return {
      httpOnly: true,
      secure: sameSite === "none" ? true : secure,
      sameSite,
      path: "/",
    };
  }

  private computeRefreshExpiryDate(): Date {
    const ttlDays = this.configService.get("REFRESH_SESSION_TTL_DAYS", {
      infer: true,
    });
    return new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  }

  private buildInitials(name: string): string {
    return (
      name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("") || "VY"
    );
  }

  private async buildUniqueHandle(
    email: string,
    role: UserRole,
  ): Promise<string> {
    const localPart = (email.split("@")[0] ?? "user")
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "");
    const suffix = role === UserRole.provider ? ".provider" : "";
    const base = `@${localPart || "user"}${suffix}`;

    const existingBase = await this.prisma.user.findUnique({
      where: { handle: base },
      select: { id: true },
    });
    if (!existingBase) {
      return base;
    }

    for (let attempt = 1; attempt <= 20; attempt++) {
      const candidate = `@${localPart || "user"}${attempt}${suffix}`;
      const taken = await this.prisma.user.findUnique({
        where: { handle: candidate },
        select: { id: true },
      });
      if (!taken) {
        return candidate;
      }
    }

    return `@user_${randomUUID().slice(0, 6)}${suffix}`;
  }
}
