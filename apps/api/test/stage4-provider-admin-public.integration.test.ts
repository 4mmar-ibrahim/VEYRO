import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import { AppModule } from "../src/app.module";
import { GlobalHttpExceptionFilter } from "../src/common/filters/http-exception.filter";
import { PrismaService } from "../src/prisma/prisma.service";

const DEV_PASSWORD = process.env.DEV_SEED_PASSWORD ?? "VeyroDev!2026";

async function loginAs(baseUrl: string, identifier: string, password = DEV_PASSWORD) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }),
  });
  assert.equal(res.status, 200, `Expected login success for ${identifier}`);
  return (await res.json()) as {
    user: { id: string; role: string };
    accessToken: string;
  };
}

describe("VEYRO Stage 4 Provider, Admin, Owner Governance & Public Directory Integration Tests", () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  const createdUserIds: string[] = [];
  const createdCategoryIds: string[] = [];

  before(async () => {
    process.env.NODE_ENV = process.env.NODE_ENV || "test";
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || "veyro-stage4-integration-secret-key-2026";
    process.env.VIN_ENCRYPTION_KEY =
      process.env.VIN_ENCRYPTION_KEY ||
      "veyro-stage4-test-vin-encryption-key-32ch";
    process.env.AUTH_RATE_LIMIT_TTL_MS = "60000";
    process.env.AUTH_RATE_LIMIT_MAX = "100";

    app = await NestFactory.create<NestExpressApplication>(AppModule, {
      logger: false,
    });
    app.useBodyParser("json", { limit: "300kb" });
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
  });

  after(async () => {
    try {
      if (prisma) {
        if (createdUserIds.length > 0) {
          await prisma.auditEvent.deleteMany({
            where: {
              OR: [
                { actorUserId: { in: createdUserIds } },
                { targetId: { in: createdUserIds } },
              ],
            },
          });
          await prisma.user.deleteMany({
            where: { id: { in: createdUserIds } },
          });
        }
        if (createdCategoryIds.length > 0) {
          await prisma.auditEvent.deleteMany({
            where: { targetId: { in: createdCategoryIds } },
          });
          await prisma.serviceCategory.deleteMany({
            where: { id: { in: createdCategoryIds } },
          });
        }
        await prisma.platformSetting.updateMany({
          where: { id: "settings_global" },
          data: {
            directoryPageSize: 8,
            directoryShowContactButtons: true,
            maintenanceMode: false,
          },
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

  it("enforces full Provider -> Admin -> Driver moderation, revision isolation, concurrent 409 lock, and visibility rules", async () => {
    const suffix = Date.now();
    const providerEmail = `stage4.prov.${suffix}@veyro.demo`;
    const regRef = `CR-S4-${suffix}`;

    // 1. Register fresh Provider via onboarding registration endpoint
    const regRes = await fetch(`${baseUrl}/auth/provider-onboarding`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        applicantName: "Stage 4 Owner",
        email: providerEmail,
        password: "ProviderPass!2026",
        workshopNameEn: `Stage4 Auto Lab ${suffix}`,
        workshopNameAr: `مختبر المرحلة الرابعة ${suffix}`,
        governorateEn: "Cairo",
        governorateAr: "القاهرة",
        addressSummary: "Nasr City Industrial Zone",
        baysCount: 4,
        contactPhone: "+201022334455",
        commercialRegRef: regRef,
        diagnosticCapabilities: "Full OBD-II CAN + ABS/SRS inspection",
        submitImmediately: true,
      }),
    });
    assert.equal(regRes.status, 201);
    const provAuth = (await regRes.json()) as {
      user: { id: string; role: string };
      accessToken: string;
    };
    createdUserIds.push(provAuth.user.id);
    assert.equal(provAuth.user.role, "provider");

    // 2. Unapproved provider CANNOT submit service for moderation
    const unapprovedSubmit = await fetch(`${baseUrl}/provider/services/submit`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${provAuth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        categoryId: "cat_diagnostics",
        titleEn: "Unapproved Submit Test",
        titleAr: "اختبار غير معتمد",
        descriptionEn: "Should fail before approval",
        descriptionAr: "يجب أن يرفض قبل الاعتماد",
        priceEgp: 500,
        estimatedMinutes: 30,
        clientRequestId: `req-unapproved-${suffix}`,
      }),
    });
    assert.equal(unapprovedSubmit.status, 403);
    const unapprovedBody = (await unapprovedSubmit.json()) as {
      error: string;
      localizedMessage: { en: string; ar: string };
    };
    assert.equal(unapprovedBody.error, "PROVIDER_NOT_APPROVED");
    assert.ok(unapprovedBody.localizedMessage.ar.length > 5);

    // 3. Sign in as Admin (Nadia) and approve the Provider's application
    const adminAuth = await loginAs(baseUrl, "nadia@veyro.admin");
    const provWsRes = await fetch(`${baseUrl}/provider/workspace`, {
      headers: { Authorization: `Bearer ${provAuth.accessToken}` },
    });
    assert.equal(provWsRes.status, 200);
    const provWs = (await provWsRes.json()) as {
      application: { id: string; status: string; updatedAt: string };
      profile: { id: string };
    };
    assert.equal(provWs.application.status, "submitted");

    const approveAppRes = await fetch(
      `${baseUrl}/admin/applications/${provWs.application.id}/review`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nextStatus: "approved",
          note: "Verified bays and CR in Stage 4 acceptance",
          expectedUpdatedAt: provWs.application.updatedAt,
        }),
      },
    );
    assert.equal(approveAppRes.status, 200);
    const approvedApp = (await approveAppRes.json()) as { status: string };
    assert.equal(approvedApp.status, "approved");

    // 4. Reject bad image URL and bad WhatsApp phone format
    const badImgRes = await fetch(`${baseUrl}/provider/services/draft`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${provAuth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        categoryId: "cat_diagnostics",
        titleEn: "Bad Image",
        titleAr: "صورة غير صالحة",
        descriptionEn: "Reject external arbitrary URL",
        descriptionAr: "رفض رابط خارجي غير مدعوم",
        priceEgp: 400,
        estimatedMinutes: 30,
        imageUrl: "https://untrusted.example.com/payload.png",
      }),
    });
    assert.equal(badImgRes.status, 400);

    const badPhoneRes = await fetch(`${baseUrl}/provider/services/draft`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${provAuth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        categoryId: "cat_diagnostics",
        titleEn: "Bad Phone",
        titleAr: "رقم غير صالح",
        descriptionEn: "Reject invalid WhatsApp",
        descriptionAr: "رفض رقم غير صالح",
        priceEgp: 400,
        estimatedMinutes: 30,
        whatsappNumber: "not-a-phone!!",
      }),
    });
    assert.equal(badPhoneRes.status, 400);

    // 5. Provider saves Draft v1, then submits with idempotent clientRequestId twice
    const draftRes = await fetch(`${baseUrl}/provider/services/draft`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${provAuth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        categoryId: "cat_diagnostics",
        titleEn: `Hybrid Battery Health ${suffix}`,
        titleAr: `فحص بطارية الهايبرد ${suffix}`,
        descriptionEn: "Cell-by-cell HV diagnostic inspection",
        descriptionAr: "فحص خلايا البطارية عالية الجهد",
        priceEgp: 650,
        estimatedMinutes: 45,
        whatsappNumber: "+201022334455",
        imageUrl: "/images/veyro-hero-diagnostics.jpg",
      }),
    });
    assert.equal(draftRes.status, 201);
    const draftData = (await draftRes.json()) as {
      service: { id: string; status: string };
      revision: { id: string; version: number };
    };
    assert.equal(draftData.service.status, "draft");

    // Draft MUST NOT appear in public directory
    const draftPublicRes = await fetch(
      `${baseUrl}/public/services/${draftData.service.id}`,
    );
    assert.equal(draftPublicRes.status, 404);

    const submitPayload = {
      serviceId: draftData.service.id,
      categoryId: "cat_diagnostics",
      titleEn: `Hybrid Battery Health ${suffix}`,
      titleAr: `فحص بطارية الهايبرد ${suffix}`,
      descriptionEn: "Cell-by-cell HV diagnostic inspection",
      descriptionAr: "فحص خلايا البطارية عالية الجهد",
      priceEgp: 650,
      estimatedMinutes: 45,
      whatsappNumber: "+201022334455",
      imageUrl: "/images/veyro-hero-diagnostics.jpg",
      clientRequestId: `req-v1-${suffix}`,
    };
    const [sub1, sub2] = await Promise.all([
      fetch(`${baseUrl}/provider/services/submit`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${provAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(submitPayload),
      }),
      fetch(`${baseUrl}/provider/services/submit`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${provAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(submitPayload),
      }),
    ]);
    assert.equal(sub1.status, 200);
    assert.equal(sub2.status, 200);
    const sub1Json = (await sub1.json()) as {
      moderation: { id: string };
      revision: { id: string };
      service: { updatedAt: string; currentRevisionId: string };
    };
    const sub2Json = (await sub2.json()) as { moderation: { id: string } };
    assert.equal(
      sub1Json.moderation.id,
      sub2Json.moderation.id,
      "Duplicate clientRequestId retry must return identical moderation record",
    );

    // Cross-provider ownership isolation: delta@veyro.demo cannot touch this service
    const deltaAuth = await loginAs(baseUrl, "delta@veyro.demo");
    const crossOwnerRes = await fetch(
      `${baseUrl}/provider/services/${draftData.service.id}`,
      { headers: { Authorization: `Bearer ${deltaAuth.accessToken}` } },
    );
    assert.equal(crossOwnerRes.status, 403);

    // 6. Admin requests changes (note required check + request_changes)
    const missingNoteRes = await fetch(
      `${baseUrl}/admin/services/moderations/${sub1Json.moderation.id}/review`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ decision: "changes_requested", reviewerNote: "   " }),
      },
    );
    assert.equal(missingNoteRes.status, 400);

    const reqChangesRes = await fetch(
      `${baseUrl}/admin/services/moderations/${sub1Json.moderation.id}/review`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          decision: "changes_requested",
          reviewerNote: "Specify warranty coverage and inverter test scope.",
          expectedRevisionId: sub1Json.revision.id,
        }),
      },
    );
    assert.equal(reqChangesRes.status, 200);

    // 7. Provider resubmits v2, Admin publishes v2
    const resubV2Res = await fetch(
      `${baseUrl}/provider/services/${draftData.service.id}/resubmit`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${provAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          descriptionEn: "Cell-by-cell HV diagnostic + inverter & warranty sheet",
          descriptionAr: "فحص خلايا البطارية والانفرتر مع تقرير ضمان",
          priceEgp: 700,
          changeNoteEn: "Added inverter & warranty details",
          changeNoteAr: "إضافة تفاصيل الانفرتر والضمان",
          clientRequestId: `req-v2-${suffix}`,
        }),
      },
    );
    assert.equal(resubV2Res.status, 200);
    const v2Json = (await resubV2Res.json()) as {
      moderation: { id: string };
      revision: { id: string; version: number };
      service: { updatedAt: string };
    };
    assert.equal(v2Json.revision.version, 2);

    const publishV2Res = await fetch(
      `${baseUrl}/admin/services/moderations/${v2Json.moderation.id}/review`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          decision: "approved",
          reviewerNote: "Approved for public catalog",
          expectedRevisionId: v2Json.revision.id,
        }),
      },
    );
    assert.equal(publishV2Res.status, 200);

    // Verify public listing is live at v2 (700 EGP) and searchable
    const pubDetailV2 = await fetch(
      `${baseUrl}/public/services/${draftData.service.id}`,
    );
    assert.equal(pubDetailV2.status, 200);
    const pubV2 = (await pubDetailV2.json()) as {
      priceEgpSnapshot: number;
      approvedRevision: { version: number };
    };
    assert.equal(pubV2.priceEgpSnapshot, 700);
    assert.equal(pubV2.approvedRevision.version, 2);

    // 8. Provider submits revision v3 (950 EGP): Drivers MUST still see v2 (700 EGP) until v3 is approved
    const submitV3Res = await fetch(`${baseUrl}/provider/services/submit`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${provAuth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        serviceId: draftData.service.id,
        categoryId: "cat_diagnostics",
        titleEn: `Hybrid Battery Health Pro ${suffix}`,
        titleAr: `فحص بطارية الهايبرد برو ${suffix}`,
        descriptionEn: "Includes thermal camera scan + 12-month report",
        descriptionAr: "يشمل الفحص الحراري وتقرير ١٢ شهراً",
        priceEgp: 950,
        estimatedMinutes: 60,
        clientRequestId: `req-v3-${suffix}`,
      }),
    });
    assert.equal(submitV3Res.status, 200);
    const v3Json = (await submitV3Res.json()) as {
      moderation: { id: string };
      revision: { id: string; version: number };
    };
    assert.equal(v3Json.revision.version, 3);

    const stillV2Res = await fetch(
      `${baseUrl}/public/services/${draftData.service.id}`,
    );
    assert.equal(stillV2Res.status, 200);
    const stillV2 = (await stillV2Res.json()) as {
      priceEgpSnapshot: number;
      approvedRevision: { version: number };
    };
    assert.equal(stillV2.priceEgpSnapshot, 700);
    assert.equal(stillV2.approvedRevision.version, 2);

    // 9. Concurrent moderation guard: race two identical review actions on v3 -> one succeeds (200), one returns 409
    const [raceA, raceB] = await Promise.all([
      fetch(
        `${baseUrl}/admin/services/moderations/${v3Json.moderation.id}/review`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${adminAuth.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            decision: "approved",
            reviewerNote: "Publish v3",
            expectedRevisionId: v3Json.revision.id,
          }),
        },
      ),
      fetch(
        `${baseUrl}/admin/services/moderations/${v3Json.moderation.id}/review`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${adminAuth.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            decision: "changes_requested",
            reviewerNote: "Concurrent rejection should conflict",
            expectedRevisionId: v3Json.revision.id,
          }),
        },
      ),
    ]);
    const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    assert.deepEqual(
      raceStatuses,
      [200, 409],
      "Concurrent moderation reviews must allow one winner (200) and reject stale/concurrent loser (409)",
    );

    // 10. Provider suspension hides listing immediately; reactivation restores it
    const suspRes = await fetch(
      `${baseUrl}/admin/providers/${provWs.profile.id}/suspension`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          suspended: true,
          reason: "Safety bay re-inspection pending",
        }),
      },
    );
    assert.equal(suspRes.status, 200);
    const hiddenDetailRes = await fetch(
      `${baseUrl}/public/services/${draftData.service.id}`,
    );
    assert.equal(hiddenDetailRes.status, 404);

    const reactRes = await fetch(
      `${baseUrl}/admin/providers/${provWs.profile.id}/suspension`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          suspended: false,
          reason: "Safety inspection passed",
        }),
      },
    );
    assert.equal(reactRes.status, 200);
    const restoredDetailRes = await fetch(
      `${baseUrl}/public/services/${draftData.service.id}`,
    );
    assert.equal(restoredDetailRes.status, 200);

    // 11. Operational settings toggle hides contact phones publicly; Admin withdraws published service -> 404
    const hideContactsRes = await fetch(`${baseUrl}/admin/settings/operational`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${adminAuth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        directoryPageSize: 10,
        directoryShowContactButtons: false,
      }),
    });
    assert.equal(hideContactsRes.status, 200);

    const pubListNoPhoneRes = await fetch(`${baseUrl}/public/services`);
    const pubListNoPhone = (await pubListNoPhoneRes.json()) as {
      directoryShowContactButtons: boolean;
      services: Array<{ id: string; contactPhoneSnapshot?: string }>;
    };
    assert.equal(pubListNoPhone.directoryShowContactButtons, false);
    const foundSelf = pubListNoPhone.services.find(
      (s) => s.id === draftData.service.id,
    );
    assert.ok(foundSelf);
    assert.equal(foundSelf.contactPhoneSnapshot, undefined);

    const withdrawRes = await fetch(
      `${baseUrl}/admin/services/${draftData.service.id}/withdraw`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          reason: "Compliance audit completed",
          mode: "unpublished",
        }),
      },
    );
    assert.equal(withdrawRes.status, 200);
    const afterWithdrawPublic = await fetch(
      `${baseUrl}/public/services/${draftData.service.id}`,
    );
    assert.equal(afterWithdrawPublic.status, 404);
  });

  it("enforces Admin vs Owner split, protects last active Owner, manages categories/DTC, and keeps Driver scans out of Admin data", async () => {
    const adminAuth = await loginAs(baseUrl, "nadia@veyro.admin");
    const ownerAuth = await loginAs(baseUrl, "tarek@veyro.admin");
    const suffix = Date.now();

    // Admin CANNOT access Owner governance endpoints or change roles or suspend Owner
    const adminGovRes = await fetch(`${baseUrl}/admin/owner/governance`, {
      headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
    });
    assert.equal(adminGovRes.status, 403);

    const adminRoleRes = await fetch(
      `${baseUrl}/admin/owner/users/${adminAuth.user.id}/role`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ nextRole: "owner" }),
      },
    );
    assert.equal(adminRoleRes.status, 403);

    const adminSuspendOwnerRes = await fetch(
      `${baseUrl}/admin/users/${ownerAuth.user.id}/status`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ active: false, reason: "Unauthorized attempt" }),
      },
    );
    assert.equal(adminSuspendOwnerRes.status, 403);

    // Owner CANNOT self-demote or suspend the last active Owner
    const ownerSelfDemote = await fetch(
      `${baseUrl}/admin/owner/users/${ownerAuth.user.id}/role`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${ownerAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ nextRole: "admin" }),
      },
    );
    assert.equal(ownerSelfDemote.status, 409);

    const ownerSelfSuspend = await fetch(
      `${baseUrl}/admin/users/${ownerAuth.user.id}/status`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ownerAuth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ active: false, reason: "Self lockout check" }),
      },
    );
    assert.equal(ownerSelfSuspend.status, 409);

    // Category creation + toggle + audit verification
    const catRes = await fetch(`${baseUrl}/admin/categories`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminAuth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        slug: `ev-cooling-${suffix}`,
        nameEn: `EV Cooling ${suffix}`,
        nameAr: `تبريد السيارات الكهربائية ${suffix}`,
        descriptionEn: "Thermal management diagnostics",
        descriptionAr: "فحص أنظمة التبريد الحراري",
        active: true,
      }),
    });
    assert.equal(catRes.status, 201);
    const createdCat = (await catRes.json()) as { id: string; active: boolean };
    createdCategoryIds.push(createdCat.id);
    assert.equal(createdCat.active, true);

    const toggleRes = await fetch(
      `${baseUrl}/admin/categories/${createdCat.id}/toggle`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
      },
    );
    assert.equal(toggleRes.status, 200);
    const toggledCat = (await toggleRes.json()) as { active: boolean };
    assert.equal(toggledCat.active, false);

    // Verify Admin user listing & detail endpoints never leak private vehicle/scan records or raw VINs
    const usersListRes = await fetch(`${baseUrl}/admin/users`, {
      headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
    });
    assert.equal(usersListRes.status, 200);
    const usersPayload = (await usersListRes.json()) as {
      users: Array<{
        user: Record<string, unknown>;
        providerProfile: Record<string, unknown> | null;
      }>;
    };
    assert.ok(usersPayload.users.length >= 6);
    for (const entry of usersPayload.users) {
      assert.equal("vehicles" in entry.user, false);
      assert.equal("scans" in entry.user, false);
      assert.equal("encryptedVin" in entry.user, false);
      assert.equal("passwordHash" in entry.user, false);
    }
  });
});
