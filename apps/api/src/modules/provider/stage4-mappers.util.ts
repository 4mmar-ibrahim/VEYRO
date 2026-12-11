import { BadRequestException } from "@nestjs/common";
import {
  AuditEvent as PrismaAuditEvent,
  DiagnosticKnowledgeEntry as PrismaDiagnosticKnowledgeEntry,
  OnboardingStatus,
  PlatformSetting as PrismaPlatformSetting,
  Prisma,
  ProviderApplication as PrismaProviderApplication,
  ProviderProfile as PrismaProviderProfile,
  ProviderService as PrismaProviderService,
  ServiceCategory as PrismaServiceCategory,
  ServiceLifecycleStatus,
  ServiceModeration as PrismaServiceModeration,
  ServiceModerationStatus,
  ServiceRevision as PrismaServiceRevision,
  User as PrismaUser,
  UserRole,
  WorkshopMapRegion,
} from "@prisma/client";

export const MAX_SERVICE_IMAGE_BYTES = 200 * 1024;
export const MAX_SERVICE_IMAGE_DATA_URL_LENGTH = 300_000;

export const ALLOWED_ONBOARDING_TRANSITIONS: Record<
  OnboardingStatus,
  readonly OnboardingStatus[]
> = {
  draft: ["submitted", "approved", "rejected"],
  submitted: ["under_review", "approved", "rejected"],
  under_review: ["approved", "rejected", "submitted"],
  approved: ["submitted", "under_review", "rejected"],
  rejected: ["submitted"],
};

export const MAP_REGION_COORDINATES: Record<
  WorkshopMapRegion,
  { lat: number; lng: number }
> = {
  cairo_east: { lat: 30.0561, lng: 31.3301 },
  cairo_south: { lat: 29.9602, lng: 31.2569 },
  giza: { lat: 29.972, lng: 30.942 },
  alexandria: { lat: 31.2001, lng: 29.9187 },
};

export function inferWorkshopMapRegion(
  governorateEn: string,
  explicit?: WorkshopMapRegion | null,
): WorkshopMapRegion {
  if (explicit) {
    return explicit;
  }
  const normalized = governorateEn.trim().toLowerCase();
  if (normalized.includes("giza") || normalized.includes("october") || normalized.includes("sheikh zayed")) {
    return WorkshopMapRegion.giza;
  }
  if (normalized.includes("alex")) {
    return WorkshopMapRegion.alexandria;
  }
  if (normalized.includes("maadi") || normalized.includes("helwan") || normalized.includes("south")) {
    return WorkshopMapRegion.cairo_south;
  }
  return WorkshopMapRegion.cairo_east;
}

export function throwLocalizedBadRequest(
  error: string,
  en: string,
  ar: string,
): never {
  throw new BadRequestException({
    error,
    message: en,
    localizedMessage: { en, ar },
  });
}

export function validateServiceImageUrlServer(
  rawUrl?: string | null,
): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("/images/")) {
    if (
      !trimmed.includes("..") &&
      /^\/images\/[a-zA-Z0-9_./-]+\.(svg|png|jpg|jpeg|webp)$/i.test(trimmed)
    ) {
      return trimmed;
    }
    throwLocalizedBadRequest(
      "INVALID_SERVICE_IMAGE",
      "Local service image path must point to a valid asset inside /images/.",
      "مسار صورة الخدمة المحلي يجب أن يشير إلى ملف صالح داخل /images/.",
    );
  }

  const upload = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(trimmed);
  if (upload) {
    if (trimmed.length > MAX_SERVICE_IMAGE_DATA_URL_LENGTH) {
      throwLocalizedBadRequest("SERVICE_IMAGE_TOO_LARGE", "Image exceeds 200 KB.", "الصورة أكبر من 200 كيلوبايت.");
    }
    const type = upload[1]!.toLowerCase();
    const encoded = upload[2]!;
    const bytes = Buffer.from(encoded, "base64");
    if (bytes.length > MAX_SERVICE_IMAGE_BYTES) {
      throwLocalizedBadRequest("SERVICE_IMAGE_TOO_LARGE", "Image exceeds 200 KB.", "الصورة أكبر من 200 كيلوبايت.");
    }
    const matchesFormat = type === "png"
      ? bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
      : type === "webp"
        ? bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP"
        : bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
    if (matchesFormat && bytes.toString("base64") === encoded) return trimmed;
  }

  throwLocalizedBadRequest(
    "INVALID_SERVICE_IMAGE",
    "Service image must be a /images/ asset path or a PNG/JPEG/WEBP base64 upload within 200 KB.",
    "يجب أن تكون صورة الخدمة مساراً داخل /images/ أو صورة PNG/JPEG/WEBP بحد أقصى 200 كيلوبايت.",
  );
}

