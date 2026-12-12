import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, describe, it } from "node:test";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import { GlobalHttpExceptionFilter } from "../src/common/filters/http-exception.filter";
import { PrismaService } from "../src/prisma/prisma.service";

interface Session {
  accessToken: string;
  user: { id: string };
}

describe("PostgreSQL bookings and password recovery", () => {
  const deliveryCredential = "integration-delivery-token";
  const email = "recovery." + randomUUID() + "@veyro.demo";
  let app: NestExpressApplication;
  let gateway: Server;
  let prisma: PrismaService;
  let baseUrl: string;
  let testAccountId: string | undefined;
  let delivered: { recipient: string; resetUrl: string } | undefined;
  const bookingIds = new Set<string>();
  let addressId: string | undefined;

  before(async () => {
    gateway = createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      if (req.headers.authorization !== "Bearer " + deliveryCredential) {
        res.writeHead(401).end();
        return;
      }
      delivered = JSON.parse(body);
      res.writeHead(202).end();
    });
    await new Promise<void>((resolve) => gateway.listen(0, "127.0.0.1", resolve));
    const address = gateway.address();
    assert.ok(address && typeof address === "object");
    process.env.PASSWORD_RESET_CHANNEL = "smtp";
    process.env.PASSWORD_RESET_DELIVERY_URL = "http://127.0.0.1:" + address.port;
    process.env.PASSWORD_RESET_DELIVERY_TOKEN = deliveryCredential;
    process.env.PASSWORD_RESET_WEB_ORIGIN = "http://127.0.0.1:3100";
    process.env.AUTH_RATE_LIMIT_MAX = "100";
    process.env.ADMIN_ACCESS_NETWORKS = "192.0.2.0/24";
    const { AppModule } = await import("../src/app.module.js");
    app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });
    app.use(cookieParser());
    app.setGlobalPrefix("api/v1");
    app.useGlobalFilters(new GlobalHttpExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, "127.0.0.1");
    const apiAddress = app.getHttpServer().address();
    assert.ok(apiAddress && typeof apiAddress === "object");
    baseUrl = "http://127.0.0.1:" + apiAddress.port + "/api/v1";
    prisma = app.get(PrismaService);
  });

  after(async () => {
    if (prisma) {
      await prisma.consumerBooking.deleteMany({ where: { id: { in: [...bookingIds] } } });
      if (addressId) await prisma.savedAddress.deleteMany({ where: { id: addressId } });
      if (testAccountId) {
        await prisma.auditEvent.deleteMany({ where: { actorUserId: testAccountId } });
        await prisma.user.deleteMany({ where: { id: testAccountId } });
      }
    }
    gateway?.closeAllConnections();
    if (gateway) await new Promise<void>((resolve) => gateway.close(() => resolve()));
    app?.getHttpServer().closeAllConnections();
    await app?.close();
  });

  function request(path: string, method = "GET", data?: object, session?: Session) {
    return fetch(baseUrl + path, {
      method,
      headers: {
        ...(data ? { "Content-Type": "application/json" } : {}),
        ...(session ? { Authorization: "Bearer " + session.accessToken } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  async function login(identifier: string, password = process.env.DEV_SEED_PASSWORD ?? "VeyroDev!2026") {
    const response = await request("/auth/login", "POST", { identifier, password });
    assert.equal(response.status, 200);
    return await response.json() as Session;
  }

  it("persists one booking across retries, scopes each role and records transitions, addresses and messages", async () => {
    const driver = await login("karim@veyro.demo");
    const otherDriver = await login("salma@veyro.demo");
    const provider = await login("delta@veyro.demo");
    const otherProvider = await login("west@veyro.demo");
    const admin = await login("nadia@veyro.admin");
    const vehicles = await (await request("/driver/vehicles", "GET", undefined, driver)).json();
    const vehicle = vehicles[0] ?? vehicles.vehicles?.[0];
    assert.ok(vehicle?.id);

    const data = {
      requestId: randomUUID(),
      vehicleId: vehicle.id,
      serviceId: "svc_delta_1",
      scheduledDateIso: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
      scheduledTimeSlot: "12:00 PM",
      addressText: "Test booking address, Cairo",
      locationType: "my_location",
      paymentMethod: "cash",
    };
    const attempts = await Promise.all([
      request("/bookings", "POST", data, driver),
      request("/bookings", "POST", data, driver),
    ]);
    const results = await Promise.all(attempts.map(async (response) => {
      const record = await response.json();
      assert.equal(response.status, 201, JSON.stringify(record));
      bookingIds.add(record.id);
      return record;
    }));
    const booking = results[0];
    assert.equal(booking.status, "pending");
    assert.equal(booking.id, results[1].id);
    assert.equal(booking.providerOwnerUserId, provider.user.id);
    assert.equal(booking.totalEgp, booking.basePriceEgp + 50);
    assert.equal(await prisma.consumerBooking.count({ where: { id: booking.id } }), 1);
    const path = "/bookings/" + booking.id;
    assert.equal((await request(path, "GET", undefined, otherDriver)).status, 404);
    assert.equal((await request(path, "GET", undefined, otherProvider)).status, 404);
    assert.equal((await request(path, "GET", undefined, admin)).status, 200);
    const restricted = await request(path + "/status", "PATCH", { status: "confirmed" }, admin);
    assert.equal(restricted.status, 403);
    assert.equal((await restricted.json()).error, "ADMIN_ACCESS_POLICY_DENIED");
    assert.equal((await request(path + "/messages", "GET", undefined, admin)).status, 403);
    const availability = await request(`/bookings/availability?serviceId=${data.serviceId}&date=${data.scheduledDateIso}`, "GET", undefined, driver);
    assert.deepEqual((await availability.json()).unavailable, ["12:00 PM"]);
    assert.equal((await request("/bookings", "POST", { ...data, requestId: randomUUID() }, driver)).status, 409);
    assert.equal((await request(path + "/status", "PATCH", { status: "in_progress" }, driver)).status, 403);
    assert.equal((await request(path + "/status", "PATCH", { status: "completed" }, provider)).status, 409);
    assert.equal((await request(path + "/schedule", "PATCH", { scheduledDateIso: data.scheduledDateIso, scheduledTimeSlot: "1:00 PM" }, driver)).status, 200);

    assert.equal((await request(path + "/messages", "POST", { text: "Please bring the diagnostic scanner." }, driver)).status, 201);
    assert.equal((await request(path + "/messages", "POST", { text: "We will bring it." }, provider)).status, 201);
    assert.equal((await (await request(path + "/messages", "GET", undefined, driver)).json()).length, 2);
    assert.equal((await request(path + "/messages", "GET", undefined, otherDriver)).status, 404);
    assert.equal((await request(path + "/messages", "GET", undefined, otherProvider)).status, 404);

    const providerProfile = await prisma.providerProfile.findUniqueOrThrow({ where: { id: booking.mechanicId } });
    await prisma.providerProfile.update({ where: { id: providerProfile.id }, data: { suspended: true } });
    try {
      assert.equal((await request(path, "GET", undefined, provider)).status, 404);
      assert.equal((await request(path + "/messages", "GET", undefined, provider)).status, 404);
      assert.equal((await request(path, "GET", undefined, driver)).status, 200);
    } finally {
      await prisma.providerProfile.update({ where: { id: providerProfile.id }, data: { suspended: providerProfile.suspended } });
    }

    assert.equal((await request(path + "/status", "PATCH", { status: "confirmed" }, provider)).status, 200);
    assert.equal((await request(path + "/status", "PATCH", { status: "in_progress" }, provider)).status, 200);
    assert.equal((await request(path + "/status", "PATCH", { status: "completed" }, provider)).status, 200);
    assert.equal((await request(path + "/rating", "POST", { stars: 5, tags: ["On time"], comment: "Good work" }, driver)).status, 201);
    const persisted = await prisma.consumerBooking.findUniqueOrThrow({ where: { id: booking.id } });
    assert.equal(persisted.ratingStars, 5);
    assert.equal(persisted.status, "completed");
    for (const action of ["reject", "cancel"]) {
      const created = await request("/bookings", "POST", { ...data, requestId: randomUUID(), scheduledTimeSlot: "04:00 PM" }, driver);
      assert.equal(created.status, 201);
      const record = await created.json();
      bookingIds.add(record.id);
      const target = "/bookings/" + record.id;
      const result = action === "reject"
        ? await request(target + "/status", "PATCH", { status: "rejected" }, provider)
        : await request(target + "/cancel", "POST", { reason: "Test cancellation" }, driver);
      assert.equal((await result.json()).status, action === "reject" ? "rejected" : "cancelled");
    }

    const address = await request("/driver/consumer/addresses", "POST", {
      label: "Home", addressLine: data.addressText, city: "Cairo",
    }, driver);
    assert.equal(address.status, 201);
    addressId = (await address.json()).id;
    assert.equal((await request("/driver/consumer/addresses/" + addressId, "DELETE", undefined, otherDriver)).status, 404);
    const notifications = await (await request("/driver/consumer/notifications", "GET", undefined, driver)).json();
    const notification = notifications.find((item: { href: string }) => item.href.endsWith(booking.id));
    assert.ok(notification?.unread);
    assert.equal((await request("/driver/consumer/notifications/" + notification.id, "PATCH", {}, driver)).status, 200);
    assert.equal((await prisma.bookingNotification.findUniqueOrThrow({ where: { id: notification.id } })).unread, false);
  });

  it("delivers a single-use reset link, keeps the response generic and revokes existing sessions", async () => {
    const original = "TestPassword!2026";
    const changed = "NewPassword!2026";
    const register = await request("/auth/register", "POST", {
      fullName: "Recovery test", email, password: original, role: "driver",
    });
    assert.equal(register.status, 201);
    const session = await register.json() as Session;
    testAccountId = session.user.id;

    const withAccount = await request("/auth/forgot-password", "POST", { email, locale: "ar" });
    const withoutAccount = await request("/auth/forgot-password", "POST", { email: "unknown." + email, locale: "ar" });
    assert.equal(withAccount.status, 202);
    assert.equal(withoutAccount.status, 202);
    assert.deepEqual(await withAccount.json(), await withoutAccount.json());
    for (let attempt = 0; !delivered && attempt < 40; attempt++) await delay(50);
    assert.equal(delivered?.recipient, email);
    assert.ok(delivered?.resetUrl);
    const resetUrl = new URL(delivered.resetUrl);
    assert.equal(resetUrl.pathname, "/ar/auth");
    const token = resetUrl.hash.slice(1);
    assert.ok(token);
    const outcomes = await Promise.all([
      request("/auth/reset-password", "POST", { token, password: changed }),
      request("/auth/reset-password", "POST", { token, password: changed }),
    ]);
    assert.deepEqual(outcomes.map((response) => response.status).sort(), [200, 400]);
    assert.equal((await request("/auth/me", "GET", undefined, session)).status, 401);
    assert.equal((await request("/auth/login", "POST", { identifier: email, password: original })).status, 401);
    await login(email, changed);
  });

  it("persists driver-owned custom expense categories, creates expenses and preserves ownership", async () => {
    const driver = await login("karim@veyro.demo");
    const other = await login("salma@veyro.demo");
    const categoriesPath = "/driver/expenses/categories";
    const name = "  إكسسوارات خاصة " + randomUUID().slice(0, 8);
    const categoryResponse = await request(categoriesPath, "POST", { name }, driver);
    assert.equal(categoryResponse.status, 201);
    const category = await categoryResponse.json();
    let expenseId: string | undefined;
    try {
      const duplicate = await request(categoriesPath, "POST", { name: name.toUpperCase() }, driver);
      assert.equal((await duplicate.json()).id, category.id);
      const ownList = await (await request(categoriesPath, "GET", undefined, driver)).json();
      assert.ok(ownList.some((item: { id: string }) => item.id === category.id));
      const otherList = await (await request(categoriesPath, "GET", undefined, other)).json();
      assert.ok(!otherList.some((item: { id: string }) => item.id === category.id));

      const vehicles = await (await request("/driver/vehicles", "GET", undefined, driver)).json();
      const vehicle = vehicles[0] ?? vehicles.vehicles?.[0];
      const input = { amountPiastres: 12550, title: "اختبار المصاريف", spentOn: "2025-03-01", notes: "اختبار", category: "other" };
      const created = await request("/driver/expenses", "POST", { ...input, vehicleId: vehicle.id, customCategoryId: category.id }, driver);
      assert.equal(created.status, 201);
      const row = await created.json();
      expenseId = row.id;
      assert.equal(row.category, category.id);
      assert.equal(row.amountPiastres, 12550);
      assert.equal((await request("/driver/expenses/" + expenseId, "PUT", input, other)).status, 404);
      for (const builtin of ["jerrycan", "car_wash"]) {
        const update = await request("/driver/expenses/" + expenseId, "PUT", { ...input, category: builtin }, driver);
        assert.equal(update.status, 200);
        assert.equal((await update.json()).category, builtin);
      }
    } finally {
      if (expenseId) await prisma.vehicleExpense.deleteMany({ where: { id: expenseId } });
      await prisma.customExpenseCategory.deleteMany({ where: { id: category.id } });
    }
  });
});
