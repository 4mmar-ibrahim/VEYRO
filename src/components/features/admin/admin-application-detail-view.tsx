"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  Phone,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { AdminShellHeader } from "@/components/features/admin/admin-shell-header";
import {
  formatAdminTimestamp,
  resolveSafeBackHref,
  toneForOnboardingStatus,
} from "@/components/features/admin/admin-list-utils";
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
import { StatusChip } from "@/components/ui/status-chip";
import type { AppDictionary } from "@/i18n/get-dictionary";
import {
  canTransitionOnboardingStatus,
  DataLayerError,
} from "@/lib/data/rules";
import {
  adminService,
  type AdminApplicationDetailData,
} from "@/lib/data/services";
import type { Locale, OnboardingStatus } from "@/types/veyro";

interface AdminApplicationDetailViewProps {
  locale: Locale;
  dict: AppDictionary;
  applicationId: string;
}

const TEXTAREA_CLASS =
  "flex min-h-[92px] w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed disabled:opacity-50";

export function AdminApplicationDetailView({
  locale,
  dict,
  applicationId,
}: AdminApplicationDetailViewProps) {
  const searchParams = useSearchParams();
  const { notify } = useFeedback();

  const backHref = resolveSafeBackHref(
    searchParams.get("from"),
    `/${locale}/admin/applications`,
    locale,
  );

  const [data, setData] = React.useState<AdminApplicationDetailData | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<{
    code?: string;
    message: string;
  } | null>(null);

  const [reviewNote, setReviewNote] = React.useState("");
  const [noteError, setNoteError] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = React.useState<string | null>(null);
  const [moderating, setModerating] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await adminService.getApplicationDetail(applicationId);
      setData(result);
    } catch (err) {
      if (err instanceof DataLayerError) {
        setLoadError({
          code: err.code,
          message: err.localizedMessage[locale],
        });
      } else {
        setLoadError({
          message: dict.states.errorDesc,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [applicationId, dict.states.errorDesc, locale]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) {
    return <LoadingState rows={6} />;
  }

  if (loadError?.code === "NOT_FOUND") {
    return (
      <NotFoundState
        title={dict.states.notFoundTitle}
        description={loadError.message}
        backHref={backHref}
        backLabel={dict.admin.common.backToList}
      />
    );
  }

  if (loadError || !data) {
    return (
      <ErrorState
        title={dict.states.errorTitle}
        description={loadError?.message ?? dict.states.errorDesc}
        retryLabel={dict.common.retry}
        onRetry={() => void loadData()}
      />
    );
  }

  const {
    actor,
    application,
    profile,
    owner,
    primaryCategory,
    relatedAuditEvents,
  } = data;

  const statusText = dict.provider.onboardingStatusLabels[application.status];
  const canMarkUnderReview =
    application.status === "submitted" &&
    canTransitionOnboardingStatus(
      application.status,
      "under_review",
      actor.role,
    );
  const canApprove =
    application.status !== "approved" &&
    canTransitionOnboardingStatus(application.status, "approved", actor.role);
  const canRequestChanges =
    application.status !== "rejected" &&
    canTransitionOnboardingStatus(application.status, "rejected", actor.role);

  const handleDecision = async (nextStatus: OnboardingStatus) => {
    if (moderating) return;
    setNoteError(null);
    setActionError(null);
    setActionSuccess(null);

    const trimmed = reviewNote.trim();
    if (nextStatus === "rejected" && !trimmed) {
      setNoteError(dict.admin.common.feedbackRequired);
      return;
    }

    setModerating(true);
    try {
      const updated = await adminService.reviewApplication(
        application.id,
        nextStatus,
        reviewNote,
        { expectedUpdatedAt: application.updatedAt },
      );
      await loadData();
      setReviewNote("");
      const nextLabel = dict.provider.onboardingStatusLabels[updated.status];
      const msg = `${profile.workshopName[locale]} — ${nextLabel}`;
      setActionSuccess(msg);
      notify({
        tone: "success",
        title: msg,
        description: dict.admin.applications.providerVisibleNote,
      });
    } catch (err) {
      const msg =
        err instanceof DataLayerError
          ? err.localizedMessage[locale]
          : dict.states.errorDesc;
      setActionError(msg);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description: msg,
      });
    } finally {
      setModerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminShellHeader
        locale={locale}
        title={profile.workshopName[locale]}
        subtitle={dict.admin.applications.detailSubtitle}
        breadcrumbs={[
          { label: dict.admin.nav.operations, href: `/${locale}/admin` },
          { label: dict.admin.nav.applications, href: backHref },
          { label: dict.admin.applications.detailTitle },
        ]}
        backHref={backHref}
        backLabel={dict.admin.common.backToList}
        actions={
          <>
            <StatusChip tone={toneForOnboardingStatus(application.status)}>
              {statusText}
            </StatusChip>
            <Button asChild variant="outline" size="sm">
              <Link href={`/${locale}/admin/providers/${profile.id}`}>
                <span>{dict.admin.nav.providers}</span>
                <ArrowUpRight className="size-3.5" />
              </Link>
            </Button>
          </>
        }
      />

      {actionSuccess ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] p-3.5 text-sm text-[var(--status-healthy-text)]"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3.5 text-sm text-[var(--status-critical-text)]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadData()}
          >
            {dict.common.retry}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main Profile & Submitted Details */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="size-4 text-[var(--brand-primary)]" />
                <span>{dict.admin.applications.sectionProfile}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {dict.provider.onboarding.fields.workshopNameEn}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    {profile.workshopName.en}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {dict.provider.onboarding.fields.workshopNameAr}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    {profile.workshopName.ar}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {dict.admin.colGovernorate}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-primary)]">
                    {profile.governorate[locale]}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {dict.admin.colSubmitted}
                  </p>
                  <p
                    dir="ltr"
                    className="mt-1 inline-block font-mono text-sm font-semibold text-[var(--text-primary)]"
                  >
                    {application.commercialRegRef}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {dict.admin.applications.primaryCategoryLabel}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-primary)]">
                    {primaryCategory ? primaryCategory.name[locale] : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {dict.admin.colBays}
                  </p>
                  <p className="mt-1 font-mono text-sm tabular-nums text-[var(--text-primary)]">
                    {profile.baysCount}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {dict.provider.onboarding.fields.addressSummaryEn}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-primary)]">
                    {profile.addressSummary[locale]}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {dict.admin.applications.capabilitiesLabel}
                  </p>
                  <p className="mt-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-sm text-[var(--text-primary)]">
                    {application.diagnosticCapabilities[locale]}
                  </p>
                </div>
                {profile.bio?.[locale] ? (
                  <div className="sm:col-span-2">
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      {dict.admin.applications.bioLabel}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                      {profile.bio[locale]}
                    </p>
                  </div>
                ) : null}
              </div>

              <div className="grid gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)] sm:grid-cols-2">
                <div>
                  <span>{dict.provider.onboarding.submittedAtLabel}: </span>
                  <span className="font-medium text-[var(--text-secondary)]">
                    {formatAdminTimestamp(application.submittedAt, locale)}
                  </span>
                </div>
                <div>
                  <span>{dict.provider.onboarding.reviewedAtLabel}: </span>
                  <span className="font-medium text-[var(--text-secondary)]">
                    {formatAdminTimestamp(application.updatedAt, locale)}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Contact Details */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Phone className="size-4 text-[var(--brand-primary)]" />
                <span>{dict.admin.applications.sectionContact}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.admin.applications.applicantLabel}
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  {application.applicantName ||
                    owner?.displayName[locale] ||
                    application.ownerUserId}
                </p>
                {owner?.handle ? (
                  <p
                    dir="ltr"
                    className="inline-block font-mono text-xs text-[var(--text-muted)]"
                  >
                    {owner.handle}
                  </p>
                ) : null}
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.admin.applications.phoneLabel}
                </p>
                <p
                  dir="ltr"
                  className="mt-1 inline-block font-mono text-sm text-[var(--text-primary)]"
                >
                  {profile.contactPhone || "—"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.admin.applications.whatsappLabel}
                </p>
                <p
                  dir="ltr"
                  className="mt-1 inline-block font-mono text-sm text-[var(--text-primary)]"
                >
                  {profile.whatsappNumber || "—"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  {dict.admin.applications.extLabel}
                </p>
                <p
                  dir="ltr"
                  className="mt-1 inline-block font-mono text-sm text-[var(--text-primary)]"
                >
                  {profile.contactExt || "—"}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Related Audit Timeline */}
          <Card>
            <CardHeader>
              <CardTitle>{dict.admin.auditTitle}</CardTitle>
              <CardDescription>{dict.admin.auditSubtitle}</CardDescription>
            </CardHeader>
            <CardContent>
              {relatedAuditEvents.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">
                  {dict.admin.overview.emptyActivity}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {relatedAuditEvents.map((evt) => (
                    <div
                      key={evt.id}
                      className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[var(--brand-primary)]">
                          {evt.action}
                        </span>
                        <div className="flex items-center gap-2">
                          <StatusChip tone="neutral" withDot={false}>
                            {dict.roles[evt.actorRole].label}
                          </StatusChip>
                          <span className="text-[var(--text-muted)]">
                            {formatAdminTimestamp(evt.createdAt, locale)}
                          </span>
                        </div>
                      </div>
                      <p className="mt-1 text-sm text-[var(--text-primary)]">
                        {evt.summary[locale]}
                      </p>
                      {evt.metadata?.reason ? (
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          {dict.admin.audit.reasonLabel}: {evt.metadata.reason}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Moderation Decision Sidebar */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-[var(--brand-primary)]" />
                <span>{dict.admin.applications.sectionModeration}</span>
              </CardTitle>
              <CardDescription>
                {dict.admin.applications.duplicateGuardHint}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {application.reviewerNote?.[locale] ? (
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {dict.admin.applications.previousFeedbackLabel}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-primary)]">
                    {application.reviewerNote[locale]}
                  </p>
                </div>
              ) : null}

              <FormField
                id="application-reviewer-feedback"
                label={dict.admin.applications.reviewerFeedbackLabel}
                error={noteError ?? undefined}
                hint={dict.admin.applications.providerVisibleNote}
              >
                <textarea
                  id="application-reviewer-feedback"
                  value={reviewNote}
                  disabled={moderating}
                  onChange={(e) => {
                    setReviewNote(e.target.value);
                    if (noteError && e.target.value.trim()) {
                      setNoteError(null);
                    }
                  }}
                  placeholder={
                    dict.admin.applications.reviewerFeedbackPlaceholder
                  }
                  className={TEXTAREA_CLASS}
                />
              </FormField>

              <div className="space-y-2.5">
                {application.status === "submitted" ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={moderating || !canMarkUnderReview}
                    onClick={() => void handleDecision("under_review")}
                    className="w-full rounded-xl"
                  >
                    <Clock className="size-4" />
                    <span>{dict.admin.applications.underReviewBtn}</span>
                  </Button>
                ) : null}

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    disabled={moderating || !canApprove}
                    onClick={() => void handleDecision("approved")}
                    className="w-full rounded-xl"
                  >
                    <CheckCircle2 className="size-4" />
                    <span>{dict.admin.applications.approveBtn}</span>
                  </Button>

                  <Button
                    type="button"
                    variant="destructive"
                    disabled={moderating || !canRequestChanges}
                    onClick={() => void handleDecision("rejected")}
                    className="w-full rounded-xl"
                  >
                    <XCircle className="size-4" />
                    <span>{dict.admin.applications.requestChangesBtn}</span>
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