export function validateOptionalContactServer(
  rawValue: string | null | undefined,
  fieldLabelEn: string,
  fieldLabelAr: string,
): string | null {
  const trimmed = rawValue?.trim();
  if (!trimmed) {
    return null;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (
    !/^\+?[0-9\s\-()]{6,20}$/.test(trimmed) ||
    digits.length < 6 ||
    digits.length > 15
  ) {
    throwLocalizedBadRequest(
      "INVALID_CONTACT_FIELD",
      `${fieldLabelEn} must contain a valid phone number (6 to 15 digits).`,
      `حقل ${fieldLabelAr} يجب أن يحتوي على رقم هاتف صالح (من 6 إلى 15 رقماً).`,
    );
  }
  return trimmed;
}

export function mapSafeUserDto(user: PrismaUser, providerProfileId?: string) {
  return {
    id: user.id,
    role: user.role,
    displayName: {
      en: user.displayNameEn,
      ar: user.displayNameAr,
    },
    handle: user.handle,
    avatarInitials: user.avatarInitials,
    governorate: {
      en: user.governorateEn,
      ar: user.governorateAr,
    },
    ...(providerProfileId ? { providerProfileId } : {}),
    summaryHint: {
      en: user.summaryHintEn,
      ar: user.summaryHintAr,
    },
    active: user.active,
    ...(user.suspendedAt ? { suspendedAt: user.suspendedAt.toISOString() } : {}),
    ...(user.suspendedReasonEn || user.suspendedReasonAr
      ? {
          suspendedReason: {
            en: user.suspendedReasonEn ?? "",
            ar: user.suspendedReasonAr ?? "",
          },
        }
      : {}),
  };
}

export function mapCategoryDto(category: PrismaServiceCategory) {
  return {
    id: category.id,
    slug: category.slug,
    name: { en: category.nameEn, ar: category.nameAr },
    description: { en: category.descriptionEn, ar: category.descriptionAr },
    active: category.active,
  };
}

export function mapProviderProfileDto(profile: PrismaProviderProfile) {
  const mapRegion = inferWorkshopMapRegion(
    profile.governorateEn,
    profile.mapRegion,
  );
  const fallbackCoords = MAP_REGION_COORDINATES[mapRegion];
  return {
    id: profile.id,
    ownerUserId: profile.ownerUserId,
    workshopName: {
      en: profile.workshopNameEn,
      ar: profile.workshopNameAr,
    },
    governorate: {
      en: profile.governorateEn,
      ar: profile.governorateAr,
    },
    addressSummary: {
      en: profile.addressSummaryEn,
      ar: profile.addressSummaryAr,
    },
    baysCount: profile.baysCount,
    contactExt: profile.contactExt,
    ...(profile.contactPhone ? { contactPhone: profile.contactPhone } : {}),
    ...(profile.whatsappNumber ? { whatsappNumber: profile.whatsappNumber } : {}),
    mapRegion,
    coordinatesApproximate: profile.latitude == null || profile.longitude == null,
    coordinates: {
      lat: profile.latitude ?? fallbackCoords.lat,
      lng: profile.longitude ?? fallbackCoords.lng,
    },
    ...(profile.primaryCategoryId
      ? { primaryCategoryId: profile.primaryCategoryId }
      : {}),
    ...(profile.bioEn || profile.bioAr
      ? {
          bio: {
            en: profile.bioEn ?? "",
            ar: profile.bioAr ?? "",
          },
        }
      : {}),
    onboardingStatus: profile.onboardingStatus,
    suspended: profile.suspended,
    ...(profile.suspendedAt
      ? { suspendedAt: profile.suspendedAt.toISOString() }
      : {}),
    ...(profile.suspendedByUserId
      ? { suspendedByUserId: profile.suspendedByUserId }
      : {}),
    ...(profile.suspendedReasonEn || profile.suspendedReasonAr
      ? {
          suspendedReason: {
            en: profile.suspendedReasonEn ?? "",
            ar: profile.suspendedReasonAr ?? "",
          },
        }
      : {}),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

export function mapProviderApplicationDto(app: PrismaProviderApplication) {
  return {
    id: app.id,
    providerProfileId: app.providerProfileId,
    ownerUserId: app.ownerUserId,
    commercialRegRef: app.commercialRegRef,
    diagnosticCapabilities: {
      en: app.diagnosticCapabilitiesEn,
      ar: app.diagnosticCapabilitiesAr,
    },
    ...(app.primaryCategoryId
      ? { primaryCategoryId: app.primaryCategoryId }
      : {}),
    ...(app.applicantName ? { applicantName: app.applicantName } : {}),
    status: app.status,
    ...(app.reviewerNoteEn || app.reviewerNoteAr
      ? {
          reviewerNote: {
            en: app.reviewerNoteEn ?? "",
            ar: app.reviewerNoteAr ?? "",
          },
        }
      : {}),
    submittedAt: app.submittedAt.toISOString(),
    updatedAt: app.updatedAt.toISOString(),
  };
}

export function mapProviderServiceDto(service: PrismaProviderService) {
  return {
    id: service.id,
    providerProfileId: service.providerProfileId,
    ownerUserId: service.ownerUserId,
    categoryId: service.categoryId,
    title: { en: service.titleEn, ar: service.titleAr },
    description: { en: service.descriptionEn, ar: service.descriptionAr },
    priceEgp: service.priceEgp,
    estimatedMinutes: service.estimatedMinutes,
    status: service.status,
    currentRevisionId: service.currentRevisionId,
    ...(service.approvedRevisionId
      ? { approvedRevisionId: service.approvedRevisionId }
      : {}),
    ...(service.governorateEn || service.governorateAr
      ? {
          governorate: {
            en: service.governorateEn ?? "",
            ar: service.governorateAr ?? "",
          },
        }
      : {}),
    ...(service.addressSummaryEn || service.addressSummaryAr
      ? {
          addressSummary: {
            en: service.addressSummaryEn ?? "",
            ar: service.addressSummaryAr ?? "",
          },
        }
      : {}),
    ...(service.contactPhone ? { contactPhone: service.contactPhone } : {}),
    ...(service.whatsappNumber
      ? { whatsappNumber: service.whatsappNumber }
      : {}),
    ...(service.imageUrl ? { imageUrl: service.imageUrl } : {}),
    ...(service.pricingNoteEn || service.pricingNoteAr
      ? {
          pricingNote: {
            en: service.pricingNoteEn ?? "",
            ar: service.pricingNoteAr ?? "",
          },
        }
      : {}),
    ...(service.moderationNoteEn || service.moderationNoteAr
      ? {
          moderationNote: {
            en: service.moderationNoteEn ?? "",
            ar: service.moderationNoteAr ?? "",
          },
        }
      : {}),
    ...(service.lastSubmittedAt
      ? { lastSubmittedAt: service.lastSubmittedAt.toISOString() }
      : {}),
    ...(service.lastReviewedAt
      ? { lastReviewedAt: service.lastReviewedAt.toISOString() }
      : {}),
    updatedAt: service.updatedAt.toISOString(),
  };
}

export function mapServiceRevisionDto(rev: PrismaServiceRevision) {
  return {
    id: rev.id,
    serviceId: rev.serviceId,
    providerProfileId: rev.providerProfileId,
    version: rev.version,
    titleSnapshot: {
      en: rev.titleSnapshotEn,
      ar: rev.titleSnapshotAr,
    },
    priceEgpSnapshot: rev.priceEgpSnapshot,
    ...(rev.descriptionSnapshotEn || rev.descriptionSnapshotAr
      ? {
          descriptionSnapshot: {
            en: rev.descriptionSnapshotEn ?? "",
            ar: rev.descriptionSnapshotAr ?? "",
          },
        }
      : {}),
    ...(rev.categoryIdSnapshot
      ? { categoryIdSnapshot: rev.categoryIdSnapshot }
      : {}),
    ...(rev.estimatedMinutesSnapshot !== null &&
    rev.estimatedMinutesSnapshot !== undefined
      ? { estimatedMinutesSnapshot: rev.estimatedMinutesSnapshot }
      : {}),
    ...(rev.governorateSnapshotEn || rev.governorateSnapshotAr
      ? {
          governorateSnapshot: {
            en: rev.governorateSnapshotEn ?? "",
            ar: rev.governorateSnapshotAr ?? "",
          },
        }
      : {}),
    ...(rev.addressSnapshotEn || rev.addressSnapshotAr
      ? {
          addressSnapshot: {
            en: rev.addressSnapshotEn ?? "",
            ar: rev.addressSnapshotAr ?? "",
          },
        }
      : {}),
    ...(rev.contactPhoneSnapshot
      ? { contactPhoneSnapshot: rev.contactPhoneSnapshot }
      : {}),
    ...(rev.whatsappNumberSnapshot
      ? { whatsappNumberSnapshot: rev.whatsappNumberSnapshot }
      : {}),
    ...(rev.imageUrlSnapshot ? { imageUrlSnapshot: rev.imageUrlSnapshot } : {}),
    ...(rev.pricingNoteSnapshotEn || rev.pricingNoteSnapshotAr
      ? {
          pricingNoteSnapshot: {
            en: rev.pricingNoteSnapshotEn ?? "",
            ar: rev.pricingNoteSnapshotAr ?? "",
          },
        }
      : {}),
    ...(rev.moderationStatus ? { moderationStatus: rev.moderationStatus } : {}),
    ...(rev.reviewerNoteEn || rev.reviewerNoteAr
      ? {
          reviewerNote: {
            en: rev.reviewerNoteEn ?? "",
            ar: rev.reviewerNoteAr ?? "",
          },
        }
      : {}),
    ...(rev.submittedAt ? { submittedAt: rev.submittedAt.toISOString() } : {}),
    ...(rev.reviewedAt ? { reviewedAt: rev.reviewedAt.toISOString() } : {}),
    ...(rev.reviewedByUserId
      ? { reviewedByUserId: rev.reviewedByUserId }
      : {}),
    ...(rev.clientRequestId ? { clientRequestId: rev.clientRequestId } : {}),
    changeNote: {
      en: rev.changeNoteEn,
      ar: rev.changeNoteAr,
    },
    createdAt: rev.createdAt.toISOString(),
    createdByUserId: rev.createdByUserId,
  };
}

export function mapServiceModerationDto(mod: PrismaServiceModeration) {
  return {
    id: mod.id,
    serviceId: mod.serviceId,
    revisionId: mod.revisionId,
    providerProfileId: mod.providerProfileId,
    ownerUserId: mod.ownerUserId,
    status:
      mod.status === ServiceModerationStatus.draft
        ? ServiceModerationStatus.pending_review
        : mod.status,
    snapshotVersion: mod.snapshotVersion,
    submittedAt: mod.submittedAt.toISOString(),
    submittedByUserId: mod.submittedByUserId,
    ...(mod.reviewedAt ? { reviewedAt: mod.reviewedAt.toISOString() } : {}),
    ...(mod.reviewedByUserId
      ? { reviewedByUserId: mod.reviewedByUserId }
      : {}),
    ...(mod.reviewerNoteEn || mod.reviewerNoteAr
      ? {
          reviewerNote: {
            en: mod.reviewerNoteEn ?? "",
            ar: mod.reviewerNoteAr ?? "",
          },
        }
      : {}),
    ...(mod.clientRequestId ? { clientRequestId: mod.clientRequestId } : {}),
  };
}

export function mapDtcKnowledgeDto(entry: PrismaDiagnosticKnowledgeEntry) {
  return {
    id: entry.id,
    code: entry.code,
    system: { en: entry.systemEn, ar: entry.systemAr },
    description: { en: entry.descriptionEn, ar: entry.descriptionAr },
    defaultSeverity: entry.defaultSeverity,
    sampleExplanation: {
      en: entry.sampleExplanationEn,
      ar: entry.sampleExplanationAr,
    },
    reviewStatus: entry.reviewStatus,
    active: entry.active,
    ...(entry.reviewerNote ? { reviewerNote: entry.reviewerNote } : {}),
    updatedAt: entry.updatedAt.toISOString(),
    ...(entry.updatedByUserId ? { updatedByUserId: entry.updatedByUserId } : {}),
  };
}

export function mapPlatformSettingsDto(setting: PrismaPlatformSetting) {
  return {
    id: setting.id,
    maintenanceMode: setting.maintenanceMode,
    requireCommercialRegForPublish: setting.requireCommercialRegForPublish,
    allowAiDiagnosticHandoff: setting.allowAiDiagnosticHandoff,
    maxVehiclesPerDriver: setting.maxVehiclesPerDriver,
    directoryPageSize: setting.directoryPageSize,
    directoryShowContactButtons: setting.directoryShowContactButtons,
    updatedByUserId: setting.updatedByUserId,
    updatedAt: setting.updatedAt.toISOString(),
  };
}

export function mapAuditEventDto(event: PrismaAuditEvent) {
  const metadata =
    event.metadata && typeof event.metadata === "object" && !Array.isArray(event.metadata)
      ? (event.metadata as Record<string, unknown>)
      : undefined;
  return {
    id: event.id,
    actorUserId: event.actorUserId,
    actorRole: event.actorRole,
    action: event.action,
    targetType: event.targetType,
    targetId: event.targetId,
    summary: {
      en: event.summaryEn,
      ar: event.summaryAr,
    },
    ...(metadata ? { metadata } : {}),
    createdAt: event.createdAt.toISOString(),
  };
}

export function buildPublicServiceListingStrict(params: {
  service: PrismaProviderService;
  approvedRevision: PrismaServiceRevision | null | undefined;
  profile: PrismaProviderProfile | null | undefined;
  category: PrismaServiceCategory | null | undefined;
  showContactButtons: boolean;
}) {
  const { service, approvedRevision, profile, category, showContactButtons } =
    params;
  if (!profile || profile.onboardingStatus !== OnboardingStatus.approved || profile.suspended) {
    return null;
  }
  if (service.status !== ServiceLifecycleStatus.published) {
    return null;
  }
  if (!service.approvedRevisionId || !approvedRevision) {
    return null;
  }
  if (approvedRevision.id !== service.approvedRevisionId) {
    return null;
  }
  if (!category || !category.active) {
    return null;
  }

  const categoryIdSnapshot =
    approvedRevision.categoryIdSnapshot ?? service.categoryId;
  const contactPhoneSnapshot = showContactButtons
    ? approvedRevision.contactPhoneSnapshot ??
      service.contactPhone ??
      profile.contactPhone ??
      undefined
    : undefined;
  const whatsappNumberSnapshot = showContactButtons
    ? approvedRevision.whatsappNumberSnapshot ??
      service.whatsappNumber ??
      profile.whatsappNumber ??
      undefined
    : undefined;

  return {
    id: service.id,
    service: mapProviderServiceDto(service),
    titleSnapshot: {
      en: approvedRevision.titleSnapshotEn,
      ar: approvedRevision.titleSnapshotAr,
    },
    descriptionSnapshot: {
      en: approvedRevision.descriptionSnapshotEn ?? service.descriptionEn,
      ar: approvedRevision.descriptionSnapshotAr ?? service.descriptionAr,
    },
    priceEgpSnapshot: approvedRevision.priceEgpSnapshot,
    estimatedMinutesSnapshot:
      approvedRevision.estimatedMinutesSnapshot ?? service.estimatedMinutes,
    categoryIdSnapshot,
    governorateSnapshot: {
      en:
        approvedRevision.governorateSnapshotEn ??
        service.governorateEn ??
        profile.governorateEn,
      ar:
        approvedRevision.governorateSnapshotAr ??
        service.governorateAr ??
        profile.governorateAr,
    },
    addressSnapshot: {
      en:
        approvedRevision.addressSnapshotEn ??
        service.addressSummaryEn ??
        profile.addressSummaryEn,
      ar:
        approvedRevision.addressSnapshotAr ??
        service.addressSummaryAr ??
        profile.addressSummaryAr,
    },
    ...(contactPhoneSnapshot ? { contactPhoneSnapshot } : {}),
    ...(whatsappNumberSnapshot ? { whatsappNumberSnapshot } : {}),
    ...(approvedRevision.imageUrlSnapshot ?? service.imageUrl
      ? { imageUrlSnapshot: approvedRevision.imageUrlSnapshot ?? service.imageUrl }
      : {}),
    ...(approvedRevision.pricingNoteSnapshotEn ||
    approvedRevision.pricingNoteSnapshotAr ||
    service.pricingNoteEn ||
    service.pricingNoteAr
      ? {
          pricingNoteSnapshot: {
            en:
              approvedRevision.pricingNoteSnapshotEn ??
              service.pricingNoteEn ??
              "",
            ar:
              approvedRevision.pricingNoteSnapshotAr ??
              service.pricingNoteAr ??
              "",
          },
        }
      : {}),
    approvedRevision: mapServiceRevisionDto(approvedRevision),
    providerProfile: mapProviderProfileDto(profile),
    category: mapCategoryDto(category),
    directoryShowContactButtons: showContactButtons,
  };
}

export async function writeAuditTx(
  tx: Prisma.TransactionClient,
  params: {
    actorUserId: string;
    actorRole: UserRole;
    action: string;
    targetType: string;
    targetId: string;
    summaryEn: string;
    summaryAr: string;
    metadata?: Record<string, unknown>;
  },
) {
  return tx.auditEvent.create({
    data: {
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      summaryEn: params.summaryEn,
      summaryAr: params.summaryAr,
      ...(params.metadata
        ? { metadata: params.metadata as Prisma.InputJsonValue }
        : {}),
    },
  });
}
