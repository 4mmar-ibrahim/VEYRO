import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  Prisma,
  ReminderStatus,
  ReminderTriggerType,
  type DiagnosticKnowledgeEntry,
  type DiagnosticScan,
  type DiagnosticScanCode,
  type DriverPreference,
  type MaintenanceRecord,
  type MaintenanceReminder,
  type PlatformSetting,
  type Vehicle,
} from "@prisma/client";
import type { AppEnv } from "../../config/env";
import { PrismaService } from "../../prisma/prisma.service";
import {
  assertResourceOwnership,
  type AuthenticatedAccount,
} from "../auth/auth.types";
import {
  buildEnrichedDtcCode,
  deriveScanStatusFromCodes,
  deriveVerificationStatusFromSource,
  normalizeAndValidateReadings,
  parseRawDiagnosticUploadOnServer,
  type StructuredDiagnosticReadings,
} from "./dtc-catalog.util";
import type {
  CreateDiagnosticScanDto,
  CreateMaintenanceRecordDto,
  CreateMaintenanceReminderDto,
  CreateOrUpdateVehicleDto,
  ImportRawDiagnosticScanDto,
  UpdateDriverPreferencesDto,
  UpdateMaintenanceRecordDto,
  UpdateMaintenanceReminderDto,
} from "./dto/driver.dto";
import { processVinInput } from "./vin-crypto.util";

type ScanWithCodes = DiagnosticScan & { codes: DiagnosticScanCode[] };

function isValidCalendarIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

