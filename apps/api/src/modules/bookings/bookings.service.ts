import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ConsumerBookingStatus, Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { PublicDirectoryService } from "../public-directory/public-directory.service";
import { bookingScope } from "./booking-access";
import type { BookingMessageDto, BookingRatingDto, BookingScheduleDto, BookingStatusDto, CancelBookingDto, CreateBookingDto, SavedAddressDto } from "./bookings.dto";

const bookingInclude = {
  vehicle: true, providerProfile: true,
  driver: { select: { displayNameEn: true, displayNameAr: true } },
} satisfies Prisma.ConsumerBookingInclude;
type Booking = Prisma.ConsumerBookingGetPayload<{ include: typeof bookingInclude }>;

function mapBooking(booking: Booking) {
  const { vehicle, providerProfile } = booking;
  return {
    id: booking.id,
    bookingNumber: booking.bookingNumber,
    driverUserId: booking.driverUserId,
    driverName: { en: booking.driver.displayNameEn, ar: booking.driver.displayNameAr },
    vehicleId: booking.vehicleId ?? "",
    vehicleLabel: booking.vehicleLabelSnapshot ?? (vehicle ? [vehicle.make, vehicle.model, vehicle.year].join(" ") : "—"),
    plateNumber: booking.vehicleLabelSnapshot ? (booking.plateNumberSnapshot ?? "—") : (vehicle?.plateNumber ?? "—"),
    serviceId: booking.serviceId ?? "",
    serviceTitle: { en: booking.serviceTitleEn, ar: booking.serviceTitleAr },
    mechanicId: booking.providerProfileId ?? "",
    mechanicName: { en: booking.mechanicNameEn, ar: booking.mechanicNameAr },
    providerOwnerUserId: providerProfile?.ownerUserId,
    scheduledDateIso: booking.scheduledDateIso,
    scheduledTimeSlot: booking.scheduledTimeSlot,
    locationType: booking.locationType,
    addressText: booking.addressText,
    locationNotes: booking.locationNotes ?? undefined,
    paymentMethod: booking.paymentMethod,
    cardLast4: booking.cardLast4 ?? undefined,
    basePriceEgp: booking.basePriceEgp,
    serviceFeeEgp: booking.serviceFeeEgp,
    totalEgp: booking.totalEgp,
    status: booking.status,
    etaMinutes: booking.etaMinutes ?? undefined,
    cancelReason: booking.cancelReason ?? undefined,
    ratingStars: booking.ratingStars ?? undefined,
    ratingTags: booking.ratingTags,
    ratingComment: booking.ratingComment ?? undefined,
    createdAt: booking.createdAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
  };
}

function validateSchedule(dto: BookingScheduleDto) {
  const date = new Date(dto.scheduledDateIso + "T00:00:00Z");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dto.scheduledDateIso || dto.scheduledDateIso < today || !dto.scheduledTimeSlot.trim()) {
    throw new BadRequestException({
      error: "INVALID_BOOKING_SCHEDULE",
      localizedMessage: { en: "Choose a current or future date and a time slot.", ar: "اختر تاريخ اليوم أو تاريخًا قادمًا وموعدًا مناسبًا." },
    });
  }
}

const statusTitle = {
  pending: { en: "Booking request sent", ar: "تم إرسال طلب الحجز" },
  rejected: { en: "Booking request declined", ar: "تم رفض طلب الحجز" },
  confirmed: { en: "Booking confirmed", ar: "تم تأكيد الحجز" },
  on_the_way: { en: "The workshop is on the way", ar: "الفني في الطريق إليك" },
  in_progress: { en: "Service in progress", ar: "الخدمة قيد التنفيذ" },
  completed: { en: "Service completed", ar: "اكتملت الخدمة" },
  cancelled: { en: "Booking cancelled", ar: "تم إلغاء الحجز" },
};

async function notifyDriver(tx: Prisma.TransactionClient, booking: Booking) {
  const title = statusTitle[booking.status];
  await tx.bookingNotification.create({
    data: {
      userId: booking.driverUserId,
      bookingId: booking.id,
      titleEn: title.en + " " + booking.bookingNumber,
      titleAr: title.ar + " " + booking.bookingNumber,
      bodyEn: booking.serviceTitleEn,
      bodyAr: booking.serviceTitleAr,
    },
  });
}

@Injectable()
export class BookingsService {
  constructor(private readonly prisma: PrismaService, private readonly directory: PublicDirectoryService) {}

  async availability(serviceId: string, date: string) {
    if (typeof serviceId !== "string" || !serviceId || serviceId.length > 100 ||
        typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException("Choose a service and date.");
    }
    validateSchedule({ scheduledDateIso: date, scheduledTimeSlot: "availability" });
    const service = await this.directory.getPublishedServiceById(serviceId);
    const taken = await this.prisma.consumerBooking.findMany({
      where: {
        providerProfileId: service.providerProfile.id, scheduledDateIso: date,
        status: { in: ["pending", "confirmed", "on_the_way", "in_progress"] },
      },
      select: { scheduledTimeSlot: true },
    });
    return { unavailable: [...new Set(taken.map((booking) => booking.scheduledTimeSlot))] };
  }

