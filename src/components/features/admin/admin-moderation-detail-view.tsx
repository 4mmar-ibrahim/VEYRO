"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileWarning,
  History,
  Info,
  MessageSquareWarning,
  RefreshCw,
  ShieldAlert,
  ShieldBan,
  UserCheck,
} from "lucide-react";
import {
  formatAdminTimestamp,
  resolveSafeBackHref,
  toneForServiceStatus,
} from "@/components/features/admin/admin-list-utils";
import { AdminShellHeader } from "@/components/features/admin/admin-shell-header";
import {
  ProviderServicePreviewModal,
  type ProviderServicePreviewData,
} from "@/components/features/provider-service-preview-modal";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useFeedback } from "@/components/shared/feedback-provider";
import {
  ErrorState,
  LoadingState,
  NotFoundState,
} from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/ui/status-chip";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { hasPermission } from "@/lib/auth/permissions";
import {
  canModerateServiceDecision,
  DataLayerError,
} from "@/lib/data/rules";
import {
  adminService,
  type AdminServiceModerationDetailData,
} from "@/lib/data/services";
import type {
  Locale,
  LocalizedText,
  ServiceCategory,
  ServiceLifecycleStatus,
  ServiceModerationStatus,
  ServiceRevision,
} from "@/types/veyro";

interface AdminModerationDetailViewProps {
  locale: Locale;
  dict: AppDictionary;
  serviceId: string;
}

interface ComparisonRow {
  id: string;
  label: string;
  liveValue: string;
  proposedValue: string;
  changed: boolean;
  isImage?: boolean;
}

function statusLabelForService(
  status: ServiceLifecycleStatus | ServiceModerationStatus,
  dict: AppDictionary,
): string {
  const labels = dict.provider.statusLabels;
  return labels[status as keyof typeof labels] ?? status;
}

function formatLocalizedBilingual(
  text: LocalizedText | undefined,
  locale: Locale,
): string {
  if (!text) return "—";
  const value = text[locale]?.trim();
  return value || "—";
}

