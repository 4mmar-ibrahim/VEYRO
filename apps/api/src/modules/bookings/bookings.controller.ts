import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { AdminAccess } from "../auth/guards/admin-access.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { BookingMessageDto, BookingRatingDto, BookingScheduleDto, BookingStatusDto, CancelBookingDto, CreateBookingDto, SavedAddressDto } from "./bookings.dto";
import { BookingsService } from "./bookings.service";

@Roles("driver", "provider")
@Controller("bookings")
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Roles("driver", "provider", "admin", "owner")
  @Get()
  list(@CurrentUser() actor: AuthenticatedAccount) {
    return this.bookings.list(actor);
  }

  @Roles("driver")
  @Get("availability")
  availability(@Query("serviceId") serviceId: string, @Query("date") date: string) {
    return this.bookings.availability(serviceId, date);
  }

  @Roles("driver")
  @Post()
  create(@CurrentUser() actor: AuthenticatedAccount, @Body() dto: CreateBookingDto) {
    return this.bookings.create(actor, dto);
  }

  @Roles("driver", "provider", "admin", "owner")
  @Get(":id")
  find(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string) {
    return this.bookings.find(actor, id);
  }

  @Roles("driver")
  @Patch(":id/schedule")
  schedule(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string, @Body() dto: BookingScheduleDto) {
    return this.bookings.reschedule(actor, id, dto);
  }

  @Roles("driver")
  @Post(":id/cancel")
  cancel(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string, @Body() dto: CancelBookingDto) {
    return this.bookings.cancel(actor, id, dto);
  }

  @Roles("provider", "admin", "owner")
  @AdminAccess("admin:manage_bookings")
  @Patch(":id/status")
  status(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string, @Body() dto: BookingStatusDto) {
    return this.bookings.advance(actor, id, dto);
  }

  @Roles("driver")
  @Post(":id/rating")
  rate(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string, @Body() dto: BookingRatingDto) {
    return this.bookings.rate(actor, id, dto);
  }

  @Get(":id/messages")
  messages(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string) {
    return this.bookings.messages(actor, id);
  }

  @Post(":id/messages")
  send(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string, @Body() dto: BookingMessageDto) {
    return this.bookings.send(actor, id, dto);
  }
}

@Roles("driver")
@Controller("driver/consumer")
export class DriverAccountController {
  constructor(private readonly bookings: BookingsService) {}

  @Get("addresses")
  addresses(@CurrentUser() actor: AuthenticatedAccount) {
    return this.bookings.addresses(actor);
  }

  @Post("addresses")
  saveAddress(@CurrentUser() actor: AuthenticatedAccount, @Body() dto: SavedAddressDto) {
    return this.bookings.saveAddress(actor, dto);
  }

  @Delete("addresses/:id")
  deleteAddress(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string) {
    return this.bookings.deleteAddress(actor, id);
  }

  @Get("notifications")
  notifications(@CurrentUser() actor: AuthenticatedAccount) {
    return this.bookings.notifications(actor);
  }

  @Patch("notifications")
  markAllRead(@CurrentUser() actor: AuthenticatedAccount) {
    return this.bookings.markRead(actor);
  }

  @Patch("notifications/:id")
  markRead(@CurrentUser() actor: AuthenticatedAccount, @Param("id") id: string) {
    return this.bookings.markRead(actor, id);
  }
}
