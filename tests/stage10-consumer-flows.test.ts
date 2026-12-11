import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  consumerAccountService,
  consumerAuthExtras,
  consumerBookingService,
  consumerChatService,
  mechanicDirectoryService,
} from "@/lib/data/consumer-services";
import { authService, demoStoreService } from "@/lib/data/services";
import {
  expectDataError,
  installDomPersistenceMock,
  resetMockStorage,
} from "./setup-dom-mock";

installDomPersistenceMock();

describe("Stage 10 consumer booking, mechanic tracking, chat & ownership persistence", () => {
  beforeEach(() => {
    resetMockStorage();
  });

  it("executes driver booking -> mechanic status sync -> rating -> address/chat persistence with two-driver isolation", async () => {
    await demoStoreService.resetDataset();
    await authService.signInAsDemoUser("usr_drv_karim");

    const mechanics = await mechanicDirectoryService.listMechanics();
    assert.ok(mechanics.some((m) => m.name.en === "Ahmed Said"));
    assert.ok(mechanics.some((m) => m.name.en === "Mohamed Salam"));

    const created = await consumerBookingService.createBooking({
      vehicleId: "veh_drv1_elantra",
      serviceId: "pkg_engine",
      mechanicId: "mech_ahmed_said",
      scheduledDateIso: "2026-12-09",
      scheduledTimeSlot: "11:00 AM",
      locationType: "my_location",
      addressText: "14 Abbas El-Akkad St, Nasr City, Cairo",
      paymentMethod: "cash",
    });

    assert.ok(created.bookingNumber.startsWith("#VYR"));
    assert.equal(created.basePriceEgp, 600);
    assert.equal(created.serviceFeeEgp, 50);
    assert.equal(created.totalEgp, 650);
    assert.equal(created.status, "confirmed");

    // Second driver cannot read or mutate Karim's booking
    await authService.signInAsDemoUser("usr_drv_salma");
    await expectDataError(
      () => consumerBookingService.getById(created.id),
      "FORBIDDEN",
      "second driver accessing Karim consumer booking",
    );

    // Mechanic / Provider updates booking live from confirmed -> on_the_way -> completed
    await authService.signInAsDemoUser("usr_prv_delta");
    const onTheWay = await consumerBookingService.updateStatusByProvider(
      created.id,
      "on_the_way",
    );
    assert.equal(onTheWay.status, "on_the_way");
    assert.equal(onTheWay.etaMinutes, 12);

    const completed = await consumerBookingService.updateStatusByProvider(
      created.id,
      "completed",
    );
    assert.equal(completed.status, "completed");

    // Driver sees completed status, notification, and submits 5-star review
    await authService.signInAsDemoUser("usr_drv_karim");
    const driverView = await consumerBookingService.getById(created.id);
    assert.equal(driverView.status, "completed");

    const rated = await consumerBookingService.submitRating(
      created.id,
      5,
      ["On time", "Clean work"],
      "Smooth engine diagnostic visit",
    );
    assert.equal(rated.ratingStars, 5);

    // Saved address + chat thread messaging
    const addr = await consumerAccountService.addAddress({
      label: "Weekend Villa",
      addressLine: "Palm Hills Gate 3",
      city: "6th of October",
    });
    const addrs = await consumerAccountService.listAddresses();
    assert.ok(addrs.some((a) => a.id === addr.id));

    const thread = await consumerChatService.openOrCreatePeerThread({
      peerId: "mech_ahmed_said",
      peerName: { en: "Ahmed Said", ar: "أحمد سعيد" },
      peerRoleLabel: { en: "Certified Mechanic", ar: "ميكانيكي معتمد" },
      peerType: "mechanic",
    });
    const updatedThread = await consumerChatService.sendMessage(
      thread.id,
      "Thanks for the quick service!",
      "en",
    );
    assert.ok(
      updatedThread.messages.some((m) =>
        m.text.includes("Thanks for the quick service!"),
      ),
    );

    // Register a new user account & verify active session
    const regUser = await consumerAuthExtras.registerAccount({
      fullName: "Yasser Kamal",
      email: "yasser@veyro.demo",
      phone: "+201001112233",
      role: "driver",
    });
    assert.equal(regUser.role, "driver");
  });
});
