import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  OnboardingStatus,
  Prisma,
  ServiceLifecycleStatus,
  ServiceModerationStatus,
  UserRole,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  assertResourceOwnership,
  AuthenticatedAccount,
} from "../auth/auth.types";
import {
  ProviderOnboardingDto,
  ProviderProfileUpdateDto,
  ResubmitProviderServiceDto,
  SaveProviderServiceDto,
  SubmitProviderServiceDto,
} from "./provider.dto";
import {
  inferWorkshopMapRegion,
  MAP_REGION_COORDINATES,
  mapAuditEventDto,
  mapCategoryDto,
  mapProviderApplicationDto,
  mapProviderProfileDto,
  mapProviderServiceDto,
  mapSafeUserDto,
  mapServiceModerationDto,
  mapServiceRevisionDto,
  throwLocalizedBadRequest,
  validateOptionalContactServer,
  validateServiceImageUrlServer,
  writeAuditTx,
} from "./stage4-mappers.util";

const ALLOWED_PROVIDER_STATUS_TRANSITIONS: Record<
  ServiceLifecycleStatus,
  readonly ServiceLifecycleStatus[]
> = {
  draft: [
    ServiceLifecycleStatus.draft,
    ServiceLifecycleStatus.pending_review,
    ServiceLifecycleStatus.unpublished,
  ],
  pending_review: [
    ServiceLifecycleStatus.draft,
    ServiceLifecycleStatus.unpublished,
  ],
  changes_requested: [
    ServiceLifecycleStatus.changes_requested,
    ServiceLifecycleStatus.pending_review,
    ServiceLifecycleStatus.unpublished,
  ],
  published: [
    ServiceLifecycleStatus.published,
    ServiceLifecycleStatus.unpublished,
  ],
  unpublished: [
    ServiceLifecycleStatus.draft,
    ServiceLifecycleStatus.pending_review,
  ],
  suspended: [ServiceLifecycleStatus.suspended],
};

interface NormalizedServicePayload {
  categoryId: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  priceEgp: number;
  estimatedMinutes: number;
  governorateEn: string;
  governorateAr: string;
  addressSummaryEn: string;
  addressSummaryAr: string;
  contactPhone: string | null;
  whatsappNumber: string | null;
  imageUrl: string | null;
  pricingNoteEn: string | null;
  pricingNoteAr: string | null;
  changeNoteEn: string;
  changeNoteAr: string;
}

