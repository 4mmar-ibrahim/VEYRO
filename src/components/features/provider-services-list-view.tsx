"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  ClipboardCheck,
  Clock,
  Eye,
  EyeOff,
  FileEdit,
  Globe,
  Layers,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Undo2,
  Wrench,
  X,
} from "lucide-react";
import {
  ProviderServicePreviewModal,
  type ProviderServicePreviewData,
} from "@/components/features/provider-service-preview-modal";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useFeedback } from "@/components/shared/feedback-provider";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import { providerService, type ProviderWorkspaceData } from "@/lib/data/services";
import type {
  Locale,
  ProviderProfile,
  ProviderService,
  ServiceCategory,
  ServiceLifecycleStatus,
  ServiceModerationStatus,
  ServiceRevision,
  StatusTone,
} from "@/types/veyro";

interface ProviderServicesListViewProps {
  locale: Locale;
  dict: AppDictionary;
}

type FilterKey =
  | "all"
  | "published"
  | "pending_review"
  | "changes_requested"
  | "draft"
  | "suspended_or_unpublished";

type PendingConfirmAction =
  | { kind: "withdraw"; service: ProviderService }
  | { kind: "unpublish"; service: ProviderService }
  | { kind: "submit"; service: ProviderService; revision: ServiceRevision | null };

function toneForStatus(
  status: ServiceLifecycleStatus | ServiceModerationStatus,
): StatusTone {
  switch (status) {
    case "published":
    case "approved":
      return "healthy";
    case "pending_review":
      return "info";
    case "changes_requested":
      return "warning";
    case "suspended":
      return "critical";
    case "draft":
    case "unpublished":
    default:
      return "neutral";
  }
}

function buildPreviewData(
  service: ProviderService,
  revision: ServiceRevision | null,
  profile: ProviderProfile,
  categories: ServiceCategory[],
  statusOverride?: ServiceLifecycleStatus | ServiceModerationStatus,
): ProviderServicePreviewData {
  const categoryId = revision?.categoryIdSnapshot ?? service.categoryId;
  const category = categories.find((c) => c.id === categoryId) ?? null;

  return {
    title: revision?.titleSnapshot ?? service.title,
    description: revision?.descriptionSnapshot ?? service.description,
    categoryName: category?.name ?? null,
    priceEgp: revision?.priceEgpSnapshot ?? service.priceEgp,
    estimatedMinutes:
      revision?.estimatedMinutesSnapshot ?? service.estimatedMinutes,
    pricingNote: revision?.pricingNoteSnapshot ?? service.pricingNote,
    governorate:
      revision?.governorateSnapshot ?? service.governorate ?? profile.governorate,
    addressSummary:
      revision?.addressSnapshot ??
      service.addressSummary ??
      profile.addressSummary,
    contactPhone:
      revision?.contactPhoneSnapshot ??
      service.contactPhone ??
      profile.contactPhone,
    whatsappNumber:
      revision?.whatsappNumberSnapshot ??
      service.whatsappNumber ??
      profile.whatsappNumber,
    imageUrl: revision?.imageUrlSnapshot ?? service.imageUrl,
    workshopName: profile.workshopName,
    status: statusOverride ?? revision?.moderationStatus ?? service.status,
  };
}

