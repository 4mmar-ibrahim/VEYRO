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

async function registerDriver(baseUrl: string, suffix: string) {
  const email = `stage5.ble.${suffix}.${Date.now()}@veyro.demo`;
  const res = await fetch(`${baseUrl}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: `BLE Driver ${suffix}`,
      email,
      password: "Stage5BlePass!2026",
      role: "driver",
      acceptedTerms: true,
    }),
  });
  assert.equal(res.status, 201);
  return (await res.json()) as {
    user: { id: string };
    accessToken: string;
  };
}

describe("VEYRO Stage 5 Live BLE Backend Contract Integration Tests", () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  const createdUserIds: string[] = [];

  before(async () => {
    process.env.NODE_ENV = process.env.NODE_ENV || "test";
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || "veyro-stage5-integration-secret-key-2026";
    process.env.VIN_ENCRYPTION_KEY =
      process.env.VIN_ENCRYPTION_KEY ||
      "veyro-stage5-test-vin-encryption-key-32ch";
    process.env.AUTH_RATE_LIMIT_TTL_MS = "60000";
    process.env.AUTH_RATE_LIMIT_MAX = "50";
    process.env.CORS_ORIGIN = "http://localhost:3000,http://localhost:3005";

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

  it("saves normalized ble_live scans without fabricating unavailable readings, enforces idempotent retry and verificationStatus=device_unverified, and blocks second-driver access", async () => {
    const drv1 = await registerDriver(baseUrl, "d1");
    const drv2 = await registerDriver(baseUrl, "d2");
    createdUserIds.push(drv1.user.id, drv2.user.id);

    const vRes = await fetch(`${baseUrl}/driver/vehicles`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        make: "Hyundai",
        model: "Tucson",
        year: 2021,
        mileageKm: 52000,
        fuelType: { en: "Gasoline 95", ar: "بنزين ٩٥" },
        obdPaired: true,
        setAsActive: true,
      }),
    });
    assert.equal(vRes.status, 201);
    const vehicle = (await vRes.json()) as { id: string };

    // Simulate mapped Stage 5 payload where coolantTempC PID 0105 was unsupported on ECU
    const reqId = `ble_stage5_${Date.now()}`;
    const payload = {
      vehicleId: vehicle.id,
      sourceType: "ble_live",
      isSimulated: false,
      adapterName: "Veepeak OBDCheck BLE+",
      clientRequestId: reqId,
      rpm: 820,
      batteryVoltage: "13.9 V",
      codes: [
        { code: "P0300", severity: "warning" },
        { code: "P0420", severity: "critical" },
      ],
    };

    const [save1, save2] = await Promise.all([
      fetch(`${baseUrl}/driver/scans`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${drv1.accessToken}`,
        },
        body: JSON.stringify(payload),
      }),
      fetch(`${baseUrl}/driver/scans`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${drv1.accessToken}`,
        },
        body: JSON.stringify(payload),
      }),
    ]);

    assert.equal(save1.status, 201);
    assert.equal(save2.status, 201);
    const body1 = (await save1.json()) as {
      id: string;
      sourceType: string;
      verificationStatus: string;
      isSimulated: boolean;
      adapterName: string;
      readings: {
        rpm?: { value: number; unit: string };
        batteryVoltage?: { value: number; unit: string };
        coolantTempC?: { value: number; unit: string };
      };
      codes: Array<{ code: string; description: { en: string; ar: string } }>;
    };
    const body2 = (await save2.json()) as { id: string };

    assert.equal(body1.id, body2.id);
    assert.equal(body1.sourceType, "ble_live");
    assert.equal(body1.verificationStatus, "device_unverified");
    assert.equal(body1.isSimulated, false);
    assert.equal(body1.adapterName, "Veepeak OBDCheck BLE+");
    assert.deepEqual(body1.readings.rpm, { value: 820, unit: "rpm" });
    assert.deepEqual(body1.readings.batteryVoltage, { value: 13.9, unit: "V" });
    assert.equal(body1.readings.coolantTempC, undefined); // Unavailable MUST NOT be fabricated as 0 °C!
    assert.deepEqual(
      body1.codes.map((c) => c.code),
      ["P0300", "P0420"],
    );
    assert.ok(body1.codes[0]!.description.ar.length > 0);

    // Driver 1 reopens from PostgreSQL history
    const detailRes = await fetch(`${baseUrl}/driver/scans/${body1.id}`, {
      headers: { Authorization: `Bearer ${drv1.accessToken}` },
    });
    assert.equal(detailRes.status, 200);

    // Driver 2 is isolated
    const drv2Res = await fetch(`${baseUrl}/driver/scans/${body1.id}`, {
      headers: { Authorization: `Bearer ${drv2.accessToken}` },
    });
    assert.equal(drv2Res.status, 403);

    // Client cannot spoof verificationStatus or ownerUserId on ble_live submission
    const spoofRes = await fetch(`${baseUrl}/driver/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        ...payload,
        clientRequestId: `${reqId}_spoof`,
        verificationStatus: "simulated",
      }),
    });
    assert.equal(spoofRes.status, 400);
  });
});
