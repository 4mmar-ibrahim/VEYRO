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
import { AuthenticatedAccount } from "../auth/auth.types";
import {
  ALLOWED_ONBOARDING_TRANSITIONS,
  mapAuditEventDto,
  mapCategoryDto,
  mapDtcKnowledgeDto,
  mapPlatformSettingsDto,
  mapProviderApplicationDto,
  mapProviderProfileDto,
  mapProviderServiceDto,
  mapSafeUserDto,
  mapServiceModerationDto,
  mapServiceRevisionDto,
  throwLocalizedBadRequest,
  writeAuditTx,
} from "../provider/stage4-mappers.util";
import {
  CategoryMutationDto,
  DtcKnowledgeMutationDto,
  OperationalSettingsPatchDto,
  ReviewApplicationDto,
  ReviewServiceModerationDto,
  SetProviderSuspensionDto,
  SetUserActiveStatusDto,
  UpdatePlatformSettingsDto,
  UpdatePrivilegedRoleDto,
  WithdrawPublishedServiceDto,
} from "./admin.dto";

const ALLOWED_SERVICE_MODERATION_TRANSITIONS: Record<
  ServiceModerationStatus,
  readonly ("approved" | "changes_requested" | "suspended")[]
> = {
  draft: ["suspended"],
  pending_review: ["approved", "changes_requested", "suspended"],
  changes_requested: ["approved", "suspended"],
  approved: ["changes_requested", "suspended"],
  suspended: ["approved", "changes_requested"],
  unpublished: ["suspended"],
};

