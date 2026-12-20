import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import { AppModule } from "../src/app.module";
import { GlobalHttpExceptionFilter } from "../src/common/filters/http-exception.filter";
import { decryptVin } from "../src/modules/driver/vin-crypto.util";
import { PrismaService } from "../src/prisma/prisma.service";

async function registerDriver(baseUrl: string, suffix: string) {
  const email = `stage3.${suffix}.${Date.now()}@veyro.demo`;
  const res = await fetch(`${baseUrl}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: `Driver ${suffix}`,
      email,
      password: "Stage3DriverPass!2026",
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

describe("VEYRO Stage 3 Driver Vehicles, Scans, Maintenance & Reports Integration Tests", () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  const createdUserIds: string[] = [];

  before(async () => {
    process.env.NODE_ENV = process.env.NODE_ENV || "test";
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || "veyro-stage3-integration-secret-key-2026";
    process.env.VIN_ENCRYPTION_KEY =
      process.env.VIN_ENCRYPTION_KEY ||
      "veyro-stage3-test-vin-encryption-key-32ch";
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

  it("encrypts VINs at rest without logging raw VINs, manages vehicles, enforces two-driver ownership, and cascades removal history policy", async () => {
    const drv1 = await registerDriver(baseUrl, "v1");
    const drv2 = await registerDriver(baseUrl, "v2");
    createdUserIds.push(drv1.user.id, drv2.user.id);

    const rawVin = "1HGCM82633A004352";
    const createRes = await fetch(`${baseUrl}/driver/vehicles`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        nickname: "Commuter",
        make: "Honda",
        model: "Accord",
        year: 2022,
        trim: "EX",
        plateNumber: "CAI-9012",
        vinMasked: rawVin,
        mileageKm: 41200,
        fuelType: { en: "Gasoline 95", ar: "بنزين ٩٥" },
        obdPaired: true,
        setAsActive: true,
      }),
    });
    assert.equal(createRes.status, 201);
    const vehicle = (await createRes.json()) as {
      id: string;
      vinMasked: string;
      vinEncrypted?: string;
    };
    assert.equal(vehicle.vinMasked, "1HGC-****-4352");
    assert.equal(vehicle.vinEncrypted, undefined);

    const addSimilarVehicle = (plateNumber: string, method = "POST", id = "") =>
      fetch(`${baseUrl}/driver/vehicles${id ? "/" + id : ""}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${drv1.accessToken}`,
        },
        body: JSON.stringify({
          make: "Kia", model: "Cerato", year: 2021, plateNumber,
          mileageKm: 28000, fuelType: { en: "Gasoline", ar: "بنزين" },
          obdPaired: false, setAsActive: false,
        }),
      });
    const concurrentAdds = await Promise.all([
      addSimilarVehicle("VYR-193"),
      addSimilarVehicle("vyr ١٩٣"),
    ]);
    assert.deepEqual(concurrentAdds.map((response) => response.status).sort(), [201, 409]);
    const duplicate = concurrentAdds.find((response) => response.status === 409)!;
    assert.equal((await duplicate.json()).error, "VEHICLE_DUPLICATE");
    const similar = await addSimilarVehicle("VYR-194");
    assert.equal(similar.status, 201);
    const similarVehicle = await similar.json() as { id: string };
    assert.equal((await addSimilarVehicle("VYR-193", "PATCH", similarVehicle.id)).status, 409);
    for (const response of [similarVehicle, await concurrentAdds.find((result) => result.status === 201)!.json() as { id: string }]) {
      assert.equal((await fetch(`${baseUrl}/driver/vehicles/${response.id}`, {
        method: "DELETE", headers: { Authorization: `Bearer ${drv1.accessToken}` },
      })).status, 200);
    }

    const registrationPath = `${baseUrl}/driver/vehicles/${vehicle.id}/registration`;
    const registration = { number: "QA license رقم", authority: "مرور القاهرة", issuedOn: "2026-01-02", expiresOn: "2027-01-02" };
    const accessRegistration = (token: string, method = "GET", body?: object) =>
      fetch(registrationPath, {
        method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
    assert.deepEqual(await (await accessRegistration(drv1.accessToken)).json(), { registration: null });
    assert.equal((await accessRegistration(drv1.accessToken, "PUT", { ...registration, expiresOn: "2027-02-30" })).status, 400);
    assert.equal((await accessRegistration(drv1.accessToken, "PUT", { ...registration, expiresOn: "2025-01-02" })).status, 400);
    assert.equal((await accessRegistration(drv1.accessToken, "PUT", registration)).status, 200);
    const savedRegistration = await accessRegistration(drv1.accessToken);
    assert.equal(savedRegistration.headers.get("cache-control"), "no-store");
    assert.deepEqual(await savedRegistration.json(), { registration });
    const encryptedRegistration = await prisma.vehicleRegistration.findUniqueOrThrow({ where: { vehicleId: vehicle.id } });
    assert.ok(encryptedRegistration.encryptedData.startsWith("v1:"));
    assert.equal(encryptedRegistration.encryptedData.includes(registration.number), false);
    assert.equal((await accessRegistration(drv2.accessToken)).status, 404);
    assert.equal((await accessRegistration(drv2.accessToken, "PUT", registration)).status, 404);
    assert.equal((await accessRegistration(drv2.accessToken, "DELETE")).status, 404);
    await prisma.user.update({ where: { id: drv2.user.id }, data: { role: "owner" } });
    try {
      assert.equal((await accessRegistration(drv2.accessToken)).status, 403);
    } finally {
      await prisma.user.update({ where: { id: drv2.user.id }, data: { role: "driver" } });
    }
    const details = await fetch(`${baseUrl}/driver/vehicles/${vehicle.id}`, { headers: { Authorization: `Bearer ${drv1.accessToken}` } });
    assert.equal(details.status, 200);
    assert.equal((await details.text()).includes(registration.number), false);

    const dbVehicle = await prisma.vehicle.findUnique({
      where: { id: vehicle.id },
    });
    assert.ok(dbVehicle?.vinEncrypted);
    assert.ok(dbVehicle.vinEncrypted.startsWith("v1:"));
    assert.notEqual(dbVehicle.vinEncrypted, rawVin);
    assert.equal(
      decryptVin(dbVehicle.vinEncrypted, process.env.VIN_ENCRYPTION_KEY!),
      rawVin,
    );

    // Ensure raw VIN never leaks into audit logs
    const audits = await prisma.auditEvent.findMany({
      where: { actorUserId: drv1.user.id },
    });
    for (const ev of audits) {
      assert.equal(ev.summaryEn.includes(rawVin), false);
      assert.equal(ev.summaryAr.includes(rawVin), false);
    }

    // Create second vehicle & verify active-vehicle switching + Driver 2 IDOR isolation
    const v2Res = await fetch(`${baseUrl}/driver/vehicles`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        make: "Kia",
        model: "Cerato",
        year: 2021,
        mileageKm: 28000,
        fuelType: { en: "Gasoline 92", ar: "بنزين ٩٢" },
        obdPaired: false,
        setAsActive: false,
      }),
    });
    assert.equal(v2Res.status, 201);
    const vehicle2 = (await v2Res.json()) as { id: string };

    // Driver 2 blocked from GET, PATCH, PUT active, DELETE on Driver 1 vehicle
    for (const req of [
      fetch(`${baseUrl}/driver/vehicles/${vehicle.id}`, {
        headers: { Authorization: `Bearer ${drv2.accessToken}` },
      }),
      fetch(`${baseUrl}/driver/vehicles/${vehicle.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${drv2.accessToken}`,
        },
        body: JSON.stringify({
          make: "Honda",
          model: "Civic",
          year: 2022,
          mileageKm: 50000,
          fuelType: { en: "Gasoline 95", ar: "بنزين ٩٥" },
          obdPaired: false,
        }),
      }),
      fetch(`${baseUrl}/driver/vehicles/${vehicle.id}/active`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${drv2.accessToken}` },
      }),
      fetch(`${baseUrl}/driver/vehicles/${vehicle.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${drv2.accessToken}` },
      }),
    ]) {
      const denied = await req;
      assert.equal(denied.status, 403);
    }

    // Edit preserving masked VIN keeps encrypted VIN intact
    const patchRes = await fetch(`${baseUrl}/driver/vehicles/${vehicle.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        make: "Honda",
        model: "Accord Touring",
        year: 2022,
        mileageKm: 42500,
        vinMasked: "1HGC-****-4352",
        fuelType: { en: "Gasoline 95", ar: "بنزين ٩٥" },
        obdPaired: true,
      }),
    });
    assert.equal(patchRes.status, 200);
    const dbAfterPatch = await prisma.vehicle.findUnique({
      where: { id: vehicle.id },
    });
    assert.equal(
      decryptVin(dbAfterPatch!.vinEncrypted!, process.env.VIN_ENCRYPTION_KEY!),
      rawVin,
    );

    // Attach a scan, maintenance record, and reminder to vehicle 1, then remove vehicle 1
    await fetch(`${baseUrl}/driver/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: vehicle.id,
        sourceType: "usb_live",
        isSimulated: false,
        adapterName: "USB ELM327",
        clientRequestId: `casc_scan_${Date.now()}`,
        rpm: 810,
        batteryVoltage: "12.6 V",
        coolantTempC: 89,
        codes: [],
      }),
    });
    await fetch(`${baseUrl}/driver/maintenance/records`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: vehicle.id,
        title: "Brake fluid flush",
        serviceDateIso: "2026-11-10",
        mileageKm: 42000,
      }),
    });
    await fetch(`${baseUrl}/driver/maintenance/reminders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: vehicle.id,
        title: "Tire rotation",
        triggerType: "mileage",
        targetMileageKm: 50000,
      }),
    });

    const retainedBooking = await prisma.consumerBooking.create({
      data: {
        bookingNumber: `#GARAGE-${vehicle.id}`, driverUserId: drv1.user.id,
        vehicleId: vehicle.id, vehicleLabelSnapshot: "Test vehicle",
        serviceTitleEn: "Inspection", serviceTitleAr: "فحص",
        mechanicNameEn: "Workshop", mechanicNameAr: "ورشة",
        scheduledDateIso: "2026-12-20", scheduledTimeSlot: "09:00",
        addressText: "Workshop", basePriceEgp: 100, totalEgp: 150,
      },
    });
    const delRes = await fetch(`${baseUrl}/driver/vehicles/${vehicle.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${drv1.accessToken}` },
    });
    assert.equal(delRes.status, 200);
    const delBody = (await delRes.json()) as {
      removedVehicleId: string;
      removedScanCount: number;
      removedMaintenanceRecordCount: number;
      removedMaintenanceReminderCount: number;
      nextActiveVehicleId: string;
    };
    assert.equal(delBody.removedVehicleId, vehicle.id);
    assert.equal(delBody.removedScanCount, 1);
    assert.equal(delBody.removedMaintenanceRecordCount, 1);
    assert.equal(delBody.removedMaintenanceReminderCount, 1);
    assert.equal(delBody.nextActiveVehicleId, vehicle2.id);
    assert.equal(await prisma.vehicleRegistration.findUnique({ where: { vehicleId: vehicle.id } }), null);
    const savedBooking = await prisma.consumerBooking.findUniqueOrThrow({ where: { id: retainedBooking.id } });
    assert.equal(savedBooking.vehicleId, null);
    assert.equal(savedBooking.vehicleLabelSnapshot, "Test vehicle");
  });

  it("validates scan payloads, rejects invalid/oversized inputs, enforces idempotency, separates verification status, and prevents ownership tampering", async () => {
    const drv1 = await registerDriver(baseUrl, "s1");
    const drv2 = await registerDriver(baseUrl, "s2");
    createdUserIds.push(drv1.user.id, drv2.user.id);

    const vRes = await fetch(`${baseUrl}/driver/vehicles`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        make: "Toyota",
        model: "Corolla",
        year: 2023,
        mileageKm: 18500,
        fuelType: { en: "Gasoline 95", ar: "بنزين ٩٥" },
        obdPaired: true,
        setAsActive: true,
      }),
    });
    const veh = (await vRes.json()) as { id: string };

    // Reject invalid DTC, invalid voltage, oversized import, and mass-assigned ownerUserId
    const badDtc = await fetch(`${baseUrl}/driver/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: veh.id,
        sourceType: "manual",
        isSimulated: false,
        adapterName: "Manual",
        clientRequestId: "bad_dtc_1",
        codes: [{ code: "INVALID-CODE" }],
      }),
    });
    assert.equal(badDtc.status, 400);

    const badVoltage = await fetch(`${baseUrl}/driver/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: veh.id,
        sourceType: "usb_live",
        isSimulated: false,
        adapterName: "USB ELM327",
        clientRequestId: "bad_volt_1",
        batteryVoltage: "999 V",
        codes: [],
      }),
    });
    assert.equal(badVoltage.status, 400);

    const spoofAttempt = await fetch(`${baseUrl}/driver/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: veh.id,
        sourceType: "ble_live",
        isSimulated: false,
        adapterName: "BLE Dongle",
        clientRequestId: "spoof_1",
        ownerUserId: drv2.user.id,
        codes: [],
      }),
    });
    assert.equal(spoofAttempt.status, 400);

    const hugePayload = "a".repeat(270_000);
    const oversizedImport = await fetch(`${baseUrl}/driver/scans/import`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: veh.id,
        clientRequestId: "oversized_1",
        format: "json",
        rawContent: hugePayload,
      }),
    });
    assert.equal(oversizedImport.status, 400);

    // Idempotent scan creation under duplicate retries
    const reqId = `idem_usb_${Date.now()}`;
    const scanPayload = {
      vehicleId: veh.id,
      sourceType: "usb_live",
      isSimulated: false,
      adapterName: "USB ELM327",
      clientRequestId: reqId,
      rpm: 760,
      batteryVoltage: "12.5 V",
      coolantTempC: 92,
      codes: [{ code: "P0300", severity: "warning" }],
    };
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/driver/scans`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${drv1.accessToken}`,
        },
        body: JSON.stringify(scanPayload),
      }),
      fetch(`${baseUrl}/driver/scans`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${drv1.accessToken}`,
        },
        body: JSON.stringify(scanPayload),
      }),
    ]);
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    const s1 = (await r1.json()) as {
      id: string;
      sourceType: string;
      verificationStatus: string;
      readings: { rpm: { value: number; unit: string } };
    };
    const s2 = (await r2.json()) as { id: string };
    assert.equal(s1.id, s2.id);
    assert.equal(s1.sourceType, "usb_live");
    assert.equal(s1.verificationStatus, "device_unverified");
    assert.equal(s1.readings.rpm.unit, "rpm");

    const legacySimulation = await fetch(`${baseUrl}/driver/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        ...scanPayload,
        clientRequestId: `${reqId}_simulation`,
        sourceType: "simulator",
        isSimulated: true,
      }),
    });
    assert.equal(legacySimulation.status, 400);
    assert.equal((await legacySimulation.json()).error, "SIMULATED_SCAN_DISABLED");

    // Distinct sources: JSON import, CSV import, Manual, and BLE Live (`device_unverified`)
    const jsonImportRes = await fetch(`${baseUrl}/driver/scans/import`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: veh.id,
        clientRequestId: `imp_json_${Date.now()}`,
        format: "json",
        rawContent: JSON.stringify({
          adapterName: "ELM327-JSON",
          telemetry: { rpm: 840, coolantTempC: 90, batteryVoltage: "12.7 V" },
          codes: [{ code: "P0171", severity: "info" }],
        }),
      }),
    });
    assert.equal(jsonImportRes.status, 201);
    const jsonScan = (await jsonImportRes.json()) as {
      sourceType: string;
      verificationStatus: string;
    };
    assert.equal(jsonScan.sourceType, "upload_json");
    assert.equal(jsonScan.verificationStatus, "user_reported");

    const bleLiveRes = await fetch(`${baseUrl}/driver/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: veh.id,
        sourceType: "ble_live",
        isSimulated: false,
        adapterName: "Veepeak BLE+",
        clientRequestId: `ble_live_${Date.now()}`,
        rpm: 790,
        batteryVoltage: "13.9 V",
        coolantTempC: 88,
        codes: [],
      }),
    });
    assert.equal(bleLiveRes.status, 201);
    const bleLive = (await bleLiveRes.json()) as {
      sourceType: string;
      verificationStatus: string;
      isSimulated: boolean;
    };
    assert.equal(bleLive.sourceType, "ble_live");
    assert.equal(bleLive.verificationStatus, "device_unverified");
    assert.equal(bleLive.isSimulated, false);

    // Export report & Driver 2 isolation
    const exportRes = await fetch(`${baseUrl}/driver/reports/${s1.id}/export`, {
      headers: { Authorization: `Bearer ${drv1.accessToken}` },
    });
    assert.equal(exportRes.status, 200);
    const exported = (await exportRes.json()) as {
      scan: { id: string; verificationStatus: string };
      findings: Array<{ code: string }>;
    };
    assert.equal(exported.scan.id, s1.id);
    assert.equal(exported.scan.verificationStatus, "device_unverified");
    assert.equal(exported.findings[0]?.code, "P0300");

    assert.equal(
      (
        await fetch(`${baseUrl}/driver/scans/${s1.id}`, {
          headers: { Authorization: `Bearer ${drv2.accessToken}` },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/driver/reports/${s1.id}/export`, {
          headers: { Authorization: `Bearer ${drv2.accessToken}` },
        })
      ).status,
      403,
    );
  });

  it("manages maintenance logs and date/mileage reminders with ownership enforcement", async () => {
    const drv1 = await registerDriver(baseUrl, "m1");
    const drv2 = await registerDriver(baseUrl, "m2");
    createdUserIds.push(drv1.user.id, drv2.user.id);

    const vRes = await fetch(`${baseUrl}/driver/vehicles`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        make: "Nissan",
        model: "Sunny N17",
        year: 2020,
        mileageKm: 54000,
        fuelType: { en: "Gasoline 92", ar: "بنزين ٩٢" },
        obdPaired: false,
      }),
    });
    const veh = (await vRes.json()) as { id: string };

    // Date reminder validation rejects impossible date like 2026-02-31
    const badDate = await fetch(`${baseUrl}/driver/maintenance/reminders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: veh.id,
        title: "Annual Inspection",
        triggerType: "date",
        dueDateIso: "2026-02-31",
      }),
    });
    assert.equal(badDate.status, 400);

    const goodDate = await fetch(`${baseUrl}/driver/maintenance/reminders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${drv1.accessToken}`,
      },
      body: JSON.stringify({
        vehicleId: veh.id,
        title: "Coolant flush",
        triggerType: "date",
        dueDateIso: "2027-01-15",
      }),
    });
    assert.equal(goodDate.status, 201);
    const rem = (await goodDate.json()) as { id: string; status: string };

    // Complete reminder & isolate against Driver 2
    assert.equal(
      (
        await fetch(`${baseUrl}/driver/maintenance/reminders/${rem.id}/complete`, {
          method: "POST",
          headers: { Authorization: `Bearer ${drv2.accessToken}` },
        })
      ).status,
      403,
    );

    const doneRes = await fetch(
      `${baseUrl}/driver/maintenance/reminders/${rem.id}/complete`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${drv1.accessToken}` },
      },
    );
    assert.equal(doneRes.status, 200);
    const doneRem = (await doneRes.json()) as { status: string };
    assert.equal(doneRem.status, "completed");
  });
});
