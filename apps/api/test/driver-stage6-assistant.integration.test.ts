import "reflect-metadata";
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import { GlobalHttpExceptionFilter } from "../src/common/filters/http-exception.filter";
import { PrismaService } from "../src/prisma/prisma.service";

async function registerDriver(baseUrl: string, suffix: string) {
  const email = `stage6.ai.${suffix}.${Date.now()}@veyro.demo`;
  const res = await fetch(`${baseUrl}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: `AI Driver ${suffix}`,
      email,
      password: "Stage6AiPass!2026",
      role: "driver",
      acceptedTerms: true,
    }),
  });
  assert.equal(res.status, 201);
  return (await res.json()) as {
    user: { id: string; email: string };
    accessToken: string;
  };
}

describe("VEYRO Stage 6 AI Chatbot Proxy Integration Tests (Stub Upstream + PostgreSQL)", () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let stubServer: http.Server;
  let stubPort: number;

  let stubMode:
    | "normal_rag"
    | "timeout"
    | "invalid_json"
    | "empty_reply"
    | "upstream_500" = "normal_rag";
  const observedUpstreamRequests: Array<{
    authHeader?: string;
    bodyText: string;
    bodyJson: Record<string, unknown>;
  }> = [];

  const createdUserIds: string[] = [];

  before(async () => {
    stubServer = http.createServer((req, res) => {
      let bodyText = "";
      req.on("data", (chunk: Buffer) => {
        bodyText += chunk.toString("utf8");
      });
      req.on("end", () => {
        const bodyJson = JSON.parse(bodyText || "{}") as Record<string, unknown>;
        observedUpstreamRequests.push({
          authHeader: req.headers.authorization,
          bodyText,
          bodyJson,
        });

        if (stubMode === "timeout") {
          setTimeout(() => {
            if (!res.writableEnded) {
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ reply: "Late reply" }));
            }
          }, 1800);
          return;
        }

        if (stubMode === "invalid_json") {
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end("<html><body>Unexpected upstream HTML</body></html>");
          return;
        }

        if (stubMode === "empty_reply") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ reply: "   " }));
          return;
        }

        if (stubMode === "upstream_500") {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "MODEL_OVERLOAD" }));
          return;
        }

        const isAr = bodyJson.locale === "ar";
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            reply: isAr
              ? "يشير الكود P0300 إلى عدم انتظام الإشعال. افحص البوجيهات والمباين قبل القيادة لمسافات طويلة."
              : "Code P0300 indicates random cylinder misfire. Inspect ignition coils and spark plugs before extended driving.",
            severity: "warning",
            safetyNotice: isAr
              ? "تجنب التسارع القوي إذا لاحظت اهتزاز المحرك."
              : "Avoid hard acceleration if engine vibration or flashing MIL occurs.",
            probableCauses: isAr
              ? ["شمعات إشعال مستهلكة", "تلف أحد ملفات الإشعال"]
              : ["Worn spark plugs", "Faulty ignition coil pack"],
            recommendedActions: isAr
              ? ["فحص البوجيهات وملفات الإشعال", "تجنب السرعات العالية"]
              : ["Inspect spark plugs and coil packs", "Avoid high-RPM driving"],
            citations: [{ code: "P0300", title: "Random Misfire Detected" }],
            model: "veyro-rag-stub-v1",
          }),
        );
      });
    });

    await new Promise<void>((resolve) => {
      stubServer.listen(0, "127.0.0.1", () => resolve());
    });
    const stubAddr = stubServer.address();
    assert.ok(stubAddr && typeof stubAddr === "object");
    stubPort = stubAddr.port;

    process.env.NODE_ENV = process.env.NODE_ENV || "test";
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || "veyro-stage6-integration-secret-key-2026";
    process.env.VIN_ENCRYPTION_KEY =
      process.env.VIN_ENCRYPTION_KEY ||
      "veyro-stage6-test-vin-encryption-key-32ch";
    process.env.AUTH_RATE_LIMIT_TTL_MS = "60000";
    process.env.AUTH_RATE_LIMIT_MAX = "50";
    process.env.CHATBOT_API_URL = `http://127.0.0.1:${stubPort}/v1/chat`;
    process.env.CHATBOT_API_KEY = "stub-server-secret-token-2026";
    process.env.CHATBOT_PROVIDER_MODE = "veyro_rag";
    process.env.CHATBOT_TIMEOUT_MS = "600";
    process.env.CHATBOT_RATE_LIMIT_TTL_MS = "60000";
    process.env.CHATBOT_RATE_LIMIT_MAX = "8";

    const { AppModule } = await import("../src/app.module.js");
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
      if (prisma && createdUserIds.length > 0) {
        await prisma.auditEvent.deleteMany({
          where: { actorUserId: { in: createdUserIds } },
        });
        await prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
      if (prisma) {
        await prisma.platformSetting.update({
          where: { id: "settings_global" },
          data: { allowAiDiagnosticHandoff: true },
        });
      }
    } finally {
      stubServer?.close();
      if (app) {
        const server = app.getHttpServer() as {
          closeAllConnections?: () => void;
        };
        server.closeAllConnections?.();
        await app.close();
      }
    }
  });

  it("handles ordinary EN/AR chat, Ask AI from verified scan without leaking VIN/PII, rejects unauthorized scans, and enforces timeout/invalid/rate-limit errors", async () => {
    const drv1 = await registerDriver(baseUrl, "d1");
    const drv2 = await registerDriver(baseUrl, "d2");
    createdUserIds.push(drv1.user.id, drv2.user.id);

    // 0. Assistant status reports configured=true without exposing API key
    const statusRes = await fetch(`${baseUrl}/driver/assistant/status`, {
      headers: { Authorization: `Bearer ${drv1.accessToken}` },
    });
    assert.equal(statusRes.status, 200);
    const statusText = await statusRes.text();
    assert.equal(statusText.includes("stub-server-secret-token-2026"), false);
    const statusJson = JSON.parse(statusText) as {
      configured: boolean;
      allowAiDiagnosticHandoff: boolean;
    };
    assert.equal(statusJson.configured, true);
    assert.equal(statusJson.allowAiDiagnosticHandoff, true);

    // 1. Ordinary English & Arabic chat
    stubMode = "normal_rag";
    observedUpstreamRequests.length = 0;

    const chatEn = await fetch(`${baseUrl}/driver/assistant/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        message: "What does a rough idle usually mean?",
        locale: "en",
        history: [{ role: "user", text: "Hi" }],
      }),
    });
    assert.equal(chatEn.status, 200);
    const chatEnBody = (await chatEn.json()) as {
      reply: string;
      disclaimer: string;
    };
    assert.ok(chatEnBody.reply.includes("P0300"));
    assert.ok(chatEnBody.disclaimer.length > 20);
    assert.equal(
      observedUpstreamRequests[0]?.authHeader,
      "Bearer stub-server-secret-token-2026",
    );

    const chatAr = await fetch(`${baseUrl}/driver/assistant/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        message: "ماذا يعني اهتزاز المحرك؟",
        locale: "ar",
      }),
    });
    assert.equal(chatAr.status, 200);
    const chatArBody = (await chatAr.json()) as { reply: string };
    assert.ok(chatArBody.reply.includes("P0300"));

    // 2. Ask AI from a saved scan (with encrypted VIN & plate) -> strips PII/VIN from upstream!
    const rawVin = "1HGCM82633A004352";
    const plate = "CAI-7788";
    const vehRes = await fetch(`${baseUrl}/driver/vehicles`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        make: "Honda",
        model: "Civic",
        year: 2022,
        plateNumber: plate,
        vin: rawVin,
        mileageKm: 34500,
        fuelType: { en: "Gasoline 95", ar: "بنزين ٩٥" },
        obdPaired: true,
        setAsActive: true,
      }),
    });
    assert.equal(vehRes.status, 201);
    const veh = (await vehRes.json()) as { id: string };

    const scanRes = await fetch(`${baseUrl}/driver/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: veh.id,
        sourceType: "simulator",
        isSimulated: true,
        adapterName: "VEYRO Simulator (Simulated)",
        clientRequestId: `ai_scan_${Date.now()}`,
        rpm: 780,
        batteryVoltage: "12.5 V",
        coolantTempC: 112,
        codes: [{ code: "P0300", severity: "critical" }],
      }),
    });
    assert.equal(scanRes.status, 201);
    const scan = (await scanRes.json()) as { id: string };

    observedUpstreamRequests.length = 0;
    const scanChatRes = await fetch(`${baseUrl}/driver/assistant/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        message: "Explain my scan findings.",
        locale: "en",
        scanId: scan.id,
      }),
    });
    assert.equal(scanChatRes.status, 200);
    const scanChatBody = (await scanChatRes.json()) as {
      severity: string;
      attachedScanSummary?: { scanId: string; codes: string[] };
    };
    // Critical scan temperature/code escalates severity deterministically even if stub said "warning"
    assert.equal(scanChatBody.severity, "critical");
    assert.equal(scanChatBody.attachedScanSummary?.scanId, scan.id);
    assert.deepEqual(scanChatBody.attachedScanSummary?.codes, ["P0300"]);

    const upstreamSent = observedUpstreamRequests[0]!;
    assert.equal(upstreamSent.bodyText.includes(rawVin), false);
    assert.equal(upstreamSent.bodyText.includes("1HGC-****-4352"), false);
    assert.equal(upstreamSent.bodyText.includes(plate), false);
    assert.equal(upstreamSent.bodyText.includes(drv1.user.id), false);
    assert.equal(upstreamSent.bodyText.includes(drv1.user.email), false);
    assert.ok(upstreamSent.bodyText.includes("Honda Civic"));
    assert.ok(upstreamSent.bodyText.includes("P0300"));

    // 3. Unauthorized scan access (Driver 2 attempts Driver 1 scanId) -> 403, stub NOT called
    observedUpstreamRequests.length = 0;
    const idorRes = await fetch(`${baseUrl}/driver/assistant/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv2.accessToken}`,
      },
      body: JSON.stringify({
        message: "Inspect this scan please",
        locale: "en",
        scanId: scan.id,
      }),
    });
    assert.equal(idorRes.status, 403);
    assert.equal(observedUpstreamRequests.length, 0);

    // 4. Upstream timeout -> 504
    stubMode = "timeout";
    const timeoutRes = await fetch(`${baseUrl}/driver/assistant/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({ message: "Test timeout", locale: "en" }),
    });
    assert.equal(timeoutRes.status, 504);

    // 5. Invalid upstream JSON / empty reply / upstream 500 -> 502
    stubMode = "invalid_json";
    const invalidJsonRes = await fetch(`${baseUrl}/driver/assistant/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({ message: "Test html", locale: "en" }),
    });
    assert.equal(invalidJsonRes.status, 502);

    stubMode = "empty_reply";
    const emptyReplyRes = await fetch(`${baseUrl}/driver/assistant/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({ message: "Test empty", locale: "en" }),
    });
    assert.equal(emptyReplyRes.status, 502);

    stubMode = "upstream_500";
    const upstreamErrRes = await fetch(`${baseUrl}/driver/assistant/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({ message: "Test 500", locale: "en" }),
    });
    assert.equal(upstreamErrRes.status, 502);

    // 6. Rate limiting -> 429 after exceeding CHATBOT_RATE_LIMIT_MAX (8 for drv1)
    stubMode = "normal_rag";
    let saw429 = false;
    for (let i = 0; i < 6; i++) {
      const r = await fetch(`${baseUrl}/driver/assistant/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${drv1.accessToken}`,
        },
        body: JSON.stringify({ message: `Burst ${i}`, locale: "en" }),
      });
      if (r.status === 429) {
        saw429 = true;
        break;
      }
    }
    assert.equal(saw429, true);

    // 7. Governance flag pause (`allowAiDiagnosticHandoff = false`) -> 403
    await prisma.platformSetting.update({
      where: { id: "settings_global" },
      data: { allowAiDiagnosticHandoff: false },
    });
    const disabledRes = await fetch(`${baseUrl}/driver/assistant/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv2.accessToken}`,
      },
      body: JSON.stringify({ message: "Paused check", locale: "en" }),
    });
    assert.equal(disabledRes.status, 403);
  });
});