function normalizeLocalizedInput(
  input: unknown,
): { en: string; ar: string } | undefined {
  if (typeof input === "string") {
    const trimmed = input.trim();
    return trimmed ? { en: trimmed, ar: trimmed } : undefined;
  }
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const rec = input as Record<string, unknown>;
    const en = typeof rec.en === "string" ? rec.en.trim() : "";
    const ar = typeof rec.ar === "string" ? rec.ar.trim() : "";
    if (!en && !ar) {
      return undefined;
    }
    return { en: en || ar, ar: ar || en };
  }
  if (input !== undefined && input !== null) {
    throwLocalizedBadRequest(
      "VALIDATION",
      "Reason or note must be text or a localized { en, ar } object.",
      "يجب أن تكون الملاحظة نصاً أو كائناً ثنائي اللغة.",
    );
  }
  return undefined;
}

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  private mapActor(actor: AuthenticatedAccount) {
    return {
      id: actor.id,
      role: actor.role,
      displayName: actor.displayName,
      handle: actor.handle,
      avatarInitials: actor.avatarInitials,
      governorate: actor.governorate,
      ...(actor.providerProfileId
        ? { providerProfileId: actor.providerProfileId }
        : {}),
      summaryHint: actor.summaryHint,
      active: actor.active,
    };
  }

  private async ensureDefaultPlatformSettings() {
    const existing = await this.prisma.platformSetting.findFirst({
      orderBy: { updatedAt: "asc" },
    });
    if (existing) {
      return existing;
    }
    return this.prisma.platformSetting.upsert({
      where: { id: "settings_global" },
      update: {},
      create: {
        id: "settings_global",
        maintenanceMode: false,
        requireCommercialRegForPublish: true,
        allowAiDiagnosticHandoff: true,
        maxVehiclesPerDriver: 5,
        directoryPageSize: 8,
        directoryShowContactButtons: true,
        updatedByUserId: "system",
      },
    });
  }

  async getOperationsWorkspace(actor: AuthenticatedAccount) {
    const [
      users,
      profiles,
      applications,
      services,
      serviceRevisions,
      serviceModerations,
      categories,
      dtcKnowledge,
      settings,
      auditEvents,
      totalScansCount,
    ] = await Promise.all([
      this.prisma.user.findMany({ orderBy: { createdAt: "desc" } }),
      this.prisma.providerProfile.findMany({ orderBy: { createdAt: "desc" } }),
      this.prisma.providerApplication.findMany({
        orderBy: { submittedAt: "desc" },
      }),
      this.prisma.providerService.findMany({ orderBy: { updatedAt: "desc" } }),
      this.prisma.serviceRevision.findMany({
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.serviceModeration.findMany({
        orderBy: { submittedAt: "desc" },
      }),
      this.prisma.serviceCategory.findMany({ orderBy: { nameEn: "asc" } }),
      this.prisma.diagnosticKnowledgeEntry.findMany({
        orderBy: { code: "asc" },
      }),
      this.ensureDefaultPlatformSettings(),
      this.prisma.auditEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
      this.prisma.diagnosticScan.count(),
    ]);

    const profileById = new Map(profiles.map((p) => [p.id, p]));
    const profileByOwner = new Map<string, typeof profiles[number]>();
    for (const profile of profiles) {
      if (!profileByOwner.has(profile.ownerUserId)) {
        profileByOwner.set(profile.ownerUserId, profile);
      }
    }
    const userDtos = users.map((u) =>
      mapSafeUserDto(u, profileByOwner.get(u.id)?.id),
    );
    const userMap = new Map(userDtos.map((u) => [u.id, u]));

    const latestAppByProfile = new Map<
      string,
      typeof applications[number]
    >();
    for (const app of applications) {
      if (!latestAppByProfile.has(app.providerProfileId)) {
        latestAppByProfile.set(app.providerProfileId, app);
      }
    }

    const revMap = new Map(serviceRevisions.map((r) => [r.id, r]));

    return {
      actor: this.mapActor(actor),
      applications: applications
        .map((app) => {
          const prof = profileById.get(app.providerProfileId);
          if (!prof) return null;
          return {
            application: mapProviderApplicationDto(app),
            profile: mapProviderProfileDto(prof),
            owner: userMap.get(app.ownerUserId),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
      providers: profiles.map((prof) => {
        const app = latestAppByProfile.get(prof.id) ?? null;
        const profServices = services.filter(
          (s) => s.providerProfileId === prof.id,
        );
        const pendingSubs = profServices.filter(
          (s) =>
            s.status === ServiceLifecycleStatus.pending_review ||
            revMap.get(s.currentRevisionId)?.moderationStatus ===
              ServiceModerationStatus.pending_review,
        ).length;
        return {
          profile: mapProviderProfileDto(prof),
          application: app ? mapProviderApplicationDto(app) : null,
          owner: userMap.get(prof.ownerUserId),
          totalServicesCount: profServices.length,
          publishedServicesCount: profServices.filter(
            (s) => s.status === ServiceLifecycleStatus.published,
          ).length,
          pendingSubmissionsCount: pendingSubs,
        };
      }),
      services: services.map(mapProviderServiceDto),
      serviceRevisions: serviceRevisions.map(mapServiceRevisionDto),
      serviceModerations: serviceModerations.map(mapServiceModerationDto),
      categories: categories.map(mapCategoryDto),
      users: userDtos,
      dtcKnowledge: dtcKnowledge.map(mapDtcKnowledgeDto),
      platformSettings: mapPlatformSettingsDto(settings),
      auditEvents: auditEvents.map(mapAuditEventDto),
      totalScansCount,
      totalServicesCount: services.length,
      overviewCounts: {
        pendingApplications: applications.filter(
          (a) =>
            a.status === OnboardingStatus.submitted ||
            a.status === OnboardingStatus.under_review,
        ).length,
        approvedApplications: applications.filter(
          (a) => a.status === OnboardingStatus.approved,
        ).length,
        rejectedApplications: applications.filter(
          (a) => a.status === OnboardingStatus.rejected,
        ).length,
        pendingServiceSubmissions: serviceModerations.filter(
          (m) => m.status === ServiceModerationStatus.pending_review,
        ).length,
        publishedServices: services.filter(
          (s) => s.status === ServiceLifecycleStatus.published,
        ).length,
        returnedOrDraftServices: services.filter(
          (s) =>
            s.status === ServiceLifecycleStatus.changes_requested ||
            s.status === ServiceLifecycleStatus.draft,
        ).length,
        suspendedServices: services.filter(
          (s) =>
            s.status === ServiceLifecycleStatus.suspended ||
            s.status === ServiceLifecycleStatus.unpublished,
        ).length,
        activeProviders: profiles.filter(
          (p) =>
            p.onboardingStatus === OnboardingStatus.approved && !p.suspended,
        ).length,
        suspendedProviders: profiles.filter((p) => p.suspended).length,
        activeUsers: users.filter((u) => u.active).length,
        suspendedUsers: users.filter((u) => !u.active).length,
        activeCategories: categories.filter((c) => c.active).length,
        inactiveCategories: categories.filter((c) => !c.active).length,
        activeKnowledgeEntries: dtcKnowledge.filter((k) => k.active).length,
        needsUpdateKnowledgeEntries: dtcKnowledge.filter(
          (k) => k.reviewStatus === "needs_update",
        ).length,
      },
    };
  }

  async getApplicationDetail(
    actor: AuthenticatedAccount,
    applicationId: string,
  ) {
    const application = await this.prisma.providerApplication.findUnique({
      where: { id: applicationId },
    });
    if (!application) {
      throw new NotFoundException({
        error: "APPLICATION_NOT_FOUND",
        message: "Workshop application was not found.",
        localizedMessage: {
          en: "Workshop application was not found.",
          ar: "طلب اعتماد المركز غير موجود.",
        },
      });
    }

    const [profile, owner, categories, relatedAuditEvents] = await Promise.all([
      this.prisma.providerProfile.findUnique({
        where: { id: application.providerProfileId },
      }),
      this.prisma.user.findUnique({ where: { id: application.ownerUserId } }),
      this.prisma.serviceCategory.findMany(),
      this.prisma.auditEvent.findMany({
        where: {
          targetId: {
            in: [application.id, application.providerProfileId],
          },
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
    ]);

    if (!profile) {
      throw new NotFoundException({
        error: "PROVIDER_PROFILE_NOT_FOUND",
        message: "Associated workshop profile was not found.",
        localizedMessage: {
          en: "Associated workshop profile was not found.",
          ar: "ملف المركز المرتبط غير موجود.",
        },
      });
    }

    const primaryCatId =
      application.primaryCategoryId ?? profile.primaryCategoryId;
    const primaryCategory = primaryCatId
      ? (categories.find((c) => c.id === primaryCatId) ?? null)
      : null;

    return {
      actor: this.mapActor(actor),
      application: mapProviderApplicationDto(application),
      profile: mapProviderProfileDto(profile),
      owner: owner ? mapSafeUserDto(owner, profile.id) : undefined,
      primaryCategory: primaryCategory ? mapCategoryDto(primaryCategory) : null,
      relatedAuditEvents: relatedAuditEvents.map(mapAuditEventDto),
    };
  }

  async reviewApplication(
    actor: AuthenticatedAccount,
    applicationId: string,
    dto: ReviewApplicationDto,
  ) {
    const trimmedNote = dto.note?.trim() ?? "";
    if (dto.nextStatus === OnboardingStatus.rejected && !trimmedNote) {
      throwLocalizedBadRequest(
        "REVIEW_NOTE_REQUIRED",
        "A clear review reason is required when rejecting an application.",
        "يجب إدخال سبب واضح عند رفض طلب انضمام المركز.",
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const currentApp = await tx.providerApplication.findUnique({
        where: { id: applicationId },
      });
      if (!currentApp) {
        throw new NotFoundException({
          error: "APPLICATION_NOT_FOUND",
          message: "Workshop application not found.",
          localizedMessage: {
            en: "Workshop application not found.",
            ar: "طلب المركز غير موجود.",
          },
        });
      }

      if (
        dto.expectedUpdatedAt &&
        currentApp.updatedAt.toISOString() !== dto.expectedUpdatedAt
      ) {
        throw new ConflictException({
          error: "STALE_APPLICATION_VERSION",
          message:
            "This application was already updated. Refresh before taking another action.",
          localizedMessage: {
            en: "This application was already updated. Refresh before taking another action.",
            ar: "تم تحديث هذا الطلب بالفعل. يرجى التحديث قبل تنفيذ إجراء آخر.",
          },
        });
      }

      if (currentApp.status === dto.nextStatus) {
        throw new ConflictException({
          error: "APPLICATION_ALREADY_IN_STATUS",
          message: `Application is already in "${dto.nextStatus}" status.`,
          localizedMessage: {
            en: `Application is already in "${dto.nextStatus}" status.`,
            ar: `الطلب بالفعل في حالة "${dto.nextStatus}".`,
          },
        });
      }

      const allowed = ALLOWED_ONBOARDING_TRANSITIONS[currentApp.status] ?? [];
      if (!allowed.includes(dto.nextStatus)) {
        throw new ConflictException({
          error: "INVALID_APPLICATION_TRANSITION",
          message: `Invalid transition from "${currentApp.status}" to "${dto.nextStatus}".`,
          localizedMessage: {
            en: `Invalid transition from "${currentApp.status}" to "${dto.nextStatus}".`,
            ar: `انتقال غير مسموح من "${currentApp.status}" إلى "${dto.nextStatus}".`,
          },
        });
      }

      const noteFallbackEn =
        dto.nextStatus === OnboardingStatus.approved
          ? trimmedNote || "Approved after credential and bay check."
          : dto.nextStatus === OnboardingStatus.under_review
            ? trimmedNote || "Application moved into active review."
            : trimmedNote;

      const lockResult = await tx.providerApplication.updateMany({
        where: {
          id: currentApp.id,
          version: currentApp.version,
          status: currentApp.status,
        },
        data: {
          status: dto.nextStatus,
          reviewerNoteEn: noteFallbackEn,
          reviewerNoteAr: noteFallbackEn,
          version: { increment: 1 },
        },
      });

      if (lockResult.count === 0) {
        throw new ConflictException({
          error: "CONCURRENT_APPLICATION_REVIEW",
          message:
            "Another moderator already updated this application. Reload to view the latest status.",
          localizedMessage: {
            en: "Another moderator already updated this application. Reload to view the latest status.",
            ar: "قام مشرف آخر بتحديث هذا الطلب للتو. يرجى التحديث لعرض أحدث حالة.",
          },
        });
      }

      const nextApp = await tx.providerApplication.findUniqueOrThrow({
        where: { id: currentApp.id },
      });

      const prof = await tx.providerProfile.update({
        where: { id: currentApp.providerProfileId },
        data: {
          onboardingStatus: dto.nextStatus,
          version: { increment: 1 },
        },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action:
          dto.nextStatus === OnboardingStatus.approved
            ? "admin.provider_approved"
            : dto.nextStatus === OnboardingStatus.under_review
              ? "admin.provider_under_review"
              : "admin.provider_rejected",
        targetType: "provider_application",
        targetId: nextApp.id,
        summaryEn: `Set onboarding status for ${prof.workshopNameEn} to ${dto.nextStatus}`,
        summaryAr: `تحديث حالة اعتماد ${prof.workshopNameAr} إلى ${dto.nextStatus}`,
        metadata: {
          outcome: dto.nextStatus,
          reason: trimmedNote || undefined,
          previousValue: currentApp.status,
          nextValue: dto.nextStatus,
        },
      });

      return nextApp;
    });

    return mapProviderApplicationDto(updated);
  }

  async listProviders(actor: AuthenticatedAccount) {
    const [profiles, applications, users, services, revisions] =
      await Promise.all([
        this.prisma.providerProfile.findMany({ orderBy: { createdAt: "desc" } }),
        this.prisma.providerApplication.findMany({
          orderBy: { submittedAt: "desc" },
        }),
        this.prisma.user.findMany(),
        this.prisma.providerService.findMany(),
        this.prisma.serviceRevision.findMany(),
      ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const revMap = new Map(revisions.map((r) => [r.id, r]));
    const appByProf = new Map<string, typeof applications[number]>();
    for (const app of applications) {
      if (!appByProf.has(app.providerProfileId)) {
        appByProf.set(app.providerProfileId, app);
      }
    }

    return {
      actor: this.mapActor(actor),
      providers: profiles.map((profile) => {
        const owner = userMap.get(profile.ownerUserId);
        const profServices = services.filter(
          (s) => s.providerProfileId === profile.id,
        );
        const app = appByProf.get(profile.id) ?? null;
        return {
          profile: mapProviderProfileDto(profile),
          application: app ? mapProviderApplicationDto(app) : null,
          owner: owner ? mapSafeUserDto(owner, profile.id) : undefined,
          totalServicesCount: profServices.length,
          publishedServicesCount: profServices.filter(
            (s) => s.status === ServiceLifecycleStatus.published,
          ).length,
          pendingSubmissionsCount: profServices.filter(
            (s) =>
              s.status === ServiceLifecycleStatus.pending_review ||
              revMap.get(s.currentRevisionId)?.moderationStatus ===
                ServiceModerationStatus.pending_review,
          ).length,
        };
      }),
    };
  }

  async getProviderDetail(actor: AuthenticatedAccount, profileId: string) {
    const profile = await this.prisma.providerProfile.findUnique({
      where: { id: profileId },
    });
    if (!profile) {
      throw new NotFoundException({
        error: "PROVIDER_PROFILE_NOT_FOUND",
        message: "Provider profile was not found.",
        localizedMessage: {
          en: "Provider profile was not found.",
          ar: "ملف مقدم الخدمة غير موجود.",
        },
      });
    }

    const [application, owner, services, revisions, moderations, categories] =
      await Promise.all([
        this.prisma.providerApplication.findFirst({
          where: { providerProfileId: profile.id },
          orderBy: { submittedAt: "desc" },
        }),
        this.prisma.user.findUnique({ where: { id: profile.ownerUserId } }),
        this.prisma.providerService.findMany({
          where: { providerProfileId: profile.id },
          orderBy: { updatedAt: "desc" },
        }),
        this.prisma.serviceRevision.findMany({
          where: { providerProfileId: profile.id },
          orderBy: { createdAt: "desc" },
        }),
        this.prisma.serviceModeration.findMany({
          where: { providerProfileId: profile.id },
          orderBy: { submittedAt: "desc" },
        }),
        this.prisma.serviceCategory.findMany({ orderBy: { nameEn: "asc" } }),
      ]);

    const targetIds = [
      profile.id,
      ...(application ? [application.id] : []),
      ...services.map((s) => s.id),
    ];
    const relatedAuditEvents = await this.prisma.auditEvent.findMany({
      where: { targetId: { in: targetIds } },
      orderBy: { createdAt: "desc" },
      take: 40,
    });

    return {
      actor: this.mapActor(actor),
      profile: mapProviderProfileDto(profile),
      application: application ? mapProviderApplicationDto(application) : null,
      owner: owner ? mapSafeUserDto(owner, profile.id) : undefined,
      services: services.map(mapProviderServiceDto),
      revisions: revisions.map(mapServiceRevisionDto),
      moderations: moderations.map(mapServiceModerationDto),
      categories: categories.map(mapCategoryDto),
      relatedAuditEvents: relatedAuditEvents.map(mapAuditEventDto),
    };
  }

  async setProviderSuspension(
    actor: AuthenticatedAccount,
    profileId: string,
    dto: SetProviderSuspensionDto,
  ) {
    const normalizedReason = normalizeLocalizedInput(dto.reason);
    if (dto.suspended && !normalizedReason) {
      throwLocalizedBadRequest(
        "SUSPENSION_REASON_REQUIRED",
        "A suspension reason is required before hiding a workshop from public discovery.",
        "يجب ذكر سبب الإيقاف قبل إخفاء المركز من الدليل العام.",
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.providerProfile.findUnique({
        where: { id: profileId },
      });
      if (!current) {
        throw new NotFoundException({
          error: "PROVIDER_PROFILE_NOT_FOUND",
          message: "Provider profile was not found.",
          localizedMessage: {
            en: "Provider profile was not found.",
            ar: "ملف مقدم الخدمة غير موجود.",
          },
        });
      }

      if (
        dto.expectedUpdatedAt &&
        current.updatedAt.toISOString() !== dto.expectedUpdatedAt
      ) {
        throw new ConflictException({
          error: "STALE_PROVIDER_VERSION",
          message:
            "Provider status changed before your request completed. Reload and try again.",
          localizedMessage: {
            en: "Provider status changed before your request completed. Reload and try again.",
            ar: "تغيرت حالة المزود قبل إتمام طلبك. يرجى التحديث وإعادة المحاولة.",
          },
        });
      }

      if (current.suspended === dto.suspended) {
        throw new ConflictException({
          error: "PROVIDER_ALREADY_IN_STATE",
          message: dto.suspended
            ? "Provider workshop is already suspended."
            : "Provider workshop is already active.",
          localizedMessage: {
            en: dto.suspended
              ? "Provider workshop is already suspended."
              : "Provider workshop is already active.",
            ar: dto.suspended
              ? "ملف المركز موقوف بالفعل."
              : "ملف المركز نشط بالفعل.",
          },
        });
      }

      const now = new Date();
      const lockRes = await tx.providerProfile.updateMany({
        where: {
          id: current.id,
          version: current.version,
          suspended: current.suspended,
        },
        data: {
          suspended: dto.suspended,
          suspendedAt: dto.suspended ? now : null,
          suspendedByUserId: dto.suspended ? actor.id : null,
          suspendedReasonEn: dto.suspended ? normalizedReason!.en : null,
          suspendedReasonAr: dto.suspended ? normalizedReason!.ar : null,
          version: { increment: 1 },
        },
      });

      if (lockRes.count === 0) {
        throw new ConflictException({
          error: "CONCURRENT_PROVIDER_UPDATE",
          message:
            "Another moderator already changed this provider's status.",
          localizedMessage: {
            en: "Another moderator already changed this provider's status.",
            ar: "قام مشرف آخر بتعديل حالة هذا المركز للتو.",
          },
        });
      }

      const prof = await tx.providerProfile.findUniqueOrThrow({
        where: { id: current.id },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: dto.suspended
          ? "admin.provider_suspended"
          : "admin.provider_reactivated",
        targetType: "provider_profile",
        targetId: prof.id,
        summaryEn: dto.suspended
          ? `Suspended workshop "${prof.workshopNameEn}" from public discovery`
          : `Reactivated workshop "${prof.workshopNameEn}"`,
        summaryAr: dto.suspended
          ? `إيقاف مركز "${prof.workshopNameAr}" وإخفاؤه من الدليل العام`
          : `إعادة تفعيل مركز "${prof.workshopNameAr}"`,
        metadata: {
          outcome: dto.suspended ? "suspended" : "active",
          reason: normalizedReason?.en,
          previousValue: current.suspended ? "suspended" : "active",
          nextValue: dto.suspended ? "suspended" : "active",
        },
      });

      return prof;
    });

    return mapProviderProfileDto(updated);
  }

  async listServiceModerationQueue() {
    const [moderations, services, revisions, profiles, users, categories] =
      await Promise.all([
        this.prisma.serviceModeration.findMany({
          orderBy: { submittedAt: "desc" },
        }),
        this.prisma.providerService.findMany(),
        this.prisma.serviceRevision.findMany(),
        this.prisma.providerProfile.findMany(),
        this.prisma.user.findMany(),
        this.prisma.serviceCategory.findMany(),
      ]);

    const serviceMap = new Map(services.map((s) => [s.id, s]));
    const revMap = new Map(revisions.map((r) => [r.id, r]));
    const profMap = new Map(profiles.map((p) => [p.id, p]));
    const userMap = new Map(users.map((u) => [u.id, u]));
    const catMap = new Map(categories.map((c) => [c.id, c]));

    const weight = (status: ServiceModerationStatus) =>
      status === ServiceModerationStatus.pending_review
        ? 0
        : status === ServiceModerationStatus.changes_requested
          ? 1
          : status === ServiceModerationStatus.suspended
            ? 2
            : 3;

    return moderations
      .slice()
      .sort((a, b) => {
        const diff = weight(a.status) - weight(b.status);
        if (diff !== 0) return diff;
        return b.submittedAt.getTime() - a.submittedAt.getTime();
      })
      .map((mod) => {
        const srv = serviceMap.get(mod.serviceId) ?? null;
        const rev = revMap.get(mod.revisionId) ?? null;
        const prof = profMap.get(mod.providerProfileId) ?? null;
        const owner = userMap.get(mod.ownerUserId);
        const catId = rev?.categoryIdSnapshot ?? srv?.categoryId;
        const cat = catId ? (catMap.get(catId) ?? null) : null;

        return {
          moderation: mapServiceModerationDto(mod),
          service: srv ? mapProviderServiceDto(srv) : null,
          revision: rev ? mapServiceRevisionDto(rev) : null,
          providerProfile: prof ? mapProviderProfileDto(prof) : null,
          owner: owner ? mapSafeUserDto(owner, prof?.id) : undefined,
          category: cat ? mapCategoryDto(cat) : null,
        };
      });
  }

  async getServiceModerationDetail(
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

    const [
      profile,
      owner,
      category,
      revisions,
      moderations,
      settings,
      auditEvents,
    ] = await Promise.all([
      this.prisma.providerProfile.findUnique({
        where: { id: service.providerProfileId },
      }),
      this.prisma.user.findUnique({ where: { id: service.ownerUserId } }),
      this.prisma.serviceCategory.findUnique({
        where: { id: service.categoryId },
      }),
      this.prisma.serviceRevision.findMany({
        where: { serviceId: service.id },
        orderBy: { version: "desc" },
      }),
      this.prisma.serviceModeration.findMany({
        where: { serviceId: service.id },
        orderBy: { submittedAt: "desc" },
      }),
      this.ensureDefaultPlatformSettings(),
      this.prisma.auditEvent.findMany({
        where: {
          targetId: { in: [service.id] },
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
    ]);

    const approvedRevision = service.approvedRevisionId
      ? (revisions.find((r) => r.id === service.approvedRevisionId) ?? null)
      : null;
    const currentRevision =
      revisions.find((r) => r.id === service.currentRevisionId) ?? null;
    const activeModeration =
      moderations.find(
        (m) => m.revisionId === service.currentRevisionId,
      ) ??
      moderations[0] ??
      null;

    const modAudit = activeModeration
      ? await this.prisma.auditEvent.findMany({
          where: {
            targetId: {
              in: [service.id, ...moderations.map((m) => m.id)],
            },
          },
          orderBy: { createdAt: "desc" },
          take: 40,
        })
      : auditEvents;

    return {
      actor: this.mapActor(actor),
      service: mapProviderServiceDto(service),
      providerProfile: profile ? mapProviderProfileDto(profile) : null,
      owner: owner ? mapSafeUserDto(owner, profile?.id) : undefined,
      category: category ? mapCategoryDto(category) : null,
      approvedRevision: approvedRevision
        ? mapServiceRevisionDto(approvedRevision)
        : null,
      currentRevision: currentRevision
        ? mapServiceRevisionDto(currentRevision)
        : null,
      revisions: revisions.map(mapServiceRevisionDto),
      moderations: moderations.map(mapServiceModerationDto),
      activeModeration: activeModeration
        ? mapServiceModerationDto(activeModeration)
        : null,
      relatedAuditEvents: modAudit.map(mapAuditEventDto),
      directoryShowContactButtons: settings.directoryShowContactButtons,
    };
  }

  async reviewServiceModeration(
    actor: AuthenticatedAccount,
    moderationId: string,
    dto: ReviewServiceModerationDto,
  ) {
    const normalizedNote = normalizeLocalizedInput(dto.reviewerNote);
    if (
      (dto.decision === "changes_requested" || dto.decision === "suspended") &&
      !normalizedNote
    ) {
      throwLocalizedBadRequest(
        "REVIEW_NOTE_REQUIRED",
        "Reviewer feedback is required when requesting changes or suspending a service.",
        "ملاحظة المراجع مطلوبة عند طلب تعديلات أو إيقاف الخدمة.",
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const currentMod = await tx.serviceModeration.findUnique({
        where: { id: moderationId },
      });
      if (!currentMod) {
        throw new NotFoundException({
          error: "MODERATION_NOT_FOUND",
          message: "Service moderation record was not found.",
          localizedMessage: {
            en: "Service moderation record was not found.",
            ar: "سجل مراجعة الخدمة غير موجود.",
          },
        });
      }

      const allowedDecisions =
        ALLOWED_SERVICE_MODERATION_TRANSITIONS[currentMod.status] ?? [];
      if (!allowedDecisions.includes(dto.decision)) {
        throw new ConflictException({
          error: "MODERATION_ALREADY_DECIDED",
          message: `Cannot apply moderation decision "${dto.decision}" from "${currentMod.status}".`,
          localizedMessage: {
            en: `Cannot apply moderation decision "${dto.decision}" from "${currentMod.status}".`,
            ar: `لا يمكن تنفيذ قرار المراجعة "${dto.decision}" في الحالة الحالية "${currentMod.status}".`,
          },
        });
      }

      const [currentService, currentRevision, profile, application, settings] =
        await Promise.all([
          tx.providerService.findUnique({
            where: { id: currentMod.serviceId },
          }),
          tx.serviceRevision.findUnique({
            where: { id: currentMod.revisionId },
          }),
          tx.providerProfile.findUnique({
            where: { id: currentMod.providerProfileId },
          }),
          tx.providerApplication.findFirst({
            where: { providerProfileId: currentMod.providerProfileId },
            orderBy: { submittedAt: "desc" },
          }),
          tx.platformSetting.findFirst({ orderBy: { updatedAt: "asc" } }),
        ]);

      if (!currentService || !currentRevision) {
        throw new NotFoundException({
          error: "SERVICE_OR_REVISION_NOT_FOUND",
          message: "Associated service or revision record was not found.",
          localizedMessage: {
            en: "Associated service or revision record was not found.",
            ar: "الخدمة أو الإصدار المرتبط غير موجود.",
          },
        });
      }

      if (
        dto.expectedUpdatedAt &&
        (currentMod.reviewedAt ?? currentMod.submittedAt).toISOString() !==
          dto.expectedUpdatedAt
      ) {
        throw new ConflictException({
          error: "STALE_SERVICE_MODERATION",
          message:
            "This moderation record was already updated by another review. Reload to see the latest decision.",
          localizedMessage: {
            en: "This moderation record was already updated by another review. Reload to see the latest decision.",
            ar: "تم تحديث سجل المراجعة هذا بواسطة قرار آخر بالفعل. يرجى التحديث لعرض أحدث قرار.",
          },
        });
      }

      if (
        dto.expectedRevisionId &&
        currentService.currentRevisionId !== dto.expectedRevisionId
      ) {
        throw new ConflictException({
          error: "STALE_REVISION_LOCK",
          message:
            "A newer revision has been submitted for this service. Reload the latest version.",
          localizedMessage: {
            en: "A newer revision has been submitted for this service. Reload the latest version.",
            ar: "تم إرسال إصدار أحدث لهذه الخدمة. يرجى تحميل أحدث نسخة.",
          },
        });
      }

      if (dto.decision === "approved") {
        if (
          !profile ||
          profile.onboardingStatus !== OnboardingStatus.approved ||
          profile.suspended
        ) {
          throw new ForbiddenException({
            error: "PROVIDER_NOT_ELIGIBLE_FOR_PUBLISH",
            message:
              "Cannot publish service while provider onboarding is unapproved or workshop is suspended.",
            localizedMessage: {
              en: "Cannot publish service while provider onboarding is unapproved or workshop is suspended.",
              ar: "لا يمكن نشر الخدمة طالما طلب المركز غير معتمد أو الحساب موقوف.",
            },
          });
        }
        if (
          (settings?.requireCommercialRegForPublish ?? true) &&
          !application?.commercialRegRef?.trim()
        ) {
          throwLocalizedBadRequest(
            "COMMERCIAL_REG_REQUIRED",
            "Commercial registration reference is required to publish a service.",
            "السجل التجاري مطلوب قبل نشر الخدمة.",
          );
        }
      }

      const now = new Date();

      const modLock = await tx.serviceModeration.updateMany({
        where: {
          id: currentMod.id,
          status: currentMod.status,
        },
        data: {
          status: dto.decision as ServiceModerationStatus,
          reviewedAt: now,
          reviewedByUserId: actor.id,
          reviewerNoteEn:
            normalizedNote?.en ?? currentMod.reviewerNoteEn ?? null,
          reviewerNoteAr:
            normalizedNote?.ar ?? currentMod.reviewerNoteAr ?? null,
        },
      });

      if (modLock.count === 0) {
        throw new ConflictException({
          error: "CONCURRENT_MODERATION_CONFLICT",
          message:
            "Another moderator already finalized this submission. Reload before acting.",
          localizedMessage: {
            en: "Another moderator already finalized this submission. Reload before acting.",
            ar: "قام مشرف آخر بإنهاء مراجعة هذا الطلب بالفعل. يرجى التحديث.",
          },
        });
      }

      const updatedMod = await tx.serviceModeration.findUniqueOrThrow({
        where: { id: currentMod.id },
      });

      const updatedRevision = await tx.serviceRevision.update({
        where: { id: currentRevision.id },
        data: {
          moderationStatus: dto.decision as ServiceModerationStatus,
          reviewedAt: now,
          reviewedByUserId: actor.id,
          reviewerNoteEn:
            normalizedNote?.en ?? currentRevision.reviewerNoteEn ?? null,
          reviewerNoteAr:
            normalizedNote?.ar ?? currentRevision.reviewerNoteAr ?? null,
        },
      });

      let serviceUpdateData: Prisma.ProviderServiceUncheckedUpdateManyInput;
      if (dto.decision === "approved") {
        serviceUpdateData = {
          categoryId:
            updatedRevision.categoryIdSnapshot ?? currentService.categoryId,
          titleEn: updatedRevision.titleSnapshotEn,
          titleAr: updatedRevision.titleSnapshotAr,
          descriptionEn:
            updatedRevision.descriptionSnapshotEn ??
            currentService.descriptionEn,
          descriptionAr:
            updatedRevision.descriptionSnapshotAr ??
            currentService.descriptionAr,
          priceEgp: updatedRevision.priceEgpSnapshot,
          estimatedMinutes:
            updatedRevision.estimatedMinutesSnapshot ??
            currentService.estimatedMinutes,
          governorateEn:
            updatedRevision.governorateSnapshotEn ??
            currentService.governorateEn,
          governorateAr:
            updatedRevision.governorateSnapshotAr ??
            currentService.governorateAr,
          addressSummaryEn:
            updatedRevision.addressSnapshotEn ??
            currentService.addressSummaryEn,
          addressSummaryAr:
            updatedRevision.addressSnapshotAr ??
            currentService.addressSummaryAr,
          contactPhone:
            updatedRevision.contactPhoneSnapshot ?? currentService.contactPhone,
          whatsappNumber:
            updatedRevision.whatsappNumberSnapshot ??
            currentService.whatsappNumber,
          imageUrl:
            updatedRevision.imageUrlSnapshot ?? currentService.imageUrl,
          pricingNoteEn:
            updatedRevision.pricingNoteSnapshotEn ??
            currentService.pricingNoteEn,
          pricingNoteAr:
            updatedRevision.pricingNoteSnapshotAr ??
            currentService.pricingNoteAr,
          status: ServiceLifecycleStatus.published,
          approvedRevisionId: updatedRevision.id,
          currentRevisionId: updatedRevision.id,
          moderationNoteEn: normalizedNote?.en ?? null,
          moderationNoteAr: normalizedNote?.ar ?? null,
          lastReviewedAt: now,
          version: { increment: 1 },
        };
      } else if (dto.decision === "changes_requested") {
        const keepPublishedLive =
          currentService.status === ServiceLifecycleStatus.published &&
          Boolean(currentService.approvedRevisionId);
        serviceUpdateData = {
          status: keepPublishedLive
            ? ServiceLifecycleStatus.published
            : ServiceLifecycleStatus.changes_requested,
          moderationNoteEn: normalizedNote?.en ?? null,
          moderationNoteAr: normalizedNote?.ar ?? null,
          lastReviewedAt: now,
          version: { increment: 1 },
        };
      } else {
        serviceUpdateData = {
          status: ServiceLifecycleStatus.suspended,
          moderationNoteEn: normalizedNote?.en ?? null,
          moderationNoteAr: normalizedNote?.ar ?? null,
          lastReviewedAt: now,
          version: { increment: 1 },
        };
      }

      const srvLock = await tx.providerService.updateMany({
        where: {
          id: currentService.id,
          version: currentService.version,
        },
        data: serviceUpdateData,
      });

      if (srvLock.count === 0) {
        throw new ConflictException({
          error: "CONCURRENT_SERVICE_LOCK",
          message:
            "This service changed concurrently during moderation. Reload and try again.",
          localizedMessage: {
            en: "This service changed concurrently during moderation. Reload and try again.",
            ar: "تم تعديل هذه الخدمة بشكل متزامن أثناء المراجعة. يرجى التحديث والمحاولة مجدداً.",
          },
        });
      }

      const updatedService = await tx.providerService.findUniqueOrThrow({
        where: { id: currentService.id },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action:
          dto.decision === "approved"
            ? "admin.service_published"
            : dto.decision === "changes_requested"
              ? "admin.service_changes_requested"
              : "admin.service_suspended",
        targetType: "service_moderation",
        targetId: updatedMod.id,
        summaryEn:
          dto.decision === "approved"
            ? `Published "${updatedService.titleEn}" v${updatedRevision.version}`
            : dto.decision === "changes_requested"
              ? `Requested changes for "${updatedRevision.titleSnapshotEn}" v${updatedRevision.version}`
              : `Suspended "${updatedService.titleEn}"`,
        summaryAr:
          dto.decision === "approved"
            ? `نشر "${updatedService.titleAr}" الإصدار ${updatedRevision.version}`
            : dto.decision === "changes_requested"
              ? `طلب تعديلات على "${updatedRevision.titleSnapshotAr}" الإصدار ${updatedRevision.version}`
              : `إيقاف "${updatedService.titleAr}"`,
        metadata: {
          outcome: dto.decision,
          reason: normalizedNote?.en,
          previousValue: currentMod.status,
          nextValue: dto.decision,
        },
      });

      return {
        moderation: updatedMod,
        service: updatedService,
        revision: updatedRevision,
      };
    });

    return {
      moderation: mapServiceModerationDto(result.moderation),
      service: mapProviderServiceDto(result.service),
      revision: mapServiceRevisionDto(result.revision),
    };
  }

  async withdrawPublishedService(
    actor: AuthenticatedAccount,
    serviceId: string,
    dto: WithdrawPublishedServiceDto,
  ) {
    const reason = dto.reason.trim();
    if (!reason) {
      throwLocalizedBadRequest(
        "WITHDRAW_REASON_REQUIRED",
        "A reason is required when withdrawing a published service.",
        "يرجى ذكر سبب سحب الخدمة المنشورة.",
      );
    }

    const mode = dto.mode ?? "unpublished";
    const nextStatus =
      mode === "suspended"
        ? ServiceLifecycleStatus.suspended
        : ServiceLifecycleStatus.unpublished;
    const nextModStatus =
      mode === "suspended"
        ? ServiceModerationStatus.suspended
        : ServiceModerationStatus.unpublished;

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.providerService.findUnique({
        where: { id: serviceId },
      });
      if (!current) {
        throw new NotFoundException({
          error: "SERVICE_NOT_FOUND",
          message: "Service record was not found.",
          localizedMessage: {
            en: "Service record was not found.",
            ar: "سجل الخدمة غير موجود.",
          },
        });
      }

      if (
        dto.expectedUpdatedAt &&
        current.updatedAt.toISOString() !== dto.expectedUpdatedAt
      ) {
        throw new ConflictException({
          error: "STALE_SERVICE_VERSION",
          message:
            "Service changed before withdrawal completed. Refresh and try again.",
          localizedMessage: {
            en: "Service changed before withdrawal completed. Refresh and try again.",
            ar: "تم تحديث الخدمة قبل إتمام السحب. يرجى التحديث والمحاولة مجدداً.",
          },
        });
      }

      if (current.status !== ServiceLifecycleStatus.published) {
        throw new ConflictException({
          error: "SERVICE_NOT_PUBLISHED",
          message:
            "Only published services can be withdrawn from the public catalog.",
          localizedMessage: {
            en: "Only published services can be withdrawn from the public catalog.",
            ar: "يمكن سحب الخدمات المنشورة فقط من الدليل العام.",
          },
        });
      }

      const now = new Date();
      const lockRes = await tx.providerService.updateMany({
        where: {
          id: current.id,
          version: current.version,
          status: ServiceLifecycleStatus.published,
        },
        data: {
          status: nextStatus,
          approvedRevisionId: null,
          moderationNoteEn: reason,
          moderationNoteAr: reason,
          lastReviewedAt: now,
          version: { increment: 1 },
        },
      });

      if (lockRes.count === 0) {
        throw new ConflictException({
          error: "CONCURRENT_WITHDRAWAL_CONFLICT",
          message:
            "Service changed concurrently during withdrawal. Reload and retry.",
          localizedMessage: {
            en: "Service changed concurrently during withdrawal. Reload and retry.",
            ar: "تم تعديل الخدمة بشكل متزامن أثناء السحب. يرجى التحديث والمحاولة.",
          },
        });
      }

      const srv = await tx.providerService.findUniqueOrThrow({
        where: { id: current.id },
      });

      const currentRev = await tx.serviceRevision.findUnique({
        where: { id: current.currentRevisionId },
      });
      if (currentRev) {
        await tx.serviceRevision.update({
          where: { id: currentRev.id },
          data: {
            moderationStatus: nextModStatus,
            reviewerNoteEn: reason,
            reviewerNoteAr: reason,
            reviewedAt: now,
            reviewedByUserId: actor.id,
          },
        });
      }

      const existingMod = await tx.serviceModeration.findFirst({
        where: { revisionId: current.currentRevisionId },
        orderBy: { submittedAt: "desc" },
      });
      if (existingMod) {
        await tx.serviceModeration.update({
          where: { id: existingMod.id },
          data: {
            status: nextModStatus,
            reviewerNoteEn: reason,
            reviewerNoteAr: reason,
            reviewedAt: now,
            reviewedByUserId: actor.id,
          },
        });
      } else if (currentRev) {
        await tx.serviceModeration.create({
          data: {
            serviceId: srv.id,
            revisionId: currentRev.id,
            providerProfileId: srv.providerProfileId,
            ownerUserId: srv.ownerUserId,
            status: nextModStatus,
            snapshotVersion: currentRev.version,
            submittedAt: current.lastSubmittedAt ?? now,
            submittedByUserId: current.ownerUserId,
            reviewedAt: now,
            reviewedByUserId: actor.id,
            reviewerNoteEn: reason,
            reviewerNoteAr: reason,
          },
        });
      }

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action:
          mode === "suspended"
            ? "admin.service_suspended"
            : "admin.service_withdrawn",
        targetType: "service",
        targetId: srv.id,
        summaryEn: `Withdrew published service "${srv.titleEn}" from public catalog (${mode})`,
        summaryAr: `سحب الخدمة المنشورة "${srv.titleAr}" من الدليل العام (${mode})`,
        metadata: {
          outcome: mode,
          reason,
          previousValue: ServiceLifecycleStatus.published,
          nextValue: nextStatus,
        },
      });

      return srv;
    });

    return mapProviderServiceDto(updated);
  }

  async listUsersDirectory(actor: AuthenticatedAccount) {
    const [users, profiles, latestAuditRows, activeOwnersCount] =
      await Promise.all([
        this.prisma.user.findMany({ orderBy: { createdAt: "desc" } }),
        this.prisma.providerProfile.findMany(),
        this.prisma.auditEvent.findMany({
          orderBy: { createdAt: "desc" },
          take: 250,
        }),
        this.prisma.user.count({
          where: { role: UserRole.owner, active: true },
        }),
      ]);

    const profByOwner = new Map<string, typeof profiles[number]>();
    for (const prof of profiles) {
      if (!profByOwner.has(prof.ownerUserId)) {
        profByOwner.set(prof.ownerUserId, prof);
      }
    }

    const lastAuditByUser = new Map<string, string>();
    for (const ev of latestAuditRows) {
      const iso = ev.createdAt.toISOString();
      if (!lastAuditByUser.has(ev.actorUserId)) {
        lastAuditByUser.set(ev.actorUserId, iso);
      }
      if (!lastAuditByUser.has(ev.targetId)) {
        lastAuditByUser.set(ev.targetId, iso);
      }
    }

    return {
      actor: this.mapActor(actor),
      activeOwnersCount,
      users: users.map((u) => {
        const prof = profByOwner.get(u.id) ?? null;
        return {
          user: mapSafeUserDto(u, prof?.id),
          providerProfile: prof ? mapProviderProfileDto(prof) : null,
          ...(lastAuditByUser.get(u.id)
            ? { lastAuditAt: lastAuditByUser.get(u.id) }
            : {}),
        };
      }),
    };
  }

  async getUserDetail(actor: AuthenticatedAccount, userId: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!target) {
      throw new NotFoundException({
        error: "USER_NOT_FOUND",
        message: "User account was not found.",
        localizedMessage: {
          en: "User account was not found.",
          ar: "الحساب غير موجود.",
        },
      });
    }

    const [profile, activeOwnersCount] = await Promise.all([
      this.prisma.providerProfile.findFirst({
        where: { ownerUserId: target.id },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.user.count({
        where: { role: UserRole.owner, active: true },
      }),
    ]);

    const application = profile
      ? await this.prisma.providerApplication.findFirst({
          where: { providerProfileId: profile.id },
          orderBy: { submittedAt: "desc" },
        })
      : null;

    const targetIds = [
      target.id,
      ...(profile ? [profile.id] : []),
      ...(application ? [application.id] : []),
    ];
    const relatedAuditEvents = await this.prisma.auditEvent.findMany({
      where: {
        OR: [{ actorUserId: target.id }, { targetId: { in: targetIds } }],
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    });

    return {
      actor: this.mapActor(actor),
      user: mapSafeUserDto(target, profile?.id),
      providerProfile: profile ? mapProviderProfileDto(profile) : null,
      providerApplication: application
        ? mapProviderApplicationDto(application)
        : null,
      activeOwnersCount,
      relatedAuditEvents: relatedAuditEvents.map(mapAuditEventDto),
    };
  }

  async setUserActiveStatus(
    actor: AuthenticatedAccount,
    userId: string,
    dto: SetUserActiveStatusDto,
  ) {
    const trimmedReason = dto.reason?.trim();
    if (!dto.active && !trimmedReason) {
      throwLocalizedBadRequest(
        "SUSPENSION_REASON_REQUIRED",
        "A reason is required when suspending a user account.",
        "يجب ذكر سبب عند إيقاف حساب مستخدم.",
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: userId } });
      if (!target) {
        throw new NotFoundException({
          error: "USER_NOT_FOUND",
          message: "User account was not found.",
          localizedMessage: {
            en: "User account was not found.",
            ar: "الحساب غير موجود.",
          },
        });
      }

      if (actor.id === target.id && !dto.active) {
        throw new ConflictException({
          error: "SELF_SUSPENSION_FORBIDDEN",
          message: "You cannot suspend your own active account.",
          localizedMessage: {
            en: "You cannot suspend your own active account.",
            ar: "لا يمكنك إيقاف حسابك النشط الخاص بك.",
          },
        });
      }

      if (
        (target.role === UserRole.admin || target.role === UserRole.owner) &&
        actor.role !== UserRole.owner
      ) {
        throw new ForbiddenException({
          error: "OWNER_ROLE_REQUIRED",
          message:
            "Only the platform Owner can suspend or reactivate Admin or Owner accounts.",
          localizedMessage: {
            en: "Only the platform Owner can suspend or reactivate Admin or Owner accounts.",
            ar: "يقتصر إيقاف أو تفعيل حسابات المشرفين والمالك على مالك المنصة فقط.",
          },
        });
      }

      if (!dto.active && target.role === UserRole.owner && target.active) {
        const activeOwners = await tx.user.count({
          where: { role: UserRole.owner, active: true },
        });
        if (activeOwners <= 1) {
          throw new ConflictException({
            error: "LAST_OWNER_PROTECTED",
            message: "Cannot suspend the last active Owner account.",
            localizedMessage: {
              en: "Cannot suspend the last active Owner account.",
              ar: "لا يمكن إيقاف آخر حساب مالك نشط في المنصة.",
            },
          });
        }
      }

      if (target.active === dto.active) {
        throw new ConflictException({
          error: "USER_ALREADY_IN_STATE",
          message: dto.active
            ? "Account is already active."
            : "Account is already suspended.",
          localizedMessage: {
            en: dto.active
              ? "Account is already active."
              : "Account is already suspended.",
            ar: dto.active ? "الحساب نشط بالفعل." : "الحساب موقوف بالفعل.",
          },
        });
      }

      const now = new Date();
      const updatedUser = await tx.user.update({
        where: { id: target.id },
        data: {
          active: dto.active,
          suspendedAt: dto.active ? null : now,
          suspendedReasonEn: dto.active ? null : trimmedReason!,
          suspendedReasonAr: dto.active ? null : trimmedReason!,
        },
      });

      if (!dto.active) {
        await tx.userSession.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: now, revokeReason: "account_suspended" },
        });
      }

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: dto.active ? "admin.user_reactivated" : "admin.user_suspended",
        targetType: "user_status",
        targetId: updatedUser.id,
        summaryEn: dto.active
          ? `Reactivated user account ${updatedUser.displayNameEn}`
          : `Suspended user account ${updatedUser.displayNameEn}`,
        summaryAr: dto.active
          ? `إعادة تفعيل حساب ${updatedUser.displayNameAr}`
          : `إيقاف حساب ${updatedUser.displayNameAr}`,
        metadata: {
          outcome: dto.active ? "active" : "suspended",
          reason: trimmedReason,
          previousValue: target.active ? "active" : "suspended",
          nextValue: dto.active ? "active" : "suspended",
        },
      });

      const prof = await tx.providerProfile.findFirst({
        where: { ownerUserId: updatedUser.id },
      });
      return mapSafeUserDto(updatedUser, prof?.id);
    });

    return result;
  }

  async createCategory(actor: AuthenticatedAccount, dto: CategoryMutationDto) {
    const slug = dto.slug.trim().toLowerCase();
    const nameEn = dto.nameEn.trim();
    const nameAr = dto.nameAr.trim();
    const descriptionEn = dto.descriptionEn.trim();
    const descriptionAr = dto.descriptionAr.trim();

    if (!/^[a-z0-9][a-z0-9-_]{1,60}$/.test(slug)) {
      throwLocalizedBadRequest(
        "INVALID_SLUG",
        "Category slug must use lowercase letters, numbers, dashes, or underscores.",
        "معرف التصنيف يجب أن يستخدم أحرفاً إنجليزية صغيرة أو أرقاماً أو شرطات.",
      );
    }

    const dup = await this.prisma.serviceCategory.findFirst({
      where: {
        OR: [
          { slug },
          { nameEn: { equals: nameEn, mode: "insensitive" } },
          { nameAr: { equals: nameAr, mode: "insensitive" } },
        ],
      },
    });
    if (dup) {
      throw new ConflictException({
        error: "DUPLICATE_CATEGORY",
        message: "A service category with the same slug or name already exists.",
        localizedMessage: {
          en: "A service category with the same slug or name already exists.",
          ar: "يوجد تصنيف آخر بنفس المعرف أو الاسم بالفعل.",
        },
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const cat = await tx.serviceCategory.create({
        data: {
          slug,
          nameEn,
          nameAr,
          descriptionEn,
          descriptionAr,
          active: dto.active ?? true,
        },
      });
      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "admin.category_created",
        targetType: "category",
        targetId: cat.id,
        summaryEn: `Created service category "${cat.nameEn}"`,
        summaryAr: `إنشاء تصنيف خدمة "${cat.nameAr}"`,
      });
      return cat;
    });

    return mapCategoryDto(created);
  }

  async updateCategory(
    actor: AuthenticatedAccount,
    categoryId: string,
    dto: CategoryMutationDto,
  ) {
    const slug = dto.slug.trim().toLowerCase();
    const nameEn = dto.nameEn.trim();
    const nameAr = dto.nameAr.trim();

    const dup = await this.prisma.serviceCategory.findFirst({
      where: {
        id: { not: categoryId },
        OR: [
          { slug },
          { nameEn: { equals: nameEn, mode: "insensitive" } },
          { nameAr: { equals: nameAr, mode: "insensitive" } },
        ],
      },
    });
    if (dup) {
      throw new ConflictException({
        error: "DUPLICATE_CATEGORY",
        message: "Another service category uses the same slug or name.",
        localizedMessage: {
          en: "Another service category uses the same slug or name.",
          ar: "يوجد تصنيف آخر يستخدم نفس المعرف أو الاسم.",
        },
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.serviceCategory.findUnique({
        where: { id: categoryId },
      });
      if (!current) {
        throw new NotFoundException({
          error: "CATEGORY_NOT_FOUND",
          message: "Category not found.",
          localizedMessage: {
            en: "Category not found.",
            ar: "التصنيف غير موجود.",
          },
        });
      }

      const cat = await tx.serviceCategory.update({
        where: { id: current.id },
        data: {
          slug,
          nameEn,
          nameAr,
          descriptionEn: dto.descriptionEn.trim(),
          descriptionAr: dto.descriptionAr.trim(),
          active: dto.active ?? current.active,
        },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "admin.category_updated",
        targetType: "category",
        targetId: cat.id,
        summaryEn: `Updated category metadata for "${cat.nameEn}"`,
        summaryAr: `تحديث بيانات تصنيف "${cat.nameAr}"`,
      });

      return cat;
    });

    return mapCategoryDto(updated);
  }

  async getCategoryImpact(categoryId: string) {
    const category = await this.prisma.serviceCategory.findUnique({
      where: { id: categoryId },
    });
    if (!category) {
      throw new NotFoundException({
        error: "CATEGORY_NOT_FOUND",
        message: "Category not found.",
        localizedMessage: {
          en: "Category not found.",
          ar: "التصنيف غير موجود.",
        },
      });
    }

    const affected = await this.prisma.providerService.findMany({
      where: { categoryId: category.id },
      orderBy: { updatedAt: "desc" },
    });

    return {
      category: mapCategoryDto(category),
      totalServicesCount: affected.length,
      publishedServicesCount: affected.filter(
        (s) => s.status === ServiceLifecycleStatus.published,
      ).length,
      affectedServices: affected.map((s) => ({
        id: s.id,
        title: { en: s.titleEn, ar: s.titleAr },
        status: s.status,
      })),
    };
  }

  async toggleCategoryActive(
    actor: AuthenticatedAccount,
    categoryId: string,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.serviceCategory.findUnique({
        where: { id: categoryId },
      });
      if (!current) {
        throw new NotFoundException({
          error: "CATEGORY_NOT_FOUND",
          message: "Category not found.",
          localizedMessage: {
            en: "Category not found.",
            ar: "التصنيف غير موجود.",
          },
        });
      }

      const nextActive = !current.active;
      const cat = await tx.serviceCategory.update({
        where: { id: current.id },
        data: { active: nextActive },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: nextActive
          ? "admin.category_enabled"
          : "admin.category_disabled",
        targetType: "category",
        targetId: cat.id,
        summaryEn: `${nextActive ? "Enabled" : "Disabled"} category "${cat.nameEn}"`,
        summaryAr: `${nextActive ? "تفعيل" : "تعطيل"} تصنيف "${cat.nameAr}"`,
        metadata: {
          outcome: nextActive ? "active" : "inactive",
          previousValue: String(current.active),
          nextValue: String(nextActive),
        },
      });

      return cat;
    });

    return mapCategoryDto(updated);
  }

  async listDtcKnowledge(actor: AuthenticatedAccount) {
    const entries = await this.prisma.diagnosticKnowledgeEntry.findMany({
      orderBy: { code: "asc" },
    });
    return {
      actor: this.mapActor(actor),
      entries: entries.map(mapDtcKnowledgeDto),
    };
  }

  async createDtcKnowledgeEntry(
    actor: AuthenticatedAccount,
    dto: DtcKnowledgeMutationDto,
  ) {
    const code = dto.code.trim().toUpperCase();
    if (!/^[PCBU][0-9A-F]{4}$/.test(code)) {
      throwLocalizedBadRequest(
        "INVALID_DTC_CODE",
        "DTC code must match standard OBD-II format (e.g., P0420, C0035, B0100, U0100).",
        "كود العطل يجب أن يطابق صيغة OBD-II القياسية (مثل P0420).",
      );
    }

    const existing = await this.prisma.diagnosticKnowledgeEntry.findUnique({
      where: { code },
    });
    if (existing) {
      throw new ConflictException({
        error: "DUPLICATE_DTC_CODE",
        message: `Diagnostic knowledge entry for "${code}" already exists.`,
        localizedMessage: {
          en: `Diagnostic knowledge entry for "${code}" already exists.`,
          ar: `يوجد إدخال معرفي مسبق لكود العطل "${code}".`,
        },
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const entry = await tx.diagnosticKnowledgeEntry.create({
        data: {
          code,
          systemEn: dto.systemEn.trim(),
          systemAr: dto.systemAr.trim(),
          descriptionEn: dto.descriptionEn.trim(),
          descriptionAr: dto.descriptionAr.trim(),
          defaultSeverity: dto.defaultSeverity,
          sampleExplanationEn: dto.sampleExplanationEn.trim(),
          sampleExplanationAr: dto.sampleExplanationAr.trim(),
          reviewStatus: dto.reviewStatus,
          active: dto.active,
          reviewerNote: dto.reviewerNote?.trim() || null,
          updatedByUserId: actor.id,
        },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "admin.dtc_knowledge_created",
        targetType: "dtc_knowledge",
        targetId: entry.id,
        summaryEn: `Added DTC knowledge reference for ${entry.code}`,
        summaryAr: `إضافة مرجع تشخيصي لكود العطل ${entry.code}`,
      });

      return entry;
    });

    return mapDtcKnowledgeDto(created);
  }

  async updateDtcKnowledgeEntry(
    actor: AuthenticatedAccount,
    entryId: string,
    dto: DtcKnowledgeMutationDto,
  ) {
    const code = dto.code.trim().toUpperCase();
    if (!/^[PCBU][0-9A-F]{4}$/.test(code)) {
      throwLocalizedBadRequest(
        "INVALID_DTC_CODE",
        "DTC code must match standard OBD-II format (e.g., P0420).",
        "كود العطل يجب أن يطابق صيغة OBD-II القياسية (مثل P0420).",
      );
    }

    const dup = await this.prisma.diagnosticKnowledgeEntry.findFirst({
      where: { id: { not: entryId }, code },
    });
    if (dup) {
      throw new ConflictException({
        error: "DUPLICATE_DTC_CODE",
        message: `Another entry already uses DTC code "${code}".`,
        localizedMessage: {
          en: `Another entry already uses DTC code "${code}".`,
          ar: `يوجد إدخال آخر يستخدم نفس الكود "${code}".`,
        },
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.diagnosticKnowledgeEntry.findUnique({
        where: { id: entryId },
      });
      if (!current) {
        throw new NotFoundException({
          error: "DTC_ENTRY_NOT_FOUND",
          message: "Diagnostic knowledge entry not found.",
          localizedMessage: {
            en: "Diagnostic knowledge entry not found.",
            ar: "إدخال المعرفة التشخيصية غير موجود.",
          },
        });
      }

      const entry = await tx.diagnosticKnowledgeEntry.update({
        where: { id: current.id },
        data: {
          code,
          systemEn: dto.systemEn.trim(),
          systemAr: dto.systemAr.trim(),
          descriptionEn: dto.descriptionEn.trim(),
          descriptionAr: dto.descriptionAr.trim(),
          defaultSeverity: dto.defaultSeverity,
          sampleExplanationEn: dto.sampleExplanationEn.trim(),
          sampleExplanationAr: dto.sampleExplanationAr.trim(),
          reviewStatus: dto.reviewStatus,
          active: dto.active,
          reviewerNote: dto.reviewerNote?.trim() || null,
          updatedByUserId: actor.id,
        },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "admin.dtc_knowledge_updated",
        targetType: "dtc_knowledge",
        targetId: entry.id,
        summaryEn: `Updated DTC knowledge reference for ${entry.code}`,
        summaryAr: `تحديث المرجع التشخيصي لكود العطل ${entry.code}`,
        metadata: {
          outcome: entry.reviewStatus,
          previousValue: current.reviewStatus,
          nextValue: entry.reviewStatus,
        },
      });

      return entry;
    });

    return mapDtcKnowledgeDto(updated);
  }

  async toggleDtcKnowledgeActive(
    actor: AuthenticatedAccount,
    entryId: string,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.diagnosticKnowledgeEntry.findUnique({
        where: { id: entryId },
      });
      if (!current) {
        throw new NotFoundException({
          error: "DTC_ENTRY_NOT_FOUND",
          message: "Diagnostic knowledge entry not found.",
          localizedMessage: {
            en: "Diagnostic knowledge entry not found.",
            ar: "إدخال المعرفة التشخيصية غير موجود.",
          },
        });
      }

      const nextActive = !current.active;
      const entry = await tx.diagnosticKnowledgeEntry.update({
        where: { id: current.id },
        data: { active: nextActive, updatedByUserId: actor.id },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: nextActive
          ? "admin.dtc_knowledge_enabled"
          : "admin.dtc_knowledge_disabled",
        targetType: "dtc_knowledge",
        targetId: entry.id,
        summaryEn: `${nextActive ? "Activated" : "Deactivated"} DTC knowledge entry ${entry.code}`,
        summaryAr: `${nextActive ? "تفعيل" : "تعطيل"} كود المعرفة التشخيصية ${entry.code}`,
      });

      return entry;
    });

    return mapDtcKnowledgeDto(updated);
  }

  async getAdminSettingsWorkspace(actor: AuthenticatedAccount) {
    const settings = await this.ensureDefaultPlatformSettings();
    return {
      actor: this.mapActor(actor),
      platformSettings: mapPlatformSettingsDto(settings),
      canEditOwnerSettings: actor.role === UserRole.owner,
    };
  }

  async updateOperationalSettings(
    actor: AuthenticatedAccount,
    dto: OperationalSettingsPatchDto,
  ) {
    const settings = await this.ensureDefaultPlatformSettings();
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.platformSetting.update({
        where: { id: settings.id },
        data: {
          directoryPageSize: dto.directoryPageSize,
          directoryShowContactButtons: dto.directoryShowContactButtons,
          updatedByUserId: actor.id,
        },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "admin.operational_settings_updated",
        targetType: "platform_settings",
        targetId: next.id,
        summaryEn: `Updated operational directory settings (pageSize=${next.directoryPageSize}, showContacts=${next.directoryShowContactButtons})`,
        summaryAr: `تحديث إعدادات الدليل التشغيلية (الحجم=${next.directoryPageSize})`,
      });

      return next;
    });

    return mapPlatformSettingsDto(updated);
  }

  async listAuditEvents(actor: AuthenticatedAccount) {
    const [events, users, profiles] = await Promise.all([
      this.prisma.auditEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
      this.prisma.user.findMany(),
      this.prisma.providerProfile.findMany(),
    ]);
    const profByOwner = new Map<string, string>();
    for (const prof of profiles) {
      if (!profByOwner.has(prof.ownerUserId)) {
        profByOwner.set(prof.ownerUserId, prof.id);
      }
    }
    return {
      actor: this.mapActor(actor),
      auditEvents: events.map(mapAuditEventDto),
      users: users.map((u) => mapSafeUserDto(u, profByOwner.get(u.id))),
    };
  }

  async getOwnerGovernanceWorkspace(actor: AuthenticatedAccount) {
    const [users, profiles, settings, auditEvents] = await Promise.all([
      this.prisma.user.findMany({ orderBy: { createdAt: "desc" } }),
      this.prisma.providerProfile.findMany(),
      this.ensureDefaultPlatformSettings(),
      this.prisma.auditEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
    ]);

    const profByOwner = new Map<string, string>();
    for (const prof of profiles) {
      if (!profByOwner.has(prof.ownerUserId)) {
        profByOwner.set(prof.ownerUserId, prof.id);
      }
    }

    return {
      actor: this.mapActor(actor),
      users: users.map((u) => mapSafeUserDto(u, profByOwner.get(u.id))),
      platformSettings: mapPlatformSettingsDto(settings),
      auditEvents: auditEvents.map(mapAuditEventDto),
    };
  }

  async updatePrivilegedRole(
    actor: AuthenticatedAccount,
    targetUserId: string,
    dto: UpdatePrivilegedRoleDto,
  ) {
    if (actor.id === targetUserId && dto.nextRole !== UserRole.owner) {
      throw new ConflictException({
        error: "OWNER_SELF_DEMOTION_FORBIDDEN",
        message: "The active Owner cannot demote their own privileged account.",
        localizedMessage: {
          en: "The active Owner cannot demote their own privileged account.",
          ar: "لا يمكن للمالك النشط خفض صلاحية حسابه الخاص.",
        },
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: targetUserId } });
      if (!target) {
        throw new NotFoundException({
          error: "USER_NOT_FOUND",
          message: "User account not found.",
          localizedMessage: {
            en: "User account not found.",
            ar: "الحساب غير موجود.",
          },
        });
      }

      if (
        target.role === UserRole.owner &&
        target.active &&
        dto.nextRole !== UserRole.owner
      ) {
        const activeOwners = await tx.user.count({
          where: { role: UserRole.owner, active: true },
        });
        if (activeOwners <= 1) {
          throw new ConflictException({
            error: "LAST_OWNER_PROTECTED",
            message: "Cannot change role of the last active Owner account.",
            localizedMessage: {
              en: "Cannot change role of the last active Owner account.",
              ar: "لا يمكن تغيير دور آخر حساب مالك نشط في النظام.",
            },
          });
        }
      }

      const nextUser = await tx.user.update({
        where: { id: target.id },
        data: { role: dto.nextRole },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: UserRole.owner,
        action: "owner.role_updated",
        targetType: "user_role",
        targetId: nextUser.id,
        summaryEn: `Changed role for ${nextUser.displayNameEn} from ${target.role} to ${dto.nextRole}`,
        summaryAr: `تغيير دور ${nextUser.displayNameAr} من ${target.role} إلى ${dto.nextRole}`,
        metadata: {
          outcome: dto.nextRole,
          previousValue: target.role,
          nextValue: dto.nextRole,
        },
      });

      const prof = await tx.providerProfile.findFirst({
        where: { ownerUserId: nextUser.id },
      });
      return mapSafeUserDto(nextUser, prof?.id);
    });

    return updated;
  }

  async updatePlatformSettings(
    actor: AuthenticatedAccount,
    dto: UpdatePlatformSettingsDto,
  ) {
    const settings = await this.ensureDefaultPlatformSettings();
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.platformSetting.update({
        where: { id: settings.id },
        data: {
          maintenanceMode: dto.maintenanceMode,
          requireCommercialRegForPublish: dto.requireCommercialRegForPublish,
          allowAiDiagnosticHandoff: dto.allowAiDiagnosticHandoff,
          maxVehiclesPerDriver: dto.maxVehiclesPerDriver,
          ...(dto.directoryPageSize !== undefined
            ? { directoryPageSize: dto.directoryPageSize }
            : {}),
          ...(dto.directoryShowContactButtons !== undefined
            ? { directoryShowContactButtons: dto.directoryShowContactButtons }
            : {}),
          updatedByUserId: actor.id,
        },
      });

      await writeAuditTx(tx, {
        actorUserId: actor.id,
        actorRole: UserRole.owner,
        action: "owner.settings_updated",
        targetType: "platform_settings",
        targetId: next.id,
        summaryEn: `Updated platform settings (maintenance=${next.maintenanceMode}, regRequired=${next.requireCommercialRegForPublish}, maxVehicles=${next.maxVehiclesPerDriver})`,
        summaryAr: `تحديث إعدادات المنصة الحاكمة (الصيانة=${next.maintenanceMode})`,
      });

      return next;
    });

    return mapPlatformSettingsDto(updated);
  }
}
