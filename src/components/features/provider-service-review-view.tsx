"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  FileEdit,
  FileWarning,
  History,
  Info,
  Lock,
  MapPin,
  MessageSquareWarning,
  Phone,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { DEFAULT_SERVICE_IMAGE_URL } from "@/components/features/provider-service-media";
import {
  ProviderServicePreviewModal,
  type ProviderServicePreviewData,
} from "@/components/features/provider-service-preview-modal";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useFeedback } from "@/components/shared/feedback-provider";
import { ErrorState, LoadingState } from "@/components/shared/states";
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
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import {
  providerService,
  type ProviderServiceDetailData,
} from "@/lib/data/services";
import { type FieldErrors, validateIntegerRange, validateMinLength } from "@/lib/validation";
import type {
  Locale,
  ServiceLifecycleStatus,
  ServiceModerationStatus,
  StatusTone,
} from "@/types/veyro";

interface ProviderServiceReviewViewProps {
  locale: Locale;
  dict: AppDictionary;
  serviceId: string;
}

type ResubmitField =
  | "titleEn"
  | "titleAr"
  | "descriptionEn"
  | "descriptionAr"
  | "priceEgp"
  | "estimatedMinutes"
  | "contactPhone"
  | "whatsappNumber";

interface QuickResubmitForm {
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  priceEgp: string;
  estimatedMinutes: string;
  contactPhone: string;
  whatsappNumber: string;
  governorateEn: string;
  governorateAr: string;
  addressSummaryEn: string;
  addressSummaryAr: string;
  changeNoteEn: string;
  changeNoteAr: string;
}

function makeClientRequestId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `resub_${Date.now().toString(36)}_${rand}`;
}

function formatDateTime(iso: string | undefined, locale: Locale): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function statusTone(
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

function statusLabel(
  status: ServiceLifecycleStatus | ServiceModerationStatus,
  dict: AppDictionary,
): string {
  switch (status) {
    case "draft":
      return dict.provider.statusLabels.draft;
    case "pending_review":
      return dict.provider.statusLabels.pending_review;
    case "changes_requested":
      return dict.provider.statusLabels.changes_requested;
    case "published":
      return dict.provider.statusLabels.published;
    case "approved":
      return dict.provider.statusLabels.approved;
    case "suspended":
      return dict.provider.statusLabels.suspended;
    case "unpublished":
      return dict.provider.statusLabels.unpublished;
  }
}

function buildQuickForm(detail: ProviderServiceDetailData): QuickResubmitForm {
  const { profile, service, currentRevision } = detail;
  return {
    titleEn: currentRevision?.titleSnapshot.en ?? service.title.en,
    titleAr: currentRevision?.titleSnapshot.ar ?? service.title.ar,
    descriptionEn:
      currentRevision?.descriptionSnapshot?.en ?? service.description.en,
    descriptionAr:
      currentRevision?.descriptionSnapshot?.ar ?? service.description.ar,
    priceEgp: String(currentRevision?.priceEgpSnapshot ?? service.priceEgp),
    estimatedMinutes: String(
      currentRevision?.estimatedMinutesSnapshot ?? service.estimatedMinutes,
    ),
    contactPhone:
      currentRevision?.contactPhoneSnapshot ??
      service.contactPhone ??
      profile.contactPhone ??
      "",
    whatsappNumber:
      currentRevision?.whatsappNumberSnapshot ??
      service.whatsappNumber ??
      profile.whatsappNumber ??
      "",
    governorateEn:
      currentRevision?.governorateSnapshot?.en ??
      service.governorate?.en ??
      profile.governorate.en,
    governorateAr:
      currentRevision?.governorateSnapshot?.ar ??
      service.governorate?.ar ??
      profile.governorate.ar,
    addressSummaryEn:
      currentRevision?.addressSnapshot?.en ??
      service.addressSummary?.en ??
      profile.addressSummary.en,
    addressSummaryAr:
      currentRevision?.addressSnapshot?.ar ??
      service.addressSummary?.ar ??
      profile.addressSummary.ar,
    changeNoteEn: currentRevision?.changeNote.en ?? "",
    changeNoteAr: currentRevision?.changeNote.ar ?? "",
  };
}

function validateOptionalPhone(
  value: string,
  locale: Locale,
  dict: AppDictionary,
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!/^[+\d][\d\s-]{6,18}$/.test(trimmed)) {
    return dict.provider.serviceEditor.validation.phoneInvalid;
  }
  const digitCount = trimmed.replace(/\D/g, "").length;
  if (digitCount < 7 || digitCount > 15) {
    return locale === "ar"
      ? "يجب أن يحتوي الرقم على 7 إلى 15 رقماً."
      : "Phone number must contain between 7 and 15 digits.";
  }
  return undefined;
}