@Injectable()
export class ProviderService {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveOwnedProfileAndApplication(userId: string) {
    const [ownerUser, profile] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.providerProfile.findFirst({
        where: { ownerUserId: userId },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    if (!ownerUser || !profile) {
      throw new NotFoundException({
        error: "PROVIDER_PROFILE_NOT_FOUND",
        message: "Provider workshop profile was not found for this account.",
        localizedMessage: {
          en: "Provider workshop profile was not found for this account.",
          ar: "لم يتم العثور على ملف المركز لهذا الحساب.",
        },
      });
    }

    const application = await this.prisma.providerApplication.findFirst({
      where: { providerProfileId: profile.id },
      orderBy: { submittedAt: "desc" },
    });

    if (!application) {
      throw new NotFoundException({
        error: "PROVIDER_APPLICATION_NOT_FOUND",
        message: "Provider onboarding application was not found.",
        localizedMessage: {
          en: "Provider onboarding application was not found.",
          ar: "لم يتم العثور على طلب انضمام المركز.",
        },
      });
    }

    return { ownerUser, profile, application };
  }

  private assertProviderNotSuspended(profile: {
    suspended: boolean;
  }): void {
    if (profile.suspended) {
      throw new ForbiddenException({
        error: "PROVIDER_SUSPENDED",
        message:
          "Your workshop profile is currently suspended and cannot submit or publish services.",
        localizedMessage: {
          en: "Your workshop profile is currently suspended and cannot submit or publish services.",
          ar: "ملف المركز موقوف حالياً ولا يمكن إرسال أو نشر خدمات جديدة.",
        },
      });
    }
  }

  private assertProviderApprovedForModeration(profile: {
    onboardingStatus: OnboardingStatus;
    suspended: boolean;
  }): void {
    this.assertProviderNotSuspended(profile);
    if (profile.onboardingStatus !== OnboardingStatus.approved) {
      throw new ForbiddenException({
        error: "PROVIDER_NOT_APPROVED",
        message:
          "Provider onboarding must be approved before submitting services for moderation.",
        localizedMessage: {
          en: "Provider onboarding must be approved before submitting services for moderation.",
          ar: "يجب اعتماد طلب انضمام مقدم الخدمة أولاً قبل إرسال الخدمات للمراجعة.",
        },
      });
    }
  }

  private async validateActiveCategoryOrThrow(categoryId: string) {
    const category = await this.prisma.serviceCategory.findUnique({
      where: { id: categoryId.trim() },
    });
    if (!category || !category.active) {
      throwLocalizedBadRequest(
        "CATEGORY_INACTIVE_OR_MISSING",
        "Selected category does not exist or is currently inactive.",
        "التصنيف المحدد غير موجود أو معطل حالياً.",
      );
    }
    return category;
  }

  private normalizeServicePayload(
    input: {
      categoryId: string;
      titleEn: string;
      titleAr: string;
      descriptionEn: string;
      descriptionAr: string;
      priceEgp: number;
      estimatedMinutes: number;
      governorateEn?: string;
      governorateAr?: string;
      addressSummaryEn?: string;
      addressSummaryAr?: string;
      contactPhone?: string;
      whatsappNumber?: string;
      imageUrl?: string;
      pricingNoteEn?: string;
      pricingNoteAr?: string;
      changeNoteEn?: string;
      changeNoteAr?: string;
    },
    profile: {
      governorateEn: string;
      governorateAr: string;
      addressSummaryEn: string;
      addressSummaryAr: string;
      contactPhone: string | null;
      whatsappNumber: string | null;
    },
  ): NormalizedServicePayload {
    const titleEn = input.titleEn.trim();
    const titleAr = input.titleAr.trim();
    const descriptionEn = input.descriptionEn.trim();
    const descriptionAr = input.descriptionAr.trim();

    if (!titleEn || !titleAr) {
      throwLocalizedBadRequest(
        "VALIDATION",
        "Service title in both English and Arabic is required.",
        "عنوان الخدمة باللغتين العربية والإنجليزية مطلوب.",
      );
    }
    if (!descriptionEn || !descriptionAr) {
      throwLocalizedBadRequest(
        "VALIDATION",
        "Service description in both English and Arabic is required.",
        "وصف الخدمة باللغتين العربية والإنجليزية مطلوب.",
      );
    }

    const imageUrl = validateServiceImageUrlServer(input.imageUrl);
    const contactPhone = validateOptionalContactServer(
      "contactPhone" in input
        ? input.contactPhone
        : (profile.contactPhone ?? undefined),
      "Contact phone",
      "هاتف التواصل",
    );
    const whatsappNumber = validateOptionalContactServer(
      "whatsappNumber" in input
        ? input.whatsappNumber
        : (profile.whatsappNumber ?? undefined),
      "WhatsApp number",
      "رقم واتساب",
    );

    return {
      categoryId: input.categoryId.trim(),
      titleEn,
      titleAr,
      descriptionEn,
      descriptionAr,
      priceEgp: Math.round(input.priceEgp),
      estimatedMinutes: Math.round(input.estimatedMinutes),
      governorateEn: input.governorateEn?.trim() || profile.governorateEn,
      governorateAr: input.governorateAr?.trim() || profile.governorateAr,
      addressSummaryEn:
        input.addressSummaryEn?.trim() || profile.addressSummaryEn,
      addressSummaryAr:
        input.addressSummaryAr?.trim() || profile.addressSummaryAr,
      contactPhone,
      whatsappNumber,
      imageUrl,
      pricingNoteEn: input.pricingNoteEn?.trim() || null,
      pricingNoteAr: input.pricingNoteAr?.trim() || null,
      changeNoteEn:
        input.changeNoteEn?.trim() || "Updated service details revision",
      changeNoteAr:
        input.changeNoteAr?.trim() || "تحديث بيانات الخدمة وإصدار نسخة جديدة",
    };
  }

  async getWorkspace(actor: AuthenticatedAccount) {
    const { ownerUser, profile, application } =
      await this.resolveOwnedProfileAndApplication(actor.id);

    const [categories, services, revisions, serviceModerations] =
      await Promise.all([
        this.prisma.serviceCategory.findMany({
          orderBy: { nameEn: "asc" },
        }),
        this.prisma.providerService.findMany({
          where: { providerProfileId: profile.id },
          orderBy: { updatedAt: "desc" },
        }),
        this.prisma.serviceRevision.findMany({
          where: { providerProfileId: profile.id },
          orderBy: { version: "desc" },
        }),
        this.prisma.serviceModeration.findMany({
          where: { providerProfileId: profile.id },
          orderBy: { submittedAt: "desc" },
        }),
      ]);

    const serviceIds = services.map((s) => s.id);
    const targetIds = [profile.id, application.id, ...serviceIds];
    const recentAudit = await this.prisma.auditEvent.findMany({
      where: { targetId: { in: targetIds } },
      orderBy: { createdAt: "desc" },
      take: 16,
    });

    const revMap = new Map(revisions.map((r) => [r.id, r]));

    return {
      ownerUser: mapSafeUserDto(ownerUser, profile.id),
      profile: mapProviderProfileDto(profile),
      application: mapProviderApplicationDto(application),
      categories: categories.map(mapCategoryDto),
      services: services.map(mapProviderServiceDto),
      revisions: revisions.map(mapServiceRevisionDto),
      serviceModerations: serviceModerations.map(mapServiceModerationDto),
      bookings: [],
      summaryCounts: {
        total: services.length,
        published: services.filter(
          (s) => s.status === ServiceLifecycleStatus.published,
        ).length,
        pendingReview: services.filter(
          (s) =>
            s.status === ServiceLifecycleStatus.pending_review ||
            revMap.get(s.currentRevisionId)?.moderationStatus ===
              ServiceModerationStatus.pending_review,
        ).length,
        changesRequested: services.filter(
          (s) => s.status === ServiceLifecycleStatus.changes_requested,
        ).length,
        draft: services.filter(
          (s) => s.status === ServiceLifecycleStatus.draft,
        ).length,
        suspendedOrUnpublished: services.filter(
          (s) =>
            s.status === ServiceLifecycleStatus.suspended ||
            s.status === ServiceLifecycleStatus.unpublished,
        ).length,
      },
      recentReviewActivity: recentAudit.map(mapAuditEventDto),
    };
  }

  async getServiceDetailForOwner(
    actor: AuthenticatedAccount,
    serviceId: string,
  ) {
    const { ownerUser, profile, application } =
      await this.resolveOwnedProfileAndApplication(actor.id);

    const service = await this.prisma.providerService.findUnique({
      where: { id: serviceId },
    });
    if (!service) {
      throw new NotFoundException({
        error: "SERVICE_NOT_FOUND",
        message: "Service record was not found.",
        localizedMessage: {
          en: "Service record was not found.",
          ar: "سجل الخدمة غير موجود.",
        },
      });
    }
    assertResourceOwnership(actor, service.ownerUserId);

    const [categories, revisions, moderations] = await Promise.all([
      this.prisma.serviceCategory.findMany({ orderBy: { nameEn: "asc" } }),
      this.prisma.serviceRevision.findMany({
        where: { serviceId: service.id },
        orderBy: { version: "desc" },
      }),
      this.prisma.serviceModeration.findMany({
        where: { serviceId: service.id },
        orderBy: { submittedAt: "desc" },
      }),
    ]);

    const currentRevision =
      revisions.find((r) => r.id === service.currentRevisionId) ?? null;
    const approvedRevision = service.approvedRevisionId
      ? (revisions.find((r) => r.id === service.approvedRevisionId) ?? null)
      : null;

    return {
      ownerUser: mapSafeUserDto(ownerUser, profile.id),
      profile: mapProviderProfileDto(profile),
      application: mapProviderApplicationDto(application),
      categories: categories.map(mapCategoryDto),
      service: mapProviderServiceDto(service),
      revisions: revisions.map(mapServiceRevisionDto),
      currentRevision: currentRevision
        ? mapServiceRevisionDto(currentRevision)
        : null,
      approvedRevision: approvedRevision
        ? mapServiceRevisionDto(approvedRevision)
        : null,
      moderations: moderations.map(mapServiceModerationDto),
    };
  }

  async saveOnboardingProfile(
    actor: AuthenticatedAccount,
    dto: ProviderOnboardingDto,
  ) {
    const { profile, application } =
      await this.resolveOwnedProfileAndApplication(actor.id);
    assertResourceOwnership(actor, profile.ownerUserId);

    if (profile.suspended) {
      throw new ForbiddenException({
        error: "PROVIDER_SUSPENDED",
        message: "Suspended providers cannot modify onboarding applications.",
        localizedMessage: {
          en: "Suspended providers cannot modify onboarding applications.",
          ar: "لا يمكن لمزودي الخدمة الموقوفين تعديل طلب الانضمام.",
        },
      });
    }

    const nextStatus = dto.submitImmediately
      ? OnboardingStatus.submitted
      : application.status === OnboardingStatus.approved
        ? OnboardingStatus.approved
        : OnboardingStatus.draft;

    const commercialRegRef = dto.commercialRegRef.trim();
    const contactPhone = validateOptionalContactServer(
      dto.contactPhone,
      "Workshop phone",
      "هاتف المركز",
    );
    const whatsappNumber = validateOptionalContactServer(
      dto.whatsappNumber,
      "WhatsApp number",
      "رقم واتساب",
    );
    if (dto.primaryCategoryId) {
      await this.validateActiveCategoryOrThrow(dto.primaryCategoryId);
    }

    const mapRegion = inferWorkshopMapRegion(dto.governorateEn, dto.mapRegion);
    const coords = MAP_REGION_COORDINATES[mapRegion];
    const contactName =
      dto.contactName?.trim() || dto.applicantName?.trim() || actor.displayName.en;

    const result = await this.prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: actor.id },
        data: {
          displayNameEn: contactName,
          displayNameAr: contactName,
          governorateEn: dto.governorateEn.trim(),
          governorateAr: dto.governorateAr.trim(),
        },
      });

