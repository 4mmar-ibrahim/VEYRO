import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { GlobalHttpExceptionFilter } from "../src/common/filters/http-exception.filter";
import { PrismaService } from "../src/prisma/prisma.service";

test("persists isolated support conversations and lets support staff reply", async () => {
  const { AppModule } = await import("../src/app.module.js");
  const app = await NestFactory.create(AppModule, { logger: false });
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.setGlobalPrefix("api/v1");
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  const prisma = app.get(PrismaService);
  const ids: string[] = [];
  const password = "SupportIntegration!2026";
  const driverPath = "/driver/support/messages";
  const adminPath = "/admin/support/threads";

  function api(path: string, token?: string, body?: object) {
    return fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async function account(name: string) {
    const email = "qa.support." + randomUUID() + "@example.com";
    const response = await api("/auth/register", undefined, { fullName: name, email, password, role: "driver" });
    assert.equal(response.status, 201);
    const payload = await response.json() as { accessToken: string; user: { id: string } };
    ids.push(payload.user.id);
    return { ...payload, email, id: payload.user.id };
  }

  try {
    assert.equal((await api(driverPath)).status, 401);
    const first = await account("Support QA First");
    const second = await account("Support QA Second");
    const staff = await account("Support QA Admin");
    await prisma.user.update({ where: { id: staff.id }, data: { role: "admin" } });
    const login = await api("/auth/login", undefined, { identifier: staff.email, password, portal: "admin" });
    assert.equal(login.status, 200);
    const { accessToken: staffToken } = await login.json() as { accessToken: string };

    assert.deepEqual(await (await api(driverPath, first.accessToken)).json(), { messages: [], hasOlder: false });
    const sends = await Promise.all([
      api(driverPath, first.accessToken, { text: "First customer, message one." }),
      api(driverPath, first.accessToken, { text: "First customer, message two." }),
      api(driverPath, second.accessToken, { text: "Second customer only." }),
    ]);
    assert.deepEqual(sends.map((result) => result.status), [201, 201, 201]);
    assert.equal(await prisma.supportThread.count({ where: { customerId: { in: [first.id, second.id] } } }), 2);
    assert.equal((await api(adminPath, first.accessToken)).status, 403);
    assert.equal((await api(driverPath, first.accessToken, { text: "   " })).status, 400);
    assert.equal((await api(driverPath, first.accessToken, { text: "x".repeat(2001) })).status, 400);
    const inbox = await (await api(adminPath + "?search=Support%20QA%20First", staffToken)).json();
    assert.deepEqual(inbox.threads.map((thread: { customerId: string }) => thread.customerId), [first.id]);

    const firstThread = adminPath + "/" + first.id + "/messages";
    const secondThread = adminPath + "/" + second.id + "/messages";
    assert.equal((await api(firstThread, second.accessToken)).status, 403);
    assert.equal((await api(firstThread, staffToken, { text: "Private reply for the first customer." })).status, 201);
    const firstMessages = (await (await api(driverPath, first.accessToken)).json()).messages;
    const secondMessages = (await (await api(driverPath, second.accessToken)).json()).messages;
    assert.equal(firstMessages.length, 3);
    assert.equal(firstMessages[2].fromSupport, true);
    assert.equal(firstMessages[2].text, "Private reply for the first customer.");
    assert.equal(secondMessages.length, 1);
    assert.equal(secondMessages[0].text, "Second customer only.");
    assert.deepEqual((await (await api(secondThread, staffToken)).json()).messages, secondMessages);
    const older = await (await api(driverPath + "?before=" + firstMessages[2].id, first.accessToken)).json();
    assert.equal(older.messages.length, 2);
  } finally {
    try {
      await prisma.auditEvent.deleteMany({ where: { actorUserId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    } finally {
      app.getHttpServer().closeAllConnections();
      await app.close();
    }
  }
});