export function ProviderServiceReviewView({
  locale,
  dict,
  serviceId,
}: ProviderServiceReviewViewProps) {
  const { notify } = useFeedback();
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;

  const [loading, setLoading] = React.useState(true);
  const [accessError, setAccessError] = React.useState<{
    kind: "FORBIDDEN" | "NOT_FOUND" | "ERROR";
    message: string;
  } | null>(null);
  const [detail, setDetail] = React.useState<ProviderServiceDetailData | null>(
    null,
  );

  const [quickForm, setQuickForm] = React.useState<QuickResubmitForm>({
    titleEn: "",
    titleAr: "",
    descriptionEn: "",
    descriptionAr: "",
    priceEgp: "350",
    estimatedMinutes: "45",
    contactPhone: "",
    whatsappNumber: "",
    governorateEn: "",
    governorateAr: "",
    addressSummaryEn: "",
    addressSummaryAr: "",
    changeNoteEn: "",
    changeNoteAr: "",
  });
  const [errors, setErrors] = React.useState<FieldErrors<ResubmitField>>({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [resubmitting, setResubmitting] = React.useState(false);
  const [withdrawing, setWithdrawing] = React.useState(false);
  const [withdrawConfirmOpen, setWithdrawConfirmOpen] = React.useState(false);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [clientRequestId, setClientRequestId] = React.useState<string>(() =>
    makeClientRequestId(),
  );

  const loadDetail = React.useCallback(async () => {
    setLoading(true);
    setAccessError(null);
    try {
      const data = await providerService.getServiceDetailForOwner(serviceId);
      setDetail(data);
      setQuickForm(buildQuickForm(data));
      setClientRequestId(makeClientRequestId());
    } catch (err) {
      if (err instanceof DataLayerError) {
        if (err.code === "FORBIDDEN") {
          setAccessError({
            kind: "FORBIDDEN",
            message: err.localizedMessage[locale],
          });
        } else if (err.code === "NOT_FOUND") {
          setAccessError({
            kind: "NOT_FOUND",
            message: err.localizedMessage[locale],
          });
        } else {
          setAccessError({
            kind: "ERROR",
            message: err.localizedMessage[locale],
          });
        }
      } else {
        setAccessError({
          kind: "ERROR",
          message: dict.states.errorDesc,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [dict.states.errorDesc, locale, serviceId]);

  React.useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const updateQuickField = <K extends keyof QuickResubmitForm>(
    key: K,
    value: QuickResubmitForm[K],
  ) => {
    setQuickForm((prev) => ({ ...prev, [key]: value }));
    setClientRequestId(makeClientRequestId());
    setSubmitError(null);
    if (key in errors) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key as ResubmitField];
        return next;
      });
    }
  };

  const validateQuickForm = (): boolean => {
    const nextErrors: FieldErrors<ResubmitField> = {};

    if (
      validateMinLength(
        quickForm.titleEn,
        3,
        locale,
        dict.provider.serviceEditor.fields.titleEn,
      )
    ) {
      nextErrors.titleEn = dict.provider.serviceEditor.validation.titleEnRequired;
    }

    if (
      validateMinLength(
        quickForm.titleAr,
        3,
        locale,
        dict.provider.serviceEditor.fields.titleAr,
      )
    ) {
      nextErrors.titleAr = dict.provider.serviceEditor.validation.titleArRequired;
    }

    if (quickForm.descriptionEn.trim().length < 10) {
      nextErrors.descriptionEn =
        dict.provider.serviceEditor.validation.descriptionRequired;
    }

    if (quickForm.descriptionAr.trim().length < 10) {
      nextErrors.descriptionAr =
        dict.provider.serviceEditor.validation.descriptionRequired;
    }

    const parsedPrice = Number(quickForm.priceEgp);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 50 || parsedPrice > 100000) {
      nextErrors.priceEgp = dict.provider.serviceEditor.validation.priceInvalid;
    }

    const parsedMinutes = Number(quickForm.estimatedMinutes);
    if (
      validateIntegerRange(
        parsedMinutes,
        10,
        720,
        locale,
        dict.provider.serviceEditor.fields.estimatedMinutes,
      )
    ) {
      nextErrors.estimatedMinutes =
        dict.provider.serviceEditor.validation.minutesInvalid;
    }

    const phoneErr = validateOptionalPhone(quickForm.contactPhone, locale, dict);
    if (phoneErr) {
      nextErrors.contactPhone = phoneErr;
    }

    const whatsappErr = validateOptionalPhone(
      quickForm.whatsappNumber,
      locale,
      dict,
    );
    if (whatsappErr) {
      nextErrors.whatsappNumber = whatsappErr;
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleResubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (resubmitting || !detail) return;
    setSubmitError(null);
    if (!validateQuickForm()) return;

    setResubmitting(true);
    try {
      await providerService.resubmitServiceRevision(detail.service.id, {
        titleEn: quickForm.titleEn.trim(),
        titleAr: quickForm.titleAr.trim(),
        descriptionEn: quickForm.descriptionEn.trim(),
        descriptionAr: quickForm.descriptionAr.trim(),
        priceEgp: Number(quickForm.priceEgp),
        estimatedMinutes: Number(quickForm.estimatedMinutes),
        contactPhone: quickForm.contactPhone.trim() || undefined,
        whatsappNumber: quickForm.whatsappNumber.trim() || undefined,
        governorateEn: quickForm.governorateEn.trim() || undefined,
        governorateAr: quickForm.governorateAr.trim() || undefined,
        addressSummaryEn: quickForm.addressSummaryEn.trim() || undefined,
        addressSummaryAr: quickForm.addressSummaryAr.trim() || undefined,
        changeNoteEn: quickForm.changeNoteEn.trim() || undefined,
        changeNoteAr: quickForm.changeNoteAr.trim() || undefined,
        clientRequestId,
      });

      setClientRequestId(makeClientRequestId());
      notify({
        tone: "success",
        title: dict.provider.reviewStatus.toastResubmitted,
      });
      await loadDetail();
    } catch (err) {
      const message =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setSubmitError(message);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: message,
      });
    } finally {
      setResubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!detail || withdrawing) return;
    setWithdrawing(true);
    try {
      await providerService.withdrawServiceSubmission(detail.service.id);
      setWithdrawConfirmOpen(false);
      notify({
        tone: "success",
        title: dict.provider.servicesList.toastWithdrawn,
      });
      await loadDetail();
    } catch (err) {
      const message =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: message,
      });
    } finally {
      setWithdrawing(false);
    }
  };

  if (loading) {
    return <LoadingState rows={6} />;
  }

  if (accessError?.kind === "FORBIDDEN") {
    return (
      <Card className="border-[var(--status-critical-border)]">
        <CardContent className="flex flex-col items-center gap-4 px-6 py-12 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-[var(--status-critical-bg)] text-[var(--status-critical-text)]">
            <ShieldAlert className="size-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              {dict.provider.serviceEditor.errors.forbiddenTitle}
            </h1>
            <p className="max-w-md text-sm text-[var(--text-muted)]">
              {dict.provider.serviceEditor.errors.forbiddenDesc}
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href={`/${locale}/provider/services`}>
              <BackIcon className="size-4" />
              <span>{dict.provider.reviewStatus.backToServices}</span>
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (accessError?.kind === "NOT_FOUND") {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 px-6 py-12 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-muted)]">
            <FileWarning className="size-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              {dict.provider.serviceEditor.errors.notFoundTitle}
            </h1>
            <p className="max-w-md text-sm text-[var(--text-muted)]">
              {dict.provider.serviceEditor.errors.notFoundDesc}
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href={`/${locale}/provider/services`}>
              <BackIcon className="size-4" />
              <span>{dict.provider.reviewStatus.backToServices}</span>
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (accessError || !detail) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={accessError?.message ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadDetail()}
      />
    );
  }

  const {
    profile,
    categories,
    service,
    revisions,
    currentRevision,
    approvedRevision,
    moderations,
  } = detail;

  const latestModeration =
    moderations.find((m) => m.revisionId === currentRevision?.id) ??
    moderations[0] ??
    null;

  const effectiveModerationStatus: ServiceModerationStatus | ServiceLifecycleStatus =
    currentRevision?.moderationStatus ?? latestModeration?.status ?? service.status;

  const isPendingReview =
    effectiveModerationStatus === "pending_review" ||
    service.status === "pending_review";
  const isSuspended =
    effectiveModerationStatus === "suspended" || service.status === "suspended";
  const isApprovedProvider = profile.onboardingStatus === "approved";

  const canResubmitInline =
    !isPendingReview &&
    !isSuspended &&
    (effectiveModerationStatus === "changes_requested" ||
      effectiveModerationStatus === "draft" ||
      effectiveModerationStatus === "unpublished" ||
      service.status === "changes_requested" ||
      service.status === "draft" ||
      service.status === "unpublished");

  const hasSeparateLiveApproved =
    Boolean(approvedRevision) &&
    Boolean(currentRevision) &&
    approvedRevision!.id !== currentRevision!.id;

  const snapshotCategory =
    categories.find(
      (c) =>
        c.id === (currentRevision?.categoryIdSnapshot ?? service.categoryId),
    ) ?? null;

  const snapshotTitle = currentRevision?.titleSnapshot ?? service.title;
  const snapshotDescription =
    currentRevision?.descriptionSnapshot ?? service.description;
  const snapshotPrice = currentRevision?.priceEgpSnapshot ?? service.priceEgp;
  const snapshotMinutes =
    currentRevision?.estimatedMinutesSnapshot ?? service.estimatedMinutes;
  const snapshotPricingNote =
    currentRevision?.pricingNoteSnapshot ?? service.pricingNote;
  const snapshotGovernorate =
    currentRevision?.governorateSnapshot ??
    service.governorate ??
    profile.governorate;
  const snapshotAddress =
    currentRevision?.addressSnapshot ??
    service.addressSummary ??
    profile.addressSummary;
  const snapshotPhone =
    currentRevision?.contactPhoneSnapshot ?? service.contactPhone;
  const snapshotWhatsapp =
    currentRevision?.whatsappNumberSnapshot ?? service.whatsappNumber;
  const snapshotImage =
    currentRevision?.imageUrlSnapshot ??
    service.imageUrl ??
    DEFAULT_SERVICE_IMAGE_URL;

  const reviewerNote =
    currentRevision?.reviewerNote ??
    latestModeration?.reviewerNote ??
    service.moderationNote;
  const reviewedAt =
    currentRevision?.reviewedAt ??
    latestModeration?.reviewedAt ??
    service.lastReviewedAt;
  const reviewedByUserId =
    currentRevision?.reviewedByUserId ?? latestModeration?.reviewedByUserId;
  const submittedAt =
    currentRevision?.submittedAt ??
    latestModeration?.submittedAt ??
    service.lastSubmittedAt;

  const currentPreviewData: ProviderServicePreviewData = {
    title: snapshotTitle,
    description: snapshotDescription,
    categoryName: snapshotCategory ? snapshotCategory.name : null,
    priceEgp: snapshotPrice,
    estimatedMinutes: snapshotMinutes,
    pricingNote: snapshotPricingNote,
    governorate: snapshotGovernorate,
    addressSummary: snapshotAddress,
    contactPhone: snapshotPhone,
    whatsappNumber: snapshotWhatsapp,
    imageUrl: snapshotImage,
    workshopName: profile.workshopName,
    status: effectiveModerationStatus,
  };

  const liveApprovedPreview: ProviderServicePreviewData | null =
    hasSeparateLiveApproved && approvedRevision
      ? {
          title: approvedRevision.titleSnapshot,
          description:
            approvedRevision.descriptionSnapshot ?? service.description,
          categoryName:
            categories.find(
              (c) =>
                c.id ===
                (approvedRevision.categoryIdSnapshot ?? service.categoryId),
            )?.name ?? null,
          priceEgp: approvedRevision.priceEgpSnapshot,
          estimatedMinutes:
            approvedRevision.estimatedMinutesSnapshot ??
            service.estimatedMinutes,
          pricingNote:
            approvedRevision.pricingNoteSnapshot ?? service.pricingNote,
          governorate:
            approvedRevision.governorateSnapshot ??
            service.governorate ??
            profile.governorate,
          addressSummary:
            approvedRevision.addressSnapshot ??
            service.addressSummary ??
            profile.addressSummary,
          contactPhone:
            approvedRevision.contactPhoneSnapshot ?? service.contactPhone,
          whatsappNumber:
            approvedRevision.whatsappNumberSnapshot ?? service.whatsappNumber,
          imageUrl:
            approvedRevision.imageUrlSnapshot ??
            service.imageUrl ??
            DEFAULT_SERVICE_IMAGE_URL,
          workshopName: profile.workshopName,
          status: "approved",
        }
      : null;

  const errorEntries = Object.entries(errors).filter(([, v]) => Boolean(v));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="-ms-2">
              <Link href={`/${locale}/provider/services`}>
                <BackIcon className="size-4" />
                <span>{dict.provider.reviewStatus.backToServices}</span>
              </Link>
            </Button>
            <StatusChip tone={statusTone(effectiveModerationStatus)}>
              {statusLabel(effectiveModerationStatus, dict)}
            </StatusChip>
            {currentRevision ? (
              <StatusChip tone="neutral" withDot={false}>
                {`${dict.provider.revisionClarity.revisionBadge} v${currentRevision.version}`}
              </StatusChip>
            ) : null}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {dict.provider.reviewStatus.title}
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-muted)]">
            {dict.provider.reviewStatus.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPreviewOpen(true)}
          >
            <Eye className="size-4" />
            <span>{dict.provider.servicesList.preview}</span>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/provider/services/${service.id}/edit`}>
              <FileEdit className="size-4" />
              <span>{dict.provider.reviewStatus.openEditor}</span>
            </Link>
          </Button>
          {isPendingReview ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={withdrawing}
              onClick={() => setWithdrawConfirmOpen(true)}
            >
              <RotateCcw className="size-4" />
              <span>{dict.provider.servicesList.withdrawSubmission}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Explicit non-self-approval rule notice */}
      <Card className="border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
        <CardContent className="flex items-start gap-2.5 p-3.5 text-xs text-[var(--text-secondary)]">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" />
          <span>{dict.provider.revisionClarity.providerCannotSelfApprove}</span>
        </CardContent>
      </Card>

      {/* Live approved version intact banner */}
      {hasSeparateLiveApproved && approvedRevision ? (
        <Card className="border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)]">
          <CardContent className="flex flex-col gap-2 p-4 text-sm text-[var(--status-healthy-text)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {`${dict.provider.revisionClarity.liveVersionPreserved} (v${approvedRevision.version} · ${approvedRevision.priceEgpSnapshot} ${dict.common.egpUnit})`}
                </p>
                <p className="text-xs opacity-90">
                  {dict.provider.reviewStatus.livePreservedNotice}
                </p>
              </div>
            </div>
            <StatusChip tone="healthy">
              {dict.provider.revisionClarity.publicDirectoryLive}
            </StatusChip>
          </CardContent>
        </Card>
      ) : null}

      {/* Reviewer Feedback & Moderation Outcome */}
      <Card
        className={
          effectiveModerationStatus === "changes_requested"
            ? "border-[var(--status-warning-border)]"
            : effectiveModerationStatus === "suspended"
              ? "border-[var(--status-critical-border)]"
              : undefined
        }
      >
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquareWarning className="size-4 text-[var(--brand-primary)]" />
              <CardTitle>
                {dict.provider.reviewStatus.reviewerFeedbackTitle}
              </CardTitle>
            </div>
            <StatusChip tone={statusTone(effectiveModerationStatus)}>
              {statusLabel(effectiveModerationStatus, dict)}
            </StatusChip>
          </div>
          <CardDescription>
            {reviewedAt
              ? `${dict.provider.reviewStatus.reviewedAtLabel}: ${formatDateTime(reviewedAt, locale)}${
                  reviewedByUserId ? ` · ${reviewedByUserId}` : ""
                }`
              : dict.provider.reviewStatus.notReviewedYet}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {reviewerNote ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 text-sm leading-relaxed text-[var(--text-primary)]">
              {reviewerNote[locale]}
            </div>
          ) : (
            <p className="text-sm text-[var(--text-muted)]">
              {dict.provider.reviewStatus.noReviewerFeedback}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Submitted / Latest Revision Snapshot */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>
                {dict.provider.reviewStatus.snapshotCardTitle}
              </CardTitle>
              <CardDescription>
                {`${dict.provider.reviewStatus.versionNumberLabel}: v${currentRevision?.version ?? 1} · ${dict.provider.reviewStatus.submittedAtLabel}: ${formatDateTime(submittedAt, locale)}`}
              </CardDescription>
            </div>
            {snapshotCategory ? (
              <StatusChip tone="info" withDot={false}>
                {snapshotCategory.name[locale]}
              </StatusChip>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-[240px_1fr]">
          <div className="space-y-3">
            <div className="aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={snapshotImage}
                alt={snapshotTitle[locale]}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-muted)]">
                  {dict.provider.servicesList.priceLabel}
                </span>
                <span className="font-bold text-[var(--text-primary)]">
                  {`${snapshotPrice} ${dict.common.egpUnit}`}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between">
                <span className="text-xs text-[var(--text-muted)]">
                  {dict.provider.servicesList.durationLabel}
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)]">
                  <Clock className="size-3.5 text-[var(--text-muted)]" />
                  {`${snapshotMinutes} ${dict.common.minutesUnit}`}
                </span>
              </div>
              {snapshotPricingNote ? (
                <p className="mt-2 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--text-muted)]">
                  {snapshotPricingNote[locale]}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                {snapshotTitle[locale]}
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {locale === "ar" ? snapshotTitle.en : snapshotTitle.ar}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                {snapshotDescription[locale]}
              </p>
            </div>

            <div className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 sm:grid-cols-2">
              <div className="flex items-start gap-2 text-xs">
                <MapPin className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" />
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">
                    {snapshotGovernorate[locale]}
                  </p>
                  <p className="text-[var(--text-muted)]">
                    {snapshotAddress[locale]}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2 text-xs">
                <Phone className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[var(--text-primary)]" dir="ltr">
                    {snapshotPhone || "—"}
                  </p>
                  <p className="text-[var(--text-muted)]" dir="ltr">
                    {snapshotWhatsapp ? `WhatsApp: ${snapshotWhatsapp}` : "—"}
                  </p>
                </div>
              </div>
            </div>

            {currentRevision?.changeNote ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  {dict.provider.serviceEditor.sections.revisionNotes}:{" "}
                </span>
                <span className="text-[var(--text-secondary)]">
                  {currentRevision.changeNote[locale]}
                </span>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Workshop Suspension Banner */}
      {profile.suspended ? (
        <Card className="border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]">
          <CardContent className="flex items-start gap-3 p-4 text-sm text-[var(--status-critical-text)]">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                {dict.provider.revisionClarity.workshopSuspendedTitle}
              </p>
              <p className="text-xs text-[var(--text-primary)]">
                {dict.provider.revisionClarity.workshopSuspendedDesc}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Status-specific action block: Pending, Suspended, Unapproved, or Quick Resubmit */}
      {isSuspended ? (
        <Card className="border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]">
          <CardContent className="flex items-start gap-3 p-4 text-sm text-[var(--status-critical-text)]">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{dict.provider.reviewStatus.cannotResubmitSuspended}</span>
          </CardContent>
        </Card>
      ) : isPendingReview ? (
        <Card className="border-[var(--status-info-border)] bg-[var(--status-info-bg)]">
          <CardContent className="flex flex-col gap-3 p-4 text-sm text-[var(--status-info-text)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>{dict.provider.reviewStatus.cannotResubmitPending}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={withdrawing}
              onClick={() => setWithdrawConfirmOpen(true)}
            >
              <RotateCcw className="size-3.5" />
              <span>{dict.provider.servicesList.withdrawSubmission}</span>
            </Button>
          </CardContent>
        </Card>
      ) : canResubmitInline ? (
        !isApprovedProvider ? (
          <Card className="border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]">
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3 text-sm text-[var(--status-warning-text)]">
                <Lock className="mt-0.5 size-4 shrink-0" />
                <span>
                  {dict.provider.revisionClarity.approvalRequiredBeforeSubmit}
                </span>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={`/${locale}/provider/onboarding`}>
                  {dict.provider.dashboard.actionViewOnboarding}
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>
                    {dict.provider.reviewStatus.resubmitSectionTitle}
                  </CardTitle>
                  <CardDescription>
                    {dict.provider.reviewStatus.resubmitSectionDesc}
                  </CardDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/${locale}/provider/services/${service.id}/edit`}>
                    <FileEdit className="size-3.5" />
                    <span>{dict.provider.reviewStatus.openEditor}</span>
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleResubmit(e)} className="space-y-4">
                {(errorEntries.length > 0 || submitError) && (
                  <div
                    role="alert"
                    className="rounded-[var(--radius-md)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-xs text-[var(--status-critical-text)]"
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      <AlertCircle className="size-4 shrink-0" />
                      <span>
                        {dict.provider.serviceEditor.validation.summaryTitle}
                      </span>
                    </div>
                    {submitError ? <p className="mt-1">{submitError}</p> : null}
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  <FormField
                    id="resubmit-title-en"
                    label={dict.provider.serviceEditor.fields.titleEn}
                    required
                    error={errors.titleEn}
                  >
                    <Input
                      id="resubmit-title-en"
                      dir="ltr"
                      value={quickForm.titleEn}
                      onChange={(e) =>
                        updateQuickField("titleEn", e.target.value)
                      }
                    />
                  </FormField>

                  <FormField
                    id="resubmit-title-ar"
                    label={dict.provider.serviceEditor.fields.titleAr}
                    required
                    error={errors.titleAr}
                  >
                    <Input
                      id="resubmit-title-ar"
                      dir="rtl"
                      value={quickForm.titleAr}
                      onChange={(e) =>
                        updateQuickField("titleAr", e.target.value)
                      }
                    />
                  </FormField>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <FormField
                    id="resubmit-desc-en"
                    label={dict.provider.serviceEditor.fields.descriptionEn}
                    required
                    error={errors.descriptionEn}
                  >
                    <textarea
                      id="resubmit-desc-en"
                      dir="ltr"
                      rows={3}
                      value={quickForm.descriptionEn}
                      onChange={(e) =>
                        updateQuickField("descriptionEn", e.target.value)
                      }
                      className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                    />
                  </FormField>

                  <FormField
                    id="resubmit-desc-ar"
                    label={dict.provider.serviceEditor.fields.descriptionAr}
                    required
                    error={errors.descriptionAr}
                  >
                    <textarea
                      id="resubmit-desc-ar"
                      dir="rtl"
                      rows={3}
                      value={quickForm.descriptionAr}
                      onChange={(e) =>
                        updateQuickField("descriptionAr", e.target.value)
                      }
                      className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                    />
                  </FormField>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <FormField
                    id="resubmit-price"
                    label={dict.provider.serviceEditor.fields.priceEgp}
                    required
                    error={errors.priceEgp}
                  >
                    <Input
                      id="resubmit-price"
                      type="number"
                      min={50}
                      max={100000}
                      value={quickForm.priceEgp}
                      onChange={(e) =>
                        updateQuickField("priceEgp", e.target.value)
                      }
                    />
                  </FormField>

                  <FormField
                    id="resubmit-minutes"
                    label={dict.provider.serviceEditor.fields.estimatedMinutes}
                    required
                    error={errors.estimatedMinutes}
                  >
                    <Input
                      id="resubmit-minutes"
                      type="number"
                      min={10}
                      max={720}
                      value={quickForm.estimatedMinutes}
                      onChange={(e) =>
                        updateQuickField("estimatedMinutes", e.target.value)
                      }
                    />
                  </FormField>

                  <FormField
                    id="resubmit-phone"
                    label={dict.provider.serviceEditor.fields.contactPhone}
                    error={errors.contactPhone}
                  >
                    <Input
                      id="resubmit-phone"
                      dir="ltr"
                      value={quickForm.contactPhone}
                      onChange={(e) =>
                        updateQuickField("contactPhone", e.target.value)
                      }
                    />
                  </FormField>

                  <FormField
                    id="resubmit-whatsapp"
                    label={dict.provider.serviceEditor.fields.whatsappNumber}
                    error={errors.whatsappNumber}
                  >
                    <Input
                      id="resubmit-whatsapp"
                      dir="ltr"
                      value={quickForm.whatsappNumber}
                      onChange={(e) =>
                        updateQuickField("whatsappNumber", e.target.value)
                      }
                    />
                  </FormField>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <FormField
                    id="resubmit-gov-en"
                    label={dict.provider.serviceEditor.fields.governorateEn}
                  >
                    <Input
                      id="resubmit-gov-en"
                      dir="ltr"
                      value={quickForm.governorateEn}
                      onChange={(e) =>
                        updateQuickField("governorateEn", e.target.value)
                      }
                    />
                  </FormField>

                  <FormField
                    id="resubmit-gov-ar"
                    label={dict.provider.serviceEditor.fields.governorateAr}
                  >
                    <Input
                      id="resubmit-gov-ar"
                      dir="rtl"
                      value={quickForm.governorateAr}
                      onChange={(e) =>
                        updateQuickField("governorateAr", e.target.value)
                      }
                    />
                  </FormField>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <FormField
                    id="resubmit-addr-en"
                    label={dict.provider.serviceEditor.fields.addressSummaryEn}
                  >
                    <Input
                      id="resubmit-addr-en"
                      dir="ltr"
                      value={quickForm.addressSummaryEn}
                      onChange={(e) =>
                        updateQuickField("addressSummaryEn", e.target.value)
                      }
                    />
                  </FormField>

                  <FormField
                    id="resubmit-addr-ar"
                    label={dict.provider.serviceEditor.fields.addressSummaryAr}
                  >
                    <Input
                      id="resubmit-addr-ar"
                      dir="rtl"
                      value={quickForm.addressSummaryAr}
                      onChange={(e) =>
                        updateQuickField("addressSummaryAr", e.target.value)
                      }
                    />
                  </FormField>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <FormField
                    id="resubmit-change-en"
                    label={`${dict.provider.serviceEditor.fields.changeNote} (EN)`}
                  >
                    <Input
                      id="resubmit-change-en"
                      dir="ltr"
                      value={quickForm.changeNoteEn}
                      onChange={(e) =>
                        updateQuickField("changeNoteEn", e.target.value)
                      }
                      placeholder={
                        dict.provider.serviceEditor.fields.changeNotePlaceholder
                      }
                    />
                  </FormField>

                  <FormField
                    id="resubmit-change-ar"
                    label={`${dict.provider.serviceEditor.fields.changeNote} (AR)`}
                  >
                    <Input
                      id="resubmit-change-ar"
                      dir="rtl"
                      value={quickForm.changeNoteAr}
                      onChange={(e) =>
                        updateQuickField("changeNoteAr", e.target.value)
                      }
                      placeholder={
                        dict.provider.serviceEditor.fields.changeNotePlaceholder
                      }
                    />
                  </FormField>
                </div>

                <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-[var(--text-muted)]">
                    {dict.provider.reviewStatus.duplicatePreventionNotice}
                  </p>
                  <Button type="submit" disabled={resubmitting}>
                    <Send className="size-4" />
                    <span>
                      {resubmitting
                        ? dict.provider.reviewStatus.resubmitting
                        : dict.provider.reviewStatus.resubmitCta}
                    </span>
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )
      ) : null}

      {/* Revision & Moderation History */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="size-4 text-[var(--brand-primary)]" />
            <CardTitle>{dict.provider.reviewStatus.historyTitle}</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {moderations.length === 0 && revisions.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">
              {dict.provider.reviewStatus.emptyHistory}
            </p>
          ) : (
            <>
              {moderations.length > 0 ? (
                <div className="space-y-3">
                  {moderations.map((mod) => (
                    <div
                      key={mod.id}
                      className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusChip tone={statusTone(mod.status)}>
                            {statusLabel(mod.status, dict)}
                          </StatusChip>
                          <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                            {`${dict.provider.revisionClarity.revisionBadge} v${mod.snapshotVersion}`}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                          <CalendarClock className="size-3.5" />
                          {formatDateTime(mod.submittedAt, locale)}
                        </span>
                      </div>
                      {mod.reviewerNote ? (
                        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          {mod.reviewerNote[locale]}
                        </p>
                      ) : null}
                      {mod.reviewedAt ? (
                        <p className="text-xs text-[var(--text-muted)]">
                          {`${dict.provider.reviewStatus.reviewedAtLabel}: ${formatDateTime(mod.reviewedAt, locale)}${
                            mod.reviewedByUserId
                              ? ` · ${mod.reviewedByUserId}`
                              : ""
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
                              <span className="text-[var(--text-muted)]">
                                {`· ${rev.priceEgpSnapshot} ${dict.common.egpUnit}`}
                              </span>
                              {rev.moderationStatus ? (
                                <StatusChip
                                  tone={statusTone(rev.moderationStatus)}
                                >
                                  {statusLabel(rev.moderationStatus, dict)}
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
                            {formatDateTime(rev.createdAt, locale)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <ProviderServicePreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        locale={locale}
        dict={dict}
        preview={currentPreviewData}
        liveApprovedPreview={liveApprovedPreview}
      />

      <ConfirmDialog
        open={withdrawConfirmOpen}
        onOpenChange={setWithdrawConfirmOpen}
        title={dict.provider.servicesList.confirmWithdrawTitle}
        description={dict.provider.servicesList.confirmWithdrawDesc}
        confirmLabel={dict.provider.servicesList.confirmWithdrawAction}
        cancelLabel={dict.common.cancel}
        isPending={withdrawing}
        onConfirm={handleWithdraw}
      />
    </div>
  );
}