      const updatedProfile = await tx.providerProfile.update({
        where: { id: profile.id },
        data: {
          workshopNameEn: dto.workshopNameEn.trim(),
          workshopNameAr: dto.workshopNameAr.trim(),
          governorateEn: dto.governorateEn.trim(),
          governorateAr: dto.governorateAr.trim(),
          addressSummaryEn: dto.addressSummary.trim(),
          addressSummaryAr: (
            dto.addressSummaryAr ?? dto.addressSummary
          ).trim(),
          baysCount: dto.baysCount,
          contactExt: dto.contactExt?.trim() || profile.contactExt,
          contactPhone,
          whatsappNumber,
          mapRegion,
          latitude: coords.lat,
          longitude: coords.lng,
          primaryCategoryId: dto.primaryCategoryId?.trim() || null,
          bioEn: dto.bioEn?.trim() || null,
          bioAr: dto.bioAr?.trim() || null,
          onboardingStatus: nextStatus,
          version: { increment: 1 },
        },
      });

      const updatedApplication = await tx.providerApplication.update({
        where: { id: application.id },
        data: {
          commercialRegRef,
          diagnosticCapabilitiesEn: dto.diagnosticCapabilities.trim(),
          diagnosticCapabilitiesAr: (
            dto.diagnosticCapabilitiesAr ?? dto.diagnosticCapabilities
          ).trim(),
          primaryCategoryId: dto.primaryCategoryId?.trim() || null,
          applicantName: dto.applicantName?.trim() || contactName,
          status: nextStatus,
          submittedAt: dto.submitImmediately ? new Date() : application.submittedAt,
          version: { increment: 1 },
        },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: UserRole.provider,
        action: dto.submitImmediately
          ? "provider.application_submitted"
          : "provider.application_saved",
        targetType: "provider_application",
        targetId: updatedApplication.id,
        summaryEn: dto.submitImmediately
          ? `Submitted provider onboarding application for ${updatedProfile.workshopNameEn}`
          : `Saved draft provider onboarding profile for ${updatedProfile.workshopNameEn}`,
        summaryAr: dto.submitImmediately
          ? `إرسال طلب اعتماد مركز ${updatedProfile.workshopNameAr}`
          : `حفظ مسودة ملف اعتماد مركز ${updatedProfile.workshopNameAr}`,
        metadata: { outcome: nextStatus },
      });

