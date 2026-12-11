import { hasPermission } from "@/lib/auth/permissions";
import type {
  DemoUser,
  LocalizedText,
  OnboardingStatus,
  Permission,
  ProviderProfile,
  ServiceLifecycleStatus,
  ServiceModerationStatus,
  VeyroRole,
} from "@/types/veyro";

export type DataErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT";

export class DataLayerError extends Error {
  public readonly code: DataErrorCode;
  public readonly localizedMessage: LocalizedText;
  public readonly statusCode?: number;
  public readonly apiError?: string;

  constructor(
    code: DataErrorCode,
    localizedMessage: LocalizedText,
    meta?: { statusCode?: number; apiError?: string },
  ) {
    super(localizedMessage.en);
    this.name = "DataLayerError";
    this.code = code;
    this.localizedMessage = localizedMessage;
    this.statusCode = meta?.statusCode;
    this.apiError = meta?.apiError;
  }
}

export function assertActorActive(actor: DemoUser | null): asserts actor is DemoUser {
  if (!actor || !actor.active) {
    throw new DataLayerError("UNAUTHORIZED", {
      en: "An active signed-in session is required for this action.",
      ar: "يلزم تسجيل الدخول بحساب نشط لتنفيذ هذا الإجراء.",
    });
  }
}

export function assertActorPermission(
  actor: DemoUser | null,
  permission: Permission,
): asserts actor is DemoUser {
  assertActorActive(actor);
  if (!hasPermission(actor.role, permission)) {
    throw new DataLayerError("FORBIDDEN", {
      en: `Role "${actor.role}" does not hold permission "${permission}".`,
      ar: `الدور "${actor.role}" لا يملك صلاحية تنفيذ هذا الإجراء.`,
    });
  }
}

export function assertResourceOwnership(
  actor: DemoUser,
  resourceOwnerUserId: string,
): void {
  if (actor.id !== resourceOwnerUserId) {
    throw new DataLayerError("FORBIDDEN", {
      en: "You can only access or modify records owned by your active account.",
      ar: "يمكنك عرض أو تعديل السجلات المملوكة لحسابك النشط فقط.",
    });
  }
}

export function canTransitionOnboardingStatus(
  current: OnboardingStatus,
  next: OnboardingStatus,
  actorRole: VeyroRole,
): boolean {
  if (current === next) return true;

  if (actorRole === "provider") {
    return (
      (current === "draft" && next === "submitted") ||
      (current === "rejected" && next === "submitted")
    );
  }

  if (actorRole === "admin" || actorRole === "owner") {
    if (current === "submitted") {
      return next === "under_review" || next === "approved" || next === "rejected";
    }
    if (current === "under_review") {
      return next === "approved" || next === "rejected";
    }
    if (current === "approved") {
      return next === "rejected";
    }
    if (current === "rejected") {
      return next === "approved" || next === "under_review";
    }
  }

  return false;
}

export function assertCanUpdatePrivilegedRole(
  actor: DemoUser | null,
  targetUserId: string,
  nextRole: VeyroRole,
  allUsers?: DemoUser[],
): asserts actor is DemoUser {
  assertActorPermission(actor, "owner:manage_roles");
  if (actor.id === targetUserId && nextRole !== "owner") {
    throw new DataLayerError("CONFLICT", {
      en: "The active Owner cannot demote their own privileged account.",
      ar: "لا يمكن للمالك النشط خفض صلاحية حسابه الخاص.",
    });
  }
  if (allUsers) {
    const target = allUsers.find((u) => u.id === targetUserId);
    if (target?.role === "owner" && target.active && nextRole !== "owner") {
      const activeOwnersCount = allUsers.filter(
        (u) => u.role === "owner" && u.active,
      ).length;
      if (activeOwnersCount <= 1) {
        throw new DataLayerError("CONFLICT", {
          en: "Cannot change role of the last active Owner account.",
          ar: "لا يمكن تغيير دور آخر حساب مالك نشط في النظام.",
        });
      }
    }
  }
}

export function assertCanManageUserStatus(
  actor: DemoUser | null,
  targetUser: DemoUser,
  allUsers: DemoUser[],
  nextActive: boolean,
): asserts actor is DemoUser {
  assertActorPermission(actor, "admin:read_ops");

  if (actor.id === targetUser.id && !nextActive) {
    throw new DataLayerError("CONFLICT", {
      en: "You cannot suspend your own active account.",
      ar: "لا يمكنك إيقاف حسابك النشط الخاص بك.",
    });
  }

  if (targetUser.role === "admin" || targetUser.role === "owner") {
    assertActorPermission(actor, "owner:manage_roles");
  }

  if (!nextActive && targetUser.role === "owner" && targetUser.active) {
    const activeOwnersCount = allUsers.filter(
      (u) => u.role === "owner" && u.active,
    ).length;
    if (activeOwnersCount <= 1) {
      throw new DataLayerError("CONFLICT", {
        en: "Cannot suspend the last active Owner account.",
        ar: "لا يمكن إيقاف آخر حساب مالك نشط في المنصة.",
      });
    }
  }
}

