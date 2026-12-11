import type {
  AuditEvent,
  DiagnosticKnowledgeReviewStatus,
  Locale,
  OnboardingStatus,
  ServiceLifecycleStatus,
  ServiceModerationStatus,
  StatusTone,
} from "@/types/veyro";

export function formatAdminTimestamp(iso: string | undefined, locale: Locale): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function toneForOnboardingStatus(status: OnboardingStatus): StatusTone {
  switch (status) {
    case "approved":
      return "healthy";
    case "submitted":
    case "under_review":
      return "warning";
    case "rejected":
      return "critical";
    case "draft":
      return "neutral";
  }
}

export function toneForServiceStatus(
  status: ServiceLifecycleStatus | ServiceModerationStatus,
): StatusTone {
  switch (status) {
    case "published":
    case "approved":
      return "healthy";
    case "pending_review":
      return "warning";
    case "changes_requested":
    case "suspended":
      return "critical";
    case "draft":
    case "unpublished":
      return "neutral";
  }
}

export function toneForKnowledgeReviewStatus(
  status: DiagnosticKnowledgeReviewStatus,
): StatusTone {
  switch (status) {
    case "reviewed":
      return "healthy";
    case "needs_update":
      return "warning";
    case "draft":
      return "neutral";
  }
}

export function resolveAuditTargetHref(
  locale: Locale,
  evt: AuditEvent,
): string | null {
  switch (evt.targetType) {
    case "provider_application":
      return `/${locale}/admin/applications/${encodeURIComponent(evt.targetId)}`;
    case "provider_profile":
      return `/${locale}/admin/providers/${encodeURIComponent(evt.targetId)}`;
    case "service":
      return `/${locale}/admin/moderation/${encodeURIComponent(evt.targetId)}`;
    case "service_moderation":
      return `/${locale}/admin/moderation?mod=${encodeURIComponent(evt.targetId)}`;
    case "user_role":
    case "user_status":
      return `/${locale}/admin/users/${encodeURIComponent(evt.targetId)}`;
    case "category":
      return `/${locale}/admin/categories`;
    case "dtc_knowledge":
      return `/${locale}/admin/knowledge`;
    case "platform_settings":
      return `/${locale}/admin/settings`;
    default:
      return null;
  }
}

export function buildDetailHrefWithReturn(
  baseDetailHref: string,
  currentPathname: string,
  currentSearchParamsString: string,
): string {
  const fromPath = currentSearchParamsString
    ? `${currentPathname}?${currentSearchParamsString}`
    : currentPathname;
  const joiner = baseDetailHref.includes("?") ? "&" : "?";
  return `${baseDetailHref}${joiner}from=${encodeURIComponent(fromPath)}`;
}

export function resolveSafeBackHref(
  fromParam: string | null,
  fallbackHref: string,
  locale: Locale,
): string {
  if (!fromParam) return fallbackHref;
  if (fromParam.startsWith(`/${locale}/admin`)) {
    return fromParam;
  }
  return fallbackHref;
}

export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): T[] {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  return items.slice(startIndex, startIndex + pageSize);
}