function normalizeCompare(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function buildPreviewData(
  detail: AdminServiceModerationDetailData,
  revision: ServiceRevision | null,
  categoriesMap: Map<string, ServiceCategory>,
  statusOverride: ServiceLifecycleStatus | ServiceModerationStatus,
): ProviderServicePreviewData {
  const { service, providerProfile, category } = detail;
  const catId = revision?.categoryIdSnapshot ?? service.categoryId;
  const resolvedCategory = categoriesMap.get(catId) ?? category;

  return {
    title: revision?.titleSnapshot ?? service.title,
    description: revision?.descriptionSnapshot ?? service.description,
    categoryName: resolvedCategory?.name ?? null,
    priceEgp: revision?.priceEgpSnapshot ?? service.priceEgp,
    estimatedMinutes:
      revision?.estimatedMinutesSnapshot ?? service.estimatedMinutes,
    pricingNote: revision?.pricingNoteSnapshot ?? service.pricingNote,
    governorate:
      revision?.governorateSnapshot ??
      service.governorate ??
      providerProfile?.governorate,
    addressSummary:
      revision?.addressSnapshot ??
      service.addressSummary ??
      providerProfile?.addressSummary,
    contactPhone:
      revision?.contactPhoneSnapshot ??
      service.contactPhone ??
      providerProfile?.contactPhone,
    whatsappNumber:
      revision?.whatsappNumberSnapshot ??
      service.whatsappNumber ??
      providerProfile?.whatsappNumber,
    imageUrl: revision?.imageUrlSnapshot ?? service.imageUrl,
    workshopName: providerProfile?.workshopName ?? {
      en: service.providerProfileId,
      ar: service.providerProfileId,
    },
    status: statusOverride,
  };
}

export function AdminModerationDetailView({
  locale,
  dict,
  serviceId,
}: AdminModerationDetailViewProps) {
  const searchParams = useSearchParams();
  const { notify } = useFeedback();

  const [loading, setLoading] = React.useState(true);
  const [notFoundError, setNotFoundError] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [detail, setDetail] =
    React.useState<AdminServiceModerationDetailData | null>(null);
  const [categories, setCategories] = React.useState<ServiceCategory[]>([]);

  const [note, setNote] = React.useState("");
  const [noteError, setNoteError] = React.useState<string | undefined>(
    undefined,
  );
  const [mutationError, setMutationError] = React.useState<string | null>(null);
  const [isConflict, setIsConflict] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [confirmMode, setConfirmMode] = React.useState<
    "unpublished" | "suspended" | null
  >(null);

  const backHref = resolveSafeBackHref(
    searchParams.get("from"),
    `/${locale}/admin/moderation`,
    locale,
  );

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setNotFoundError(null);
    setLoadError(null);
    try {
      const [detailData, opsData] = await Promise.all([
        adminService.getServiceModerationDetail(serviceId),
        adminService.getOperationsWorkspace().catch(() => null),
      ]);
      setDetail(detailData);
      if (opsData?.categories) {
        setCategories(opsData.categories);
      } else if (detailData.category) {
        setCategories([detailData.category]);
      }
      setMutationError(null);
      setIsConflict(false);
    } catch (err) {
      if (err instanceof DataLayerError && err.code === "NOT_FOUND") {
        setNotFoundError(err.localizedMessage[locale]);
      } else {
        setLoadError(
          err instanceof DataLayerError
            ? err.localizedMessage[locale]
            : dict.states.errorDesc,
        );
      }
    } finally {
      setLoading(false);
    }
  }, [dict.states.errorDesc, locale, serviceId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const categoriesMap = React.useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const handleDecision = async (
    decision: "approved" | "changes_requested",
  ) => {
    if (!detail || !detail.activeModeration || !detail.currentRevision || submitting) {
      return;
    }
    setMutationError(null);
    setIsConflict(false);

    if (decision === "changes_requested" && !note.trim()) {
      setNoteError(dict.admin.common.feedbackRequired);
      return;
    }
    setNoteError(undefined);
    setSubmitting(true);

    try {
      await adminService.reviewServiceModeration(
        detail.activeModeration.id,
        decision,
        note,
        {
          expectedUpdatedAt:
            detail.activeModeration.reviewedAt ??
            detail.activeModeration.submittedAt,
          expectedRevisionId: detail.currentRevision.id,
        },
      );
      setNote("");
      notify({
        tone: "success",
        title:
          decision === "approved"
            ? locale === "ar"
              ? "تم اعتماد الخدمة ونشرها"
              : "Service approved & published"
            : locale === "ar"
              ? "تمت إعادة المراجعة بطلب تعديلات"
              : "Revision returned with feedback",
      });
      await loadData();
    } catch (err) {
      if (err instanceof DataLayerError) {
        setMutationError(err.localizedMessage[locale]);
        setIsConflict(err.code === "CONFLICT");
        notify({
          tone: "error",
          title: dict.states.errorTitle,
          description: err.localizedMessage[locale],
        });
      } else {
        setMutationError(dict.states.errorDesc);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const requestConfirmTakeDown = (mode: "unpublished" | "suspended") => {
    setMutationError(null);
    setIsConflict(false);
    if (!note.trim()) {
      setNoteError(dict.admin.common.reasonRequired);
      return;
    }
    setNoteError(undefined);
    setConfirmMode(mode);
  };

  const handleConfirmTakeDown = async () => {
    if (!detail || !confirmMode || submitting) return;
    setSubmitting(true);
    setMutationError(null);
    setIsConflict(false);

    try {
      if (detail.service.status === "published") {
        await adminService.withdrawPublishedService(detail.service.id, note, {
          mode: confirmMode,
          expectedUpdatedAt: detail.service.updatedAt,
        });
      } else if (
        confirmMode === "suspended" &&
        detail.activeModeration &&
        detail.currentRevision
      ) {
        await adminService.reviewServiceModeration(
          detail.activeModeration.id,
          "suspended",
          note,
          {
            expectedUpdatedAt:
              detail.activeModeration.reviewedAt ??
              detail.activeModeration.submittedAt,
            expectedRevisionId: detail.currentRevision.id,
          },
        );
      }

      setConfirmMode(null);
      setNote("");
      notify({
        tone: "success",
        title:
          confirmMode === "suspended"
            ? locale === "ar"
              ? "تم إيقاف الخدمة"
              : "Service suspended"
            : locale === "ar"
              ? "تم سحب الخدمة من الدليل"
              : "Service withdrawn from directory",
      });
      await loadData();
    } catch (err) {
      setConfirmMode(null);
      if (err instanceof DataLayerError) {
        setMutationError(err.localizedMessage[locale]);
        setIsConflict(err.code === "CONFLICT");
        notify({
          tone: "error",
          title: dict.states.errorTitle,
          description: err.localizedMessage[locale],
        });
      } else {
        setMutationError(dict.states.errorDesc);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <LoadingState rows={6} />;
  }

  if (notFoundError) {
    return (
      <NotFoundState
        code={dict.states.notFoundCode}
        title={dict.provider.serviceEditor.errors.notFoundTitle}
        description={notFoundError}
        backHref={backHref}
        backLabel={dict.admin.common.backToList}
      />
    );
  }

  if (loadError || !detail) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadData()}
      />
    );
  }

  const {
    actor,
    service,
    providerProfile,
    owner,
    approvedRevision,
    currentRevision,
    revisions,
    moderations,
    activeModeration,
  } = detail;

  const proposedTitle = currentRevision?.titleSnapshot ?? service.title;
  const proposedPreview = buildPreviewData(
    detail,
    currentRevision,
    categoriesMap,
    currentRevision?.moderationStatus ?? service.status,
  );
  const liveApprovedPreview = approvedRevision
    ? buildPreviewData(detail, approvedRevision, categoriesMap, "approved")
    : null;

  const liveCatName = approvedRevision
    ? (categoriesMap.get(
        approvedRevision.categoryIdSnapshot ?? service.categoryId,
      )?.name[locale] ??
      approvedRevision.categoryIdSnapshot ??
      service.categoryId)
    : "—";
  const proposedCatName =
    categoriesMap.get(currentRevision?.categoryIdSnapshot ?? service.categoryId)
      ?.name[locale] ??
    currentRevision?.categoryIdSnapshot ??
    service.categoryId;

  const comparisonRows: ComparisonRow[] = [
    {
      id: "titleEn",
      label: locale === "ar" ? "العنوان (بالإنجليزية)" : "Title (EN)",
      liveValue: approvedRevision ? approvedRevision.titleSnapshot.en : "—",
      proposedValue: currentRevision?.titleSnapshot.en ?? service.title.en,
      changed:
        Boolean(approvedRevision) &&
        normalizeCompare(approvedRevision?.titleSnapshot.en) !==
          normalizeCompare(currentRevision?.titleSnapshot.en ?? service.title.en),
    },
    {
      id: "titleAr",
      label: locale === "ar" ? "العنوان (بالعربية)" : "Title (AR)",
      liveValue: approvedRevision ? approvedRevision.titleSnapshot.ar : "—",
      proposedValue: currentRevision?.titleSnapshot.ar ?? service.title.ar,
      changed:
        Boolean(approvedRevision) &&
        normalizeCompare(approvedRevision?.titleSnapshot.ar) !==
          normalizeCompare(currentRevision?.titleSnapshot.ar ?? service.title.ar),
    },
    {
      id: "descEn",
      label: locale === "ar" ? "الوصف (بالإنجليزية)" : "Description (EN)",
      liveValue: approvedRevision
        ? approvedRevision.descriptionSnapshot?.en ?? "—"
        : "—",
      proposedValue:
        currentRevision?.descriptionSnapshot?.en ?? service.description.en,
      changed:
        Boolean(approvedRevision) &&
        normalizeCompare(approvedRevision?.descriptionSnapshot?.en) !==
          normalizeCompare(
            currentRevision?.descriptionSnapshot?.en ?? service.description.en,
          ),
    },
    {
      id: "descAr",
      label: locale === "ar" ? "الوصف (بالعربية)" : "Description (AR)",
      liveValue: approvedRevision
        ? approvedRevision.descriptionSnapshot?.ar ?? "—"
        : "—",
      proposedValue:
        currentRevision?.descriptionSnapshot?.ar ?? service.description.ar,
      changed:
        Boolean(approvedRevision) &&
        normalizeCompare(approvedRevision?.descriptionSnapshot?.ar) !==
          normalizeCompare(
            currentRevision?.descriptionSnapshot?.ar ?? service.description.ar,
          ),
    },
    {
      id: "category",
      label: dict.provider.previewModal.categoryLabel,
      liveValue: liveCatName,
      proposedValue: proposedCatName,
      changed:
        Boolean(approvedRevision) &&
        normalizeCompare(
          approvedRevision?.categoryIdSnapshot ?? service.categoryId,
        ) !==
          normalizeCompare(
            currentRevision?.categoryIdSnapshot ?? service.categoryId,
          ),
    },
    {
      id: "price",
      label: `${dict.provider.previewModal.priceLabel} (${dict.common.egpUnit})`,
      liveValue: approvedRevision
        ? `${approvedRevision.priceEgpSnapshot} ${dict.common.egpUnit}`
        : "—",
      proposedValue: `${currentRevision?.priceEgpSnapshot ?? service.priceEgp} ${dict.common.egpUnit}`,
      changed:
        Boolean(approvedRevision) &&
        approvedRevision?.priceEgpSnapshot !==
          (currentRevision?.priceEgpSnapshot ?? service.priceEgp),
    },
    {
      id: "duration",
      label: `${dict.provider.previewModal.durationLabel} (${dict.common.minutesUnit})`,
      liveValue: approvedRevision
        ? `${approvedRevision.estimatedMinutesSnapshot ?? service.estimatedMinutes} ${dict.common.minutesUnit}`
        : "—",
      proposedValue: `${currentRevision?.estimatedMinutesSnapshot ?? service.estimatedMinutes} ${dict.common.minutesUnit}`,
      changed:
        Boolean(approvedRevision) &&
        (approvedRevision?.estimatedMinutesSnapshot ??
          service.estimatedMinutes) !==
          (currentRevision?.estimatedMinutesSnapshot ??
            service.estimatedMinutes),
    },
    {
      id: "pricingNote",
      label:
        locale === "ar"
          ? "ملاحظة التسعير"
          : "Pricing Note",
      liveValue: approvedRevision
        ? formatLocalizedBilingual(approvedRevision.pricingNoteSnapshot, locale)
        : "—",
      proposedValue: formatLocalizedBilingual(
        currentRevision?.pricingNoteSnapshot ?? service.pricingNote,
        locale,
      ),
      changed:
        Boolean(approvedRevision) &&
        (normalizeCompare(approvedRevision?.pricingNoteSnapshot?.en) !==
          normalizeCompare(
            currentRevision?.pricingNoteSnapshot?.en ?? service.pricingNote?.en,
          ) ||
          normalizeCompare(approvedRevision?.pricingNoteSnapshot?.ar) !==
            normalizeCompare(
              currentRevision?.pricingNoteSnapshot?.ar ??
                service.pricingNote?.ar,
            )),
    },
    {
      id: "governorate",
      label: dict.admin.colGovernorate,
      liveValue: approvedRevision
        ? formatLocalizedBilingual(approvedRevision.governorateSnapshot, locale)
        : "—",
      proposedValue: formatLocalizedBilingual(
        currentRevision?.governorateSnapshot ?? service.governorate,
        locale,
      ),
      changed:
        Boolean(approvedRevision) &&
        (normalizeCompare(approvedRevision?.governorateSnapshot?.en) !==
          normalizeCompare(
            currentRevision?.governorateSnapshot?.en ?? service.governorate?.en,
          ) ||
          normalizeCompare(approvedRevision?.governorateSnapshot?.ar) !==
            normalizeCompare(
              currentRevision?.governorateSnapshot?.ar ??
                service.governorate?.ar,
            )),
    },
    {
      id: "address",
      label: locale === "ar" ? "العنوان" : "Address",
      liveValue: approvedRevision
        ? formatLocalizedBilingual(approvedRevision.addressSnapshot, locale)
        : "—",
      proposedValue: formatLocalizedBilingual(
        currentRevision?.addressSnapshot ?? service.addressSummary,
        locale,
      ),
      changed:
        Boolean(approvedRevision) &&
        (normalizeCompare(approvedRevision?.addressSnapshot?.en) !==
          normalizeCompare(
            currentRevision?.addressSnapshot?.en ?? service.addressSummary?.en,
          ) ||
          normalizeCompare(approvedRevision?.addressSnapshot?.ar) !==
            normalizeCompare(
              currentRevision?.addressSnapshot?.ar ??
                service.addressSummary?.ar,
            )),
    },
    {
      id: "phone",
      label: dict.admin.applications.phoneLabel,
      liveValue: approvedRevision
        ? approvedRevision.contactPhoneSnapshot ?? "—"
        : "—",
      proposedValue:
        currentRevision?.contactPhoneSnapshot ?? service.contactPhone ?? "—",
      changed:
        Boolean(approvedRevision) &&
        normalizeCompare(approvedRevision?.contactPhoneSnapshot) !==
          normalizeCompare(
            currentRevision?.contactPhoneSnapshot ?? service.contactPhone,
          ),
    },
    {
      id: "whatsapp",
      label: dict.admin.applications.whatsappLabel,
      liveValue: approvedRevision
        ? approvedRevision.whatsappNumberSnapshot ?? "—"
        : "—",
      proposedValue:
        currentRevision?.whatsappNumberSnapshot ??
        service.whatsappNumber ??
        "—",
      changed:
        Boolean(approvedRevision) &&
        normalizeCompare(approvedRevision?.whatsappNumberSnapshot) !==
          normalizeCompare(
            currentRevision?.whatsappNumberSnapshot ?? service.whatsappNumber,
          ),
    },
    {
      id: "image",
      label: locale === "ar" ? "صورة الخدمة" : "Service Image",
      liveValue: approvedRevision
        ? approvedRevision.imageUrlSnapshot ?? "—"
        : "—",
      proposedValue:
        currentRevision?.imageUrlSnapshot ?? service.imageUrl ?? "—",
      changed:
        Boolean(approvedRevision) &&
        normalizeCompare(approvedRevision?.imageUrlSnapshot) !==
          normalizeCompare(currentRevision?.imageUrlSnapshot ?? service.imageUrl),
      isImage: true,
    },
    {
      id: "changeNote",
      label: locale === "ar" ? "ملاحظة التغيير" : "Revision Change Note",
      liveValue: approvedRevision
        ? formatLocalizedBilingual(approvedRevision.changeNote, locale)
        : "—",
      proposedValue: currentRevision
        ? formatLocalizedBilingual(currentRevision.changeNote, locale)
        : "—",
      changed:
        Boolean(approvedRevision) &&
        (normalizeCompare(approvedRevision?.changeNote.en) !==
          normalizeCompare(currentRevision?.changeNote.en) ||
          normalizeCompare(approvedRevision?.changeNote.ar) !==
            normalizeCompare(currentRevision?.changeNote.ar)),
    },
  ];

  const canModerate = hasPermission(actor.role, "admin:moderate_applications");
  const canApprove = Boolean(
    activeModeration &&
      currentRevision &&
      canModerateServiceDecision(actor, activeModeration.status, "approved"),
  );
  const canRequestChanges = Boolean(
    activeModeration &&
      currentRevision &&
      canModerateServiceDecision(
        actor,
        activeModeration.status,
        "changes_requested",
      ),
  );
  const isServicePublished = service.status === "published";
  const canWithdrawPublished = isServicePublished && canModerate;
  const canSuspendService =
    canModerate &&
    (isServicePublished ||
      Boolean(
        activeModeration &&
          currentRevision &&
          canModerateServiceDecision(
            actor,
            activeModeration.status,
            "suspended",
          ),
      ));

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={proposedTitle[locale]}
        subtitle={dict.admin.moderation.detailSubtitle}
        breadcrumbs={[
          { label: dict.admin.nav.operations, href: `/${locale}/admin` },
          {
            label: dict.admin.nav.moderation,
            href: `/${locale}/admin/moderation`,
          },
          { label: proposedTitle[locale] },
        ]}
        backHref={backHref}
        backLabel={dict.admin.common.backToList}
        actions={
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => setPreviewOpen(true)}
          >
            <Eye className="size-4" />
            <span>{dict.admin.moderation.previewDriverBtn}</span>
          </Button>
        }
      />

      {/* Directory Visibility Warnings (Provider Suspended or Category Paused) */}
      {providerProfile?.suspended ? (
        <Card className="border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]">
          <CardContent className="flex items-start gap-3 p-4 text-xs text-[var(--status-warning-text)]">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{dict.admin.moderation.providerSuspendedWarning}</span>
          </CardContent>
        </Card>
      ) : null}
      {detail.category && !detail.category.active ? (
        <Card className="border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]">
          <CardContent className="flex items-start gap-3 p-4 text-xs text-[var(--status-warning-text)]">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{dict.admin.moderation.categoryPausedWarning}</span>
          </CardContent>
        </Card>
      ) : null}

      {/* Metadata & Links Strip */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardContent className="space-y-2.5 p-4 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              {dict.admin.colStatus}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip tone={toneForServiceStatus(service.status)}>
                {statusLabelForService(service.status, dict)}
              </StatusChip>
              {activeModeration ? (
                <StatusChip tone={toneForServiceStatus(activeModeration.status)}>
                  {`${locale === "ar" ? "المراجعة:" : "Moderation:"} ${statusLabelForService(activeModeration.status, dict)}`}
                </StatusChip>
              ) : null}
            </div>
            <p className="font-mono text-xs text-[var(--text-muted)]">
              {`${service.id}${currentRevision ? ` · v${currentRevision.version}` : ""}`}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-2.5 p-4 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              {locale === "ar" ? "المركز المرسِل" : "Submitting Provider"}
            </p>
            {providerProfile ? (
              <div className="space-y-1.5">
                <p className="font-semibold text-[var(--text-primary)]">
                  {providerProfile.workshopName[locale]}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/${locale}/admin/providers/${encodeURIComponent(providerProfile.id)}`}
                    >
                      <Building2 className="size-3.5" />
                      <span>{dict.admin.moderation.viewProviderLink}</span>
                    </Link>
                  </Button>
                  {owner ? (
                    <Button asChild variant="ghost" size="sm">
                      <Link
                        href={`/${locale}/admin/users/${encodeURIComponent(owner.id)}`}
                      >
                        <UserCheck className="size-3.5" />
                        <span>{dict.admin.providers.viewOwnerAccount}</span>
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                {service.providerProfileId}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-2 p-4 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              {locale === "ar" ? "الإصدار المنشور مقابل المقترح" : "Live vs Proposed"}
            </p>
            <div className="space-y-1 text-xs text-[var(--text-secondary)]">
              <p>
                <span className="font-medium">
                  {dict.provider.servicesList.approvedRevisionLabel}:{" "}
                </span>
                <span className="font-mono">
                  {approvedRevision ? `v${approvedRevision.version}` : "—"}
                </span>
              </p>
              <p>
                <span className="font-medium">
                  {dict.provider.servicesList.revisionLabel}:{" "}
                </span>
                <span className="font-mono">
                  {currentRevision ? `v${currentRevision.version}` : "—"}
                </span>
              </p>
              <p className="text-[var(--text-muted)]">
                {`${dict.provider.reviewStatus.submittedAtLabel}: ${formatAdminTimestamp(
                  activeModeration?.submittedAt ?? service.lastSubmittedAt,
                  locale,
                )}`}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Side-by-Side Comparison Table */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>{dict.admin.moderation.comparisonTitle}</CardTitle>
              <CardDescription>
                {approvedRevision
                  ? locale === "ar"
                    ? `مقارنة الإصدار المنشور حالياً (v${approvedRevision.version}) مع الإصدار المقترح (v${currentRevision?.version ?? "?"}).`
                    : `Comparing live approved v${approvedRevision.version} against proposed v${currentRevision?.version ?? "?"}.`
                  : dict.admin.moderation.noLiveVersion}
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPreviewOpen(true)}
            >
              <Eye className="size-4" />
              <span>
                {liveApprovedPreview
                  ? dict.admin.moderation.previewDriverBtn
                  : dict.admin.moderation.previewProposedTitle}
              </span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {!approvedRevision ? (
            <div className="mx-5 mb-4 flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3 text-xs font-medium text-[var(--status-info-text)]">
              <Info className="size-4 shrink-0" />
              <span>{dict.admin.moderation.noLiveVersion}</span>
            </div>
          ) : null}

          {/* Mobile Comparison Cards */}
          <div className="divide-y divide-[var(--border-subtle)] md:hidden">
            {comparisonRows.map((row) => (
              <div
                key={`mob-${row.id}`}
                className={`space-y-2.5 p-4 ${
                  row.changed ? "bg-[var(--status-warning-bg)]/35" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[var(--text-primary)]">
                    {row.label}
                  </span>
                  {approvedRevision ? (
                    <StatusChip
                      tone={row.changed ? "warning" : "neutral"}
                      withDot={row.changed}
                    >
                      {row.changed
                        ? dict.admin.moderation.changedBadge
                        : dict.admin.moderation.unchangedBadge}
                    </StatusChip>
                  ) : (
                    <StatusChip tone="info" withDot={false}>
                      {locale === "ar" ? "جديد" : "New"}
                    </StatusChip>
                  )}
                </div>

                <div className="grid gap-2 text-xs">
                  <div className="rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface-subtle)] p-2.5">
                    <p className="mb-1 text-[10px] font-bold text-[var(--text-muted)]">
                      {dict.admin.moderation.colLiveApproved}
                    </p>
                    {row.isImage && row.liveValue !== "—" ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={row.liveValue}
                        alt={row.label}
                        className="h-14 w-24 rounded border border-[var(--border-subtle)] object-cover"
                      />
                    ) : (
                      <p className="whitespace-pre-wrap break-words text-[var(--text-secondary)]">
                        {row.liveValue}
                      </p>
                    )}
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface)] p-2.5">
                    <p className="mb-1 text-[10px] font-bold text-[var(--brand-primary)]">
                      {dict.admin.moderation.colProposedRevision}
                    </p>
                    {row.isImage && row.proposedValue !== "—" ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={row.proposedValue}
                        alt={row.label}
                        className="h-14 w-24 rounded border border-[var(--border-subtle)] object-cover"
                      />
                    ) : (
                      <p className="whitespace-pre-wrap break-words font-semibold text-[var(--text-primary)]">
                        {row.proposedValue}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{dict.admin.moderation.colField}</TableHead>
                  <TableHead>{dict.admin.moderation.colLiveApproved}</TableHead>
                  <TableHead>
                    {dict.admin.moderation.colProposedRevision}
                  </TableHead>
                  <TableHead className="text-end">
                    {dict.admin.colStatus}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {comparisonRows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={
                      row.changed
                        ? "bg-[var(--status-warning-bg)]/40"
                        : undefined
                    }
                  >
                    <TableCell className="font-medium text-[var(--text-secondary)] whitespace-nowrap">
                      {row.label}
                    </TableCell>
                    <TableCell className="max-w-xs text-xs text-[var(--text-secondary)]">
                      {row.isImage && row.liveValue !== "—" ? (
                        <div className="space-y-1.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={row.liveValue}
                            alt={row.label}
                            className="h-14 w-24 rounded border border-[var(--border-subtle)] object-cover"
                          />
                          <span className="block break-all font-mono text-[11px] text-[var(--text-muted)]">
                            {row.liveValue}
                          </span>
                        </div>
                      ) : (
                        <span className="whitespace-pre-wrap break-words">
                          {row.liveValue}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-xs text-xs font-medium text-[var(--text-primary)]">
                      {row.isImage && row.proposedValue !== "—" ? (
                        <div className="space-y-1.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={row.proposedValue}
                            alt={row.label}
                            className="h-14 w-24 rounded border border-[var(--border-subtle)] object-cover"
                          />
                          <span className="block break-all font-mono text-[11px] text-[var(--text-muted)]">
                            {row.proposedValue}
                          </span>
                        </div>
                      ) : (
                        <span className="whitespace-pre-wrap break-words">
                          {row.proposedValue}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-end">
                      {approvedRevision ? (
                        <StatusChip
                          tone={row.changed ? "warning" : "neutral"}
                          withDot={row.changed}
                        >
                          {row.changed
                            ? dict.admin.moderation.changedBadge
                            : dict.admin.moderation.unchangedBadge}
                        </StatusChip>
                      ) : (
                        <StatusChip tone="info" withDot={false}>
                          {locale === "ar" ? "جديد" : "New"}
                        </StatusChip>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Moderation Decision Controls */}
      <Card>
        <CardHeader>
          <CardTitle>{dict.admin.applications.sectionModeration}</CardTitle>
          <CardDescription>{dict.admin.moderation.staleGuardNote}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3 text-xs text-[var(--status-info-text)]">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>{dict.admin.moderation.rejectedPreserveNote}</span>
          </div>

          {service.moderationNote?.[locale] ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-xs">
              <p className="font-semibold text-[var(--text-primary)]">
                {dict.admin.applications.previousFeedbackLabel}
              </p>
              <p className="mt-1 text-[var(--text-secondary)]">
                {service.moderationNote[locale]}
              </p>
            </div>
          ) : null}

          {mutationError ? (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3.5 text-sm text-[var(--status-critical-text)] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>{mutationError}</span>
              </div>
              {isConflict ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void loadData()}
                >
                  <RefreshCw className="size-3.5" />
                  <span>{dict.common.retry}</span>
                </Button>
              ) : null}
            </div>
          ) : null}

          {!activeModeration && service.status === "draft" ? (
            <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 text-sm text-[var(--text-secondary)]">
              <FileWarning className="mt-0.5 size-4 shrink-0 text-[var(--text-muted)]" />
              <span>
                {locale === "ar"
                  ? "هذه الخدمة لا تزال مسودة خاصة لدى مقدم الخدمة ولم تُرسل للمراجعة بعد."
                  : "This service is currently a private Provider draft and has not been submitted for moderation yet."}
              </span>
            </div>
          ) : null}

          {canModerate &&
          (canApprove ||
            canRequestChanges ||
            canWithdrawPublished ||
            canSuspendService) ? (
            <>
              <FormField
                id="moderation-decision-note"
                label={dict.admin.moderation.decisionReasonLabel}
                error={noteError}
              >
                <Input
                  id="moderation-decision-note"
                  value={note}
                  disabled={submitting}
                  onChange={(e) => {
                    setNote(e.target.value);
                    if (noteError) setNoteError(undefined);
                    if (mutationError) setMutationError(null);
                  }}
                  placeholder={dict.admin.moderation.decisionReasonPlaceholder}
                  aria-invalid={Boolean(noteError)}
                  aria-describedby={
                    noteError ? "moderation-decision-note-error" : undefined
                  }
                />
              </FormField>

              <div className="flex flex-wrap items-center gap-2.5">
                {canApprove ? (
                  <Button
                    type="button"
                    variant="primary"
                    disabled={submitting}
                    onClick={() => void handleDecision("approved")}
                  >
                    <CheckCircle2 className="size-4" />
                    <span>{dict.admin.moderation.approvePublishBtn}</span>
                  </Button>
                ) : null}

                {canRequestChanges ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submitting}
                    onClick={() => void handleDecision("changes_requested")}
                  >
                    <MessageSquareWarning className="size-4" />
                    <span>{dict.admin.moderation.requestChangesBtn}</span>
                  </Button>
                ) : null}

                {canWithdrawPublished ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={submitting}
                    onClick={() => requestConfirmTakeDown("unpublished")}
                  >
                    <ShieldAlert className="size-4" />
                    <span>{dict.admin.moderation.withdrawBtn}</span>
                  </Button>
                ) : null}

                {canSuspendService ? (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={submitting}
                    onClick={() => requestConfirmTakeDown("suspended")}
                  >
                    <ShieldBan className="size-4" />
                    <span>{dict.admin.moderation.suspendServiceBtn}</span>
                  </Button>
                ) : null}
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      {/* Revision & Moderation History */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="size-4 text-[var(--brand-primary)]" />
            <CardTitle>{dict.admin.moderation.revisionHistoryTitle}</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {moderations.length > 0 ? (
            <div className="space-y-2.5">
              {moderations.map((mod) => (
                <div
                  key={mod.id}
                  className="flex flex-col gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusChip tone={toneForServiceStatus(mod.status)}>
                        {statusLabelForService(mod.status, dict)}
                      </StatusChip>
                      <span className="font-mono text-xs font-semibold">
                        {`v${mod.snapshotVersion}`}
                      </span>
                      <span className="font-mono text-xs text-[var(--text-muted)]">
                        {mod.id}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                      <CalendarClock className="size-3.5" />
                      {formatAdminTimestamp(mod.submittedAt, locale)}
                    </span>
                  </div>
                  {mod.reviewerNote ? (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {mod.reviewerNote[locale]}
                    </p>
                  ) : null}
                  {mod.reviewedAt ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      {`${dict.provider.reviewStatus.reviewedAtLabel}: ${formatAdminTimestamp(mod.reviewedAt, locale)}${
                        mod.reviewedByUserId ? ` · ${mod.reviewedByUserId}` : ""
                      }`}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--text-muted)]">
              {dict.provider.reviewStatus.emptyHistory}
            </p>
          )}

          {revisions.length > 0 ? (
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {dict.provider.servicesList.revisionLabel}
              </h3>
              <div className="space-y-2">
                {revisions.map((rev) => {
                  const isLive = approvedRevision?.id === rev.id;
                  const isCurrent = currentRevision?.id === rev.id;
                  return (
                    <div
                      key={rev.id}
                      className="flex flex-col gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[var(--text-primary)]">
                            {`v${rev.version}`}
                          </span>
                          <span className="font-medium text-[var(--text-primary)]">
                            {rev.titleSnapshot[locale]}
                          </span>
                          <span className="font-mono text-[var(--text-muted)]">
                            {`· ${rev.priceEgpSnapshot} ${dict.common.egpUnit}`}
                          </span>
                          {rev.moderationStatus ? (
                            <StatusChip
                              tone={toneForServiceStatus(rev.moderationStatus)}
                            >
                              {statusLabelForService(rev.moderationStatus, dict)}
                            </StatusChip>
                          ) : null}
                          {isLive ? (
                            <StatusChip tone="healthy">
                              {dict.provider.revisionClarity.liveRevisionLabel}
                            </StatusChip>
                          ) : null}
                          {isCurrent && !isLive ? (
                            <StatusChip tone="neutral" withDot={false}>
                              {dict.provider.revisionClarity.draftRevisionLabel}
                            </StatusChip>
                          ) : null}
                        </div>
                        <p className="text-[var(--text-muted)]">
                          {rev.changeNote[locale]}
                        </p>
                      </div>
                      <span className="shrink-0 text-[var(--text-muted)]">
                        {formatAdminTimestamp(rev.createdAt, locale)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <ProviderServicePreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        locale={locale}
        dict={dict}
        preview={proposedPreview}
        liveApprovedPreview={liveApprovedPreview}
      />

      <ConfirmDialog
        open={Boolean(confirmMode)}
        onOpenChange={(open) => {
          if (!open && !submitting) setConfirmMode(null);
        }}
        title={
          confirmMode === "suspended"
            ? locale === "ar"
              ? "إيقاف الخدمة؟"
              : "Suspend Service Listing?"
            : dict.admin.moderation.withdrawConfirmTitle
        }
        description={
          confirmMode === "suspended"
            ? `${
                locale === "ar"
                  ? "سيتم إيقاف هذه الخدمة ومنع ظهورها أو إعادة نشرها من مقدم الخدمة."
                  : "Suspending this service prevents public listing and blocks Provider self-republishing."
              } (${note.trim()})`
            : `${dict.admin.moderation.withdrawConfirmDesc} (${note.trim()})`
        }
        confirmLabel={
          confirmMode === "suspended"
            ? dict.admin.moderation.suspendServiceBtn
            : dict.admin.moderation.withdrawBtn
        }
        cancelLabel={dict.common.cancel}
        destructive={confirmMode === "suspended"}
        isPending={submitting}
        onConfirm={handleConfirmTakeDown}
      />
    </div>
  );
}