  private async reserveSlot(
    tx: Prisma.TransactionClient, providerId: string, dto: BookingScheduleDto, ignoreId?: string,
  ) {
    await tx.$queryRaw`SELECT id FROM "ProviderProfile" WHERE id = ${providerId} FOR UPDATE`;
    const conflict = await tx.consumerBooking.findFirst({
      where: {
        providerProfileId: providerId, scheduledDateIso: dto.scheduledDateIso,
        scheduledTimeSlot: dto.scheduledTimeSlot.trim(),
        status: { in: ["pending", "confirmed", "on_the_way", "in_progress"] },
        ...(ignoreId ? { id: { not: ignoreId } } : {}),
      },
      select: { id: true },
    });
    if (conflict) throw new ConflictException({
      error: "BOOKING_SLOT_UNAVAILABLE",
      localizedMessage: { en: "This time is already booked. Choose another time.", ar: "الموعد محجوز. اختر موعدًا تاني." },
    });
  }

  async list(actor: AuthenticatedAccount) {
    const bookings = await this.prisma.consumerBooking.findMany({
      where: bookingScope(actor, "view"),
      include: bookingInclude,
      orderBy: { createdAt: "desc" },
    });
    return bookings.map(mapBooking);
  }

  private async findRecord(
    actor: AuthenticatedAccount, id: string, db: Prisma.TransactionClient = this.prisma,
    action: Parameters<typeof bookingScope>[1] = "view",
  ) {
    const booking = await db.consumerBooking.findFirst({
      where: { AND: [{ id }, bookingScope(actor, action)] },
      include: bookingInclude,
    });
    if (!booking) throw new NotFoundException("Booking not found.");
    return booking;
  }

  async find(actor: AuthenticatedAccount, id: string) {
    return mapBooking(await this.findRecord(actor, id));
  }