      return { updatedUser, updatedProfile, updatedApplication };
    });

    return {
      profile: mapProviderProfileDto(result.updatedProfile),
      application: mapProviderApplicationDto(result.updatedApplication),
    };
  }

  async updateProviderProfile(
    actor: AuthenticatedAccount,
    dto: ProviderProfileUpdateDto,
  ) {
    const { profile, application } =
      await this.resolveOwnedProfileAndApplication(actor.id);
    assertResourceOwnership(actor, profile.ownerUserId);

    if (profile.suspended) {
      throw new ForbiddenException({
        error: "PROVIDER_SUSPENDED",
        message: "Suspended providers cannot modify their profile.",
        localizedMessage: {
          en: "Suspended providers cannot modify their profile.",
          ar: "لا يمكن لمزودي الخدمة الموقوفين تعديل ملف المركز.",
        },
      });
    }

    const contactPhone = validateOptionalContactServer(
      dto.contactPhone,
      "Workshop phone",
      "هاتف المركز",
    );
    const whatsappNumber = validateOptionalContactServer(
      dto.whatsappNumber,
      "WhatsApp number",
      "رقم واتساب",
    );
    if (dto.primaryCategoryId) {
      await this.validateActiveCategoryOrThrow(dto.primaryCategoryId);
    }

    const mapRegion = inferWorkshopMapRegion(dto.governorateEn, dto.mapRegion);
    const coords = MAP_REGION_COORDINATES[mapRegion];

    const result = await this.prisma.$transaction(async (tx) => {
      const prof = await tx.providerProfile.update({
        where: { id: profile.id },
        data: {
          workshopNameEn: dto.workshopNameEn.trim(),
          workshopNameAr: dto.workshopNameAr.trim(),
          governorateEn: dto.governorateEn.trim(),
          governorateAr: dto.governorateAr.trim(),
          addressSummaryEn: dto.addressSummary.trim(),
          addressSummaryAr: (
            dto.addressSummaryAr ?? dto.addressSummary
          ).trim(),
          baysCount: dto.baysCount,
          contactExt: dto.contactExt.trim(),
          contactPhone,
          whatsappNumber,
          mapRegion,
          latitude: coords.lat,
          longitude: coords.lng,
          primaryCategoryId: dto.primaryCategoryId?.trim() || null,
          bioEn: dto.bioEn?.trim() || null,
          bioAr: dto.bioAr?.trim() || null,
          version: { increment: 1 },
        },
      });

      const updatedApplication = await tx.providerApplication.update({
        where: { id: application.id },
        data: {
          commercialRegRef: dto.commercialRegRef.trim(),
          diagnosticCapabilitiesEn: dto.diagnosticCapabilities.trim(),
          diagnosticCapabilitiesAr: (
            dto.diagnosticCapabilitiesAr ?? dto.diagnosticCapabilities
          ).trim(),
          primaryCategoryId: dto.primaryCategoryId?.trim() || null,
          ...(dto.applicantName?.trim()
            ? { applicantName: dto.applicantName.trim() }
            : {}),
          version: { increment: 1 },
        },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: UserRole.provider,
        action: "provider.profile_updated",
        targetType: "provider_profile",
        targetId: prof.id,
        summaryEn: `Updated workshop profile details for ${prof.workshopNameEn}`,
        summaryAr: `تحديث بيانات ملف مركز ${prof.workshopNameAr}`,
      });

      return { prof, updatedApplication };
    });

    return {
      profile: mapProviderProfileDto(result.prof),
      application: mapProviderApplicationDto(result.updatedApplication),
    };
  }

  async saveServiceDraft(
    actor: AuthenticatedAccount,
    dto: SaveProviderServiceDto,
  ) {
    const { profile } = await this.resolveOwnedProfileAndApplication(actor.id);
    assertResourceOwnership(actor, profile.ownerUserId);
    this.assertProviderNotSuspended(profile);

    await this.validateActiveCategoryOrThrow(dto.categoryId);
    const payload = this.normalizeServicePayload(dto, profile);

    const result = await this.prisma.$transaction(async (tx) => {
      if (!dto.serviceId) {
        const createdService = await tx.providerService.create({
          data: {
            providerProfileId: profile.id,
            ownerUserId: actor.id,
            categoryId: payload.categoryId,
            titleEn: payload.titleEn,
            titleAr: payload.titleAr,
            descriptionEn: payload.descriptionEn,
            descriptionAr: payload.descriptionAr,
            priceEgp: payload.priceEgp,
            estimatedMinutes: payload.estimatedMinutes,
            status: ServiceLifecycleStatus.draft,
            currentRevisionId: "pending",
            governorateEn: payload.governorateEn,
            governorateAr: payload.governorateAr,
            addressSummaryEn: payload.addressSummaryEn,
            addressSummaryAr: payload.addressSummaryAr,
            contactPhone: payload.contactPhone,
            whatsappNumber: payload.whatsappNumber,
            imageUrl: payload.imageUrl,
            pricingNoteEn: payload.pricingNoteEn,
            pricingNoteAr: payload.pricingNoteAr,
          },
        });

        const revision = await tx.serviceRevision.create({
          data: {
            serviceId: createdService.id,
            providerProfileId: profile.id,
            version: 1,
            titleSnapshotEn: payload.titleEn,
            titleSnapshotAr: payload.titleAr,
            priceEgpSnapshot: payload.priceEgp,
            descriptionSnapshotEn: payload.descriptionEn,
            descriptionSnapshotAr: payload.descriptionAr,
            categoryIdSnapshot: payload.categoryId,
            estimatedMinutesSnapshot: payload.estimatedMinutes,
            governorateSnapshotEn: payload.governorateEn,
            governorateSnapshotAr: payload.governorateAr,
            addressSnapshotEn: payload.addressSummaryEn,
            addressSnapshotAr: payload.addressSummaryAr,
            contactPhoneSnapshot: payload.contactPhone,
            whatsappNumberSnapshot: payload.whatsappNumber,
            imageUrlSnapshot: payload.imageUrl,
            pricingNoteSnapshotEn: payload.pricingNoteEn,
            pricingNoteSnapshotAr: payload.pricingNoteAr,
            moderationStatus: ServiceModerationStatus.draft,
            changeNoteEn: payload.changeNoteEn,
            changeNoteAr: payload.changeNoteAr,
            createdByUserId: actor.id,
          },
        });

        const service = await tx.providerService.update({
          where: { id: createdService.id },
          data: { currentRevisionId: revision.id },
        });

        await writeAuditTx(tx, {
          actorUserId: actor.id,
          actorRole: UserRole.provider,
          action: "provider.service_draft_created",
          targetType: "service",
          targetId: service.id,
          summaryEn: `Created private draft v1 for "${payload.titleEn}"`,
          summaryAr: `إنشاء مسودة خاصة (الإصدار 1) لخدمة "${payload.titleAr}"`,
        });

        return { service, revision };
      }

      const existing = await tx.providerService.findUnique({
        where: { id: dto.serviceId },
      });
      if (!existing) {
        throw new NotFoundException({
          error: "SERVICE_NOT_FOUND",
          message: "Service record was not found.",
          localizedMessage: {
            en: "Service record was not found.",
            ar: "سجل الخدمة غير موجود.",
          },
        });
      }
      assertResourceOwnership(actor, existing.ownerUserId);

      const nextStatus =
        existing.status === ServiceLifecycleStatus.published
          ? ServiceLifecycleStatus.published
          : existing.status === ServiceLifecycleStatus.changes_requested
            ? ServiceLifecycleStatus.changes_requested
            : existing.status === ServiceLifecycleStatus.suspended
              ? ServiceLifecycleStatus.suspended
              : ServiceLifecycleStatus.draft;

      if (
        !ALLOWED_PROVIDER_STATUS_TRANSITIONS[existing.status].includes(
          nextStatus,
        )
      ) {
        throw new ConflictException({
          error: "INVALID_SERVICE_TRANSITION",
          message: `Service cannot save draft from "${existing.status}" state.`,
          localizedMessage: {
            en: `Service cannot save draft from "${existing.status}" state.`,
            ar: `لا يمكن حفظ المسودة في حالة الخدمة الحالية (${existing.status}).`,
          },
        });
      }

      const currentRev = await tx.serviceRevision.findUnique({
        where: { id: existing.currentRevisionId },
      });

      const canEditInPlace =
        currentRev &&
        currentRev.id !== existing.approvedRevisionId &&
        (currentRev.moderationStatus === ServiceModerationStatus.draft ||
          currentRev.moderationStatus === null);

      let revision;
      if (canEditInPlace && currentRev) {
        revision = await tx.serviceRevision.update({
          where: { id: currentRev.id },
          data: {
            titleSnapshotEn: payload.titleEn,
            titleSnapshotAr: payload.titleAr,
            priceEgpSnapshot: payload.priceEgp,
            descriptionSnapshotEn: payload.descriptionEn,
            descriptionSnapshotAr: payload.descriptionAr,
            categoryIdSnapshot: payload.categoryId,
            estimatedMinutesSnapshot: payload.estimatedMinutes,
            governorateSnapshotEn: payload.governorateEn,
            governorateSnapshotAr: payload.governorateAr,
            addressSnapshotEn: payload.addressSummaryEn,
            addressSnapshotAr: payload.addressSummaryAr,
            contactPhoneSnapshot: payload.contactPhone,
            whatsappNumberSnapshot: payload.whatsappNumber,
            imageUrlSnapshot: payload.imageUrl,
            pricingNoteSnapshotEn: payload.pricingNoteEn,
            pricingNoteSnapshotAr: payload.pricingNoteAr,
            moderationStatus: ServiceModerationStatus.draft,
            changeNoteEn: payload.changeNoteEn,
            changeNoteAr: payload.changeNoteAr,
          },
        });
      } else {
        const latestRev = await tx.serviceRevision.findFirst({
          where: { serviceId: existing.id },
          orderBy: { version: "desc" },
        });
        const nextVersion = (latestRev?.version ?? 0) + 1;
        revision = await tx.serviceRevision.create({
          data: {
            serviceId: existing.id,
            providerProfileId: profile.id,
            version: nextVersion,
            titleSnapshotEn: payload.titleEn,
            titleSnapshotAr: payload.titleAr,
            priceEgpSnapshot: payload.priceEgp,
            descriptionSnapshotEn: payload.descriptionEn,
            descriptionSnapshotAr: payload.descriptionAr,
            categoryIdSnapshot: payload.categoryId,
            estimatedMinutesSnapshot: payload.estimatedMinutes,
            governorateSnapshotEn: payload.governorateEn,
            governorateSnapshotAr: payload.governorateAr,
            addressSnapshotEn: payload.addressSummaryEn,
            addressSnapshotAr: payload.addressSummaryAr,
            contactPhoneSnapshot: payload.contactPhone,
            whatsappNumberSnapshot: payload.whatsappNumber,
            imageUrlSnapshot: payload.imageUrl,
            pricingNoteSnapshotEn: payload.pricingNoteEn,
            pricingNoteSnapshotAr: payload.pricingNoteAr,
            moderationStatus: ServiceModerationStatus.draft,
            changeNoteEn: payload.changeNoteEn,
            changeNoteAr: payload.changeNoteAr,
            createdByUserId: actor.id,
          },
        });
      }

      const isPublished =
        existing.status === ServiceLifecycleStatus.published &&
        Boolean(existing.approvedRevisionId);

      const updatedService = await tx.providerService.update({
        where: { id: existing.id },
        data: isPublished
          ? {
              currentRevisionId: revision.id,
              version: { increment: 1 },
            }
          : {
              categoryId: payload.categoryId,
              titleEn: payload.titleEn,
              titleAr: payload.titleAr,
              descriptionEn: payload.descriptionEn,
              descriptionAr: payload.descriptionAr,
              priceEgp: payload.priceEgp,
              estimatedMinutes: payload.estimatedMinutes,
              governorateEn: payload.governorateEn,
              governorateAr: payload.governorateAr,
              addressSummaryEn: payload.addressSummaryEn,
              addressSummaryAr: payload.addressSummaryAr,
              contactPhone: payload.contactPhone,
              whatsappNumber: payload.whatsappNumber,
              imageUrl: payload.imageUrl,
              pricingNoteEn: payload.pricingNoteEn,
              pricingNoteAr: payload.pricingNoteAr,
              status: nextStatus,
              currentRevisionId: revision.id,
              version: { increment: 1 },
            },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: UserRole.provider,
        action: "provider.service_draft_saved",
        targetType: "service",
        targetId: updatedService.id,
        summaryEn: `Saved private draft v${revision.version} for "${payload.titleEn}"`,
        summaryAr: `حفظ المسودة الخاصة (الإصدار ${revision.version}) لخدمة "${payload.titleAr}"`,
      });

      return { service: updatedService, revision };
    });

    return {
      service: mapProviderServiceDto(result.service),
      revision: mapServiceRevisionDto(result.revision),
    };
  }

  private async resolveIdempotentSubmission(
    ownerUserId: string,
    clientRequestId: string,
  ) {
    const existingMod = await this.prisma.serviceModeration.findUnique({
      where: {
        ownerUserId_clientRequestId: {
          ownerUserId,
          clientRequestId,
        },
      },
    });
    if (!existingMod) {
      return null;
    }
    const [service, revision] = await Promise.all([
      this.prisma.providerService.findUnique({
        where: { id: existingMod.serviceId },
      }),
      this.prisma.serviceRevision.findUnique({
        where: { id: existingMod.revisionId },
      }),
    ]);
    if (!service || !revision) {
      return null;
    }
    return {
      service: mapProviderServiceDto(service),
      revision: mapServiceRevisionDto(revision),
      moderation: mapServiceModerationDto(existingMod),
    };
  }

  async submitServiceForReview(
    actor: AuthenticatedAccount,
    dto: SubmitProviderServiceDto,
  ) {
    const { profile } = await this.resolveOwnedProfileAndApplication(actor.id);
    assertResourceOwnership(actor, profile.ownerUserId);
    this.assertProviderApprovedForModeration(profile);

    const clientRequestId = dto.clientRequestId.trim();
    if (!clientRequestId) {
      throwLocalizedBadRequest(
        "MISSING_CLIENT_REQUEST_ID",
        "clientRequestId is required for idempotent submission.",
        "معرف الطلب الفريد (clientRequestId) مطلوب لمنع تكرار الإرسال.",
      );
    }

    const existingIdempotent = await this.resolveIdempotentSubmission(
      actor.id,
      clientRequestId,
    );
    if (existingIdempotent) {
      return existingIdempotent;
    }

    await this.validateActiveCategoryOrThrow(dto.categoryId);
    const payload = this.normalizeServicePayload(dto, profile);
    const now = new Date();

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        if (!dto.serviceId) {
          const createdService = await tx.providerService.create({
            data: {
              providerProfileId: profile.id,
              ownerUserId: actor.id,
              categoryId: payload.categoryId,
              titleEn: payload.titleEn,
              titleAr: payload.titleAr,
              descriptionEn: payload.descriptionEn,
              descriptionAr: payload.descriptionAr,
              priceEgp: payload.priceEgp,
              estimatedMinutes: payload.estimatedMinutes,
              status: ServiceLifecycleStatus.pending_review,
              currentRevisionId: "pending",
              governorateEn: payload.governorateEn,
              governorateAr: payload.governorateAr,
              addressSummaryEn: payload.addressSummaryEn,
              addressSummaryAr: payload.addressSummaryAr,
              contactPhone: payload.contactPhone,
              whatsappNumber: payload.whatsappNumber,
              imageUrl: payload.imageUrl,
              pricingNoteEn: payload.pricingNoteEn,
              pricingNoteAr: payload.pricingNoteAr,
              lastSubmittedAt: now,
            },
          });

          const revision = await tx.serviceRevision.create({
            data: {
              serviceId: createdService.id,
              providerProfileId: profile.id,
              version: 1,
              titleSnapshotEn: payload.titleEn,
              titleSnapshotAr: payload.titleAr,
              priceEgpSnapshot: payload.priceEgp,
              descriptionSnapshotEn: payload.descriptionEn,
              descriptionSnapshotAr: payload.descriptionAr,
              categoryIdSnapshot: payload.categoryId,
              estimatedMinutesSnapshot: payload.estimatedMinutes,
              governorateSnapshotEn: payload.governorateEn,
              governorateSnapshotAr: payload.governorateAr,
              addressSnapshotEn: payload.addressSummaryEn,
              addressSnapshotAr: payload.addressSummaryAr,
              contactPhoneSnapshot: payload.contactPhone,
              whatsappNumberSnapshot: payload.whatsappNumber,
              imageUrlSnapshot: payload.imageUrl,
              pricingNoteSnapshotEn: payload.pricingNoteEn,
              pricingNoteSnapshotAr: payload.pricingNoteAr,
              moderationStatus: ServiceModerationStatus.pending_review,
              submittedAt: now,
              clientRequestId,
              changeNoteEn: payload.changeNoteEn,
              changeNoteAr: payload.changeNoteAr,
              createdByUserId: actor.id,
            },
          });

          const service = await tx.providerService.update({
            where: { id: createdService.id },
            data: { currentRevisionId: revision.id },
          });

          const moderation = await tx.serviceModeration.create({
            data: {
              serviceId: service.id,
              revisionId: revision.id,
              providerProfileId: profile.id,
              ownerUserId: actor.id,
              status: ServiceModerationStatus.pending_review,
              snapshotVersion: revision.version,
              submittedAt: now,
              submittedByUserId: actor.id,
              clientRequestId,
            },
          });

          await writeAuditTx(tx, {
            actorUserId: actor.id,
            actorRole: UserRole.provider,
            action: "provider.service_submitted",
            targetType: "service",
            targetId: service.id,
            summaryEn: `Submitted "${payload.titleEn}" v1 for moderation review`,
            summaryAr: `إرسال "${payload.titleAr}" (الإصدار 1) لمراجعة المشرف`,
            metadata: { outcome: "pending_review" },
          });

          return { service, revision, moderation };
        }

        const currentService = await tx.providerService.findUnique({
          where: { id: dto.serviceId },
        });
        if (!currentService) {
          throw new NotFoundException({
            error: "SERVICE_NOT_FOUND",
            message: "Service record was not found.",
            localizedMessage: {
              en: "Service record was not found.",
              ar: "سجل الخدمة غير موجود.",
            },
          });
        }
        assertResourceOwnership(actor, currentService.ownerUserId);

        const activePending = await tx.serviceModeration.findFirst({
          where: {
            serviceId: currentService.id,
            status: ServiceModerationStatus.pending_review,
          },
        });
        if (activePending) {
          throw new ConflictException({
            error: "PENDING_MODERATION_EXISTS",
            message:
              "A pending moderation submission already exists for this service. Withdraw or wait for review first.",
            localizedMessage: {
              en: "A pending moderation submission already exists for this service. Withdraw or wait for review first.",
              ar: "يوجد طلب مراجعة معلق بالفعل لهذه الخدمة. يرجى انتظار القرار أو سحب الطلب أولاً.",
            },
          });
        }

        const isLivePublished =
          currentService.status === ServiceLifecycleStatus.published &&
          Boolean(currentService.approvedRevisionId);
        const nextStatus = isLivePublished
          ? ServiceLifecycleStatus.published
          : ServiceLifecycleStatus.pending_review;

        if (
          !ALLOWED_PROVIDER_STATUS_TRANSITIONS[currentService.status].includes(
            nextStatus,
          )
        ) {
          throw new ConflictException({
            error: "INVALID_SERVICE_TRANSITION",
            message: `Cannot submit service from "${currentService.status}" status.`,
            localizedMessage: {
              en: `Cannot submit service from "${currentService.status}" status.`,
              ar: `لا يمكن إرسال الخدمة للمراجعة من الحالة الحالية (${currentService.status}).`,
            },
          });
        }

        const currentRev = await tx.serviceRevision.findUnique({
          where: { id: currentService.currentRevisionId },
        });

        const canReuseCurrentRevision =
          currentRev &&
          currentRev.id !== currentService.approvedRevisionId &&
          (currentRev.moderationStatus === ServiceModerationStatus.draft ||
            currentRev.moderationStatus === null);

        let revision;
        if (canReuseCurrentRevision && currentRev) {
          revision = await tx.serviceRevision.update({
            where: { id: currentRev.id },
            data: {
              titleSnapshotEn: payload.titleEn,
              titleSnapshotAr: payload.titleAr,
              priceEgpSnapshot: payload.priceEgp,
              descriptionSnapshotEn: payload.descriptionEn,
              descriptionSnapshotAr: payload.descriptionAr,
              categoryIdSnapshot: payload.categoryId,
              estimatedMinutesSnapshot: payload.estimatedMinutes,
              governorateSnapshotEn: payload.governorateEn,
              governorateSnapshotAr: payload.governorateAr,
              addressSnapshotEn: payload.addressSummaryEn,
              addressSnapshotAr: payload.addressSummaryAr,
              contactPhoneSnapshot: payload.contactPhone,
              whatsappNumberSnapshot: payload.whatsappNumber,
              imageUrlSnapshot: payload.imageUrl,
              pricingNoteSnapshotEn: payload.pricingNoteEn,
              pricingNoteSnapshotAr: payload.pricingNoteAr,
              moderationStatus: ServiceModerationStatus.pending_review,
              submittedAt: now,
              clientRequestId,
              changeNoteEn: payload.changeNoteEn,
              changeNoteAr: payload.changeNoteAr,
            },
          });
        } else {
          const latestRev = await tx.serviceRevision.findFirst({
            where: { serviceId: currentService.id },
            orderBy: { version: "desc" },
          });
          const nextVersion = (latestRev?.version ?? 0) + 1;
          revision = await tx.serviceRevision.create({
            data: {
              serviceId: currentService.id,
              providerProfileId: profile.id,
              version: nextVersion,
              titleSnapshotEn: payload.titleEn,
              titleSnapshotAr: payload.titleAr,
              priceEgpSnapshot: payload.priceEgp,
              descriptionSnapshotEn: payload.descriptionEn,
              descriptionSnapshotAr: payload.descriptionAr,
              categoryIdSnapshot: payload.categoryId,
              estimatedMinutesSnapshot: payload.estimatedMinutes,
              governorateSnapshotEn: payload.governorateEn,
              governorateSnapshotAr: payload.governorateAr,
              addressSnapshotEn: payload.addressSummaryEn,
              addressSnapshotAr: payload.addressSummaryAr,
              contactPhoneSnapshot: payload.contactPhone,
              whatsappNumberSnapshot: payload.whatsappNumber,
              imageUrlSnapshot: payload.imageUrl,
              pricingNoteSnapshotEn: payload.pricingNoteEn,
              pricingNoteSnapshotAr: payload.pricingNoteAr,
              moderationStatus: ServiceModerationStatus.pending_review,
              submittedAt: now,
              clientRequestId,
              changeNoteEn: payload.changeNoteEn,
              changeNoteAr: payload.changeNoteAr,
              createdByUserId: actor.id,
            },
          });
        }

        const lockedUpdate = await tx.providerService.updateMany({
          where: {
            id: currentService.id,
            version: currentService.version,
          },
          data: isLivePublished
            ? {
                currentRevisionId: revision.id,
                lastSubmittedAt: now,
                version: { increment: 1 },
              }
            : {
                categoryId: payload.categoryId,
                titleEn: payload.titleEn,
                titleAr: payload.titleAr,
                descriptionEn: payload.descriptionEn,
                descriptionAr: payload.descriptionAr,
                priceEgp: payload.priceEgp,
                estimatedMinutes: payload.estimatedMinutes,
                governorateEn: payload.governorateEn,
                governorateAr: payload.governorateAr,
                addressSummaryEn: payload.addressSummaryEn,
                addressSummaryAr: payload.addressSummaryAr,
                contactPhone: payload.contactPhone,
                whatsappNumber: payload.whatsappNumber,
                imageUrl: payload.imageUrl,
                pricingNoteEn: payload.pricingNoteEn,
                pricingNoteAr: payload.pricingNoteAr,
                status: nextStatus,
                currentRevisionId: revision.id,
                lastSubmittedAt: now,
                version: { increment: 1 },
              },
        });

        if (lockedUpdate.count === 0) {
          throw new ConflictException({
            error: "CONCURRENT_SERVICE_MODIFICATION",
            message:
              "This service changed concurrently. Reload and retry submission.",
            localizedMessage: {
              en: "This service changed concurrently. Reload and retry submission.",
              ar: "تم تعديل هذه الخدمة بشكل متزامن. يرجى التحديث وإعادة الإرسال.",
            },
          });
        }

        const updatedService = await tx.providerService.findUniqueOrThrow({
          where: { id: currentService.id },
        });

        const moderation = await tx.serviceModeration.create({
          data: {
            serviceId: updatedService.id,
            revisionId: revision.id,
            providerProfileId: profile.id,
            ownerUserId: actor.id,
            status: ServiceModerationStatus.pending_review,
            snapshotVersion: revision.version,
            submittedAt: now,
            submittedByUserId: actor.id,
            clientRequestId,
          },
        });

        await writeAuditTx(tx, {
          actorUserId: actor.id,
          actorRole: UserRole.provider,
          action: "provider.service_submitted",
          targetType: "service",
          targetId: updatedService.id,
          summaryEn: `Submitted "${payload.titleEn}" v${revision.version} for review`,
          summaryAr: `إرسال "${payload.titleAr}" الإصدار ${revision.version} للمراجعة`,
          metadata: { outcome: nextStatus },
        });

        return { service: updatedService, revision, moderation };
      });

      return {
        service: mapProviderServiceDto(result.service),
        revision: mapServiceRevisionDto(result.revision),
        moderation: mapServiceModerationDto(result.moderation),
      };
    } catch (error) {
      if (
        (error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002") ||
        error instanceof ConflictException
      ) {
        const retried = await this.resolveIdempotentSubmission(
          actor.id,
          clientRequestId,
        );
        if (retried) {
          return retried;
        }
      }
      throw error;
    }
  }

  async resubmitServiceRevision(
    actor: AuthenticatedAccount,
    serviceId: string,
    dto: ResubmitProviderServiceDto,
  ) {
    const { profile } = await this.resolveOwnedProfileAndApplication(actor.id);
    assertResourceOwnership(actor, profile.ownerUserId);
    this.assertProviderApprovedForModeration(profile);

    const existingIdempotent = await this.resolveIdempotentSubmission(
      actor.id,
      dto.clientRequestId.trim(),
    );
    if (existingIdempotent) {
      return existingIdempotent;
    }

    const service = await this.prisma.providerService.findUnique({
      where: { id: serviceId },
    });
    if (!service) {
      throw new NotFoundException({
        error: "SERVICE_NOT_FOUND",
        message: "Service record was not found.",
        localizedMessage: {
          en: "Service record was not found.",
          ar: "سجل الخدمة غير موجود.",
        },
      });
    }
    assertResourceOwnership(actor, service.ownerUserId);

    const currentRevision = await this.prisma.serviceRevision.findUnique({
      where: { id: service.currentRevisionId },
    });

    return this.submitServiceForReview(actor, {
      serviceId: service.id,
      categoryId:
        dto.categoryId ??
        currentRevision?.categoryIdSnapshot ??
        service.categoryId,
      titleEn:
        dto.titleEn ?? currentRevision?.titleSnapshotEn ?? service.titleEn,
      titleAr:
        dto.titleAr ?? currentRevision?.titleSnapshotAr ?? service.titleAr,
      descriptionEn:
        dto.descriptionEn ??
        currentRevision?.descriptionSnapshotEn ??
        service.descriptionEn,
      descriptionAr:
        dto.descriptionAr ??
        currentRevision?.descriptionSnapshotAr ??
        service.descriptionAr,
      priceEgp:
        dto.priceEgp ?? currentRevision?.priceEgpSnapshot ?? service.priceEgp,
      estimatedMinutes:
        dto.estimatedMinutes ??
        currentRevision?.estimatedMinutesSnapshot ??
        service.estimatedMinutes,
      governorateEn:
        dto.governorateEn ??
        currentRevision?.governorateSnapshotEn ??
        service.governorateEn ??
        profile.governorateEn,
      governorateAr:
        dto.governorateAr ??
        currentRevision?.governorateSnapshotAr ??
        service.governorateAr ??
        profile.governorateAr,
      addressSummaryEn:
        dto.addressSummaryEn ??
        currentRevision?.addressSnapshotEn ??
        service.addressSummaryEn ??
        profile.addressSummaryEn,
      addressSummaryAr:
        dto.addressSummaryAr ??
        currentRevision?.addressSnapshotAr ??
        service.addressSummaryAr ??
        profile.addressSummaryAr,
      contactPhone:
        "contactPhone" in dto
          ? dto.contactPhone
          : (currentRevision?.contactPhoneSnapshot ??
            service.contactPhone ??
            profile.contactPhone ??
            undefined),
      whatsappNumber:
        "whatsappNumber" in dto
          ? dto.whatsappNumber
          : (currentRevision?.whatsappNumberSnapshot ??
            service.whatsappNumber ??
            profile.whatsappNumber ??
            undefined),
      imageUrl:
        "imageUrl" in dto
          ? dto.imageUrl
          : (currentRevision?.imageUrlSnapshot ?? service.imageUrl ?? undefined),
      pricingNoteEn:
        dto.pricingNoteEn ??
        currentRevision?.pricingNoteSnapshotEn ??
        service.pricingNoteEn ??
        undefined,
      pricingNoteAr:
        dto.pricingNoteAr ??
        currentRevision?.pricingNoteSnapshotAr ??
        service.pricingNoteAr ??
        undefined,
      changeNoteEn:
        dto.changeNoteEn ??
        currentRevision?.changeNoteEn ??
        "Updated revision and resubmitted for review",
      changeNoteAr:
        dto.changeNoteAr ??
        currentRevision?.changeNoteAr ??
        "تحديث الإصدار وإعادة إرساله للمراجعة",
      clientRequestId: dto.clientRequestId,
    });
  }

  async withdrawServiceSubmission(
    actor: AuthenticatedAccount,
    serviceId: string,
  ) {
    const service = await this.prisma.providerService.findUnique({
      where: { id: serviceId },
    });
    if (!service) {
      throw new NotFoundException({
        error: "SERVICE_NOT_FOUND",
        message: "Service record was not found.",
        localizedMessage: {
          en: "Service record was not found.",
          ar: "سجل الخدمة غير موجود.",
        },
      });
    }
    assertResourceOwnership(actor, service.ownerUserId);

    const currentRev = await this.prisma.serviceRevision.findUnique({
      where: { id: service.currentRevisionId },
    });
    const hasPending =
      service.status === ServiceLifecycleStatus.pending_review ||
      currentRev?.moderationStatus === ServiceModerationStatus.pending_review;
    if (!hasPending) {
      throw new ConflictException({
        error: "NOT_PENDING_REVIEW",
        message: "Only pending review submissions can be withdrawn.",
        localizedMessage: {
          en: "Only pending review submissions can be withdrawn.",
          ar: "يمكن سحب الطلبات التي هي قيد المراجعة فقط.",
        },
      });
    }

    const nextStatus =
      service.status === ServiceLifecycleStatus.published
        ? ServiceLifecycleStatus.published
        : ServiceLifecycleStatus.draft;
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      if (
        currentRev &&
        currentRev.moderationStatus === ServiceModerationStatus.pending_review
      ) {
        await tx.serviceRevision.update({
          where: { id: currentRev.id },
          data: { moderationStatus: ServiceModerationStatus.draft },
        });
      }

      await tx.serviceModeration.updateMany({
        where: {
          serviceId: service.id,
          revisionId: service.currentRevisionId,
          status: ServiceModerationStatus.pending_review,
        },
        data: {
          status: ServiceModerationStatus.unpublished,
          reviewedAt: now,
          reviewerNoteEn: "Submission withdrawn to draft by provider.",
          reviewerNoteAr: "تم سحب طلب المراجعة إلى مسودة بواسطة مقدم الخدمة.",
        },
      });

      const srv = await tx.providerService.update({
        where: { id: service.id },
        data: {
          status: nextStatus,
          version: { increment: 1 },
        },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: UserRole.provider,
        action: "provider.service_withdrawn",
        targetType: "service",
        targetId: srv.id,
        summaryEn: `Withdrew pending review submission for "${srv.titleEn}"`,
        summaryAr: `سحب طلب مراجعة خدمة "${srv.titleAr}"`,
      });

      return srv;
    });

    return mapProviderServiceDto(updated);
  }

  async unpublishService(actor: AuthenticatedAccount, serviceId: string) {
    const service = await this.prisma.providerService.findUnique({
      where: { id: serviceId },
    });
    if (!service) {
      throw new NotFoundException({
        error: "SERVICE_NOT_FOUND",
        message: "Service record was not found.",
        localizedMessage: {
          en: "Service record was not found.",
          ar: "سجل الخدمة غير موجود.",
        },
      });
    }
    assertResourceOwnership(actor, service.ownerUserId);

    if (
      !ALLOWED_PROVIDER_STATUS_TRANSITIONS[service.status].includes(
        ServiceLifecycleStatus.unpublished,
      )
    ) {
      throw new ConflictException({
        error: "INVALID_SERVICE_TRANSITION",
        message: `Service cannot be unpublished from "${service.status}" state.`,
        localizedMessage: {
          en: `Service cannot be unpublished from "${service.status}" state.`,
          ar: `لا يمكن إلغاء نشر خدمة في الحالة الحالية (${service.status}).`,
        },
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const srv = await tx.providerService.update({
        where: { id: service.id },
        data: {
          status: ServiceLifecycleStatus.unpublished,
          approvedRevisionId: null,
          version: { increment: 1 },
        },
      });

      await tx.serviceRevision.updateMany({
        where: {
          id: service.currentRevisionId,
          moderationStatus: { not: ServiceModerationStatus.approved },
        },
        data: { moderationStatus: ServiceModerationStatus.unpublished },
      });

      await tx.serviceModeration.updateMany({
        where: {
          serviceId: service.id,
          status: ServiceModerationStatus.pending_review,
        },
        data: {
          status: ServiceModerationStatus.unpublished,
          reviewedAt: new Date(),
          reviewerNoteEn: "Service unpublished by provider.",
          reviewerNoteAr: "تم إيقاف نشر الخدمة بواسطة مقدم الخدمة.",
        },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: UserRole.provider,
        action: "provider.service_unpublished",
        targetType: "service",
        targetId: srv.id,
        summaryEn: `Unpublished service "${srv.titleEn}"`,
        summaryAr: `إلغاء نشر خدمة "${srv.titleAr}"`,
      });

      return srv;
    });

    return mapProviderServiceDto(updated);
  }
}
