import { BadRequestException, Body, Controller, Delete, Get, Header, NotFoundException, Param, Put } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import type { AppEnv } from "../../config/env";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { decryptPrivateText, encryptPrivateText } from "./vin-crypto.util";

class VehicleRegistrationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  number!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  authority?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  issuedOn?: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  expiresOn!: string;
}

function validDate(value: string) {
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

@Roles("driver")
@Controller("driver/vehicles/:vehicleId/registration")
export class VehicleRegistrationController {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService<AppEnv, true>) {}

  private secret(vehicleId: string) {
    return `vehicle-registration:v1:${vehicleId}:${this.config.get("VIN_ENCRYPTION_KEY", { infer: true })}`;
  }

  @Get()
  @Header("Cache-Control", "no-store")
  async read(@CurrentUser() actor: AuthenticatedAccount, @Param("vehicleId") vehicleId: string) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, ownerUserId: actor.id },
      select: { registration: { select: { encryptedData: true } } },
    });
    if (!vehicle) throw new NotFoundException("Vehicle not found.");
    const registration = vehicle.registration
      ? JSON.parse(decryptPrivateText(vehicle.registration.encryptedData, this.secret(vehicleId))) as VehicleRegistrationDto
      : null;
    return { registration };
  }

  @Put()
  @Header("Cache-Control", "no-store")
  async save(@CurrentUser() actor: AuthenticatedAccount, @Param("vehicleId") vehicleId: string, @Body() dto: VehicleRegistrationDto) {
    const number = dto.number.trim();
    if (!number || !validDate(dto.expiresOn) ||
        (dto.issuedOn != null && (!validDate(dto.issuedOn) || dto.issuedOn > dto.expiresOn))) {
      throw new BadRequestException({
        error: "INVALID_VEHICLE_REGISTRATION",
        localizedMessage: {
          en: "Enter a license number and valid dates. Expiry must be on or after the issue date.",
          ar: "أدخل رقم الرخصة وتواريخ صحيحة. تاريخ الانتهاء لازم يكون في أو بعد تاريخ الإصدار.",
        },
      });
    }
    const registration = { number, authority: dto.authority?.trim() || undefined, issuedOn: dto.issuedOn ?? undefined, expiresOn: dto.expiresOn };
    const encryptedData = encryptPrivateText(JSON.stringify(registration), this.secret(vehicleId));
    await this.prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.findFirst({ where: { id: vehicleId, ownerUserId: actor.id }, select: { id: true } });
      if (!vehicle) throw new NotFoundException("Vehicle not found.");
      await tx.vehicleRegistration.upsert({
        where: { vehicleId },
        create: { vehicleId, encryptedData },
        update: { encryptedData },
      });
    });
    return { registration };
  }

  @Delete()
  @Header("Cache-Control", "no-store")
  async remove(@CurrentUser() actor: AuthenticatedAccount, @Param("vehicleId") vehicleId: string) {
    const removed = await this.prisma.vehicleRegistration.deleteMany({ where: { vehicleId, vehicle: { ownerUserId: actor.id } } });
    if (!removed.count) throw new NotFoundException("Vehicle registration not found.");
    return { registration: null };
  }
}