  async create(actor: AuthenticatedAccount, dto: CreateBookingDto) {
    const findPrevious = () => dto.requestId
      ? this.prisma.consumerBooking.findUnique({
          where: { driverUserId_requestId: { driverUserId: actor.id, requestId: dto.requestId } },
          include: bookingInclude,
        })
      : null;
    const previous = await findPrevious();
    if (previous) return mapBooking(previous);
    validateSchedule(dto);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const vehicle = await tx.vehicle.findFirst({ where: { id: dto.vehicleId, ownerUserId: actor.id } });
        if (!vehicle) throw new NotFoundException("Vehicle not found.");
        const listing = await this.directory.getPublishedServiceById(dto.serviceId, tx);
        await this.reserveSlot(tx, listing.providerProfile.id, dto);
        const address = dto.locationType === "workshop"
          ? listing.providerProfile.addressSummary.en || listing.providerProfile.workshopName.en
          : dto.addressText.trim();
        if (!address) throw new BadRequestException("Enter your service address.");
        const serviceFeeEgp = 50;
        const booking = await tx.consumerBooking.create({
          data: {
            driverUserId: actor.id,
            vehicleId: vehicle.id,
            vehicleLabelSnapshot: [vehicle.make, vehicle.model, vehicle.year].join(" "),
            plateNumberSnapshot: vehicle.plateNumber,
            serviceId: listing.id,
            requestId: dto.requestId,
            status: "pending",
            bookingNumber: "#VYR" + randomBytes(8).toString("hex").toUpperCase(),
            providerProfileId: listing.providerProfile.id,
            serviceTitleEn: listing.titleSnapshot.en,
            serviceTitleAr: listing.titleSnapshot.ar,
            mechanicNameEn: listing.providerProfile.workshopName.en,
            mechanicNameAr: listing.providerProfile.workshopName.ar,
            scheduledDateIso: dto.scheduledDateIso,
            scheduledTimeSlot: dto.scheduledTimeSlot.trim(),
            locationType: dto.locationType,
            addressText: address,
            locationNotes: dto.locationNotes?.trim() || undefined,
            paymentMethod: dto.paymentMethod,
            basePriceEgp: listing.priceEgpSnapshot,
            serviceFeeEgp,
            totalEgp: listing.priceEgpSnapshot + serviceFeeEgp,
          },
          include: bookingInclude,
        });
        await notifyDriver(tx, booking);
        return mapBooking(booking);
      });
    } catch (error) {
      if (error instanceof ConflictException || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
        const saved = await findPrevious();
        if (saved) return mapBooking(saved);
      }
      throw error;
    }
  }

  private async update(
    actor: AuthenticatedAccount,
    id: string,
    action: "driver_update" | "advance",
    allowed: ConsumerBookingStatus[],
    data: Prisma.ConsumerBookingUpdateManyMutationInput,
    notify: boolean,
    schedule?: BookingScheduleDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.findRecord(actor, id, tx, action);
      if (schedule && current.providerProfileId) await this.reserveSlot(tx, current.providerProfileId, schedule, id);
      const changed = await tx.consumerBooking.updateMany({
        where: { AND: [{ id, status: { in: allowed } }, bookingScope(actor, action)] },
        data,
      });
      if (changed.count !== 1) throw new ConflictException({
        error: "BOOKING_STATUS_CHANGED",
        localizedMessage: {
          en: "This action is unavailable for the current booking status. Reload and try again.",
          ar: "هذا الإجراء غير متاح لحالة الحجز الحالية. حدّث الصفحة وحاول مرة أخرى.",
        },
      });
      const booking = await this.findRecord(actor, id, tx);
      if (notify) await notifyDriver(tx, booking);
      return mapBooking(booking);
    });
  }

  reschedule(actor: AuthenticatedAccount, id: string, dto: BookingScheduleDto) {
    validateSchedule(dto);
    return this.update(actor, id, "driver_update", ["pending", "confirmed"], {
      status: "pending",
      scheduledDateIso: dto.scheduledDateIso,
      scheduledTimeSlot: dto.scheduledTimeSlot.trim(),
    }, false, dto);
  }

  cancel(actor: AuthenticatedAccount, id: string, dto: CancelBookingDto) {
    return this.update(actor, id, "driver_update", ["pending", "confirmed", "on_the_way"], {
      status: "cancelled",
      cancelReason: dto.reason?.trim(),
      etaMinutes: null,
    }, true);
  }

  advance(actor: AuthenticatedAccount, id: string, dto: BookingStatusDto) {
    const previous: Record<BookingStatusDto["status"], ConsumerBookingStatus[]> = {
      confirmed: ["pending"],
      rejected: ["pending"],
      on_the_way: ["confirmed"],
      in_progress: ["confirmed", "on_the_way"],
      completed: ["in_progress"],
    };
    return this.update(actor, id, "advance", previous[dto.status], { status: dto.status }, true);
  }

  rate(actor: AuthenticatedAccount, id: string, dto: BookingRatingDto) {
    return this.update(actor, id, "driver_update", ["completed"], {
      ratingStars: dto.stars,
      ratingTags: dto.tags,
      ratingComment: dto.comment.trim(),
    }, false);
  }

  async messages(actor: AuthenticatedAccount, id: string) {
    await this.findRecord(actor, id, this.prisma, "message");
    return this.prisma.bookingMessage.findMany({
      where: { bookingId: id, booking: bookingScope(actor, "message") },
      select: { id: true, senderUserId: true, text: true, createdAt: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  }

  async send(actor: AuthenticatedAccount, id: string, dto: BookingMessageDto) {
    const text = dto.text.trim();
    if (!text) throw new BadRequestException("Enter a message.");
    return this.prisma.$transaction(async (tx) => {
      await this.findRecord(actor, id, tx, "message");
      return tx.bookingMessage.create({
        data: { bookingId: id, text, senderUserId: actor.id },
        select: { id: true, senderUserId: true, text: true, createdAt: true },
      });
    });
  }

  addresses(actor: AuthenticatedAccount) {
    return this.prisma.savedAddress.findMany({
      where: { ownerUserId: actor.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
  }

  saveAddress(actor: AuthenticatedAccount, dto: SavedAddressDto) {
    const label = dto.label.trim();
    const addressLine = dto.addressLine.trim();
    const city = dto.city.trim();
    if (!label || !addressLine || !city) throw new BadRequestException("Enter a label, address and city.");
    return this.prisma.savedAddress.create({
      data: { ownerUserId: actor.id, label, addressLine, city, notes: dto.notes?.trim() },
    });
  }

  async deleteAddress(actor: AuthenticatedAccount, id: string) {
    const deleted = await this.prisma.savedAddress.deleteMany({ where: { id, ownerUserId: actor.id } });
    if (!deleted.count) throw new NotFoundException("Address not found.");
    return { ok: true };
  }

  async notifications(actor: AuthenticatedAccount) {
    const notifications = await this.prisma.bookingNotification.findMany({
      where: { userId: actor.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return notifications.map((item) => ({
      id: item.id,
      userId: item.userId,
      title: { en: item.titleEn, ar: item.titleAr },
      body: { en: item.bodyEn, ar: item.bodyAr },
      category: "booking",
      unread: item.unread,
      href: "/driver/bookings/" + item.bookingId,
      createdAt: item.createdAt,
    }));
  }

  async markRead(actor: AuthenticatedAccount, id?: string) {
    await this.prisma.bookingNotification.updateMany({
      where: { userId: actor.id, id, unread: true },
      data: { unread: false },
    });
    return { ok: true };
  }
}
