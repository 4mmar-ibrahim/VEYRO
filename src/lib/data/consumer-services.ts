import {
  mapApiUserToDemoUser,
  updateCurrentProfileApi,
  veyroHttpRequest,
} from "./http-client";
import { assertDemoModeForFeature, isApiMode } from "./repository-mode";
import {
  assertActorActive,
  assertActorPermission,
  assertResourceOwnership,
  DataLayerError,
} from "./rules";
import {
  readDemoSession,
  readDemoStore,
  writeDemoSession,
  writeDemoStore,
} from "./store";
import type {
  ChatThreadRecord,
  ConsumerBookingRecord,
  ConsumerBookingStatus,
  ConsumerServicePackage,
  DemoStoreSchema,
  DemoUser,
  MechanicProfileRecord,
  SavedAddressRecord,
  SavedPaymentCardRecord,
  UserNotificationRecord,
  VeyroRole,
} from "@/types/veyro";

function getActiveActor(store: DemoStoreSchema): DemoUser | null {
  assertDemoModeForFeature("consumer-services");
  const session = readDemoSession();
  if (!session) return null;
  const user = store.users.find((u) => u.id === session.userId);
  return user && user.active ? user : null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export const mechanicDirectoryService = {
  async listMechanics(): Promise<MechanicProfileRecord[]> {
    const store = readDemoStore();
    return [...(store.mechanics ?? [])].sort(
      (a, b) => a.distanceKm - b.distanceKm,
    );
  },

  async getMechanicById(id: string): Promise<MechanicProfileRecord> {
    const store = readDemoStore();
    const match = (store.mechanics ?? []).find((m) => m.id === id);
    if (!match) {
      throw new DataLayerError("NOT_FOUND", {
        en: "Mechanic profile not found.",
        ar: "لم يتم العثور على ملف الميكانيكي.",
      });
    }
    return match;
  },

  async listServicePackages(): Promise<ConsumerServicePackage[]> {
    const store = readDemoStore();
    return store.servicePackages ?? [];
  },
};

export interface BookingMessage {
  id: string;
  senderUserId: string;
  text: string;
  createdAt: string;
}

export interface CreateConsumerBookingInput {
  requestId?: string;
  vehicleId: string;
  serviceId: string;
  mechanicId: string;
  scheduledDateIso: string;
  scheduledTimeSlot: string;
  locationType: "my_location" | "workshop";
  addressText: string;
  locationNotes?: string;
  paymentMethod: "cash" | "card";
  cardLast4?: string;
}

function bookingPath(id: string) {
  return "/bookings/" + encodeURIComponent(id);
}

export const consumerBookingService = {
  async unavailableSlots(serviceId: string, date: string): Promise<string[]> {
    const params = new URLSearchParams({ serviceId, date });
    const response = await veyroHttpRequest<{ unavailable: string[] }>("/bookings/availability?" + params, { cache: "no-store" });
    return response.unavailable;
  },

  async listForAdministration(): Promise<ConsumerBookingRecord[]> {
    if (isApiMode()) return veyroHttpRequest("/bookings", { cache: "no-store" });
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorPermission(actor, "admin:read_ops");
    return store.consumerBookings ?? [];
  },
  listMessages(id: string): Promise<BookingMessage[]> {
    return veyroHttpRequest(bookingPath(id) + "/messages");
  },

  sendMessage(id: string, text: string): Promise<BookingMessage> {
    return veyroHttpRequest(bookingPath(id) + "/messages", {
      method: "POST",
      body: JSON.stringify({ text }),
    });
  },

  async listForCurrentDriver(): Promise<ConsumerBookingRecord[]> {
    if (isApiMode()) {
      return veyroHttpRequest("/bookings", { cache: "no-store" });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorPermission(actor, "driver:read_own");
    return (store.consumerBookings ?? [])
      .filter((b) => b.driverUserId === actor.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async listForCurrentProvider(): Promise<ConsumerBookingRecord[]> {
    if (isApiMode()) {
      return veyroHttpRequest("/bookings", { cache: "no-store" });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorPermission(actor, "provider:read_own");
    const all = store.consumerBookings ?? [];
    // Show requests routed to this provider OR unassigned mechanic queue so demo works smoothly
    return all
      .filter(
        (b) =>
          !b.providerOwnerUserId ||
          b.providerOwnerUserId === actor.id,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async getById(bookingId: string): Promise<ConsumerBookingRecord> {
    if (isApiMode()) {
      return veyroHttpRequest(bookingPath(bookingId), { cache: "no-store" });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    const record = (store.consumerBookings ?? []).find(
      (b) => b.id === bookingId,
    );
    if (!record) {
      throw new DataLayerError("NOT_FOUND", {
        en: "Booking not found.",
        ar: "لم يتم العثور على الحجز.",
      });
    }
    if (actor.role === "driver") {
      assertResourceOwnership(actor, record.driverUserId);
    }
    return record;
  },

  async createBooking(
    input: CreateConsumerBookingInput,
  ): Promise<ConsumerBookingRecord> {
    if (isApiMode()) {
      const { vehicleId, serviceId, requestId, scheduledDateIso, scheduledTimeSlot, locationType, addressText, locationNotes, paymentMethod } = input;
      return veyroHttpRequest("/bookings", {
        method: "POST",
        body: JSON.stringify({ vehicleId, serviceId, requestId, scheduledDateIso, scheduledTimeSlot, locationType, addressText, locationNotes, paymentMethod }),
      });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorPermission(actor, "driver:write_own");

    const vehicle = store.vehicles.find((v) => v.id === input.vehicleId);
    if (!vehicle) {
      throw new DataLayerError("VALIDATION", {
        en: "Please choose a valid vehicle.",
        ar: "يرجى اختيار مركبة صالحة.",
      });
    }
    assertResourceOwnership(actor, vehicle.ownerUserId);

    if (!input.addressText.trim()) {
      throw new DataLayerError("VALIDATION", {
        en: "Service location address is required.",
        ar: "عنوان موقع الخدمة مطلوب.",
      });
    }

    const pkg = (store.servicePackages ?? []).find(
      (s) => s.id === input.serviceId,
    );
    const publishedSvc = store.services.find((s) => s.id === input.serviceId);
    const mechanic =
      (store.mechanics ?? []).find((m) => m.id === input.mechanicId) ??
      (store.mechanics ?? [])[0];

    const serviceTitle = pkg?.title ??
      publishedSvc?.title ?? { en: "Vehicle Service", ar: "صيانة المركبة" };
    const basePriceEgp = pkg?.fromPriceEgp ?? publishedSvc?.priceEgp ?? 550;
    const serviceFeeEgp = 50;
    const totalEgp = basePriceEgp + serviceFeeEgp;
    const timestamp = nowIso();
    const existingCount = (store.consumerBookings ?? []).length;
    const bookingNumber = `#VYR${1025 + existingCount}`;

    const booking: ConsumerBookingRecord = {
      id: makeId("cbkg"),
      bookingNumber,
      driverUserId: actor.id,
      vehicleId: vehicle.id,
      vehicleLabel: `${vehicle.makeModel} ${vehicle.year}`.trim(),
      plateNumber: vehicle.plateNumber || "—",
      serviceId: input.serviceId,
      serviceTitle,
      mechanicId: mechanic?.id ?? "mech_ahmed_said",
      mechanicName: mechanic?.name ?? { en: "Ahmed Said", ar: "أحمد سعيد" },
      providerOwnerUserId: mechanic?.ownerUserId ?? "usr_prv_delta",
      scheduledDateIso: input.scheduledDateIso,
      scheduledTimeSlot: input.scheduledTimeSlot,
      locationType: input.locationType,
      addressText: input.addressText.trim(),
      locationNotes: input.locationNotes?.trim() || undefined,
      paymentMethod: input.paymentMethod,
      cardLast4:
        input.paymentMethod === "card" ? input.cardLast4 || "4242" : undefined,
      basePriceEgp,
      serviceFeeEgp,
      totalEgp,
      status: "confirmed",
      etaMinutes: 18,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    const notif: UserNotificationRecord = {
      id: makeId("notif"),
      userId: actor.id,
      title: {
        en: `Booking confirmed ${bookingNumber}`,
        ar: `تم تأكيد الحجز ${bookingNumber}`,
      },
      body: {
        en: `${serviceTitle.en} scheduled for ${input.scheduledDateIso} at ${input.scheduledTimeSlot}.`,
        ar: `${serviceTitle.ar} مجدولة ليوم ${input.scheduledDateIso} الساعة ${input.scheduledTimeSlot}.`,
      },
      category: "booking",
      unread: true,
      href: `/driver/bookings/${booking.id}`,
      createdAt: timestamp,
    };

    writeDemoStore({
      ...store,
      consumerBookings: [booking, ...(store.consumerBookings ?? [])],
      notifications: [notif, ...(store.notifications ?? [])],
    });

    return booking;
  },

  async rescheduleBooking(
    bookingId: string,
    scheduledDateIso: string,
    scheduledTimeSlot: string,
  ): Promise<ConsumerBookingRecord> {
    if (isApiMode()) {
      return veyroHttpRequest(bookingPath(bookingId) + "/schedule", { method: "PATCH", body: JSON.stringify({ scheduledDateIso, scheduledTimeSlot }) });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorPermission(actor, "driver:write_own");
    const bookings = store.consumerBookings ?? [];
    const idx = bookings.findIndex((b) => b.id === bookingId);
    const existing = idx !== -1 ? bookings[idx] : undefined;
    if (!existing) {
      throw new DataLayerError("NOT_FOUND", {
        en: "Booking not found.",
        ar: "الحجز غير موجود.",
      });
    }
    assertResourceOwnership(actor, existing.driverUserId);
    if (existing.status === "completed" || existing.status === "cancelled") {
      throw new DataLayerError("VALIDATION", {
        en: "Only active bookings can be rescheduled.",
        ar: "يمكن تعديل موعد الحجوزات النشطة فقط.",
      });
    }
    const updated: ConsumerBookingRecord = {
      ...existing,
      scheduledDateIso,
      scheduledTimeSlot,
      updatedAt: nowIso(),
    };
    const next = [...bookings];
    next[idx] = updated;
    writeDemoStore({ ...store, consumerBookings: next });
    return updated;
  },

  async cancelBooking(
    bookingId: string,
    reason: string,
  ): Promise<ConsumerBookingRecord> {
    if (isApiMode()) {
      return veyroHttpRequest(bookingPath(bookingId) + "/cancel", { method: "POST", body: JSON.stringify({ reason }) });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorPermission(actor, "driver:write_own");
    const bookings = store.consumerBookings ?? [];
    const idx = bookings.findIndex((b) => b.id === bookingId);
    const existing = idx !== -1 ? bookings[idx] : undefined;
    if (!existing) {
      throw new DataLayerError("NOT_FOUND", {
        en: "Booking not found.",
        ar: "الحجز غير موجود.",
      });
    }
    assertResourceOwnership(actor, existing.driverUserId);
    const updated: ConsumerBookingRecord = {
      ...existing,
      status: "cancelled",
      cancelReason: reason.trim() || "Schedule changed",
      updatedAt: nowIso(),
    };
    const next = [...bookings];
    next[idx] = updated;
    writeDemoStore({ ...store, consumerBookings: next });
    return updated;
  },

  async updateStatusByProvider(
    bookingId: string,
    nextStatus: Exclude<ConsumerBookingStatus, "cancelled">,
  ): Promise<ConsumerBookingRecord> {
    if (isApiMode()) {
      return veyroHttpRequest(bookingPath(bookingId) + "/status", { method: "PATCH", body: JSON.stringify({ status: nextStatus }) });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    const isStaff = actor?.role === "admin" || actor?.role === "owner";
    assertActorPermission(actor, isStaff ? "admin:read_ops" : "provider:write_own");
    const bookings = store.consumerBookings ?? [];
    const idx = bookings.findIndex((b) => b.id === bookingId);
    const existing = idx !== -1 ? bookings[idx] : undefined;
    if (!existing) {
      throw new DataLayerError("NOT_FOUND", {
        en: "Booking not found.",
        ar: "الحجز غير موجود.",
      });
    }
    if (!isStaff && existing.providerOwnerUserId) assertResourceOwnership(actor, existing.providerOwnerUserId);
    const etaMinutes =
      nextStatus === "on_the_way"
        ? 12
        : nextStatus === "in_progress"
          ? 0
          : undefined;
    const updated: ConsumerBookingRecord = {
      ...existing,
      status: nextStatus,
      etaMinutes,
      updatedAt: nowIso(),
    };

    const statusLabelEn: Record<Exclude<ConsumerBookingStatus, "cancelled">, string> = {
      pending: "Awaiting confirmation",
      rejected: "Booking declined",
      confirmed: "Booking confirmed",
      on_the_way: "Mechanic is on the way",
      in_progress: "Service in progress",
      completed: "Service completed — receipt ready",
    };
    const statusLabelAr: Record<Exclude<ConsumerBookingStatus, "cancelled">, string> = {
      pending: "في انتظار التأكيد",
      rejected: "تم رفض الحجز",
      confirmed: "تم تأكيد الحجز",
      on_the_way: "الميكانيكي في الطريق إليك",
      in_progress: "الخدمة قيد التنفيذ الآن",
      completed: "اكتملت الخدمة — الفاتورة جاهزة",
    };

    const notif: UserNotificationRecord = {
      id: makeId("notif"),
      userId: updated.driverUserId,
      title: {
        en: `${updated.bookingNumber}: ${statusLabelEn[nextStatus]}`,
        ar: `${updated.bookingNumber}: ${statusLabelAr[nextStatus]}`,
      },
      body: {
        en: `${updated.mechanicName.en} updated your ${updated.serviceTitle.en} booking.`,
        ar: `قام ${updated.mechanicName.ar} بتحديث حالة طلب ${updated.serviceTitle.ar}.`,
      },
      category: "booking",
      unread: true,
      href: `/driver/bookings/${updated.id}`,
      createdAt: nowIso(),
    };

    const next = [...bookings];
    next[idx] = updated;
    writeDemoStore({
      ...store,
      consumerBookings: next,
      notifications: [notif, ...(store.notifications ?? [])],
    });
    return updated;
  },

  async submitRating(
    bookingId: string,
    stars: number,
    tags: string[],
    comment: string,
  ): Promise<ConsumerBookingRecord> {
    if (isApiMode()) {
      return veyroHttpRequest(bookingPath(bookingId) + "/rating", { method: "POST", body: JSON.stringify({ stars, tags, comment }) });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorPermission(actor, "driver:write_own");
    const bookings = store.consumerBookings ?? [];
    const idx = bookings.findIndex((b) => b.id === bookingId);
    const existing = idx !== -1 ? bookings[idx] : undefined;
    if (!existing) {
      throw new DataLayerError("NOT_FOUND", {
        en: "Booking not found.",
        ar: "الحجز غير موجود.",
      });
    }
    assertResourceOwnership(actor, existing.driverUserId);
    const updated: ConsumerBookingRecord = {
      ...existing,
      ratingStars: Math.max(1, Math.min(5, Math.round(stars))),
      ratingTags: tags,
      ratingComment: comment.trim(),
      updatedAt: nowIso(),
    };
    const next = [...bookings];
    next[idx] = updated;
    writeDemoStore({ ...store, consumerBookings: next });
    return updated;
  },
};

export const consumerAccountService = {
  async listAddresses(): Promise<SavedAddressRecord[]> {
    if (isApiMode()) {
      return veyroHttpRequest("/driver/consumer/addresses", { cache: "no-store" });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    return (store.savedAddresses ?? []).filter(
      (a) => a.ownerUserId === actor.id,
    );
  },

  async addAddress(input: {
    label: string;
    addressLine: string;
    city: string;
    notes?: string;
  }): Promise<SavedAddressRecord> {
    if (isApiMode()) {
      return veyroHttpRequest("/driver/consumer/addresses", { method: "POST", body: JSON.stringify({ label: input.label, addressLine: input.addressLine, city: input.city, notes: input.notes }) });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    if (!input.addressLine.trim() || !input.city.trim()) {
      throw new DataLayerError("VALIDATION", {
        en: "Address and city are required.",
        ar: "العنوان والمدينة مطلوبان.",
      });
    }
    const existing = (store.savedAddresses ?? []).filter(
      (a) => a.ownerUserId === actor.id,
    );
    const created: SavedAddressRecord = {
      id: makeId("addr"),
      ownerUserId: actor.id,
      label: input.label.trim() || "Home",
      addressLine: input.addressLine.trim(),
      city: input.city.trim(),
      notes: input.notes?.trim() || undefined,
      isDefault: existing.length === 0,
      createdAt: nowIso(),
    };
    writeDemoStore({
      ...store,
      savedAddresses: [created, ...(store.savedAddresses ?? [])],
    });
    return created;
  },

  async deleteAddress(addressId: string): Promise<void> {
    if (isApiMode()) {
      await veyroHttpRequest("/driver/consumer/addresses/" + encodeURIComponent(addressId), { method: "DELETE" });
      return;
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    const all = store.savedAddresses ?? [];
    const target = all.find((a) => a.id === addressId);
    if (!target) return;
    assertResourceOwnership(actor, target.ownerUserId);
    writeDemoStore({
      ...store,
      savedAddresses: all.filter((a) => a.id !== addressId),
    });
  },

  async listCards(): Promise<SavedPaymentCardRecord[]> {
    if (isApiMode()) {
      return [];
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    return (store.savedCards ?? []).filter((c) => c.ownerUserId === actor.id);
  },

  async addCard(input: {
    brand: "Visa" | "Mastercard" | "Meeza";
    holderName: string;
    cardNumber: string;
    expiry: string;
  }): Promise<SavedPaymentCardRecord> {
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    const digits = input.cardNumber.replace(/\D/g, "");
    if (digits.length < 4) {
      throw new DataLayerError("VALIDATION", {
        en: "Enter at least the last 4 digits of your demo card.",
        ar: "أدخل آخر 4 أرقام على الأقل للبطاقة التجريبية.",
      });
    }
    const last4 = digits.slice(-4);
    const created: SavedPaymentCardRecord = {
      id: makeId("card"),
      ownerUserId: actor.id,
      brand: input.brand,
      holderName: input.holderName.trim() || actor.displayName.en,
      last4,
      expiry: input.expiry.trim() || "12/29",
      isDefault: false,
    };
    writeDemoStore({
      ...store,
      savedCards: [created, ...(store.savedCards ?? [])],
    });
    return created;
  },

  async deleteCard(cardId: string): Promise<void> {
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    const all = store.savedCards ?? [];
    const target = all.find((c) => c.id === cardId);
    if (!target) return;
    assertResourceOwnership(actor, target.ownerUserId);
    writeDemoStore({
      ...store,
      savedCards: all.filter((c) => c.id !== cardId),
    });
  },

  async listNotifications(): Promise<UserNotificationRecord[]> {
    if (isApiMode()) {
      return veyroHttpRequest("/driver/consumer/notifications", { cache: "no-store" });
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    if (!actor) return [];
    return (store.notifications ?? [])
      .filter((n) => n.userId === actor.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async markNotificationRead(notificationId: string): Promise<void> {
    if (isApiMode()) {
      await veyroHttpRequest("/driver/consumer/notifications/" + encodeURIComponent(notificationId), { method: "PATCH" });
      return;
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    if (!actor) return;
    writeDemoStore({
      ...store,
      notifications: (store.notifications ?? []).map((n) =>
        n.userId === actor.id && n.id === notificationId
          ? { ...n, unread: false }
          : n,
      ),
    });
  },

  async markAllNotificationsRead(): Promise<void> {
    if (isApiMode()) {
      await veyroHttpRequest("/driver/consumer/notifications", { method: "PATCH" });
      return;
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    if (!actor) return;
    writeDemoStore({
      ...store,
      notifications: (store.notifications ?? []).map((n) =>
        n.userId === actor.id ? { ...n, unread: false } : n,
      ),
    });
  },

  async updateProfile(input: {
    nameEn: string;
    nameAr: string;
    governorateEn: string;
    governorateAr: string;
  }): Promise<DemoUser> {
    if (isApiMode()) {
      const updated = await updateCurrentProfileApi({
        displayNameEn: input.nameEn,
        displayNameAr: input.nameAr || input.nameEn,
        governorateEn: input.governorateEn,
        governorateAr: input.governorateAr || input.governorateEn,
      });
      return mapApiUserToDemoUser(updated.user);
    }
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    if (!input.nameEn.trim()) {
      throw new DataLayerError("VALIDATION", {
        en: "Full name cannot be empty.",
        ar: "الاسم الكامل مطلوب.",
      });
    }
    const initials = input.nameEn
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "V")
      .join("");
    const updatedUser: DemoUser = {
      ...actor,
      displayName: {
        en: input.nameEn.trim(),
        ar: input.nameAr.trim() || input.nameEn.trim(),
      },
      governorate: {
        en: input.governorateEn.trim() || actor.governorate.en,
        ar: input.governorateAr.trim() || actor.governorate.ar,
      },
      avatarInitials: initials || actor.avatarInitials,
    };
    writeDemoStore({
      ...store,
      users: store.users.map((u) => (u.id === actor.id ? updatedUser : u)),
    });
    return updatedUser;
  },
};

export const consumerChatService = {
  async listThreads(): Promise<ChatThreadRecord[]> {
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    const mine = (store.chatThreads ?? []).filter(
      (t) => t.ownerUserId === actor.id,
    );
    if (mine.length > 0) {
      return [...mine].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    // Seed starter AI + Support threads for newly registered or alternate users
    const starter: ChatThreadRecord[] = [
      {
        id: makeId("thr"),
        ownerUserId: actor.id,
        peerId: "veyro_ai",
        peerName: { en: "VEYRO AI Assistant", ar: "مساعد VEYRO الذكي" },
        peerRoleLabel: { en: "Diagnostic Guidance", ar: "توجيه الأعطال" },
        peerType: "ai",
        unreadCount: 0,
        updatedAt: nowIso(),
        messages: [
          {
            id: makeId("msg"),
            senderType: "ai",
            senderName: { en: "VEYRO AI", ar: "مساعد VEYRO" },
            text: "Hello! Share any fault code or symptom and I will guide you cleanly.",
            createdAt: nowIso(),
          },
        ],
      },
      {
        id: makeId("thr"),
        ownerUserId: actor.id,
        peerId: "veyro_support",
        peerName: { en: "VEYRO Support", ar: "دعم VEYRO" },
        peerRoleLabel: { en: "24/7 Care Team", ar: "فريق الدعم" },
        peerType: "support",
        unreadCount: 0,
        updatedAt: nowIso(),
        messages: [
          {
            id: makeId("msg"),
            senderType: "peer",
            senderName: { en: "VEYRO Support", ar: "دعم VEYRO" },
            text: "Need help with a booking or workshop? Message us right here.",
            createdAt: nowIso(),
          },
        ],
      },
    ];
    writeDemoStore({
      ...store,
      chatThreads: [...starter, ...(store.chatThreads ?? [])],
    });
    return starter;
  },

  async openOrCreatePeerThread(peer: {
    peerId: string;
    peerName: { en: string; ar: string };
    peerRoleLabel: { en: string; ar: string };
    peerType: "mechanic" | "support" | "ai";
  }): Promise<ChatThreadRecord> {
    const threads = await this.listThreads();
    const existing = threads.find((t) => t.peerId === peer.peerId);
    if (existing) return existing;

    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    const created: ChatThreadRecord = {
      id: makeId("thr"),
      ownerUserId: actor.id,
      peerId: peer.peerId,
      peerName: peer.peerName,
      peerRoleLabel: peer.peerRoleLabel,
      peerType: peer.peerType,
      unreadCount: 0,
      updatedAt: nowIso(),
      messages: [
        {
          id: makeId("msg"),
          senderType: peer.peerType === "ai" ? "ai" : "peer",
          senderName: peer.peerName,
          text:
            peer.peerType === "mechanic"
              ? `Hi! I'm ${peer.peerName.en}. Tell me about your vehicle issue or booking time.`
              : `Connected to ${peer.peerName.en}. How can we assist you?`,
          createdAt: nowIso(),
        },
      ],
    };
    writeDemoStore({
      ...store,
      chatThreads: [created, ...(store.chatThreads ?? [])],
    });
    return created;
  },

  async sendMessage(
    threadId: string,
    text: string,
    locale: "en" | "ar",
  ): Promise<ChatThreadRecord> {
    const store = readDemoStore();
    const actor = getActiveActor(store);
    assertActorActive(actor);
    const trimmed = text.trim();
    if (!trimmed) {
      throw new DataLayerError("VALIDATION", {
        en: "Message text cannot be empty.",
        ar: "لا يمكن إرسال رسالة فارغة.",
      });
    }
    const threads = store.chatThreads ?? [];
    const idx = threads.findIndex((t) => t.id === threadId);
    const thread = idx !== -1 ? threads[idx] : undefined;
    if (!thread) {
      throw new DataLayerError("NOT_FOUND", {
        en: "Conversation thread not found.",
        ar: "المحادثة غير موجودة.",
      });
    }
    assertResourceOwnership(actor, thread.ownerUserId);
    const stamp = nowIso();
    const userMsg = {
      id: makeId("msg"),
      senderType: "user" as const,
      senderName: actor.displayName,
      text: trimmed,
      createdAt: stamp,
    };

    // Provide an instant helpful local demo auto-reply so the user experiences a live 2-way conversation
    let replyText = "";
    if (thread.peerType === "ai") {
      replyText =
        locale === "ar"
          ? "تم استلام سؤالك (مساعد VEYRO التجريبي): راجع رموز الأعطال، وإذا استمر التحذير ننصح بحجز فحص OBD-II أو مراجعة أقرب ميكانيكي معتمد."
          : "VEYRO Assistant (Demo Guidance): Inspect the related sensor/fluid level first, avoid high-RPM driving if a warning light flashes, and book a certified mechanic check if the symptom persists.";
    } else if (thread.peerType === "support") {
      replyText =
        locale === "ar"
          ? "فريق دعم VEYRO استلم رسالتك وسنتابع طلبك فوراً."
          : "VEYRO Support received your message. Our care coordinator has logged this request in your demo session.";
    } else {
      replyText =
        locale === "ar"
          ? `تم استلام رسالتك لدى ${thread.peerName.ar}. سأراجع تفاصيل مركبتك والرد عليك خلال دقائق.`
          : `Message delivered to ${thread.peerName.en}. Confirmed in your active demo thread.`;
    }

    const replyMsg = {
      id: makeId("msg"),
      senderType: thread.peerType === "ai" ? ("ai" as const) : ("peer" as const),
      senderName: thread.peerName,
      text: replyText,
      createdAt: stamp,
    };

    const updated: ChatThreadRecord = {
      ...thread,
      unreadCount: 0,
      updatedAt: stamp,
      messages: [...thread.messages, userMsg, replyMsg],
    };

    const next = [...threads];
    next[idx] = updated;
    writeDemoStore({ ...store, chatThreads: next });
    return updated;
  },
};

export const consumerAuthExtras = {
  async registerAccount(input: {
    fullName: string;
    email: string;
    phone: string;
    role: VeyroRole;
  }): Promise<DemoUser> {
    const store = readDemoStore();
    if (!input.fullName.trim() || !input.email.trim()) {
      throw new DataLayerError("VALIDATION", {
        en: "Full name and email are required.",
        ar: "الاسم الكامل والبريد الإلكتروني مطلوبان.",
      });
    }
    const cleanHandle = input.email.includes("@")
      ? `@${(input.email.split("@")[0] ?? "user").toLowerCase()}`
      : `@${input.email.toLowerCase().replace(/\s+/g, ".")}`;

    const existing = store.users.find(
      (u) => u.handle.toLowerCase() === cleanHandle,
    );
    if (existing) {
      const session = {
        userId: existing.id,
        role: existing.role,
        issuedAt: nowIso(),
      };
      writeDemoSession(session);
      return existing;
    }

    const initials = input.fullName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "V")
      .join("");

    const newUserId = makeId("usr");
    const newUser: DemoUser = {
      id: newUserId,
      role: input.role,
      displayName: {
        en: input.fullName.trim(),
        ar: input.fullName.trim(),
      },
      handle: cleanHandle,
      avatarInitials: initials || "VU",
      governorate: { en: "Cairo", ar: "القاهرة" },
      providerProfileId: undefined,
      summaryHint: {
        en: input.phone ? `Phone: ${input.phone}` : "Registered demo account",
        ar: input.phone ? `الهاتف: ${input.phone}` : "حساب تجريبي مسجل",
      },
      active: true,
    };

    writeDemoStore({
      ...store,
      users: [newUser, ...store.users],
    });
    writeDemoSession({
      userId: newUser.id,
      role: newUser.role,
      issuedAt: nowIso(),
    });
    return newUser;
  },

  async switchToRoleAccount(role: VeyroRole): Promise<DemoUser> {
    const store = readDemoStore();
    const defaultUserByRole: Record<VeyroRole, string> = {
      driver: "usr_drv_karim",
      provider: "usr_prv_delta",
      admin: "usr_adm_nadia",
      owner: "usr_own_tarek",
    };
    const match =
      store.users.find((u) => u.id === defaultUserByRole[role] && u.active) ??
      store.users.find((u) => u.role === role && u.active);
    if (!match) {
      throw new DataLayerError("NOT_FOUND", {
        en: "No active account available for this role.",
        ar: "لا يوجد حساب نشط لهذا الدور.",
      });
    }
    writeDemoSession({
      userId: match.id,
      role: match.role,
      issuedAt: nowIso(),
    });
    return match;
  },
};