export const PROVIDER_SERVICE_TRANSITIONS: Record<
  ServiceLifecycleStatus,
  readonly ServiceLifecycleStatus[]
> = {
  draft: ["draft", "pending_review", "unpublished"],
  pending_review: ["draft", "unpublished"],
  changes_requested: ["changes_requested", "pending_review", "unpublished"],
  published: ["published", "unpublished"],
  unpublished: ["draft", "pending_review"],
  suspended: ["suspended"],
};

export type ServiceModerationDecision = "approved" | "changes_requested" | "suspended";

export const ADMIN_SERVICE_MODERATION_TRANSITIONS: Record<
  ServiceModerationStatus,
  readonly ServiceModerationDecision[]
> = {
  draft: ["suspended"],
  pending_review: ["approved", "changes_requested", "suspended"],
  changes_requested: ["approved", "suspended"],
  approved: ["changes_requested", "suspended"],
  suspended: ["approved", "changes_requested"],
  unpublished: ["suspended"],
};

export function assertProviderCanSubmitModeration(profile: ProviderProfile): void {
  if (profile.onboardingStatus !== "approved") {
    throw new DataLayerError("FORBIDDEN", {
      en: "Provider onboarding must be approved before submitting services for moderation.",
      ar: "يجب اعتماد طلب انضمام مقدم الخدمة أولاً قبل إرسال الخدمات للمراجعة.",
    });
  }
}

export function canProviderTransitionServiceStatus(
  currentStatus: ServiceLifecycleStatus,
  nextStatus: ServiceLifecycleStatus,
): boolean {
  return PROVIDER_SERVICE_TRANSITIONS[currentStatus].includes(nextStatus);
}

export function assertServiceTransitionAllowed(
  role: VeyroRole,
  currentStatus: ServiceLifecycleStatus,
  nextStatus: ServiceLifecycleStatus,
): void {
  if (role === "provider") {
    if (nextStatus === "published" && currentStatus !== "published") {
      throw new DataLayerError("FORBIDDEN", {
        en: "Only administrators or owners can approve and publish services.",
        ar: "يقتصر اعتماد ونشر الخدمات على المشرفين أو المالك فقط.",
      });
    }
    if (currentStatus === "suspended" && nextStatus !== "suspended") {
      throw new DataLayerError("FORBIDDEN", {
        en: "Suspended services cannot be published or reactivated by a provider.",
        ar: "لا يمكن لمقدم الخدمة نشر أو إعادة تفعيل خدمة موقوفة.",
      });
    }
    if (!canProviderTransitionServiceStatus(currentStatus, nextStatus)) {
      throw new DataLayerError("CONFLICT", {
        en: `Service cannot transition from "${currentStatus}" to "${nextStatus}".`,
        ar: `لا يمكن نقل حالة الخدمة من "${currentStatus}" إلى "${nextStatus}".`,
      });
    }
    return;
  }

  if (role === "admin" || role === "owner") {
    return;
  }

  throw new DataLayerError("FORBIDDEN", {
    en: "Your role does not allow managing service lifecycle transitions.",
    ar: "دورك الحالي لا يسمح بإدارة انتقالات حالة الخدمة.",
  });
}

export function canModerateServiceDecision(
  actor: DemoUser | null,
  currentStatus: ServiceModerationStatus,
  decision: ServiceModerationDecision,
): boolean {
  if (!actor || !actor.active) return false;
  if (!hasPermission(actor.role, "admin:moderate_applications")) return false;
  return ADMIN_SERVICE_MODERATION_TRANSITIONS[currentStatus].includes(decision);
}

export function assertCanModerateServiceDecision(
  actor: DemoUser | null,
  currentStatus: ServiceModerationStatus,
  decision: ServiceModerationDecision,
): asserts actor is DemoUser {
  assertActorPermission(actor, "admin:moderate_applications");
  if (!ADMIN_SERVICE_MODERATION_TRANSITIONS[currentStatus].includes(decision)) {
    throw new DataLayerError("CONFLICT", {
      en: `Moderation status "${currentStatus}" cannot transition to "${decision}".`,
      ar: `لا يمكن نقل حالة المراجعة من "${currentStatus}" إلى "${decision}".`,
    });
  }
}
