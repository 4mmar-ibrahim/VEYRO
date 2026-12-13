process.env.NODE_ENV = process.env.NODE_ENV || "test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "veyro-stage2-integration-secret-key-2026";
process.env.VIN_ENCRYPTION_KEY =
  process.env.VIN_ENCRYPTION_KEY ||
  "veyro-stage2-test-vin-encryption-key-32ch";
process.env.JWT_EXPIRES_IN_SECONDS = "900";
process.env.REFRESH_SESSION_TTL_DAYS = "7";
process.env.AUTH_RATE_LIMIT_TTL_MS = "60000";
process.env.AUTH_RATE_LIMIT_MAX = "16";
process.env.PASSWORD_RESET_CHANNEL = "none";
process.env.CORS_ORIGIN = "http://localhost:3000,http://localhost:3005";
process.env.GOOGLE_OAUTH_CLIENT_ID = "veyro-google-fixture";
process.env.GOOGLE_OAUTH_CLIENT_SECRET = "fixture-server-secret";
process.env.GOOGLE_OAUTH_REDIRECT_URI = "http://localhost:3000/api/v1/auth/google/callback";

import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { ValidationPipe, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { JwtService } from "@nestjs/jwt";
import { AUTH_JWT_SERVICE } from "../src/modules/auth/jwt-service.token";
import cookieParser from "cookie-parser";
import { AppModule } from "../src/app.module";
import { GlobalHttpExceptionFilter } from "../src/common/filters/http-exception.filter";
import { PrismaService } from "../src/prisma/prisma.service";
import { runOwnerBootstrap } from "../src/scripts/bootstrap-owner";

function parseSetCookies(headers: Headers): Record<string, string> {
  const jar: Record<string, string> = {};
  const setCookies =
    typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  for (const raw of setCookies) {
    const firstPart = raw.split(";")[0];
    if (!firstPart) continue;
    const eqIdx = firstPart.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = firstPart.slice(0, eqIdx).trim();
    const val = firstPart.slice(eqIdx + 1).trim();
    if (val) {
      jar[name] = decodeURIComponent(val);
    } else {
      delete jar[name];
    }
  }
  return jar;
}

describe("VEYRO Stage 2 Auth & Guard Integration Tests", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let baseUrl: string;
  const createdUserIds: string[] = [];

  before(async () => {
    app = await NestFactory.create(AppModule, { logger: false });
    app.use(cookieParser());
    app.setGlobalPrefix("api/v1");
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalFilters(new GlobalHttpExceptionFilter());

    await app.init();
    await app.listen(0, "127.0.0.1");

    const address = app.getHttpServer().address();
    assert.ok(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    prisma = app.get(PrismaService);
    jwtService = app.get(AUTH_JWT_SERVICE);
  });

  after(async () => {
    try {
      if (prisma && createdUserIds.length > 0) {
        await prisma.auditEvent.deleteMany({
          where: { actorUserId: { in: createdUserIds } },
        });
        await prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
    } finally {
      if (app) {
        const server = app.getHttpServer() as {
          closeAllConnections?: () => void;
        };
        server.closeAllConnections?.();
        await app.close();
      }
    }
  });

  it("registers and links Google identities using verified OAuth exchanges", async (context) => {
    const email = `google.${randomUUID()}@example.com`;
    const subject = randomUUID();
    const originalFetch = globalThis.fetch;
    let verification = true;
    let exchanges = 0;
    context.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        exchanges++;
        assert.equal((init?.body as URLSearchParams).get("grant_type"), "authorization_code");
        assert.ok((init?.body as URLSearchParams).get("code_verifier"));
        return Response.json({ access_token: "fixture-token" });
      }
      if (url === "https://openidconnect.googleapis.com/v1/userinfo") {
        assert.equal(new Headers(init?.headers).get("authorization"), "Bearer fixture-token");
        return Response.json({ email, email_verified: verification, sub: subject, name: "Test Driver" });
      }
      return originalFetch(input, init);
    });
    async function google(intent: string, invalidState = false, access?: string) {
      const start = await fetch(`${baseUrl}/auth/google/start?locale=ar&intent=${intent}&accepted=1`, { redirect: "manual" });
      const target = new URL(start.headers.get("location")!);
      assert.equal(target.origin, "https://accounts.google.com");
      assert.equal(target.searchParams.get("code_challenge_method"), "S256");
      const cookie = start.headers.getSetCookie()[0];
      assert.match(cookie ?? "", /HttpOnly/i);
      const cookieHeader = [cookie?.split(";")[0], access ? `veyro_access_token=${access}` : null].filter(Boolean).join("; ");
      return fetch(`${baseUrl}/auth/google/callback?` + new URLSearchParams({
        state: invalidState ? "invalid" : target.searchParams.get("state")!, code: "fixture-code",
      }), { headers: { Cookie: cookieHeader }, redirect: "manual" });
    }
    assert.match((await google("register", true)).headers.get("location")!, /google=failed/);
    assert.equal(exchanges, 0);
    verification = false;
    assert.match((await google("register")).headers.get("location")!, /google=failed/);
    verification = true;
    const registration = await google("register");
    assert.equal(registration.headers.get("location"), "http://localhost:3000/ar/driver");
    const user = await prisma.user.findUniqueOrThrow({ where: { googleSubject: subject } });
    createdUserIds.push(user.id);
    assert.equal(user.role, "driver");
    assert.ok(parseSetCookies(registration.headers).veyro_access_token);
    const googleCookies = parseSetCookies(registration.headers);
    const restored = await fetch(`${baseUrl}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `veyro_refresh_token=${encodeURIComponent(googleCookies.veyro_refresh_token!)}`,
      },
      body: "{}",
    });
    assert.equal(restored.status, 200);
    assert.equal((await restored.json() as { user: { id: string } }).user.id, user.id);
    assert.equal((await google("login")).headers.get("location"), "http://localhost:3000/ar/driver");
    assert.equal(await prisma.user.count({ where: { email } }), 1);
    await prisma.user.update({ where: { id: user.id }, data: { googleSubject: null } });
    assert.match((await google("register")).headers.get("location")!, /google=existing/);
    const access = parseSetCookies(registration.headers).veyro_access_token!;
    assert.equal((await google("link", false, access)).headers.get("location"), "http://localhost:3000/ar/driver");
    assert.equal(await prisma.user.count({ where: { email, googleSubject: subject } }), 1);
  });

  it("reports live health and accurate password-recovery availability", async () => {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as {
      status: string;
      database: { status: string };
    };
    assert.equal(healthBody.status, "ok");
    assert.equal(healthBody.database.status, "up");

    const capRes = await fetch(`${baseUrl}/auth/capabilities`);
    assert.equal(capRes.status, 200);
    const cap = (await capRes.json()) as {
      registrationRoles: string[];
      disallowedRegistrationRoles: string[];
      passwordRecovery: { available: boolean; channel: string };
    };
    assert.deepEqual(cap.registrationRoles, ["driver", "provider"]);
    assert.deepEqual(cap.disallowedRegistrationRoles, ["admin", "owner"]);
    assert.equal(cap.passwordRecovery.available, false);
    assert.equal(cap.passwordRecovery.channel, "none");

    const resetRes = await fetch(`${baseUrl}/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "karim@veyro.demo" }),
    });
    assert.equal(resetRes.status, 501);
  });

  it("rejects attempts to self-register as Admin or Owner", async () => {
    for (const forbiddenRole of ["admin", "owner", "ADMIN", "Owner"]) {
      const email = `blocked.${forbiddenRole.toLowerCase()}@veyro.demo`;
      const res = await fetch(`${baseUrl}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Unauthorized Escalation",
          email,
          password: "StrongPassword123!",
          role: forbiddenRole,
          acceptedTerms: true,
        }),
      });
      assert.equal(res.status, 403);
      const body = (await res.json()) as { error: string };
      assert.equal(body.error, "PRIVILEGED_ROLE_FORBIDDEN");
      const found = await prisma.user.findUnique({ where: { email } });
      assert.equal(found, null);
    }
  });

  it("registers Driver, restores session via HttpOnly cookies & Bearer, updates profile, and enforces Driver guard", async () => {
    const email = `driver.${Date.now()}@veyro.demo`;
    for (const phone of ["01333445566", "0103344556", "010334455667", "+201033445566"]) {
      const rejected = await fetch(`${baseUrl}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "Nourhan Test Driver", email, phone, password: "DriverPass!2026", acceptedTerms: true }),
      });
      assert.equal(rejected.status, 400);
    }
    assert.equal(await prisma.user.findUnique({ where: { email } }), null);
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Nourhan Test Driver",
        email,
        phone: "01033445566",
        password: "DriverPass!2026",
        role: "driver",
        acceptedTerms: true,
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = (await regRes.json()) as {
      user: { id: string; role: string; email: string };
      accessToken: string;
      refreshToken: string;
    };
    createdUserIds.push(regBody.user.id);
    assert.equal(regBody.user.role, "driver");
    assert.equal(regBody.user.email, email);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: regBody.user.id } })).phone, "01033445566");
    const subsequentLogin = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: email, password: "DriverPass!2026", portal: "consumer" }),
    });
    assert.equal(subsequentLogin.status, 200);
    assert.equal((await subsequentLogin.json() as { user: { id: string } }).user.id, regBody.user.id);

    const cookies = parseSetCookies(regRes.headers);
    assert.ok(cookies.veyro_access_token);
    assert.ok(cookies.veyro_refresh_token);

    const meCookieRes = await fetch(`${baseUrl}/auth/me`, {
      headers: {
        Cookie: `veyro_access_token=${encodeURIComponent(cookies.veyro_access_token)}`,
      },
    });
    assert.equal(meCookieRes.status, 200);
    const meData = (await meCookieRes.json()) as {
      user: { id: string; role: string };
    };
    assert.equal(meData.user.id, regBody.user.id);

    const driverAccess = await fetch(`${baseUrl}/driver/me/access`, {
      headers: { Authorization: `Bearer ${regBody.accessToken}` },
    });
    assert.equal(driverAccess.status, 200);

    // Wrong-role access checks
    for (const url of [
      `${baseUrl}/provider/me/access`,
      `${baseUrl}/admin/me/access`,
      `${baseUrl}/admin/owner/access`,
    ]) {
      const denied = await fetch(url, {
        headers: { Authorization: `Bearer ${regBody.accessToken}` },
      });
      assert.equal(denied.status, 403);
    }

    // Mass-assignment protection on PATCH /auth/me
    const massAssignRes = await fetch(`${baseUrl}/auth/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${regBody.accessToken}`,
      },
      body: JSON.stringify({ role: "owner", displayNameEn: "Updated Name" }),
    });
    assert.equal(massAssignRes.status, 400);

    const updateRes = await fetch(`${baseUrl}/auth/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${regBody.accessToken}`,
      },
      body: JSON.stringify({ displayNameEn: "Nourhan Updated" }),
    });
    assert.equal(updateRes.status, 200);
    const updated = (await updateRes.json()) as {
      user: { displayName: { en: string }; role: string };
    };
    assert.equal(updated.user.displayName.en, "Nourhan Updated");
    assert.equal(updated.user.role, "driver");
  });

  it("allows Provider registration/onboarding and unapproved Provider login separately from workshop approval", async () => {
    const email = `provider.${Date.now()}@veyro.demo`;
    const onboardRes = await fetch(`${baseUrl}/auth/provider-onboarding`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        applicantName: "Eng. Tamer Onboarding",
        email,
        password: "ProviderPass!2026",
        contactPhone: "01044556677",
        workshopNameEn: "Apex Auto Lab",
        workshopNameAr: "معمل أبيكس للسيارات",
        governorateEn: "Cairo",
        governorateAr: "القاهرة",
        addressSummary: "12 El-Thawra St, Heliopolis",
        baysCount: 3,
        commercialRegRef: `CR-TEST-${Date.now()}`,
        diagnosticCapabilities: "OBD-II CAN live diagnostics",
        submitImmediately: true,
      }),
    });
    assert.equal(onboardRes.status, 201);
    const onboardBody = (await onboardRes.json()) as {
      user: { id: string; role: string; onboardingStatus: string };
      accessToken: string;
    };
    createdUserIds.push(onboardBody.user.id);
    assert.equal(onboardBody.user.role, "provider");
    assert.equal(onboardBody.user.onboardingStatus, "submitted");

    // Sign in again while still unapproved (`submitted`)
    const reloginRes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: email,
        password: "ProviderPass!2026",
        portal: "consumer",
      }),
    });
    assert.equal(reloginRes.status, 200);
    const reloginBody = (await reloginRes.json()) as { accessToken: string };

    const providerAccess = await fetch(`${baseUrl}/provider/me/access`, {
      headers: { Authorization: `Bearer ${reloginBody.accessToken}` },
    });
    assert.equal(providerAccess.status, 200);
    const accessJson = (await providerAccess.json()) as {
      providerProfile: { onboardingStatus: string };
    };
    assert.equal(accessJson.providerProfile.onboardingStatus, "submitted");

    // Provider denied on Driver and Admin routes
    const driverDenied = await fetch(`${baseUrl}/driver/me/access`, {
      headers: { Authorization: `Bearer ${reloginBody.accessToken}` },
    });
    assert.equal(driverDenied.status, 403);
  });

  it("enforces Admin vs Owner role guards and explicit Owner bootstrap", async () => {
    const devPass = process.env.DEV_SEED_PASSWORD?.trim() || "VeyroDev!2026";
    // Admin login
    const adminLogin = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "nadia@veyro.admin",
        password: devPass,
        portal: "admin",
      }),
    });
    assert.equal(adminLogin.status, 200);
    const adminBody = (await adminLogin.json()) as { accessToken: string };

    assert.equal(
      (
        await fetch(`${baseUrl}/admin/me/access`, {
          headers: { Authorization: `Bearer ${adminBody.accessToken}` },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/admin/owner/access`, {
          headers: { Authorization: `Bearer ${adminBody.accessToken}` },
        })
      ).status,
      403,
    );

    // Owner bootstrap validation & execution
    await assert.rejects(() =>
      runOwnerBootstrap({
        email: "bad-owner@veyro.admin",
        password: "123",
      }),
    );

    // Re-bootstrap tarek@veyro.admin idempotently via explicit script
    const bootstrapped = await runOwnerBootstrap({
      email: "tarek@veyro.admin",
      password: devPass,
      nameEn: "Tarek El-Masry",
      nameAr: "طارق المصري",
    });
    assert.equal(bootstrapped.role, "owner");

    const ownerLogin = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "tarek@veyro.admin",
        password: devPass,
        portal: "admin",
      }),
    });
    assert.equal(ownerLogin.status, 200);
    const ownerBody = (await ownerLogin.json()) as { accessToken: string };
    assert.equal(
      (
        await fetch(`${baseUrl}/admin/owner/access`, {
          headers: { Authorization: `Bearer ${ownerBody.accessToken}` },
        })
      ).status,
      200,
    );
  });

  it("blocks invalid credentials, suspended accounts (at login and mid-session), expired/revoked sessions, and logout", async () => {
    const devPass = process.env.DEV_SEED_PASSWORD?.trim() || "VeyroDev!2026";

    // Invalid credentials
    const badLogin = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "karim@veyro.demo",
        password: "WrongPassword999!",
      }),
    });
    assert.equal(badLogin.status, 401);

    // Suspended seeded user login
    const suspendedLogin = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "suspended@veyro.demo",
        password: devPass,
      }),
    });
    assert.equal(suspendedLogin.status, 403);
    assert.equal(
      ((await suspendedLogin.json()) as { error: string }).error,
      "ACCOUNT_SUSPENDED",
    );

    // Register a disposable user to test refresh rotation, mid-session revocation, expiration & suspension
    const tempEmail = `lifecycle.${Date.now()}@veyro.demo`;
    const reg = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Lifecycle Test User",
        email: tempEmail,
        password: "LifecyclePass!2026",
        role: "driver",
        acceptedTerms: true,
      }),
    });
    assert.equal(reg.status, 201);
    const initial = (await reg.json()) as {
      user: { id: string };
      session: { id: string };
      accessToken: string;
      refreshToken: string;
    };
    createdUserIds.push(initial.user.id);

    // Refresh rotates refresh token
    const refreshRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: initial.refreshToken }),
    });
    assert.equal(refreshRes.status, 200);
    const refreshed = (await refreshRes.json()) as {
      accessToken: string;
      refreshToken: string;
    };
    assert.notEqual(refreshed.refreshToken, initial.refreshToken);

    // Replaying old refresh token fails and revokes session
    const replayRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: initial.refreshToken }),
    });
    assert.equal(replayRes.status, 401);

    // Access token referencing now-revoked session must fail immediately
    const postRevokeMe = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${refreshed.accessToken}` },
    });
    assert.equal(postRevokeMe.status, 401);

    // Login again to test logout, expired session, expired JWT, and mid-session suspension
    const login2 = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: tempEmail,
        password: "LifecyclePass!2026",
      }),
    });
    assert.equal(login2.status, 200);
    const sess2 = (await login2.json()) as {
      session: { id: string };
      accessToken: string;
    };

    // Expired JWT rejection
    const expiredJwt = await jwtService.signAsync(
      {
        sub: initial.user.id,
        sid: sess2.session.id,
        role: "driver",
        typ: "access",
      },
      { expiresIn: -5 },
    );
    const expiredJwtRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${expiredJwt}` },
    });
    assert.equal(expiredJwtRes.status, 401);

    // Logout revokes session
    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sess2.accessToken}` },
    });
    assert.equal(logoutRes.status, 200);
    assert.equal(
      (
        await fetch(`${baseUrl}/auth/me`, {
          headers: { Authorization: `Bearer ${sess2.accessToken}` },
        })
      ).status,
      401,
    );

    // Login 3 -> suspend mid-session -> active token immediately blocked with 403
    const login3 = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: tempEmail,
        password: "LifecyclePass!2026",
      }),
    });
    const sess3 = (await login3.json()) as {
      session: { id: string };
      accessToken: string;
    };

    await prisma.user.update({
      where: { id: initial.user.id },
      data: {
        active: false,
        suspendedAt: new Date(),
        suspendedReasonEn: "Suspended mid-session for automated check",
      },
    });
    const midSuspendRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${sess3.accessToken}` },
    });
    assert.equal(midSuspendRes.status, 403);
    assert.equal(
      ((await midSuspendRes.json()) as { error: string }).error,
      "ACCOUNT_SUSPENDED",
    );

    // Expired DB session check
    await prisma.user.update({
      where: { id: initial.user.id },
      data: { active: true, suspendedAt: null, suspendedReasonEn: null },
    });
    await prisma.userSession.update({
      where: { id: sess3.session.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expiredSessionRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${sess3.accessToken}` },
    });
    assert.equal(expiredSessionRes.status, 401);
  });

  it("rate-limits repeated auth attempts with 429", async () => {
    const statuses: number[] = [];
    let rateHeader: string | null = null;
    for (let i = 0; i < 30; i++) {
      const res = await fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "ratelimit@veyro.demo",
          password: "wrong",
        }),
      });
      statuses.push(res.status);
      rateHeader = res.headers.get("x-ratelimit-remaining-auth");
      if (res.status === 429) {
        break;
      }
    }
    assert.equal(
      statuses.includes(429),
      true,
      `Expected 429 within 30 attempts; got statuses=${statuses.join(",")} remaining=${rateHeader}`,
    );
  });
});