function makeClientRequestId(serviceId: string): string {
  return `list_submit_${serviceId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function ProviderServicesListView({
  locale,
  dict,
}: ProviderServicesListViewProps) {
  const { notify } = useFeedback();
  const sl = dict.provider.servicesList;
  const rc = dict.provider.revisionClarity;
  const statusLabels = dict.provider.statusLabels;

  const [workspace, setWorkspace] = React.useState<ProviderWorkspaceData | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<FilterKey>("all");

  const [previewState, setPreviewState] = React.useState<{
    preview: ProviderServicePreviewData;
    liveApprovedPreview: ProviderServicePreviewData | null;
  } | null>(null);

  const [confirmAction, setConfirmAction] =
    React.useState<PendingConfirmAction | null>(null);
  const [actionPending, setActionPending] = React.useState(false);

  const loadWorkspace = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await providerService.getWorkspace();
      setWorkspace(data);
    } catch (err) {
      setLoadError(
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc,
      );
    } finally {
      setLoading(false);
    }
  }, [dict.states.errorDesc, locale]);

  React.useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleConfirmAction = async () => {
    if (!confirmAction || !workspace) return;
    setActionPending(true);
    try {
      if (confirmAction.kind === "withdraw") {
        await providerService.withdrawServiceSubmission(confirmAction.service.id);
        notify({ tone: "success", title: sl.toastWithdrawn });
      } else if (confirmAction.kind === "unpublish") {
        await providerService.unpublishService(confirmAction.service.id);
        notify({ tone: "success", title: sl.toastUnpublished });
      } else {
        const svc = confirmAction.service;
        const rev = confirmAction.revision;
        await providerService.submitServiceForReview({
          serviceId: svc.id,
          categoryId: rev?.categoryIdSnapshot ?? svc.categoryId,
          titleEn: rev?.titleSnapshot.en ?? svc.title.en,
          titleAr: rev?.titleSnapshot.ar ?? svc.title.ar,
          descriptionEn: rev?.descriptionSnapshot?.en ?? svc.description.en,
          descriptionAr: rev?.descriptionSnapshot?.ar ?? svc.description.ar,
          priceEgp: rev?.priceEgpSnapshot ?? svc.priceEgp,
          estimatedMinutes:
            rev?.estimatedMinutesSnapshot ?? svc.estimatedMinutes,
          governorateEn:
            rev?.governorateSnapshot?.en ??
            svc.governorate?.en ??
            workspace.profile.governorate.en,
          governorateAr:
            rev?.governorateSnapshot?.ar ??
            svc.governorate?.ar ??
            workspace.profile.governorate.ar,
          addressSummaryEn:
            rev?.addressSnapshot?.en ??
            svc.addressSummary?.en ??
            workspace.profile.addressSummary.en,
          addressSummaryAr:
            rev?.addressSnapshot?.ar ??
            svc.addressSummary?.ar ??
            workspace.profile.addressSummary.ar,
          contactPhone:
            rev?.contactPhoneSnapshot ??
            svc.contactPhone ??
            workspace.profile.contactPhone,
          whatsappNumber:
            rev?.whatsappNumberSnapshot ??
            svc.whatsappNumber ??
            workspace.profile.whatsappNumber,
          imageUrl: rev?.imageUrlSnapshot ?? svc.imageUrl,
          pricingNoteEn: rev?.pricingNoteSnapshot?.en ?? svc.pricingNote?.en,
          pricingNoteAr: rev?.pricingNoteSnapshot?.ar ?? svc.pricingNote?.ar,
          clientRequestId: makeClientRequestId(svc.id),
        });
        notify({ tone: "success", title: sl.toastSubmitted });
      }
      setConfirmAction(null);
      await loadWorkspace();
    } catch (err) {
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description:
          err instanceof DataLayerError
            ? err.localizedMessage[locale]
            : dict.states.errorDesc,
      });
    } finally {
      setActionPending(false);
    }
  };

  if (loading) {
    return <LoadingState rows={5} />;
  }

  if (loadError || !workspace) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadWorkspace()}
      />
    );
  }

  const { profile, categories, services, revisions, serviceModerations, summaryCounts } =
    workspace;
  const isWorkshopApproved = profile.onboardingStatus === "approved";

  const filterPills: Array<{
    key: FilterKey;
    label: string;
    count: number;
  }> = [
    { key: "all", label: sl.filterAll, count: summaryCounts.total },
    { key: "published", label: sl.filterPublished, count: summaryCounts.published },
    {
      key: "pending_review",
      label: sl.filterPending,
      count: summaryCounts.pendingReview,
    },
    {
      key: "changes_requested",
      label: sl.filterChangesRequested,
      count: summaryCounts.changesRequested,
    },
    { key: "draft", label: sl.filterDraft, count: summaryCounts.draft },
    {
      key: "suspended_or_unpublished",
      label: sl.filterUnpublishedOrSuspended,
      count: summaryCounts.suspendedOrUnpublished,
    },
  ];

  const normalizedQuery = query.trim().toLowerCase();

  const filteredServices = services.filter((svc) => {
    const matchesStatus =
      statusFilter === "all"
        ? true
        : statusFilter === "suspended_or_unpublished"
          ? svc.status === "suspended" || svc.status === "unpublished"
          : svc.status === statusFilter;

    if (!matchesStatus) return false;
    if (!normalizedQuery) return true;

    const currentRev =
      revisions.find((r) => r.id === svc.currentRevisionId) ?? null;
    const category = categories.find(
      (c) => c.id === (currentRev?.categoryIdSnapshot ?? svc.categoryId),
    );
    const gov =
      currentRev?.governorateSnapshot ?? svc.governorate ?? profile.governorate;

    const haystack = [
      svc.title.en,
      svc.title.ar,
      svc.description.en,
      svc.description.ar,
      currentRev?.titleSnapshot.en ?? "",
      currentRev?.titleSnapshot.ar ?? "",
      currentRev?.descriptionSnapshot?.en ?? "",
      currentRev?.descriptionSnapshot?.ar ?? "",
      category?.name.en ?? "",
      category?.name.ar ?? "",
      gov.en,
      gov.ar,
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });

  const dateFormatter = new Intl.DateTimeFormat(
    locale === "ar" ? "ar-EG" : "en-US",
    { dateStyle: "medium" },
  );

  const confirmDialogConfig = confirmAction
    ? confirmAction.kind === "withdraw"
      ? {
          title: sl.confirmWithdrawTitle,
          description: sl.confirmWithdrawDesc,
          confirmLabel: sl.confirmWithdrawAction,
          destructive: false,
        }
      : confirmAction.kind === "unpublish"
        ? {
            title: sl.confirmUnpublishTitle,
            description: sl.confirmUnpublishDesc,
            confirmLabel: sl.confirmUnpublishAction,
            destructive: true,
          }
        : {
            title: sl.confirmSubmitTitle,
            description: sl.confirmSubmitDesc,
            confirmLabel: sl.confirmSubmitAction,
            destructive: false,
          }
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {sl.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{sl.subtitle}</p>
        </div>

        <Button asChild size="sm">
          <Link href={`/${locale}/provider/services/new`}>
            <Plus className="size-4" />
            <span>{sl.createService}</span>
          </Link>
        </Button>
      </div>

      {/* Workshop Suspension Banner */}
      {workspace.profile.suspended ? (
        <Card className="border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]">
          <CardContent className="flex items-start gap-2.5 p-4">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-[var(--status-critical-text)]" />
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[var(--status-critical-text)]">
                {dict.provider.revisionClarity.workshopSuspendedTitle}
              </p>
              <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                {dict.provider.revisionClarity.workshopSuspendedDesc}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Onboarding Gate Notice if Workshop Not Approved */}
      {!isWorkshopApproved ? (
        <Card className="border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-[var(--status-warning-text)]" />
              <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                {rc.approvalRequiredBeforeSubmit}
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link href={`/${locale}/provider/onboarding`}>
                <Building2 className="size-4" />
                <span>{dict.provider.nav.onboarding}</span>
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* Search & Status Filter Pills */}
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              aria-label={sl.searchLabel}
              placeholder={sl.searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="ps-9 pe-9"
            />
            {query ? (
              <button
                type="button"
                aria-label={sl.clearFilters}
                onClick={() => setQuery("")}
                className="absolute top-1/2 end-2.5 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>

          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label={dict.provider.filterLabel}
          >
            {filterPills.map((pill) => {
              const active = statusFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setStatusFilter(pill.key)}
                  aria-pressed={active}
                  className={
                    active
                      ? "inline-flex items-center gap-1.5 rounded-full border border-[var(--brand-primary)] bg-[var(--brand-primary)] px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
                      : "inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
                  }
                >
                  <span>{pill.label}</span>
                  <span
                    className={
                      active
                        ? "rounded-full bg-white/20 px-1.5 py-0.5 font-mono text-[11px] tabular-nums"
                        : "rounded-full bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]"
                    }
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Empty States or Service Cards */}
      {services.length === 0 ? (
        <Card>
          <CardContent className="p-8">
            <EmptyState
              title={sl.emptyTitle}
              description={sl.emptyDesc}
              action={
                <Button asChild size="sm">
                  <Link href={`/${locale}/provider/services/new`}>
                    <Plus className="size-4" />
                    <span>{sl.createService}</span>
                  </Link>
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : filteredServices.length === 0 ? (
        <Card>
          <CardContent className="p-8">
            <EmptyState
              title={sl.emptyFilteredTitle}
              description={sl.emptyFilteredDesc}
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setStatusFilter("all");
                  }}
                >
                  {sl.clearFilters}
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {filteredServices.map((svc) => {
            const svcRevisions = revisions
              .filter((r) => r.serviceId === svc.id)
              .sort(
                (a, b) =>
                  b.version - a.version ||
                  b.createdAt.localeCompare(a.createdAt),
              );
            const currentRev =
              svcRevisions.find((r) => r.id === svc.currentRevisionId) ??
              svcRevisions[0] ??
              null;
            const approvedRev = svc.approvedRevisionId
              ? (svcRevisions.find((r) => r.id === svc.approvedRevisionId) ??
                null)
              : null;
            const svcMods = serviceModerations.filter(
              (m) => m.serviceId === svc.id,
            );

            const hasDivergentRevision = Boolean(
              svc.approvedRevisionId &&
                svc.currentRevisionId !== svc.approvedRevisionId,
            );

            const currentCategory = categories.find(
              (c) => c.id === (currentRev?.categoryIdSnapshot ?? svc.categoryId),
            );
            const displayTitle = currentRev?.titleSnapshot ?? svc.title;
            const displayDescription =
              currentRev?.descriptionSnapshot ?? svc.description;
            const displayPrice = currentRev?.priceEgpSnapshot ?? svc.priceEgp;
            const displayMinutes =
              currentRev?.estimatedMinutesSnapshot ?? svc.estimatedMinutes;
            const displayGov =
              currentRev?.governorateSnapshot ??
              svc.governorate ??
              profile.governorate;
            const displayImage = currentRev?.imageUrlSnapshot ?? svc.imageUrl;

            const lifecycleLabel =
              statusLabels[svc.status as keyof typeof statusLabels] ?? svc.status;

            const revModStatus = currentRev?.moderationStatus;
            const revModLabel =
              revModStatus === "changes_requested"
                ? sl.returnedRevisionBadge
                : revModStatus === "pending_review"
                  ? sl.pendingDraftRevisionBadge
                  : revModStatus
                    ? (statusLabels[revModStatus as keyof typeof statusLabels] ??
                      revModStatus)
                    : null;

            const isPendingReview =
              svc.status === "pending_review" ||
              currentRev?.moderationStatus === "pending_review";
            const isPublished = svc.status === "published";
            const canShowReviewLink =
              svc.status !== "draft" ||
              svcMods.length > 0 ||
              svcRevisions.length > 1 ||
              Boolean(svc.approvedRevisionId);
            const canSubmitFromList =
              isWorkshopApproved &&
              (svc.status === "draft" || svc.status === "unpublished") &&
              !isPendingReview;

            const reviewerNoteText =
              currentRev?.reviewerNote?.[locale] ??
              svc.moderationNote?.[locale] ??
              null;

            return (
              <Card key={svc.id} className="overflow-hidden">
                <div className="flex flex-col sm:flex-row">
                  {/* Thumbnail */}
                  <div className="relative h-40 w-full shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] sm:h-auto sm:w-48 sm:border-e sm:border-b-0">
                    {displayImage ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={displayImage}
                        alt={displayTitle[locale]}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full min-h-36 w-full flex-col items-center justify-center gap-1.5 text-[var(--text-muted)]">
                        <Wrench className="size-7 text-[var(--brand-primary)]" />
                      </div>
                    )}
                  </div>

                  {/* Content */}
                  <div className="flex flex-1 flex-col justify-between">
                    <CardHeader className="space-y-2 pb-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusChip tone={toneForStatus(svc.status)}>
                            {isPublished ? (
                              <Globe className="size-3" />
                            ) : null}
                            <span>
                              {isPublished
                                ? `${lifecycleLabel} · ${rc.publicDirectoryLive}`
                                : lifecycleLabel}
                            </span>
                          </StatusChip>

                          {hasDivergentRevision && revModStatus && revModLabel ? (
                            <StatusChip tone={toneForStatus(revModStatus)}>
                              {revModLabel}
                            </StatusChip>
                          ) : null}

                          {currentCategory ? (
                            <StatusChip tone="info" withDot={false}>
                              {currentCategory.name[locale]}
                            </StatusChip>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Layers className="size-3.5" />
                            {`${sl.revisionLabel}: v${currentRev?.version ?? 1}`}
                          </span>
                          {approvedRev ? (
                            <span className="inline-flex items-center gap-1 font-mono text-[var(--status-healthy-text)]">
                              {`${sl.approvedRevisionLabel}: v${approvedRev.version}`}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div>
                        <CardTitle className="text-lg">
                          {displayTitle[locale]}
                        </CardTitle>
                        <CardDescription className="mt-1 line-clamp-2">
                          {displayDescription[locale]}
                        </CardDescription>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-3 pt-0">
                      {/* Key Meta Row */}
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--text-secondary)]">
                        <span className="font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                          {`${displayPrice} ${dict.common.egpUnit}`}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="size-3.5 text-[var(--brand-primary)]" />
                          {`${displayMinutes} ${dict.common.minutesUnit}`}
                        </span>
                        <span>{displayGov[locale]}</span>
                        <span className="text-[var(--text-muted)] tabular-nums">
                          {`${sl.updatedAtLabel}: ${dateFormatter.format(new Date(svc.updatedAt))}`}
                        </span>
                      </div>

                      {/* Suspended / Reviewer / Live-Preserved Hints */}
                      {svc.status === "suspended" ? (
                        <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3 py-2 text-xs text-[var(--status-critical-text)]">
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                          <span>{sl.suspendedHint}</span>
                        </div>
                      ) : null}

                      {hasDivergentRevision && approvedRev ? (
                        <div className="rounded-[var(--radius-md)] border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] px-3 py-2 text-xs text-[var(--status-healthy-text)]">
                          <span className="font-semibold">
                            {`${rc.liveVersionPreserved} (v${approvedRev.version} · ${approvedRev.priceEgpSnapshot} ${dict.common.egpUnit}): `}
                          </span>
                          <span>{rc.liveVersionPreservedDesc}</span>
                        </div>
                      ) : null}

                      {reviewerNoteText ? (
                        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {`${dict.provider.reviewStatus.reviewerFeedbackTitle}: `}
                          </span>
                          <span>{reviewerNoteText}</span>
                        </div>
                      ) : null}

                      {/* Actions Row */}
                      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                        <Button asChild variant="outline" size="sm">
                          <Link
                            href={`/${locale}/provider/services/${svc.id}/edit`}
                          >
                            <FileEdit className="size-3.5" />
                            <span>{sl.edit}</span>
                          </Link>
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const draftPreview = buildPreviewData(
                              svc,
                              currentRev,
                              profile,
                              categories,
                              currentRev?.moderationStatus ?? svc.status,
                            );
                            const livePreview =
                              hasDivergentRevision && approvedRev
                                ? buildPreviewData(
                                    svc,
                                    approvedRev,
                                    profile,
                                    categories,
                                    "published",
                                  )
                                : null;
                            setPreviewState({
                              preview: draftPreview,
                              liveApprovedPreview: livePreview,
                            });
                          }}
                        >
                          <Eye className="size-3.5" />
                          <span>{sl.preview}</span>
                        </Button>

                        {canShowReviewLink ? (
                          <Button asChild variant="outline" size="sm">
                            <Link
                              href={`/${locale}/provider/services/${svc.id}/review`}
                            >
                              <ClipboardCheck className="size-3.5" />
                              <span>{sl.reviewStatus}</span>
                            </Link>
                          </Button>
                        ) : null}

                        {canSubmitFromList ? (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() =>
                              setConfirmAction({
                                kind: "submit",
                                service: svc,
                                revision: currentRev,
                              })
                            }
                          >
                            <Send className="size-3.5" />
                            <span>{sl.submitForReview}</span>
                          </Button>
                        ) : null}

                        {isPendingReview ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setConfirmAction({
                                kind: "withdraw",
                                service: svc,
                              })
                            }
                          >
                            <Undo2 className="size-3.5" />
                            <span>{sl.withdrawSubmission}</span>
                          </Button>
                        ) : null}

                        {isPublished ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setConfirmAction({
                                kind: "unpublish",
                                service: svc,
                              })
                            }
                          >
                            <EyeOff className="size-3.5" />
                            <span>{sl.unpublish}</span>
                          </Button>
                        ) : null}
                      </div>
                    </CardContent>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      {previewState ? (
        <ProviderServicePreviewModal
          open={Boolean(previewState)}
          onClose={() => setPreviewState(null)}
          locale={locale}
          dict={dict}
          preview={previewState.preview}
          liveApprovedPreview={previewState.liveApprovedPreview}
        />
      ) : null}

      {/* Confirm Withdraw / Unpublish / Submit Dialog */}
      {confirmDialogConfig ? (
        <ConfirmDialog
          open={Boolean(confirmAction)}
          onOpenChange={(open) => {
            if (!open && !actionPending) setConfirmAction(null);
          }}
          title={confirmDialogConfig.title}
          description={confirmDialogConfig.description}
          confirmLabel={confirmDialogConfig.confirmLabel}
          cancelLabel={dict.common.cancel}
          destructive={confirmDialogConfig.destructive}
          isPending={actionPending}
          onConfirm={handleConfirmAction}
        />
      ) : null}
    </div>
  );
}