@Injectable()
export class DriverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  async verifyAccessSummary(actor: AuthenticatedAccount) {
    const ownedVehicleCount = await this.prisma.vehicle.count({
      where: { ownerUserId: actor.id },
    });
    return {
      ok: true,
      workspace: "driver",
      actorUserId: actor.id,
      role: actor.role,
      ownedVehicleCount,
    };
  }

  async getWorkspace(actor: AuthenticatedAccount) {
    const [userRow, ownedVehicles, ownedScans, settings, pref] =
      await Promise.all([
        this.prisma.user.findUnique({
          where: { id: actor.id },
          select: { activeVehicleId: true },
        }),
        this.prisma.vehicle.findMany({
          where: { ownerUserId: actor.id },
          orderBy: { createdAt: "asc" },
        }),
        this.prisma.diagnosticScan.findMany({
          where: { ownerUserId: actor.id },
          include: { codes: true },
          orderBy: { createdAt: "desc" },
        }),
        this.prisma.platformSetting.findFirst(),
        this.prisma.driverPreference.findUnique({
          where: { userId: actor.id },
        }),
      ]);

    const mappedScans = ownedScans.map((scan) => this.mapScan(scan));
    const vehiclesWithScan = ownedVehicles.map((vehicle) =>
      this.attachLatestScan(vehicle, mappedScans),
    );

    const activeVehicleId =
      userRow?.activeVehicleId &&
      ownedVehicles.some((v) => v.id === userRow.activeVehicleId)
        ? userRow.activeVehicleId
        : (ownedVehicles[0]?.id ?? null);

    return {
      ownerUser: this.mapActorUser(actor),
      activeVehicleId,
      vehicles: vehiclesWithScan,
      scanHistory: mappedScans,
      platformSettings: this.mapPlatformSettings(settings),
      preferences: this.mapPreferences(actor.id, pref),
    };
  }

  async listVehicles(actor: AuthenticatedAccount) {
    const [vehicles, scans] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: { ownerUserId: actor.id },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.diagnosticScan.findMany({
        where: { ownerUserId: actor.id },
        include: { codes: true },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    const mappedScans = scans.map((scan) => this.mapScan(scan));
    return vehicles.map((vehicle) =>
      this.attachLatestScan(vehicle, mappedScans),
    );
  }

  async getVehicleById(actor: AuthenticatedAccount, vehicleId: string) {
    const vehicle = await this.requireOwnedVehicle(actor, vehicleId);
    const [userRow, ownedVehicles, vehicleScans, pref] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { activeVehicleId: true },
      }),
      this.prisma.vehicle.findMany({
        where: { ownerUserId: actor.id },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      }),
      this.prisma.diagnosticScan.findMany({
        where: { vehicleId: vehicle.id, ownerUserId: actor.id },
        include: { codes: true },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.driverPreference.findUnique({
        where: { userId: actor.id },
      }),
    ]);

    const mappedScans = vehicleScans.map((scan) => this.mapScan(scan));
    const effectiveActiveId =
      userRow?.activeVehicleId &&
      ownedVehicles.some((v) => v.id === userRow.activeVehicleId)
        ? userRow.activeVehicleId
        : (ownedVehicles[0]?.id ?? null);

    return {
      ownerUser: this.mapActorUser(actor),
      vehicle: this.attachLatestScan(vehicle, mappedScans),
      scans: mappedScans,
      isActive: effectiveActiveId === vehicle.id,
      preferences: this.mapPreferences(actor.id, pref),
    };
  }

  async createVehicle(
    actor: AuthenticatedAccount,
    dto: CreateOrUpdateVehicleDto,
  ) {
    const settings = await this.prisma.platformSetting.findFirst();
    const maxVehicles = settings?.maxVehiclesPerDriver ?? 5;

    const vinKey = this.configService.get("VIN_ENCRYPTION_KEY", { infer: true });
    const rawVin = dto.vin ?? dto.vinMasked;
    const { vinMasked, vinEncrypted } = processVinInput(rawVin, vinKey);

    const make = dto.make.trim();
    const model = dto.model.trim();
    const makeModel = `${make} ${model}`.trim();

    const created = await this.prisma.$transaction(async (tx) => {
      await this.lockGarage(tx, actor.id);
      const existingOwned = await tx.vehicle.findMany({
        where: { ownerUserId: actor.id },
      });
      if (existingOwned.length >= maxVehicles) {
        throw new ConflictException({
          error: "VEHICLE_LIMIT_REACHED",
          message: `Vehicle limit reached (${maxVehicles} max per driver under platform settings).`,
        });
      }

      this.assertUniqueVehicle(dto, existingOwned);

      const vehicle = await tx.vehicle.create({
        data: {
          ownerUserId: actor.id,
          nickname: dto.nickname?.trim() || null,
          make,
          model,
          makeModel,
          year: dto.year,
          trim: dto.trim?.trim() || null,
          plateNumber: dto.plateNumber?.trim() || null,
          vinMasked,
          vinEncrypted,
          vinKeyVersion: 1,
          mileageKm: dto.mileageKm,
          fuelTypeEn: dto.fuelType.en.trim(),
          fuelTypeAr: dto.fuelType.ar.trim(),
          obdPaired: dto.obdPaired,
        },
      });

      const currentUser = await tx.user.findUnique({
        where: { id: actor.id },
        select: { activeVehicleId: true },
      });
      const currentActiveValid =
        currentUser?.activeVehicleId &&
        existingOwned.some((v) => v.id === currentUser.activeVehicleId);

      if (dto.setAsActive || !currentActiveValid) {
        await tx.user.update({
          where: { id: actor.id },
          data: { activeVehicleId: vehicle.id },
        });
      }

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.vehicle_created",
          targetType: "vehicle",
          targetId: vehicle.id,
          summaryEn: `Added ${vehicle.makeModel} (${vehicle.year}) to garage`,
          summaryAr: `إضافة ${vehicle.makeModel} (${vehicle.year}) إلى المرآب`,
        },
      });

      return vehicle;
    });

    return this.mapVehicle(created);
  }

  async updateVehicle(
    actor: AuthenticatedAccount,
    vehicleId: string,
    dto: CreateOrUpdateVehicleDto,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockGarage(tx, actor.id);
      const existing = await this.requireOwnedVehicle(actor, vehicleId, tx);
      const otherVehicles = await tx.vehicle.findMany({
        where: { ownerUserId: actor.id, id: { not: existing.id } },
      });
      this.assertUniqueVehicle(dto, otherVehicles, existing);

      const vinKey = this.configService.get("VIN_ENCRYPTION_KEY", { infer: true });
      const rawVin = dto.vin ?? dto.vinMasked;
      const { vinMasked, vinEncrypted } = processVinInput(
        rawVin,
        vinKey,
        existing.vinMasked,
        existing.vinEncrypted,
      );

      const make = dto.make.trim();
      const model = dto.model.trim();
      const makeModel = `${make} ${model}`.trim();

      const vehicle = await tx.vehicle.update({
        where: { id: existing.id },
        data: {
          nickname: dto.nickname?.trim() || null,
          make,
          model,
          makeModel,
          year: dto.year,
          trim: dto.trim?.trim() || null,
          plateNumber: dto.plateNumber?.trim() || null,
          vinMasked,
          vinEncrypted,
          mileageKm: dto.mileageKm,
          fuelTypeEn: dto.fuelType.en.trim(),
          fuelTypeAr: dto.fuelType.ar.trim(),
          obdPaired: dto.obdPaired,
        },
      });

      if (dto.setAsActive) {
        await tx.user.update({
          where: { id: actor.id },
          data: { activeVehicleId: vehicle.id },
        });
      }

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.vehicle_updated",
          targetType: "vehicle",
          targetId: vehicle.id,
          summaryEn: `Updated ${vehicle.makeModel} details`,
          summaryAr: `تحديث بيانات ${vehicle.makeModel}`,
        },
      });

      return vehicle;
    });

    return this.mapVehicle(updated);
  }

  async setActiveVehicle(actor: AuthenticatedAccount, vehicleId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lockGarage(tx, actor.id);
      const vehicle = await this.requireOwnedVehicle(actor, vehicleId, tx);
      await tx.user.update({
        where: { id: actor.id },
        data: { activeVehicleId: vehicle.id },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.active_vehicle_changed",
          targetType: "vehicle",
          targetId: vehicle.id,
          summaryEn: `Selected ${vehicle.makeModel} as active vehicle`,
          summaryAr: `تحديد ${vehicle.makeModel} كمركبة نشطة`,
        },
      });
    });

    return { activeVehicleId: vehicleId };
  }

  async removeVehicle(actor: AuthenticatedAccount, vehicleId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockGarage(tx, actor.id);
      const vehicle = await this.requireOwnedVehicle(actor, vehicleId, tx);
      const [removedScanCount, removedMaintenanceRecordCount, removedMaintenanceReminderCount] =
        await Promise.all([
          tx.diagnosticScan.count({
            where: { vehicleId: vehicle.id, ownerUserId: actor.id },
          }),
          tx.maintenanceRecord.count({
            where: { vehicleId: vehicle.id, ownerUserId: actor.id },
          }),
          tx.maintenanceReminder.count({
            where: { vehicleId: vehicle.id, ownerUserId: actor.id },
          }),
        ]);

      await tx.consumerBooking.updateMany({
        where: { vehicleId: vehicle.id, vehicleLabelSnapshot: null },
        data: {
          vehicleLabelSnapshot: [vehicle.make, vehicle.model, vehicle.year].join(" "),
          plateNumberSnapshot: vehicle.plateNumber,
        },
      });
      await tx.vehicle.delete({
        where: { id: vehicle.id },
      });

      const [remainingVehicles, currentUser] = await Promise.all([
        tx.vehicle.findMany({
          where: { ownerUserId: actor.id },
          orderBy: { createdAt: "asc" },
          select: { id: true },
        }),
        tx.user.findUnique({
          where: { id: actor.id },
          select: { activeVehicleId: true },
        }),
      ]);

      const currentActive = currentUser?.activeVehicleId ?? null;
      const nextActiveVehicleId =
        currentActive === vehicle.id ||
        !remainingVehicles.some((v) => v.id === currentActive)
          ? (remainingVehicles[0]?.id ?? null)
          : currentActive;

      await tx.user.update({
        where: { id: actor.id },
        data: { activeVehicleId: nextActiveVehicleId },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.vehicle_removed",
          targetType: "vehicle",
          targetId: vehicle.id,
          summaryEn: `Removed ${vehicle.makeModel} (${removedScanCount} scan(s), ${removedMaintenanceRecordCount} record(s), ${removedMaintenanceReminderCount} reminder(s))`,
          summaryAr: `حذف ${vehicle.makeModel} (${removedScanCount} فحص، ${removedMaintenanceRecordCount} سجل صيانة، ${removedMaintenanceReminderCount} تذكير)`,
        },
      });

      return {
        removedVehicleId: vehicle.id,
        removedScanCount,
        removedMaintenanceRecordCount,
        removedMaintenanceReminderCount,
        nextActiveVehicleId,
      };
    });
  }

  async listScans(actor: AuthenticatedAccount, vehicleId?: string) {
    if (vehicleId) {
      await this.requireOwnedVehicle(actor, vehicleId);
    }
    const scans = await this.prisma.diagnosticScan.findMany({
      where: {
        ownerUserId: actor.id,
        ...(vehicleId ? { vehicleId } : {}),
      },
      include: { codes: true },
      orderBy: { createdAt: "desc" },
    });
    return scans.map((scan) => this.mapScan(scan));
  }

  async saveDiagnosticScan(
    actor: AuthenticatedAccount,
    dto: CreateDiagnosticScanDto,
  ) {
    const vehicle = await this.requireOwnedVehicle(actor, dto.vehicleId);
    const clientRequestId = dto.clientRequestId.trim();

    const existing = await this.prisma.diagnosticScan.findUnique({
      where: {
        ownerUserId_clientRequestId: {
          ownerUserId: actor.id,
          clientRequestId,
        },
      },
      include: { codes: true },
    });
    if (existing) {
      return this.mapScan(existing);
    }

    if (dto.isSimulated || dto.sourceType === "simulator" || dto.sourceType === "ble_simulated") {
      throw new BadRequestException({
        error: "SIMULATED_SCAN_DISABLED",
        message: "New simulated scans are disabled.",
      });
    }
    const { verificationStatus, isSimulated } =
      deriveVerificationStatusFromSource(dto.sourceType);
    const normalizedReadings = normalizeAndValidateReadings({
      rpm: dto.rpm,
      batteryVoltage: dto.batteryVoltage,
      coolantTempC: dto.coolantTempC,
    });

    // Reject duplicate DTC entries within one scan payload
    const normalizedCodesSeen = new Set<string>();
    const requestedCodes: string[] = [];
    for (const item of dto.codes) {
      const normalized = item.code.trim().toUpperCase();
      if (normalizedCodesSeen.has(normalized)) {
        throw new BadRequestException({
          error: "DUPLICATE_DTC_CODE",
          message: `Duplicate DTC code "${normalized}" in scan payload.`,
        });
      }
      normalizedCodesSeen.add(normalized);
      requestedCodes.push(normalized);
    }

    const knowledgeRows =
      requestedCodes.length > 0
        ? await this.prisma.diagnosticKnowledgeEntry.findMany({
            where: { code: { in: requestedCodes }, active: true },
          })
        : [];
    const knowledgeMap = new Map<string, DiagnosticKnowledgeEntry>(
      knowledgeRows.map((entry) => [entry.code.toUpperCase(), entry]),
    );

    const enrichedCodes = dto.codes.map((entry) =>
      buildEnrichedDtcCode(
        entry.code,
        entry.severity,
        entry.description,
        knowledgeMap,
      ),
    );
    const derived = deriveScanStatusFromCodes(
      enrichedCodes.map((c) => c.severity),
      isSimulated,
    );

    const now = new Date();
    const scannedAtEn = `${now.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
    })} · Today`;
    const scannedAtAr = `${now.toLocaleTimeString("ar-EG", {
      hour: "2-digit",
      minute: "2-digit",
    })} · اليوم`;

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const scan = await tx.diagnosticScan.create({
          data: {
            vehicleId: vehicle.id,
            ownerUserId: actor.id,
            scannedAtIso: now,
            scannedAtEn,
            scannedAtAr,
            status: dto.statusOverride ?? derived.status,
            statusLabelEn: dto.statusLabelOverride?.en ?? derived.statusLabelEn,
            statusLabelAr: dto.statusLabelOverride?.ar ?? derived.statusLabelAr,
            dtcCount: enrichedCodes.length,
            sourceType: dto.sourceType,
            verificationStatus,
            isSimulated,
            adapterName: dto.adapterName.trim(),
            clientRequestId,
            scenarioId: dto.scenarioId?.trim() || null,
            rpm: normalizedReadings.rpm,
            batteryVoltage: normalizedReadings.batteryVoltageDisplay,
            coolantTempC: normalizedReadings.coolantTempC,
            readingsJson:
              normalizedReadings.readingsJson as unknown as Prisma.InputJsonValue,
            recommendationEn:
              dto.recommendationOverride?.en ?? derived.recommendationEn,
            recommendationAr:
              dto.recommendationOverride?.ar ?? derived.recommendationAr,
            codes: {
              create: enrichedCodes,
            },
          },
          include: { codes: true },
        });

        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id,
            actorRole: actor.role,
            action: "driver.scan_recorded",
            targetType: "scan",
            targetId: scan.id,
            summaryEn: `Saved ${dto.sourceType} scan (${enrichedCodes.length} DTCs) for ${vehicle.makeModel}`,
            summaryAr: `حفظ فحص (${dto.sourceType}) بعدد ${enrichedCodes.length} أكواد للمركبة ${vehicle.makeModel}`,
          },
        });

        return scan;
      });

      return this.mapScan(created);
    } catch (error) {
      // Idempotency under concurrent double-submit race
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const raceWinner = await this.prisma.diagnosticScan.findUnique({
          where: {
            ownerUserId_clientRequestId: {
              ownerUserId: actor.id,
              clientRequestId,
            },
          },
          include: { codes: true },
        });
        if (raceWinner) {
          return this.mapScan(raceWinner);
        }
      }
      throw error;
    }
  }

  async importRawDiagnosticScan(
    actor: AuthenticatedAccount,
    dto: ImportRawDiagnosticScanDto,
  ) {
    const parsed = parseRawDiagnosticUploadOnServer(dto.rawContent, dto.format);
    return this.saveDiagnosticScan(actor, {
      vehicleId: dto.vehicleId,
      sourceType: parsed.sourceType,
      isSimulated: false,
      adapterName: parsed.adapterName,
      clientRequestId: dto.clientRequestId,
      rpm: parsed.rpm,
      batteryVoltage: parsed.batteryVoltage,
      coolantTempC: parsed.coolantTempC,
      codes: parsed.codes,
    });
  }

  async getScanById(actor: AuthenticatedAccount, scanId: string) {
    const scan = await this.requireOwnedScan(actor, scanId);
    const [vehicle, userRow, settings, pref] = await Promise.all([
      this.prisma.vehicle.findFirst({
        where: { id: scan.vehicleId, ownerUserId: actor.id },
      }),
      this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { activeVehicleId: true },
      }),
      this.prisma.platformSetting.findFirst(),
      this.prisma.driverPreference.findUnique({
        where: { userId: actor.id },
      }),
    ]);

    return {
      ownerUser: this.mapActorUser(actor),
      scan: this.mapScan(scan),
      vehicle: vehicle ? this.mapVehicle(vehicle) : null,
      isVehicleActive: Boolean(
        vehicle && userRow?.activeVehicleId === vehicle.id,
      ),
      preferences: this.mapPreferences(actor.id, pref),
      allowAiDiagnosticHandoff: settings?.allowAiDiagnosticHandoff ?? true,
    };
  }

  async updatePreferences(
    actor: AuthenticatedAccount,
    dto: UpdateDriverPreferencesDto,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const pref = await tx.driverPreference.upsert({
        where: { userId: actor.id },
        update: {
          preferredLocale: dto.preferredLocale,
          distanceUnit: dto.distanceUnit,
          scanRemindersEnabled: dto.scanRemindersEnabled,
          maintenanceAlertsEnabled: dto.maintenanceAlertsEnabled,
          preferredObdProtocol: dto.preferredObdProtocol,
        },
        create: {
          userId: actor.id,
          preferredLocale: dto.preferredLocale,
          distanceUnit: dto.distanceUnit,
          scanRemindersEnabled: dto.scanRemindersEnabled,
          maintenanceAlertsEnabled: dto.maintenanceAlertsEnabled,
          preferredObdProtocol: dto.preferredObdProtocol,
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.preferences_updated",
          targetType: "driver_preferences",
          targetId: actor.id,
          summaryEn: `Updated driver preferences (${dto.preferredLocale}, ${dto.distanceUnit})`,
          summaryAr: `تحديث تفضيلات السائق (${dto.preferredLocale}، ${dto.distanceUnit})`,
        },
      });

      return pref;
    });

    return this.mapPreferences(actor.id, updated);
  }

  async getMaintenanceWorkspace(
    actor: AuthenticatedAccount,
    explicitVehicleId?: string,
  ) {
    const [ownedVehicles, userRow, pref] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: { ownerUserId: actor.id },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { activeVehicleId: true },
      }),
      this.prisma.driverPreference.findUnique({
        where: { userId: actor.id },
      }),
    ]);

    let selectedVehicleId: string | null = null;
    if (explicitVehicleId) {
      selectedVehicleId = (
        await this.requireOwnedVehicle(actor, explicitVehicleId)
      ).id;
    } else if (
      userRow?.activeVehicleId &&
      ownedVehicles.some((v) => v.id === userRow.activeVehicleId)
    ) {
      selectedVehicleId = userRow.activeVehicleId;
    } else {
      selectedVehicleId = ownedVehicles[0]?.id ?? null;
    }

    const [records, reminders] = selectedVehicleId
      ? await Promise.all([
          this.prisma.maintenanceRecord.findMany({
            where: { ownerUserId: actor.id, vehicleId: selectedVehicleId },
            orderBy: [{ serviceDateIso: "desc" }, { createdAt: "desc" }],
          }),
          this.prisma.maintenanceReminder.findMany({
            where: { ownerUserId: actor.id, vehicleId: selectedVehicleId },
            orderBy: [{ status: "asc" }, { createdAt: "desc" }],
          }),
        ])
      : [[], []];

    return {
      ownerUser: this.mapActorUser(actor),
      vehicles: ownedVehicles.map((v) => this.mapVehicle(v)),
      selectedVehicleId,
      records: records.map((r) => this.mapMaintenanceRecord(r)),
      reminders: reminders.map((r) => this.mapMaintenanceReminder(r)),
      preferences: this.mapPreferences(actor.id, pref),
    };
  }

  async createMaintenanceRecord(
    actor: AuthenticatedAccount,
    dto: CreateMaintenanceRecordDto,
  ) {
    const vehicle = await this.requireOwnedVehicle(actor, dto.vehicleId);
    if (!isValidCalendarIsoDate(dto.serviceDateIso)) {
      throw new BadRequestException({
        error: "INVALID_DATE",
        message: "serviceDateIso must be a valid YYYY-MM-DD calendar date.",
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const record = await tx.maintenanceRecord.create({
        data: {
          vehicleId: vehicle.id,
          ownerUserId: actor.id,
          title: dto.title.trim(),
          serviceDateIso: dto.serviceDateIso.trim(),
          mileageKm: dto.mileageKm,
          costEgp: dto.costEgp ?? null,
          workshopName: dto.workshopName?.trim() || null,
          notes: dto.notes?.trim() || null,
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.maintenance_record_created",
          targetType: "maintenance_record",
          targetId: record.id,
          summaryEn: `Logged maintenance "${record.title}" for ${vehicle.makeModel}`,
          summaryAr: `تسجيل صيانة "${record.title}" للمركبة ${vehicle.makeModel}`,
        },
      });

      return record;
    });

    return this.mapMaintenanceRecord(created);
  }

  async updateMaintenanceRecord(
    actor: AuthenticatedAccount,
    recordId: string,
    dto: UpdateMaintenanceRecordDto,
  ) {
    const current = await this.requireOwnedMaintenanceRecord(actor, recordId);
    const nextVehicleId =
      dto.vehicleId && dto.vehicleId !== current.vehicleId
        ? (await this.requireOwnedVehicle(actor, dto.vehicleId)).id
        : current.vehicleId;

    if (dto.serviceDateIso && !isValidCalendarIsoDate(dto.serviceDateIso)) {
      throw new BadRequestException({
        error: "INVALID_DATE",
        message: "serviceDateIso must be a valid YYYY-MM-DD calendar date.",
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.maintenanceRecord.update({
        where: { id: current.id },
        data: {
          vehicleId: nextVehicleId,
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.serviceDateIso !== undefined
            ? { serviceDateIso: dto.serviceDateIso.trim() }
            : {}),
          ...(dto.mileageKm !== undefined ? { mileageKm: dto.mileageKm } : {}),
          ...("costEgp" in dto ? { costEgp: dto.costEgp ?? null } : {}),
          ...("workshopName" in dto
            ? { workshopName: dto.workshopName?.trim() || null }
            : {}),
          ...("notes" in dto ? { notes: dto.notes?.trim() || null } : {}),
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.maintenance_record_updated",
          targetType: "maintenance_record",
          targetId: record.id,
          summaryEn: `Updated maintenance record "${record.title}"`,
          summaryAr: `تحديث سجل الصيانة "${record.title}"`,
        },
      });

      return record;
    });

    return this.mapMaintenanceRecord(updated);
  }

  async removeMaintenanceRecord(actor: AuthenticatedAccount, recordId: string) {
    const current = await this.requireOwnedMaintenanceRecord(actor, recordId);
    await this.prisma.$transaction(async (tx) => {
      await tx.maintenanceRecord.delete({ where: { id: current.id } });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.maintenance_record_removed",
          targetType: "maintenance_record",
          targetId: current.id,
          summaryEn: `Deleted maintenance record "${current.title}"`,
          summaryAr: `حذف سجل الصيانة "${current.title}"`,
        },
      });
    });
    return { removedRecordId: current.id };
  }

  async createMaintenanceReminder(
    actor: AuthenticatedAccount,
    dto: CreateMaintenanceReminderDto,
  ) {
    const vehicle = await this.requireOwnedVehicle(actor, dto.vehicleId);
    const { targetMileageKm, dueDateIso } = this.validateReminderTrigger(
      dto.triggerType,
      dto.targetMileageKm,
      dto.dueDateIso,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      const reminder = await tx.maintenanceReminder.create({
        data: {
          vehicleId: vehicle.id,
          ownerUserId: actor.id,
          title: dto.title.trim(),
          triggerType: dto.triggerType,
          targetMileageKm,
          dueDateIso,
          status: ReminderStatus.active,
          notes: dto.notes?.trim() || null,
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.maintenance_reminder_created",
          targetType: "maintenance_reminder",
          targetId: reminder.id,
          summaryEn: `Created maintenance reminder "${reminder.title}" for ${vehicle.makeModel}`,
          summaryAr: `إنشاء تذكير صيانة "${reminder.title}" للمركبة ${vehicle.makeModel}`,
        },
      });

      return reminder;
    });

    return this.mapMaintenanceReminder(created);
  }

  async updateMaintenanceReminder(
    actor: AuthenticatedAccount,
    reminderId: string,
    dto: UpdateMaintenanceReminderDto,
  ) {
    const current = await this.requireOwnedMaintenanceReminder(
      actor,
      reminderId,
    );
    const nextVehicleId =
      dto.vehicleId && dto.vehicleId !== current.vehicleId
        ? (await this.requireOwnedVehicle(actor, dto.vehicleId)).id
        : current.vehicleId;

    const nextTriggerType = dto.triggerType ?? current.triggerType;
    const { targetMileageKm, dueDateIso } = this.validateReminderTrigger(
      nextTriggerType,
      "targetMileageKm" in dto
        ? dto.targetMileageKm
        : (current.targetMileageKm ?? undefined),
      "dueDateIso" in dto ? dto.dueDateIso : (current.dueDateIso ?? undefined),
    );

    const nextStatus = dto.status ?? current.status;
    const completedAt =
      nextStatus === ReminderStatus.completed
        ? (current.completedAt ?? new Date())
        : null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const reminder = await tx.maintenanceReminder.update({
        where: { id: current.id },
        data: {
          vehicleId: nextVehicleId,
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          triggerType: nextTriggerType,
          targetMileageKm,
          dueDateIso,
          status: nextStatus,
          completedAt,
          ...("notes" in dto ? { notes: dto.notes?.trim() || null } : {}),
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.maintenance_reminder_updated",
          targetType: "maintenance_reminder",
          targetId: reminder.id,
          summaryEn: `Updated maintenance reminder "${reminder.title}"`,
          summaryAr: `تحديث تذكير الصيانة "${reminder.title}"`,
        },
      });

      return reminder;
    });

    return this.mapMaintenanceReminder(updated);
  }

  async completeMaintenanceReminder(
    actor: AuthenticatedAccount,
    reminderId: string,
  ) {
    const current = await this.requireOwnedMaintenanceReminder(
      actor,
      reminderId,
    );
    const updated = await this.prisma.$transaction(async (tx) => {
      const reminder = await tx.maintenanceReminder.update({
        where: { id: current.id },
        data: {
          status: ReminderStatus.completed,
          completedAt: current.completedAt ?? new Date(),
        },
      });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.maintenance_reminder_completed",
          targetType: "maintenance_reminder",
          targetId: reminder.id,
          summaryEn: `Completed maintenance reminder "${reminder.title}"`,
          summaryAr: `إكمال تذكير الصيانة "${reminder.title}"`,
        },
      });

      return reminder;
    });
    return this.mapMaintenanceReminder(updated);
  }

  async removeMaintenanceReminder(
    actor: AuthenticatedAccount,
    reminderId: string,
  ) {
    const current = await this.requireOwnedMaintenanceReminder(
      actor,
      reminderId,
    );
    await this.prisma.$transaction(async (tx) => {
      await tx.maintenanceReminder.delete({ where: { id: current.id } });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "driver.maintenance_reminder_removed",
          targetType: "maintenance_reminder",
          targetId: current.id,
          summaryEn: `Deleted maintenance reminder "${current.title}"`,
          summaryAr: `حذف تذكير الصيانة "${current.title}"`,
        },
      });
    });
    return { removedReminderId: current.id };
  }

  async getEligibleReports(actor: AuthenticatedAccount) {
    const [vehicles, scans, pref] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: { ownerUserId: actor.id },
      }),
      this.prisma.diagnosticScan.findMany({
        where: { ownerUserId: actor.id },
        include: { codes: true },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.driverPreference.findUnique({
        where: { userId: actor.id },
      }),
    ]);

    const vehiclesById = new Map(vehicles.map((v) => [v.id, this.mapVehicle(v)]));
    const reports = scans.map((scan) => ({
      scan: this.mapScan(scan),
      vehicle: vehiclesById.get(scan.vehicleId) ?? null,
    }));

    return {
      ownerUser: this.mapActorUser(actor),
      reports,
      preferences: this.mapPreferences(actor.id, pref),
    };
  }

  async buildScanReportExport(actor: AuthenticatedAccount, scanId: string) {
    const scan = await this.requireOwnedScan(actor, scanId);
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: scan.vehicleId, ownerUserId: actor.id },
    });
    const mappedScan = this.mapScan(scan);

    return {
      reportVersion: "1.0",
      exportedAt: new Date().toISOString(),
      vehicle: vehicle
        ? {
            id: vehicle.id,
            makeModel: vehicle.makeModel,
            make: vehicle.make,
            model: vehicle.model,
            year: vehicle.year,
            trim: vehicle.trim ?? undefined,
            plateNumber: vehicle.plateNumber ?? undefined,
            vinMasked: vehicle.vinMasked ?? undefined,
            mileageKm: vehicle.mileageKm,
            fuelType: {
              en: vehicle.fuelTypeEn,
              ar: vehicle.fuelTypeAr,
            },
          }
        : null,
      scan: {
        id: mappedScan.id,
        createdAtIso: mappedScan.createdAtIso,
        scannedAt: mappedScan.scannedAt,
        status: mappedScan.status,
        statusLabel: mappedScan.statusLabel,
        sourceType: mappedScan.sourceType,
        verificationStatus: mappedScan.verificationStatus,
        isSimulated: mappedScan.isSimulated,
        adapterName: mappedScan.adapterName,
        dtcCount: mappedScan.dtcCount,
        rpm: mappedScan.rpm,
        batteryVoltage: mappedScan.batteryVoltage,
        coolantTempC: mappedScan.coolantTempC,
        readings: mappedScan.readings,
        recommendation: mappedScan.recommendation,
      },
      findings: mappedScan.codes,
      disclaimer: {
        en: mappedScan.isSimulated
          ? "Simulated OBD-II diagnostic snapshot exported from VEYRO. Recorded source is not an independent workshop verification."
          : "OBD-II diagnostic snapshot exported from VEYRO. Recorded source reflects client-submitted/device data without independent verification; confirm with a certified workshop.",
        ar: mappedScan.isSimulated
          ? "تقرير تشخيصي تجريبي (محاكاة) مُصدّر من VEYRO. مصدر التسجيل لا يُعد اعتماداً مستقلاً من مركز صيانة."
          : "تقرير فحص OBD-II مُصدّر من VEYRO. يعكس المصدر بيانات مُرسلة من الجهاز/المستخدم دون توثيق فني مستقل؛ يُرجى التأكيد لدى مركز معتمد.",
      },
    };
  }

  private async lockGarage(tx: Prisma.TransactionClient, ownerId: string) {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${ownerId} FOR UPDATE`;
  }

  private assertUniqueVehicle(
    dto: CreateOrUpdateVehicleDto,
    vehicles: Vehicle[],
    previous?: Vehicle,
  ) {
    const normalize = (value?: string | null) => (value ?? "").normalize("NFKC")
      .trim().toLowerCase().replace(/\s+/g, " ");
    const normalizePlate = (value?: string | null) => normalize(value)
      .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
      .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
      .replace(/[^\p{L}\p{N}]/gu, "");
    const plate = normalizePlate(dto.plateNumber);

    const matchesIdentity = (vehicle: Vehicle) => {
      const existingPlate = normalizePlate(vehicle.plateNumber);
      if (plate || existingPlate) return Boolean(plate && plate === existingPlate);
      return vehicle.year === dto.year
        && normalize(vehicle.make) === normalize(dto.make)
        && normalize(vehicle.model) === normalize(dto.model)
        && normalize(vehicle.trim) === normalize(dto.trim);
    };
    // Legacy duplicates can still be edited if their identification stays the same.
    if (previous && matchesIdentity(previous)) return;
    const duplicate = vehicles.some(matchesIdentity);
    if (duplicate) {
      const en = "This vehicle is already in your garage. Edit the existing vehicle or enter a different plate.";
      throw new ConflictException({
        error: "VEHICLE_DUPLICATE",
        message: en,
        localizedMessage: {
          en,
          ar: "العربية دي موجودة بالفعل في الجراج. عدّل بياناتها أو أدخل رقم لوحة مختلف.",
        },
      });
    }
  }

  private async requireOwnedVehicle(
    actor: AuthenticatedAccount,
    vehicleId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Vehicle> {
    const vehicle = await db.vehicle.findUnique({
      where: { id: vehicleId },
    });
    if (!vehicle) {
      throw new NotFoundException({
        error: "VEHICLE_NOT_FOUND",
        message: "Vehicle not found.",
      });
    }
    assertResourceOwnership(actor, vehicle.ownerUserId);
    return vehicle;
  }

  private async requireOwnedScan(
    actor: AuthenticatedAccount,
    scanId: string,
  ): Promise<ScanWithCodes> {
    const scan = await this.prisma.diagnosticScan.findUnique({
      where: { id: scanId },
      include: { codes: true },
    });
    if (!scan) {
      throw new NotFoundException({
        error: "SCAN_NOT_FOUND",
        message: "Diagnostic scan record was not found.",
      });
    }
    assertResourceOwnership(actor, scan.ownerUserId);
    return scan;
  }

  private async requireOwnedMaintenanceRecord(
    actor: AuthenticatedAccount,
    recordId: string,
  ): Promise<MaintenanceRecord> {
    const record = await this.prisma.maintenanceRecord.findUnique({
      where: { id: recordId },
    });
    if (!record) {
      throw new NotFoundException({
        error: "MAINTENANCE_RECORD_NOT_FOUND",
        message: "Maintenance record not found.",
      });
    }
    assertResourceOwnership(actor, record.ownerUserId);
    return record;
  }

  private async requireOwnedMaintenanceReminder(
    actor: AuthenticatedAccount,
    reminderId: string,
  ): Promise<MaintenanceReminder> {
    const reminder = await this.prisma.maintenanceReminder.findUnique({
      where: { id: reminderId },
    });
    if (!reminder) {
      throw new NotFoundException({
        error: "MAINTENANCE_REMINDER_NOT_FOUND",
        message: "Maintenance reminder not found.",
      });
    }
    assertResourceOwnership(actor, reminder.ownerUserId);
    return reminder;
  }

  private validateReminderTrigger(
    triggerType: ReminderTriggerType,
    targetMileageKm: number | undefined,
    dueDateIso: string | undefined,
  ): { targetMileageKm: number | null; dueDateIso: string | null } {
    if (triggerType === ReminderTriggerType.mileage) {
      if (
        typeof targetMileageKm !== "number" ||
        !Number.isInteger(targetMileageKm) ||
        targetMileageKm < 0
      ) {
        throw new BadRequestException({
          error: "INVALID_REMINDER_TRIGGER",
          message:
            "Target mileage (km) must be a valid non-negative integer for mileage reminders.",
        });
      }
      return { targetMileageKm, dueDateIso: null };
    }

    const cleanDate = dueDateIso?.trim() ?? "";
    if (!cleanDate || !isValidCalendarIsoDate(cleanDate)) {
      throw new BadRequestException({
        error: "INVALID_REMINDER_TRIGGER",
        message: "A valid YYYY-MM-DD due date is required for date reminders.",
      });
    }
    return { targetMileageKm: null, dueDateIso: cleanDate };
  }

  private mapActorUser(actor: AuthenticatedAccount) {
    return {
      id: actor.id,
      role: actor.role,
      displayName: actor.displayName,
      handle: actor.handle,
      avatarInitials: actor.avatarInitials,
      governorate: actor.governorate,
      providerProfileId: actor.providerProfileId,
      summaryHint: actor.summaryHint,
      active: actor.active,
    };
  }

  private mapVehicle(v: Vehicle) {
    return {
      id: v.id,
      ownerUserId: v.ownerUserId,
      nickname: v.nickname ?? undefined,
      make: v.make,
      model: v.model,
      makeModel: v.makeModel,
      year: v.year,
      trim: v.trim ?? undefined,
      plateNumber: v.plateNumber ?? undefined,
      vinMasked: v.vinMasked ?? undefined,
      mileageKm: v.mileageKm,
      fuelType: { en: v.fuelTypeEn, ar: v.fuelTypeAr },
      obdPaired: v.obdPaired,
      updatedAt: v.updatedAt.toISOString(),
    };
  }

  private mapScan(s: ScanWithCodes) {
    const readings = (s.readingsJson as StructuredDiagnosticReadings | null) ?? {
      ...(s.rpm !== null ? { rpm: { value: s.rpm, unit: "rpm" as const } } : {}),
      coolantTempC: { value: s.coolantTempC, unit: "°C" as const },
    };

    return {
      id: s.id,
      vehicleId: s.vehicleId,
      ownerUserId: s.ownerUserId,
      scannedAt: { en: s.scannedAtEn, ar: s.scannedAtAr },
      createdAtIso: s.scannedAtIso.toISOString(),
      status: s.status,
      statusLabel: { en: s.statusLabelEn, ar: s.statusLabelAr },
      dtcCount: s.dtcCount,
      sourceType: s.sourceType,
      verificationStatus: s.verificationStatus,
      isSimulated: s.isSimulated,
      adapterName: s.adapterName,
      clientRequestId: s.clientRequestId ?? undefined,
      scenarioId: s.scenarioId ?? undefined,
      rpm: s.rpm ?? undefined,
      batteryVoltage: s.batteryVoltage,
      coolantTempC: s.coolantTempC,
      readings,
      codes: s.codes.map((c) => ({
        code: c.code,
        system: { en: c.systemEn, ar: c.systemAr },
        description: { en: c.descriptionEn, ar: c.descriptionAr },
        severity: c.severity,
        sampleExplanation:
          c.sampleExplanationEn || c.sampleExplanationAr
            ? {
                en: c.sampleExplanationEn ?? "",
                ar: c.sampleExplanationAr ?? "",
              }
            : undefined,
      })),
      recommendation: { en: s.recommendationEn, ar: s.recommendationAr },
    };
  }

  private attachLatestScan(
    vehicle: Vehicle,
    ownedScans: ReturnType<DriverService["mapScan"]>[],
  ) {
    const vehicleScans = ownedScans.filter(
      (scan) => scan.vehicleId === vehicle.id,
    );
    return {
      ...this.mapVehicle(vehicle),
      latestScan: vehicleScans[0] ?? null,
      scanCount: vehicleScans.length,
    };
  }

  private mapPreferences(userId: string, pref: DriverPreference | null) {
    return {
      userId,
      preferredLocale: (pref?.preferredLocale === "ar" ? "ar" : "en") as
        | "en"
        | "ar",
      distanceUnit: pref?.distanceUnit ?? "km",
      scanRemindersEnabled: pref?.scanRemindersEnabled ?? true,
      maintenanceAlertsEnabled: pref?.maintenanceAlertsEnabled ?? true,
      preferredObdProtocol: pref?.preferredObdProtocol ?? "auto_ble",
      updatedAt: (pref?.updatedAt ?? new Date()).toISOString(),
    };
  }

  private mapPlatformSettings(settings: PlatformSetting | null) {
    return {
      maintenanceMode: settings?.maintenanceMode ?? false,
      requireCommercialRegForPublish:
        settings?.requireCommercialRegForPublish ?? true,
      allowAiDiagnosticHandoff: settings?.allowAiDiagnosticHandoff ?? true,
      maxVehiclesPerDriver: settings?.maxVehiclesPerDriver ?? 5,
      directoryPageSize: settings?.directoryPageSize ?? 8,
      directoryShowContactButtons:
        settings?.directoryShowContactButtons ?? true,
      updatedAt: (settings?.updatedAt ?? new Date()).toISOString(),
      updatedByUserId: settings?.updatedByUserId ?? "usr_own_tarek",
    };
  }

  private mapMaintenanceRecord(r: MaintenanceRecord) {
    return {
      id: r.id,
      vehicleId: r.vehicleId,
      ownerUserId: r.ownerUserId,
      title: r.title,
      serviceDateIso: r.serviceDateIso,
      mileageKm: r.mileageKm,
      costEgp: r.costEgp ?? undefined,
      workshopName: r.workshopName ?? undefined,
      notes: r.notes ?? undefined,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  private mapMaintenanceReminder(r: MaintenanceReminder) {
    return {
      id: r.id,
      vehicleId: r.vehicleId,
      ownerUserId: r.ownerUserId,
      title: r.title,
      triggerType: r.triggerType,
      targetMileageKm: r.targetMileageKm ?? undefined,
      dueDateIso: r.dueDateIso ?? undefined,
      status: r.status,
      completedAt: r.completedAt?.toISOString(),
      notes: r.notes ?? undefined,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}

